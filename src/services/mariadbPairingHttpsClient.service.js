'use strict';
// M5-E: pinned, certificate-verified HTTPS transport. No redirect, proxy,
// ambient cookies, certificate bypass, .env access or automatic provisioning.
const https=require('node:https');
const net=require('node:net');
const tls=require('node:tls');
const {originUrl}=require('./mariadbInstancePairing.service');
const {PATH}=require('../app/mariadbPairingHttpsTransport');
function fail(code){const error=new Error(code);error.code=code;return error;}
function createMariaDbPairingHttpsClient({publicOrigin,pinnedAddress,caPem,timeoutMs=8000,
  syntheticLoopback=false,requestImpl=https.request}={}){
  const origin=originUrl(publicOrigin);
  const url=new URL(origin);
  const addressFamily=net.isIP(pinnedAddress);
  if(!addressFamily||typeof caPem!=='string'||!caPem.includes('-----BEGIN CERTIFICATE-----')||
     caPem.length>30000||!Number.isInteger(timeoutMs)||timeoutMs<1000||timeoutMs>15000||
     typeof requestImpl!=='function')throw fail('M5E_PEER_CONFIG_INVALID');
  const localhost=['127.0.0.1','::1'].includes(pinnedAddress)||url.hostname==='localhost';
  if(localhost && !syntheticLoopback)throw fail('M5E_LOOPBACK_NOT_ALLOWED');
  if(!syntheticLoopback && (url.hostname==='localhost'||net.isIP(url.hostname)))
    throw fail('M5E_ORIGIN_HOST_INVALID');
  try{tls.createSecureContext({ca:caPem});}catch{throw fail('M5E_CA_INVALID');}
  const host=url.hostname,port=Number(url.port||443);
  async function post(action,data){
    if(!['challenge','proof','bundle'].includes(action))throw fail('M5E_ACTION_NOT_ALLOWED');
    const body=Buffer.from(JSON.stringify(data),'utf8');
    if(body.length>8192)throw fail('M5E_BODY_TOO_LARGE');
    return await new Promise((resolve,reject)=>{
      let settled=false;
      function finish(err,value){if(settled)return;settled=true;return err?reject(err):resolve(value);}
      const request=requestImpl({protocol:'https:',hostname:host,port,path:PATH+action,method:'POST',
        servername:host,ca:caPem,rejectUnauthorized:true,minVersion:'TLSv1.2',agent:false,
        lookup:(name,opts,cb)=>{
          if(name!==host)return cb(fail('M5E_HOST_CHANGED'));
          return opts?.all?cb(null,[{address:pinnedAddress,family:addressFamily}]):
            cb(null,pinnedAddress,addressFamily);
        },
        timeout:timeoutMs,headers:{'Host':url.host,'Accept':'application/json','Content-Type':'application/json',
          'Content-Length':body.length,'Cache-Control':'no-store'}},res=>{
        if(res.statusCode!==200){res.resume();return finish(fail('M5E_REMOTE_DENIED'));}
        if(!String(res.headers['content-type']||'').toLowerCase().startsWith('application/json')){
          res.resume();return finish(fail('M5E_RESPONSE_INVALID'));
        }
        let bytes=0;const chunks=[];
        res.on('data',chunk=>{bytes+=chunk.length;if(bytes>96*1024){request.destroy(fail('M5E_RESPONSE_TOO_LARGE'));return;}chunks.push(chunk);});
        res.on('end',()=>{
          let json;
          try{json=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{return finish(fail('M5E_RESPONSE_INVALID'));}
          if(!json||typeof json!=='object'||Array.isArray(json))return finish(fail('M5E_RESPONSE_INVALID'));
          finish(null,json);
        });
        res.on('error',()=>finish(fail('M5E_RESPONSE_ERROR')));
      });
      request.on('timeout',()=>request.destroy(fail('M5E_TIMEOUT')));
      request.on('error',()=>finish(fail('M5E_TLS_OR_NETWORK_FAILED')));
      request.end(body);
    });
  }
  return Object.freeze({post});
}
module.exports={createMariaDbPairingHttpsClient};
