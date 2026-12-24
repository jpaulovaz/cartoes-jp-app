'use strict';
// Explicit transport contract for the future multi-node MariaDB runtime.
// Never infer secure cookies or trusted proxies from untrusted headers.
const net=require('node:net');
function fail(code){const e=new Error(code);e.code=code;return e;}
function resolveOperationalTransport({oauth,publicOrigin,trustedProxyIps=[],synthetic=false}={}) {
  if(!Array.isArray(trustedProxyIps) || trustedProxyIps.length>6 ||
    trustedProxyIps.some(x=>typeof x!=='string'||net.isIP(x)===0)||
    new Set(trustedProxyIps).size!==trustedProxyIps.length ||
    trustedProxyIps.some(x=>x==='0.0.0.0'||x==='::')) throw fail('M5C_PROXY_ALLOWLIST_INVALID');
  if(synthetic && (oauth||publicOrigin||trustedProxyIps.length)) throw fail('M5C_SYNTHETIC_TRANSPORT_ISOLATED');
  if(!publicOrigin) {
    if(trustedProxyIps.length) throw fail('M5C_PUBLIC_ORIGIN_REQUIRED');
    if(oauth && (typeof oauth.callbackURL!=='string'||
       !/^http:\/\/(?:127\.0\.0\.1|localhost):\d{2,5}\/auth\/google\/callback$/.test(oauth.callbackURL)))
      throw fail('M5C_LAB_OAUTH_LOOPBACK_ONLY');
    return Object.freeze({secureCookie:false,publicOrigin:null,trustProxy:()=>false,httpsRequired:false});
  }
  if(!oauth||typeof publicOrigin!=='string'||publicOrigin.length>256)throw fail('M5C_PUBLIC_ORIGIN_INVALID');
  let url;
  try{url=new URL(publicOrigin);}catch{throw fail('M5C_PUBLIC_ORIGIN_INVALID');}
  if(url.protocol!=='https:'||url.origin!==publicOrigin||url.pathname!=='/'||
     url.username||url.password||url.search||url.hash)throw fail('M5C_PUBLIC_ORIGIN_INVALID');
  if(oauth.callbackURL!==url.origin+'/auth/google/callback') throw fail('M5C_OAUTH_CALLBACK_ORIGIN_MISMATCH');
  const trusted=new Set(trustedProxyIps);
  return Object.freeze({secureCookie:true,publicOrigin:url.origin,
    trustProxy:address=>trusted.has(address) || (address.startsWith('::ffff:') && trusted.has(address.slice(7))),httpsRequired:true});
}
module.exports={resolveOperationalTransport};
