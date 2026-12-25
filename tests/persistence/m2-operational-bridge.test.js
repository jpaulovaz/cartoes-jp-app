'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const { createMariaDbOperationalAuthRepository,positiveId,verifiedGoogleProfile }=
  require('../../src/repositories/mariadbOperationalAuth.repository');
const { createMariaDbOperationalSessionsRepository,hashSid,MAX_BYTES }=
  require('../../src/repositories/mariadbOperationalSessions.repository');
const { createMariaDbOperationalSessionStore }=
  require('../../src/app/mariadbOperationalSessionStore');
const { createMariaDbOperationalApp }=
  require('../../src/app/mariadbOperationalApp');
const { money,monthKey }=require('../../src/services/mariadbOperationalPresentation.service');
const { SESSION_TEMP_DDL,readArgs,safeError,safeWebFailure }=
  require('../../scripts/mariadb-m2-operational-web');
const ROOT=path.resolve(__dirname,'../..');
function db(overrides={}) {
  return {engine:'mariadb',capabilities:{asyncTransactions:true},
    queryOne:async()=>null,queryAll:async()=>[],execute:async()=>({changes:1n}),
    withTransaction:async fn=>fn({queryOne:async()=>null,queryAll:async()=>[],execute:async()=>({changes:1n})}),
    ...overrides};
}
function subject(email='person@example.invalid') {
  return {id:'123456789012345678901',emails:[{value:email,verified:true}]};
}
test('M2 auth requires verified Google email and never trusts role in OAuth profile',async()=>{
  assert.equal(verifiedGoogleProfile({...subject(),emails:[{value:'example@invalid.test',verified:false}]}),null);
  assert.equal(verifiedGoogleProfile({id:'bad-id',emails:[{value:'person@example.invalid',verified:true}]}),null);
  const user={id:41n,email:'person@example.invalid',name:'Registered',role:'user',status:'active',google_id:null};
  let writes=0,queries=[];
  const tx={queryOne:async(sql,args)=>{queries.push(sql);return sql.includes('LOWER(TRIM(email))')?user:null;},
    execute:async()=>{writes++;return {changes:1n};}};
  const repo=createMariaDbOperationalAuthRepository({persistence:db({withTransaction:fn=>fn(tx)})});
  const actual=await repo.authenticateGoogle({...subject(),role:'admin'});
  assert.equal(actual.id,41);assert.equal(actual.role,'user');assert.equal(writes,1);
  assert.ok(queries.some(s=>s.includes('LOWER(TRIM(email))')));
});
test('M2 Google mismatch and unknown accounts never create or bind a different identity',async()=>{
  let writes=0;
  const row={id:41n,email:'person@example.invalid',google_id:'987',status:'active'};
  const tx={queryOne:async(sql)=>sql.includes('LOWER(TRIM(email))')?row:null,
    execute:async()=>{writes++;return {changes:1n};}};
  const repo=createMariaDbOperationalAuthRepository({persistence:db({withTransaction:fn=>fn(tx)})});
  assert.equal(await repo.authenticateGoogle(subject()),null);
  assert.equal(writes,0);
  const empty=createMariaDbOperationalAuthRepository({persistence:db()});
  assert.equal(await empty.authenticateGoogle(subject()),null);
});
test('M2 identity refuses deleted accounts and IDs above safe precision',async()=>{
  assert.throws(()=>positiveId('9007199254740993'),/INVALID/);
  const repo=createMariaDbOperationalAuthRepository({persistence:db({queryOne:async()=>({id:41n,status:'deleted'})})});
  assert.equal(await repo.findActiveUser(41),null);
});
test('M2 authentication rejects a persistence without MariaDB async transactions',()=>{
  assert.throws(()=>createMariaDbOperationalAuthRepository({persistence:db({engine:'sqlite'})}),/ENGINE/);
  assert.throws(()=>createMariaDbOperationalAuthRepository({persistence:db({capabilities:{}})}),/assincronas/i);
});
test('M2 sessions use SHA-256 IDs, exact integer expiry, read and delete',async()=>{
  let now=1000000;
  const stored=new Map();
  const data=db({
    queryOne:async(sql,params)=>{const r=stored.get(params[0]);return r||null;},
    execute:async(sql,params)=>{
      if(sql.startsWith('INSERT'))stored.set(params[0],{session_json:params[1],expires_at_ms:BigInt(params[2])});
      if(sql.startsWith('UPDATE')){const r=stored.get(params[1]);if(r)r.expires_at_ms=BigInt(params[0]);}
      if(sql.startsWith('DELETE FROM app_http_sessions WHERE sid'))stored.delete(params[0]);
      return {changes:1n};
    }
  });
  const repo=createMariaDbOperationalSessionsRepository({persistence:data,clock:()=>now});
  const sid='abcdefgh123456789_XYZA';
  await repo.write(sid,{cookie:{expires:new Date(now+5000).toISOString()},passport:{user:41}});
  assert.equal(stored.size,1);
  assert.ok(stored.has(hashSid(sid)));
  assert.ok(!JSON.stringify([...stored.keys()]).includes(sid));
  assert.equal((await repo.read(sid)).passport.user,41);
  await repo.touch(sid,{cookie:{expires:new Date(now+9000).toISOString()}});
  now+=9001;
  assert.equal(await repo.read(sid),null);
  await repo.destroy(sid);assert.equal(stored.size,0);
});
test('M2 session failure modes reject invalid IDs, old expiry, oversized JSON',async()=>{
  const repo=createMariaDbOperationalSessionsRepository({persistence:db(),clock:()=>1700000000000});
  await assert.rejects(repo.read('bad'),/INVALID/);
  await assert.rejects(repo.write('abcdefghijklmnop',{cookie:{expires:'2000-01-01'}}),/EXPIRY/);
  await assert.rejects(repo.write('abcdefghijklmnop',{cookie:{expires:'2023-11-14T22:14:21.000Z'},notes:'A'.repeat(MAX_BYTES)}),/OVERSIZED/);
});
test('M2 callback session store awaits database, including rejection',async()=>{
  const calls=[];
  class MockStore{}
  const Session=function Session(){};Session.Store=MockStore;
  const store=createMariaDbOperationalSessionStore({sessionModule:Session,repository:{
    read:async sid=>({sid}),write:async(sid,data)=>calls.push(['write',sid,data]),
    touch:async()=>{throw Error('M2_DB_FAIL');},destroy:async sid=>calls.push(['destroy',sid])}});
  const wrap=(fn,...args)=>new Promise(resolve=>fn(...args,(error,result)=>resolve({error,result})));
  assert.deepEqual((await wrap(store.get.bind(store),'abcdefghijklmnop')).result,{sid:'abcdefghijklmnop'});
  assert.equal((await wrap(store.set.bind(store),'abcdefghijklmnop',{passport:{user:41}})).error,null);
  assert.match((await wrap(store.touch.bind(store),'abcdefghijklmnop',{})).error.message,/M2_DB_FAIL/);
  assert.equal((await wrap(store.destroy.bind(store),'abcdefghijklmnop')).error,null);
  assert.deepEqual(calls.map(x=>x[0]),['write','destroy']);
});
test('M2 screenshot-facing money and month keep cents without float',()=>{
  assert.equal(money(9007199254740993n),'R$ 90.071.992.547.409,93');
  assert.equal(money(-1n),'-R$ 0,01');
  assert.throws(()=>monthKey('2026-13'),/INVALID/);
  assert.equal(monthKey('2026-12'),'2026-12');
});
test('M2 runtime fails closed without explicit login and MariaDB',()=>{
  assert.throws(()=>createMariaDbOperationalApp({persistence:db({engine:'sqlite'}),sessionSecret:'a'.repeat(48)}),/ENGINE/);
  assert.throws(()=>createMariaDbOperationalApp({persistence:db(),sessionSecret:'a'.repeat(48)}),/LOGIN_NOT_CONFIGURED/);
  assert.throws(()=>createMariaDbOperationalApp({persistence:db(),sessionSecret:'a'.repeat(20),testIdentity:{}}),/SECRET/);
});
test('M2 scratch is opt-in, session table is TEMPORARY, listener is loopback only',()=>{
  assert.match(SESSION_TEMP_DDL,/^CREATE TEMPORARY TABLE app_http_sessions/);
  assert.doesNotMatch(SESSION_TEMP_DDL,/DROP TABLE|CREATE TABLE(?!.*TEMPORARY)/);
  assert.throws(()=>readArgs(['--serve'],{}),/M2_USAGE/);
  const script=fs.readFileSync(path.join(ROOT,'scripts/mariadb-m2-operational-web.js'),'utf8');
  assert.match(script,/listen\(0,'127\.0\.0\.1'/);
  assert.match(script,/DROP TEMPORARY TABLE/);
  assert.doesNotMatch(script,/require\(['"]\.\.\/src\/db['"]\)|ACERTTAPAY_DB_ENGINE\s*=/);
  assert.deepEqual(safeError({m2Stage:'http_real_views',message:'password:secret'}),{stage:'http_real_views',code:'M2_OPERATIONAL_FAILED'});
});
test('M2 EJS pages expose only in-scope forms and CSRF, no fake sharing action',()=>{
  const source=fs.readFileSync(path.join(ROOT,'views/cards.ejs'),'utf8');
  assert.match(source,/mariadb-operational-header/);
  assert.match(source,/mariadb-operational-footer/);
  for(const suffix of ['action="/cards"','/update','/toggle','/delete'])assert.ok(source.includes(suffix));
  assert.ok((source.match(/name="_csrf"/g)||[]).length>=5);
  const home=fs.readFileSync(path.join(ROOT,'views/mariadb-operational-home.ejs'),'utf8');
  for(const action of ['/finance/receipt','/finance/variable','/finance/fixed/create','/purchases'])
    assert.ok(home.includes(action));
  assert.doesNotMatch(home,/action="\/(?:sharing|pluggy|import)/);
});
test('M2 preserved the primary SQLite engine and normal server entrypoints',()=>{
  const normal=fs.readFileSync(path.join(ROOT,'server.js'),'utf8');
  assert.doesNotMatch(normal,/mariadbOperational|mariadb-m2-operational-web/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(ROOT,'package.json'),'utf8')).main,'server.js');
});
test('M2 scratch preview opts out of 20s socket inactivity only in --serve-temp',()=>{
  const source=fs.readFileSync(path.join(ROOT,'scripts/mariadb-m2-operational-web.js'),'utf8');
  assert.match(source,/createScratchPool\(config,\{driver,interactivePreview:mode==='--serve-temp'\}\)/);
  assert.doesNotMatch(source,/createScratchPool\(config,\{driver,interactivePreview:true\}\)/);
});

test('M2 interactive run applies idle-safe pool option and cleans session-only objects on exit', async()=>{
  const vm=require('node:vm');
  const source=fs.readFileSync(path.join(ROOT,'scripts/mariadb-m2-operational-web.js'),'utf8');
  const trace=[];
  let opened=0;
  const leases=[1,2].map(id=>({id,query:async sql=>{trace.push('sql:'+String(sql).slice(0,25));return [];},
    release:async()=>trace.push('release:'+id)}));
  const driver={createPool:()=>{throw Error('DRIVER_MUST_BE_INJECTED_BY_SCRATCH_FACTORY');}};
  const moduleStub={exports:{}};
  const fakeServer={address:()=>({address:'127.0.0.1',port:38412}),
    once:()=>{},close:callback=>callback(null)};
  const fakeApp={listen:(_port,_host,onListening)=>{queueMicrotask(onListening);return fakeServer;}};
  let passedOptions;
  const modules={
    '../src/persistence/mariadb/scratchPool':{
      createScratchPool:(_config,opts)=>{passedOptions=opts;return {
        getConnection:async()=>leases[opened++],end:async()=>trace.push('end')};},
      assertScratchOptions:()=>{},SCRATCH:'acerttapay_e04c_scratch'},
    '../src/persistence/mariadb/adapter':{createMariaDbPersistence:()=>({queryOne:async()=>null,
      execute:async(sql,args)=>{assert.match(sql,/UPDATE pluggy_bank_accounts SET enabled=1/);
        assert.deepEqual(Array.from(args),[41,'item-demo-41','account-bank-41']);
        trace.push('enableBankSynthetic');return {changes:1};}})},
    '../src/app/mariadbOperationalApp':{createMariaDbOperationalApp:()=>({app:fakeApp,
      sessions:{assertSchema:async()=>{trace.push('sessionSchema');}}})},
    './mariadb-m1-integrated-http':{
      readArgs:()=>{},seedSynthetic:async()=>{},createTemporaryShadows:async()=>{},
      dropTemporaryShadows:async()=>trace.push('dropShadows'),
      LOCK:'m2_stub',TABLES:Array(34).fill('stub')},
    './mariadb-e05b-live-smoke':{verifySchema:async()=>{},singleLeasePool:()=>{}},
    './mariadb-e08c-full-schema-live-rehearsal':{
      checkScratchEmpty:async()=>{},single:async(_lease,sql)=>
        /GET_LOCK/.test(sql)?{acquired:1} : {released:1}},
    './mariadb-e05c-live-isolation':{sessionIdentifier:async lease=>lease.id},
    './mariadb-m2c-pluggy-shadows':{ADDITIONAL_TABLES:Array(4).fill('stub'),createPluggyShadows:async()=>trace.push('createPluggy'),dropPluggyShadows:async()=>trace.push('dropPluggy'),seedPluggy:async()=>trace.push('seedPluggy')},
    './mariadb-m2d-webhook-shadow':{createWebhookShadow:async()=>trace.push('createWebhook'),dropWebhookShadow:async()=>trace.push('dropWebhook')},
    './mariadb-m2d-fixture':{runM2DFixture:async()=>({snapshot:true,webhookInbox:true})},
    './mariadb-m2e-worker-fixture':{runM2EFixture:async()=>({webhookConsumer:true})},
    './mariadb-m2f-fixture':{runM2FFixture:async()=>({realClientBridge:true})},
    './mariadb-m2f-shadows':{EXTRA:['extra1','extra2'],createM2FShadows:async()=>trace.push('createM2F'),dropM2FShadows:async()=>trace.push('dropM2F')},
    '../src/services/mariadbPluggyJobLease.service':{createMariaDbPluggyJobLeaseService:()=>({
      claim:async(_u,_i,_options)=>trace.filter(x=>x==='claim').length===0?
        (trace.push('claim'),{claimed:true,runId:'1'}):{claimed:false,reason:'already_running'},
      abandon:async uid=>uid===41})}
  };
  const fakeRequire=id=>{
    if(id==='node:assert/strict')return assert;
    if(id==='node:crypto')return require('node:crypto');
    if(!Object.hasOwn(modules,id))throw Error('UNEXPECTED_DEPENDENCY:'+id);
    return modules[id];
  };
  fakeRequire.main=null;
  vm.runInNewContext(source,{require:fakeRequire,module:moduleStub,
    console,process:{argv:[],env:{},exitCode:0},URLSearchParams,AbortSignal,Buffer,
    queueMicrotask}, {filename:'mariadb-m2-operational-web.js'});
  const output=[];
  await moduleStub.exports.run({mode:'--serve-temp',config:{database:'acerttapay_e04c_scratch'}},
    {driver,output:s=>output.push(s),waitForStop:async()=>trace.push('manualIdle')});
  assert.equal(passedOptions.interactivePreview,true);
  assert.equal(passedOptions.driver,driver);
  assert.equal(opened,2);
  assert.ok(trace.includes('manualIdle'));
  assert.ok(trace.includes('enableBankSynthetic'));
  assert.ok(trace.includes('dropShadows'));
  assert.ok(trace.includes('createPluggy'));
  assert.ok(trace.includes('dropPluggy'));
  assert.ok(trace.includes('createWebhook'));
  assert.ok(trace.includes('dropWebhook'));
  assert.ok(trace.includes('createM2F'));
  assert.ok(trace.includes('dropM2F'));
  assert.ok(trace.indexOf('dropM2F')<trace.indexOf('dropWebhook'));
  assert.ok(trace.includes('end'));
  assert.ok(output.some(s=>s.startsWith('M2_TEMP_ONLY_CLEANUP_COMPLETE')));
  assert.ok(output.some(s=>s.startsWith('M2_WEB_LOOPBACK_READY')));
  assert.ok(output.every(s=>!s.includes('M2_FAIL')));
});

test('M2 CLI binds the signal handler at the real entrypoint for all modes',()=>{
  const source=fs.readFileSync(path.join(ROOT,'scripts/mariadb-m2-operational-web.js'),'utf8');
  assert.match(source,/async function waitForSignal\(\)/);
  assert.match(source,/run\(readArgs\(\),\{driver:require\('mariadb'\),waitForStop:waitForSignal\}\)\.catch\(/);
  assert.doesNotMatch(source,/driver:require\('mariadb'\),waitForStop\}\)/);
});
test('M2 CLI invokes --check from its actual main entrypoint without an unbound identifier', async()=>{
  const vm=require('node:vm');
  const crypto=require('node:crypto');
  const source=fs.readFileSync(path.join(ROOT,'scripts/mariadb-m2-operational-web.js'),'utf8');
  const fakeModule={exports:{}};
  const output=[];
  let released=0,ended=0;
  const modules={
    '../src/persistence/mariadb/scratchPool':{
      createScratchPool:()=>({getConnection:async()=>({release:async()=>{released++;}}),end:async()=>{ended++;}}),
      assertScratchOptions:()=>{},SCRATCH:'acerttapay_e04c_scratch'
    },
    '../src/persistence/mariadb/adapter':{createMariaDbPersistence:()=>null},
    '../src/app/mariadbOperationalApp':{createMariaDbOperationalApp:()=>null},
    './mariadb-m1-integrated-http':{
      readArgs:()=>({config:{database:'acerttapay_e04c_scratch'},mode:'--check'}),
      seedSynthetic:()=>{},createTemporaryShadows:()=>{},dropTemporaryShadows:()=>{},
      LOCK:'m2_stub',TABLES:Array(34).fill('stub')
    },
    './mariadb-e05b-live-smoke':{verifySchema:async()=>{},singleLeasePool:()=>{}},
    './mariadb-e08c-full-schema-live-rehearsal':{checkScratchEmpty:async()=>{},single:()=>{}},
    './mariadb-e05c-live-isolation':{sessionIdentifier:async()=>1},
    './mariadb-m2c-pluggy-shadows':{ADDITIONAL_TABLES:Array(4).fill('stub'),createPluggyShadows:()=>{},dropPluggyShadows:()=>{},seedPluggy:()=>{}},
    './mariadb-m2d-webhook-shadow':{createWebhookShadow:()=>{},dropWebhookShadow:()=>{}},
    './mariadb-m2d-fixture':{runM2DFixture:()=>({})},
    './mariadb-m2e-worker-fixture':{runM2EFixture:()=>({})},
    './mariadb-m2f-fixture':{runM2FFixture:()=>({})},
    './mariadb-m2f-shadows':{EXTRA:['extra1','extra2'],createM2FShadows:()=>{},dropM2FShadows:()=>{}},
    '../src/services/mariadbPluggyJobLease.service':{createMariaDbPluggyJobLeaseService:()=>({})},
    'mariadb':{createPool:()=>({})}
  };
  function fakeRequire(id){
    if(id==='node:assert/strict')return assert;
    if(id==='node:crypto')return crypto;
    if(!Object.hasOwn(modules,id))throw Error('UNEXPECTED_STUB_MODULE:'+id);
    return modules[id];
  }
  fakeRequire.main=fakeModule;
  vm.runInNewContext(source,{
    require:fakeRequire,module:fakeModule,
    process:{argv:['node','mariadb-m2-operational-web.js','--check'],env:{},exitCode:0},
    console:{log:(...args)=>output.push(args.join(' ')),error:(...args)=>output.push(args.join(' '))},
    URLSearchParams,AbortSignal
  },{filename:'mariadb-m2-operational-web.js'});
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(output.some(line=>String(line).startsWith('M2_READONLY_PASS ')),output.join('\n'));
  assert.ok(output.some(line=>String(line).includes('\"temporaryTablesPlanned\":42')));
  assert.equal(released,1);
  assert.equal(ended,1);
  assert.ok(output.every(line=>!String(line).includes('ReferenceError')));
});

test('M2 interactive error diagnosis permits only classes, driver codes and approved source locations',()=>{
  const error=new TypeError('secret=PRIVATE token=PRIVATE SQL SELECT owner_email');
  error.code='ER_BAD_FIELD_ERROR';
  error.errno=1054;
  error.stack='TypeError: secret=PRIVATE\n    at /private/path/src/app/mariadbOperationalApp.js:122:8\n    at TOKEN_PRIVATE';
  const seen=safeWebFailure(error);
  assert.deepEqual(seen,{stage:'web_request',kind:'TypeError',driverCode:'ER_BAD_FIELD_ERROR',
    driverErrno:1054,module:'operational_app',line:122});
  assert.doesNotMatch(JSON.stringify(seen),/PRIVATE|SELECT|owner_email|private\/path/);
  assert.equal(safeWebFailure(Object.assign(new Error('MARIADB_SESSION_EXPIRY_INVALID'),{
    stack:'Error: MARIADB_SESSION_EXPIRY_INVALID'})).appCode,'MARIADB_SESSION_EXPIRY_INVALID');
  assert.deepEqual(safeWebFailure(new Error('token=superSecretAndSQL')),{stage:'web_request',kind:'Error'});
});
test('M2 interactive request error is reported only in temporary preview',()=>{
  const source=fs.readFileSync(path.join(ROOT,'scripts/mariadb-m2-operational-web.js'),'utf8');
  assert.match(source,/mode==='--serve-temp' && webErrorCount\+\+<5/);
  assert.match(source,/output\('M2_WEB_ERROR '\+JSON.stringify\(safeWebFailure\(e\)\)\)/);
  assert.doesNotMatch(source,/output\('M2_WEB_ERROR '\+.*e\.message/);
});
