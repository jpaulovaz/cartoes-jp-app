'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createMariaDbOperationalPairingController}=require('../../src/controllers/mariadbOperationalPairing.controller');
const {createMariaDbOperationalRouter}=require('../../src/routes/mariadbOperational.routes');
const {createMariaDbOperationalApp}=require('../../src/app/mariadbOperationalApp');
const ADMIN={id:41,role:'admin'},USER={id:42,role:'user'};
const service={status:async()=>({open:true,expiresAtMs:100}),pending:async()=>[],open:async()=>({open:true}),
  close:async()=>({open:false}),decide:async(_admin,input)=>({decision:'approved',requestId:input.requestId})};
function response(){return {code:200,data:null,sendStatus(code){this.code=code;return this;},
  status(code){this.code=code;return this;},json(data){this.data=data;return this;}};}
const req=(actor,body={})=>({user:actor,body,params:{id:'a'.repeat(64)}});
test('M5-C: endpoints rejeitam não-admin e exigem consentimento no serviço',async()=>{
  const calls=[];
  const ctrl=createMariaDbOperationalPairingController({service:{...service,
    async open(user){calls.push(['open',user.id]);return {open:true};},
    async decide(user,body){calls.push(['decide',user.id,body]);return {approved:true};}}});
  const out=response();await ctrl.window(req(USER,{action:'open'}),out);
  assert.equal(out.code,403);assert.deepEqual(calls,[]);
  const bad=response();await ctrl.window(req(ADMIN,{action:'delete'}),bad);
  assert.equal(bad.code,400);assert.deepEqual(calls,[]);
  const good=response();await ctrl.window(req(ADMIN,{action:'open'}),good);
  assert.deepEqual(good.data,{open:true});assert.deepEqual(calls[0],['open',41]);
  const consent=response();await ctrl.decide(req(ADMIN,{decision:'approve',consent:'AUTORIZO_ESTE_SERVIDOR'}),consent);
  assert.equal(calls[1][2].requestId,'a'.repeat(64));
  assert.equal(calls[1][2].consent,'AUTORIZO_ESTE_SERVIDOR');
});
test('M5-C: todas ações administrativas são protegidas por auth + CSRF e por opt-in',()=>{
  const routes=[];
  const express={Router:()=>({get:(...r)=>routes.push(['GET',...r]),post:(...r)=>routes.push(['POST',...r])})};
  const controller=Object.fromEntries(['home','cards','saveCard','updateCard','toggleCard','deleteCard',
    'createOneoff','createFixed','fixedCommand','createPurchase','purchaseDetails'].map(x=>[x,()=>{}]));
  const auth=()=>{},csrf=()=>{};
  createMariaDbOperationalRouter({express,controller,ensureAuth:auth,checkCsrf:csrf});
  assert.equal(routes.filter(x=>String(x[1]).includes('/admin/pairing')).length,0);
  routes.length=0;
  createMariaDbOperationalRouter({express,controller,ensureAuth:auth,checkCsrf:csrf,pairingController:{
    status:()=>{},pending:()=>{},window:()=>{},decide:()=>{}}});
  const pair=routes.filter(r=>String(r[1]).startsWith('/admin/pairing'));
  assert.equal(pair.length,4);
  for(const p of pair){assert.equal(p[2],auth);if(p[0]==='POST')assert.equal(p[3],csrf);}
});
test('M5-C: configuração de pareamento falha fechada sem OAuth HTTPS real',()=>{
  const db={engine:'mariadb',capabilities:{asyncTransactions:true},queryOne:async()=>null,
    queryAll:async()=>[],execute:async()=>({changes:1n}),withTransaction:async fn=>fn({})};
  assert.throws(()=>createMariaDbOperationalApp({persistence:db,sessionSecret:'p'.repeat(80),
    testIdentity:{enabled:true,allowedIds:[41,42],token:'x'.repeat(48)},pairingAdminEnabled:true}),
    /M5C_PAIRING_PUBLIC_HTTPS_OAUTH_REQUIRED/);
  assert.throws(()=>createMariaDbOperationalApp({persistence:db,sessionSecret:'p'.repeat(80),
    oauth:{clientID:'dummy',clientSecret:'dummy',callbackURL:'http://127.0.0.1:12345/auth/google/callback'},
    pairingAdminEnabled:true}),/M5C_PAIRING_PUBLIC_HTTPS_OAUTH_REQUIRED/);
});
