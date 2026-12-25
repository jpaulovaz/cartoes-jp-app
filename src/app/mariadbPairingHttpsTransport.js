'use strict';
// M5-E: explicit opt-in, fail-closed HTTPS server-to-server handshake.
// Neither secrets nor cookies are accepted as authentication. The administrative
// approval still occurs in the authenticated/CSRF-protected M5-C routes.
const {originUrl}=require('../services/mariadbInstancePairing.service');
const PATH='/internal/pairing/v1/';
const ACTIONS=Object.freeze({challenge:'beginChallenge',proof:'proveChallenge',bundle:'issueApprovedBundle'});
const MAX_REQUEST_BYTES=8192;
function fail(code){const e=new Error(code);e.code=code;return e;}
function strictBody(value,keys){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype||
    Object.keys(value).length!==keys.length || keys.some(k=>typeof value[k]!=='string'||!value[k]||value[k].length>600)||
    Object.keys(value).some(k=>!keys.includes(k)))throw fail('M5E_BODY_REJECTED');
  return value;
}
function json(res,status,data){
  res.statusCode=status;
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Pragma','no-cache');
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.end(JSON.stringify(data));
}
async function readBody(req){
  const ctype=String(req.headers?.['content-type']||'');
  if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(ctype))throw fail('M5E_CONTENT_TYPE_INVALID');
  const length=Number(req.headers?.['content-length']);
  if(req.headers?.['content-length']!==undefined && (!Number.isSafeInteger(length)||length<0||length>MAX_REQUEST_BYTES))throw fail('M5E_BODY_TOO_LARGE');
  let total=0;
  const chunks=[];
  for await(const chunk of req){total+=chunk.length;if(total>MAX_REQUEST_BYTES)throw fail('M5E_BODY_TOO_LARGE');chunks.push(chunk);}
  let obj;
  try{obj=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw fail('M5E_BODY_REJECTED');}
  return obj;
}
function createMariaDbPairingHttpsHandler({pairing,provisioning,publicOrigin,rateLimit=6,onFailure}={}){
  if(!pairing||typeof pairing.beginChallenge!=='function'||typeof pairing.proveChallenge!=='function'||
     !provisioning||typeof provisioning.issueApprovedBundle!=='function'||
     !Number.isInteger(rateLimit)||rateLimit<1||rateLimit>30||
     (onFailure!==undefined&&typeof onFailure!=='function'))throw fail('M5E_DEPENDENCIES_REQUIRED');
  const origin=originUrl(publicOrigin);
  const host=new URL(origin).host;
  const attempts=new Map();
  return async function handler(req,res,next){
    const pathname=String(req.url||'').split('?')[0];
    const action=pathname.startsWith(PATH)?pathname.slice(PATH.length):
      (pathname.startsWith('/')?pathname.slice(1):pathname);
    if(!Object.hasOwn(ACTIONS,action)||String(req.url||'').includes('?')||String(req.url||'').includes('#')){
      if(typeof next==='function')return next();
      return json(res,404,{error:'Not found'});
    }
    if(req.method!=='POST')return json(res,405,{error:'Method not allowed'});
    if(!req.socket?.encrypted && req.secure!==true)return json(res,403,{error:'Pairing denied'});
    if(req.headers?.host!==host||req.headers?.cookie||req.headers?.authorization||req.headers?.origin)
      return json(res,403,{error:'Pairing denied'});
    // Bound to actual transport peer, never to X-Forwarded-For supplied by caller.
    // The distributed database also enforces 3 requests per opened window.
    const ip=String(req.socket?.remoteAddress||'');
    if(!ip)return json(res,403,{error:'Pairing denied'});
    req.setTimeout?.(10000,()=>req.destroy());
    if(action==='challenge'){
      const now=Date.now();
      if(attempts.size>256)for(const [key,v] of attempts)if(now-v.started>60000)attempts.delete(key);
      if(!attempts.has(ip)&&attempts.size>=256)return json(res,429,{error:'Pairing denied'});
      const old=attempts.get(ip);
      const bucket=old&&now-old.started<60000?old:{started:now,count:0};
      bucket.count++;attempts.set(ip,bucket);
      if(bucket.count>rateLimit)return json(res,429,{error:'Pairing denied'});
    }
    try{
      const body=await readBody(req);
      let result;
      if(action==='challenge')result=await pairing.beginChallenge(strictBody(body,['destinationOrigin','publicKeyDerBase64']));
      else if(action==='proof')result=await pairing.proveChallenge(strictBody(body,['requestId','signatureBase64']));
      else result=await provisioning.issueApprovedBundle(strictBody(body,['requestId','encryptionPublicKeyDerBase64','signatureBase64']));
      if(action==='proof' && result?.verified!==true)return json(res,403,{error:'Pairing denied'});
      return json(res,200,result);
    }catch(error){
      if(typeof onFailure==='function')onFailure({code:/^M5[CDE]_[A-Z0-9_]+$/.test(String(error?.code))?error.code:'M5E_REJECTED'});
      return json(res,(error?.code==='M5E_BODY_TOO_LARGE')?413:403,{error:'Pairing denied'});
    }
  };
}
module.exports={createMariaDbPairingHttpsHandler,PATH,MAX_REQUEST_BYTES};
