'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createMariaDbOperationalApp} =require('../../src/app/mariadbOperationalApp');
const {createMariaDbOperationalController}=require('../../src/controllers/mariadbOperational.controller');
const {createMariaDbOperationalRouter}=require('../../src/routes/mariadbOperational.routes');
function persistence(){return {
  engine:'mariadb',capabilities:{asyncTransactions:true},queryOne:async()=>null,
  queryAll:async()=>[],execute:async()=>({changes:1n}),withTransaction:async fn=>fn({})
};}
function expressStub(){
  const app={registered:[],disable(){return this;},set(){return this;},
    use(...args){this.registered.push(['use',...args]);return this;},
    get(...args){this.registered.push(['get',...args]);return this;},
    post(...args){this.registered.push(['post',...args]);return this;}};
  const maker=()=>app;
  maker.urlencoded=()=>(_req,_res,next)=>next();
  maker.json=()=>(_req,_res,next)=>next();
  maker.static=()=>(_req,_res,next)=>next();
  maker.Router=()=>({routes:[],get(...args){this.routes.push(['GET',...args]);},
    post(...args){this.routes.push(['POST',...args]);}});
  return {app,maker};
}
class StubPassport {
  serializeUser(fn){this.serialize=fn;}
  deserializeUser(fn){this.deserialize=fn;}
  initialize(){return (_req,_res,next)=>next();}
  session(){return (_req,_res,next)=>next();}
}
function fakeSession(){return (_req,_res,next)=>next();}
fakeSession.Store=class Store {};
const services={
  cards:{getCardsPageAsync:async()=>({cards:[]}),saveCardAsync:async()=>({}),updateCardAsync:async()=>({}),
    toggleCardAsync:async()=>({}),deleteCardAsync:async()=>({})},
  finance:{monthView:async()=>({}),saveOneoff:async()=>{},createFixed:async()=>{},fixedCommand:async()=>{}},
  purchases:{makeManual:async()=>{},inspect:async()=>null},
  overview:{recentPurchases:async()=>[],notifications:async()=>[]},
  auth:{findActiveUser:async()=>null,authenticateGoogle:async()=>null},
  sessions:{read:async()=>null,write:async()=>{},touch:async()=>{},destroy:async()=>{}}
};
test('M2 operational composition mounts only scoped routes and independent session adapter',()=>{
  const {app,maker}=expressStub();
  const out=createMariaDbOperationalApp({persistence:persistence(),sessionSecret:'a'.repeat(80),
    testIdentity:{enabled:true,allowedIds:[41,42],token:'a'.repeat(64)},singleSessionScratch:true,
    injected:{...services,express:maker,sessionModule:fakeSession,Passport:StubPassport}});
  assert.equal(out.cookieName,'ap.mariadb.lab');
  const direct=app.registered.filter(r=>r[0]==='post').map(r=>r[1]);
  assert.ok(direct.includes('/lab/fixture-login'));
  assert.ok(direct.includes('/logout'));
  assert.ok(!direct.includes('/pluggy'));
  assert.ok(!direct.includes('/import'));
  assert.equal(typeof out.sessions.read,'function');
});
test('M2 rejects synthetic access together with real OAuth',()=>{
  const {maker}=expressStub();
  assert.throws(()=>createMariaDbOperationalApp({persistence:persistence(),sessionSecret:'a'.repeat(80),
    oauth:{clientID:'example',clientSecret:'test',callbackURL:'http://127.0.0.1:1234/auth/google/callback'},
    testIdentity:{enabled:true,allowedIds:[41],token:'a'.repeat(64)},
    injected:{...services,express:maker,sessionModule:fakeSession,Passport:StubPassport,GoogleStrategy:class{}}}),/TEST_AUTH_INVALID/);
});
test('M2 controller does not expose internal database messages on HTTP errors',async()=>{
  const calls=[];
  const ctrl=createMariaDbOperationalController({
    ...services,
    cards:{...services.cards,getCardsPageAsync:async()=>{throw new TypeError('secret token should not render');}},
    onInternalFailure:e=>calls.push(e.name)
  });
  const res={headersSent:false,status(value){this.code=value;return this;},render(name,vars){this.template=name;this.params=vars;}};
  await ctrl.cards({user:{id:41}},res);
  assert.equal(res.code,500);
  assert.equal(res.template,'mariadb-operational-error');
  assert.ok(!JSON.stringify(res.params).includes('secret token'));
  assert.deepEqual(calls,['TypeError']);
});
test('M2 operational router requires auth and csrf on all mutating finance and card handlers',()=>{
  const {maker}=expressStub();
  const router=createMariaDbOperationalRouter({express:maker,
    controller:{home:()=>{},cards:()=>{},saveCard:()=>{},updateCard:()=>{},toggleCard:()=>{},
      deleteCard:()=>{},createOneoff:()=>{},createFixed:()=>{},fixedCommand:()=>{},
      createPurchase:()=>{},purchaseDetails:()=>{}},ensureAuth:()=>{},checkCsrf:()=>{}});
  const posts=router.routes.filter(r=>r[0]==='POST');
  assert.equal(posts.length,8);
  posts.forEach(r=>assert.equal(r.length,5));
  assert.ok(posts.some(r=>r[1]==='/purchases'));
});

test('M2 card removal requires an explicit confirmation marker before repository access',async()=>{
  let called=false;
  const ctrl=createMariaDbOperationalController({...services,
    cards:{...services.cards,deleteCardAsync:async()=>{called=true;}}});
  const response={sendStatus(v){this.code=v;}};
  await ctrl.deleteCard({user:{id:41},params:{id:'401'},body:{}},response);
  assert.equal(response.code,400);assert.equal(called,false);
});
