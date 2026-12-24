'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createMariaDbOperationalSharingOverviewRepository,safeCandidates}=
  require('../../src/repositories/mariadbOperationalSharingOverview.repository');
const {createMariaDbOperationalSharingController}=
  require('../../src/controllers/mariadbOperationalSharing.controller');
const {createMariaDbOperationalRouter}=require('../../src/routes/mariadbOperational.routes');
const ROOT=path.resolve(__dirname,'../..');
function db(overrides={}){return {engine:'mariadb',capabilities:{asyncTransactions:true},
  queryOne:async()=>null,queryAll:async()=>[],execute:async()=>({changes:1n}),
  withTransaction:async f=>f({queryOne:async()=>null,queryAll:async()=>[],execute:async()=>({changes:1n})}),...overrides};}
function setup() {
  const log=[];
  const sharing={syncOne:async(...args)=>log.push(['one',...args]),
    syncInstallments:async(...args)=>log.push(['family',...args]),
    decideDuplicate:async(...args)=>log.push(['duplicate',...args]),
    contest:async(...args)=>log.push(['contest',...args]),
    respondContest:async(...args)=>log.push(['respond',...args])};
  const view={eligible:async()=>[],outgoing:async()=>[],incoming:async()=>[],events:async()=>[]};
  const ctrl=createMariaDbOperationalSharingController({sharing,view});
  const res=()=>({statusCode:200,headersSent:false,
    redirect(p){this.redirected=p;return this;},status(code){this.statusCode=code;return this;},
    render(view,locals){this.view=view;this.locals=locals;return this;}});
  const req=(body={},uid=41,pid='5')=>({body,user:{id:uid},params:{id:pid},session:{}});
  return {log,sharing,view,ctrl,req,res};
}
test('M2B repository refuses non MariaDB and never has a write operation',async()=>{
  assert.throws(()=>createMariaDbOperationalSharingOverviewRepository({persistence:db({engine:'sqlite'})}),/ENGINE/);
  const calls=[];
  const repo=createMariaDbOperationalSharingOverviewRepository({persistence:db({
    queryAll:async(sql,args)=>{calls.push({sql,args});return [];},
    execute:()=>{throw Error('WRITES_NOT_ALLOWED');}
  })});
  await repo.eligible(41n);await repo.outgoing(41n);await repo.incoming(41n);await repo.events(41n);
  assert.equal(calls.length,4);
  for(const {sql,args} of calls){assert.match(sql,/^SELECT /);assert.ok(args.every(v=>v===41));}
  assert.match(calls[0].sql,/JOIN person_app_links/);
  assert.match(calls[0].sql,/JOIN friendships/);
  assert.match(calls[0].sql,/t\.user_id=\?/);
  assert.match(calls[1].sql,/WHERE sp\.owner_user_id=\?/);
  assert.match(calls[2].sql,/WHERE sp\.recipient_user_id=\?/);
  assert.match(calls[3].sql,/sp\.owner_user_id=\? OR sp\.recipient_user_id=\?/);
  assert.ok(calls.every(({sql})=>/LIMIT (?:30|80)/.test(sql)));
});
test('M2B incoming projection exposes only safe candidate IDs and no raw JSON',async()=>{
  const repo=createMariaDbOperationalSharingOverviewRepository({persistence:db({queryAll:async()=>[
    {id:1001n,duplicate_candidates_json:JSON.stringify([
      {id:45n.toString(),safeReplace:true,description:'BANK_SECRET'},
      {id:'9007199254740993',safeReplace:true},
      {id:77,safeReplace:false}
    ])},
    {id:1002n,duplicate_candidates_json:'{not valid'}
  ]})});
  const rows=await repo.incoming(42n);
  assert.deepEqual(rows[0].candidates,[{id:45}]);
  assert.equal(rows[0].duplicate_candidates_json,undefined);
  assert.deepEqual(rows[1].candidates,[]);
  assert.deepEqual(safeCandidates('[]'),[]);
  assert.deepEqual(safeCandidates('x'.repeat(33000)),[]);
});
test('M2B actions use authenticated user, cannot take user_id from body',async()=>{
  const {ctrl,req,res,log}=setup();
  const form={user_id:'9999',txn_ref:'501:42',scope:'all'};
  const r=res();await ctrl.one(req(form),r);
  assert.deepEqual(log[0],['one',41,501,42]);assert.equal(r.redirected,'/sharing');
  await ctrl.family(req({txn_ref:'602:42:601',scope:'following'}),res());
  assert.deepEqual(log[1],['family',41,601,42,{scope:'following',startTxnId:602}]);
  await ctrl.family(req({txn_ref:'602:42:601',scope:'all'}),res());
  assert.deepEqual(log[2],['family',41,601,42,{scope:'all',startTxnId:null}]);
  await ctrl.contest(req({},42,'1001'),res());
  assert.deepEqual(log[3],['contest',42,1001]);
  await ctrl.respond(req({decision:'accept'},41,'1001'),res());
  assert.deepEqual(log[4],['respond',41,1001,'accept']);
});
test('M2B duplicate decisions are independent and candidate ID required only to replace manual',async()=>{
  const {ctrl,req,res,log}=setup();
  await ctrl.duplicate(req({decision:'show_both'},42,'77'),res());
  await ctrl.duplicate(req({decision:'replace_manual',candidate_txn_id:'91'},42,'77'),res());
  assert.deepEqual(log[0],['duplicate',42,77,'show_both',undefined]);
  assert.deepEqual(log[1],['duplicate',42,77,'replace_manual',91]);
  const bad=res();await ctrl.duplicate(req({decision:'replace_manual',candidate_txn_id:'9007199254740993'},42,'77'),bad);
  assert.equal(bad.statusCode,409);assert.equal(log.length,2);
  assert.doesNotMatch(JSON.stringify(bad.locals),/9007199254740993/);
});
test('M2B malformed options block before sharing and leak no identifiers',async()=>{
  const {ctrl,req,res,log}=setup();
  for(const raw of ['41:42:43','-1:42','501:42:601','501:9007199254740993','501:42:','a:b']){
    const response=res();await ctrl.one(req({txn_ref:raw}),response);
    assert.equal(response.statusCode,409);assert.equal(log.length,0);
    assert.doesNotMatch(JSON.stringify(response.locals||{}),/501:42|SELECT|password/);
  }
});
test('M2B unexpected service failures are generic and reported internally',async()=>{
  const {sharing,view,req,res}=setup();let actual;
  sharing.syncOne=async()=>{throw Error('sql and password should never be visible');};
  const ctrl=createMariaDbOperationalSharingController({sharing,view,onInternalFailure:e=>actual=e});
  const response=res();await ctrl.one(req({txn_ref:'501:42'}),response);
  assert.equal(response.statusCode,500);
  assert.equal(actual.message,'sql and password should never be visible');
  assert.doesNotMatch(JSON.stringify(response.locals),/password|sql/i);
});
test('M2B route builder protects all mutations with auth and CSRF',()=>{
  let router;
  const factory={Router:()=>router={routes:[],get(...parts){this.routes.push(['GET',...parts]);},
    post(...parts){this.routes.push(['POST',...parts]);}}};
  const dummy=()=>{};
  const c={page:dummy,one:dummy,family:dummy,duplicate:dummy,contest:dummy,respond:dummy};
  createMariaDbOperationalRouter({express:factory,controller:{},sharingController:c,ensureAuth:dummy,checkCsrf:dummy});
  const shares=router.routes.filter(r=>r[1].startsWith('/sharing'));
  assert.equal(shares.length,6);
  assert.equal(shares.filter(r=>r[0]==='POST').length,5);
  assert.ok(shares.filter(r=>r[0]==='POST').every(r=>r[2]===dummy&&r[3]===dummy));
  assert.ok(shares.filter(r=>r[0]==='GET').every(r=>r[2]===dummy));
  assert.ok(shares.every(r=>!r[1].includes('pluggy')));
});
test('M2B source code remains disconnected from SQLite runtime and irreversible writes',()=>{
  const app=fs.readFileSync(path.join(ROOT,'src/app/mariadbOperationalApp.js'),'utf8');
  const normal=fs.readFileSync(path.join(ROOT,'server.runtime.js'),'utf8');
  const runner=fs.readFileSync(path.join(ROOT,'scripts/mariadb-m2-operational-web.js'),'utf8');
  assert.match(app,/createPurchaseSharingAsyncService/);
  assert.doesNotMatch(normal,/mariadbOperationalSharing/);
  assert.doesNotMatch(runner,/DROP (?:TABLE|DATABASE)(?!.*TEMPORARY)/);
  assert.match(runner,/createTemporaryShadows/);
  const view=fs.readFileSync(path.join(ROOT,'views/mariadb-operational-sharing.ejs'),'utf8');
  for(const action of ['one','family','duplicate','contest','respond'])assert.ok(view.includes('/sharing/') && view.includes('/'+action),action);
  assert.doesNotMatch(view,/\b(user_id|owner_user_id)\b/);
});
