'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {resolveOperationalTransport}=require('../../src/app/mariadbOperationalTransport');
const {createMariaDbOperationalApp}=require('../../src/app/mariadbOperationalApp');
const OAUTH={clientID:'dummy-client',clientSecret:'dummy-secret',callbackURL:'https://pay.example.test/auth/google/callback'};
function deps(){
  const app={registered:[],settings:{},disable(){return this;},set(k,v){this.settings[k]=v;return this;},
    use(...args){this.registered.push(['use',...args]);return this;},
    get(...args){this.registered.push(['get',...args]);return this;},
    post(...args){this.registered.push(['post',...args]);return this;}};
  const express=()=>app;
  express.urlencoded=()=>(_req,_res,next)=>next();express.json=()=>(_req,_res,next)=>next();
  express.static=()=>(_req,_res,next)=>next();
  express.Router=()=>({get(){},post(){}});
  const recorded={};
  const sessionModule=opts=>{recorded.cookie=opts.cookie;return (_req,_res,next)=>next();};
  sessionModule.Store=class{};
  class Passport{serializeUser(){} deserializeUser(){} initialize(){return(_req,_res,next)=>next();}session(){return(_req,_res,next)=>next();}use(){} authenticate(){return()=>{};}}
  return {app,recorded,services:{
    express,sessionModule,Passport,GoogleStrategy:class{},
    auth:{findActiveUser:async()=>null,authenticateGoogle:async()=>null},
    sessions:{read:async()=>null,write:async()=>{},touch:async()=>{},destroy:async()=>{}},
    cards:{getCardsPageAsync:async()=>({cards:[]})},finance:{monthView:async()=>({})},purchases:{inspect:async()=>null},
    overview:{recentPurchases:async()=>[],notifications:async()=>[]},
    sharing:Object.fromEntries(['syncOne','syncInstallments','decideDuplicate','contest','respondContest'].map(k=>[k,async()=>{}])),
    sharingView:Object.fromEntries(['eligible','outgoing','incoming','events'].map(k=>[k,async()=>[]])),
    pluggy:Object.fromEntries(['items','item','accounts','transactions','bills','bankAccounts','bankTransactions','runs','dueCandidates','webhookEvents'].map(k=>[k,async()=>[]]))
  }};
}
const db={engine:'mariadb',capabilities:{asyncTransactions:true},queryOne:async()=>null,queryAll:async()=>[],
  execute:async()=>({changes:1n}),withTransaction:async fn=>fn({})};
test('M5-C: OAuth real exige callback exato HTTPS e cookie Secure, sem proxy irrestrito',()=>{
  const opts=resolveOperationalTransport({oauth:OAUTH,publicOrigin:'https://pay.example.test',trustedProxyIps:['127.0.0.1']});
  assert.equal(opts.secureCookie,true);assert.equal(opts.httpsRequired,true);
  assert.equal(opts.trustProxy('127.0.0.1'),true);
  assert.equal(opts.trustProxy('10.0.0.9'),false);
  assert.equal(opts.trustProxy('::ffff:127.0.0.1'),true);
  for(const origin of ['http://pay.example.test','https://user:pw@pay.example.test','https://pay.example.test/path',
    'https://pay.example.test?secret=x','https://pay.example.test/','https://pay.example.test:443'])
    assert.throws(()=>resolveOperationalTransport({oauth:OAUTH,publicOrigin:origin}));
  assert.throws(()=>resolveOperationalTransport({oauth:{...OAUTH,callbackURL:'https://other.example.test/auth/google/callback'},
    publicOrigin:'https://pay.example.test'}),/M5C_OAUTH_CALLBACK_ORIGIN_MISMATCH/);
  assert.throws(()=>resolveOperationalTransport({oauth:OAUTH,publicOrigin:'https://pay.example.test',trustedProxyIps:['0.0.0.0/0']}),/M5C_PROXY_ALLOWLIST_INVALID/);
  assert.throws(()=>resolveOperationalTransport({oauth:OAUTH,publicOrigin:'https://pay.example.test',trustedProxyIps:['not-a-proxy']}),/M5C_PROXY_ALLOWLIST_INVALID/);
});
test('M5-C: preview scratch não aceita origem externa, proxy ou OAuth',()=>{
  assert.equal(resolveOperationalTransport({synthetic:true}).secureCookie,false);
  assert.throws(()=>resolveOperationalTransport({synthetic:true,publicOrigin:'https://pay.example.test'}),/M5C_SYNTHETIC_TRANSPORT_ISOLATED/);
  assert.throws(()=>resolveOperationalTransport({synthetic:true,trustedProxyIps:['127.0.0.1']}),/M5C_SYNTHETIC_TRANSPORT_ISOLATED/);
  assert.equal(resolveOperationalTransport({oauth:{...OAUTH,callbackURL:'http://127.0.0.1:34567/auth/google/callback'}}).secureCookie,false);
  assert.throws(()=>resolveOperationalTransport({oauth:OAUTH}),/M5C_LAB_OAUTH_LOOPBACK_ONLY/);
});
test('M5-C: composição Express usa sessão Secure e rejeita HTTP antes de criar sessão',()=>{
  const {app,recorded,services}=deps();
  createMariaDbOperationalApp({persistence:db,sessionSecret:'p'.repeat(80),oauth:OAUTH,
    publicOrigin:'https://pay.example.test',trustedProxyIps:['127.0.0.1'],injected:services});
  assert.equal(recorded.cookie.secure,true);assert.equal(recorded.cookie.httpOnly,true);
  assert.equal(recorded.cookie.sameSite,'lax');
  assert.equal(app.settings['trust proxy']('127.0.0.1'),true);
  assert.equal(app.settings['trust proxy']('10.2.0.5'),false);
  const gate=app.registered.find(entry=>entry[0]==='use'&&typeof entry[1]==='function'&&
    entry[1].toString().includes("req.get('host')"))?.[1];
  assert.ok(gate,'security transport gate before express-session');
  let result;
  gate({secure:false,get:()=> 'pay.example.test'},{sendStatus:code=>{result=code;}},()=>{result='next';});
  assert.equal(result,403);
  gate({secure:true,get:()=> 'attacker.example.test'},{sendStatus:code=>{result=code;}},()=>{result='next';});
  assert.equal(result,403);
  gate({secure:true,get:()=> 'pay.example.test'},{sendStatus:code=>{result=code;}},()=>{result='next';});
  assert.equal(result,'next');
});
