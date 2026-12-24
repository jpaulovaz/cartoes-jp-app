'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ROOT=path.resolve(__dirname,'../..');
const {createMariaDbOperationalPluggyRepository,pluggyItemId}=require('../../src/repositories/mariadbOperationalPluggy.repository');
const {createMariaDbOperationalPluggyController}=require('../../src/controllers/mariadbOperationalPluggy.controller');
const {createMariaDbOperationalRouter}=require('../../src/routes/mariadbOperational.routes');
const {TABLES,SHARED_TABLES,ADDITIONAL_TABLES,createPluggyShadows,dropPluggyShadows,seedPluggy}=require('../../scripts/mariadb-m2c-pluggy-shadows');
const {TABLES: M1_TABLES,createTemporaryShadows,dropTemporaryShadows}=require('../../scripts/mariadb-m1-integrated-http');
const {SESSION_TEMP_DDL}=require('../../scripts/mariadb-m2-operational-web');
function fakeDb(log,overrides={}) {
  return {engine:'mariadb',capabilities:{asyncTransactions:true},
    queryOne:async(sql,args)=>{log.push({type:'one',sql,args});return overrides.one??null;},
    queryAll:async(sql,args)=>{log.push({type:'all',sql,args});return overrides.all??[];},
    execute:async()=>{throw Error('M2C_READ_ONLY');},withTransaction:async()=>{throw Error('M2C_READ_ONLY');}};
}
const methods=['items','item','accounts','transactions','bills','bankAccounts','bankTransactions','runs','dueCandidates'];
test('M2C repository is MariaDB-only, read-only and user-scoped for every Pluggy domain',async()=>{
  const calls=[];const repo=createMariaDbOperationalPluggyRepository({persistence:fakeDb(calls)});
  await repo.items(41);
  await repo.item(41,'item-demo-41');
  for(const name of ['accounts','transactions','bills','bankAccounts','bankTransactions','runs'])
    await repo[name](41,'item-demo-41');
  await repo.dueCandidates(41,'2026-12-24T12:00:00.000Z');
  assert.equal(calls.length,9);
  for(const [i,c] of calls.entries()) {
    assert.match(c.sql,/^SELECT /);
    assert.match(c.sql,/\buser_id\s*=\s*\?|\bi\.user_id\s*=\s*\?/);
    assert.equal(c.args[0],41);
    assert.ok(!/SELECT\s+\*/.test(c.sql));
    if(i!==1)assert.ok(/\bLIMIT\s+\d+/.test(c.sql));
    if(i!==0&&i!==8)assert.equal(c.args[1],'item-demo-41');
    assert.doesNotMatch(c.sql,/encrypted_secret|client_secret|payload_json|signature_verified|header_secret/i);
  }
  assert.ok(calls.find(c=>c.sql.includes('pluggy_credentials')).sql.includes('c.enabled=1'));
  assert.equal(Object.isFrozen(repo),true);
});
test('M2C invalid or cross-user IDs block before any SQL writes or enumeration',async()=>{
  const log=[];const repo=createMariaDbOperationalPluggyRepository({persistence:fakeDb(log)});
  for(const bad of ['', 'a/b', "abc' OR '1'='1",'a%2Fb','a '.repeat(90),'@hidden'])
    await assert.rejects(repo.item(41,bad),/ITEM_ID_INVALID/);
  await assert.rejects(repo.items('9007199254740993'),/AUTH_ID_INVALID/);
  await assert.rejects(repo.dueCandidates(41,'2027-01-01 OR 1=1'),/TIME_INVALID/);
  assert.equal(log.length,0);
  assert.equal(pluggyItemId('5e74b16f-11a6-4a2a-a998-38ab9020cf00'),'5e74b16f-11a6-4a2a-a998-38ab9020cf00');
});
test('M2C bank and card values are queried as text to preserve cents, and no category is written',async()=>{
  const log=[];const repo=createMariaDbOperationalPluggyRepository({persistence:fakeDb(log)});
  for(const key of ['accounts','transactions','bills','bankAccounts','bankTransactions'])await repo[key](41,'item-demo-41');
  assert.equal(log.length,5);
  assert.ok(log.every(c=>/CAST\([^)]+_cents AS CHAR\)/.test(c.sql)));
  assert.ok(log.every(c=>/WHERE user_id=\? AND item_id=\?/.test(c.sql)));
  assert.ok(log.every(c=>!/(?:UPDATE|INSERT|DELETE|REPLACE)\s/i.test(c.sql)));
});
test('M2C controller rejects foreign items and invalid IDs without disclosing data',async()=>{
  const log=[];
  const repos={items:async uid=>{log.push(['items',uid]);return [{item_id:'item-demo-41'}];},
    item:async(uid,id)=>{log.push(['item',uid,id]);return null;},
    dueCandidates:async()=>[],accounts:async()=>[],transactions:async()=>[],bills:async()=>[],
    bankAccounts:async()=>[],bankTransactions:async()=>[],runs:async()=>[],webhookEvents:async()=>[]};
  const controller=createMariaDbOperationalPluggyController({repository:repos});
  function res(){return {code:null,view:null,vars:null,sendStatus(code){this.code=code;return this;},
    status(code){this.code=code;return this;},render(view,vars){this.view=view;this.vars=vars;return this;}};}
  const foreign=res();await controller.detail({user:{id:42},params:{id:'item-demo-41'}},foreign);
  assert.equal(foreign.code,404);assert.equal(log.length,1);
  const invalid=res();await controller.detail({user:{id:41},params:{id:'invalid/hidden'}},invalid);
  assert.equal(invalid.code,400);assert.equal(log.length,1);
  const landing=res();await controller.page({user:{id:41}},landing);
  assert.equal(landing.view,'mariadb-operational-pluggy');
  assert.deepEqual(log.slice(1),[['items',41]]);
});
test('M2C Pluggy routes remain GET-only and authenticated; normal SQLite app never imports them',()=>{
  let router;const make={Router:()=>router={routes:[],get(...v){this.routes.push(['GET',...v]);},
    post(...v){this.routes.push(['POST',...v]);}}};
  const fake=()=>{};createMariaDbOperationalRouter({express:make,controller:{},
    pluggyController:{page:fake,detail:fake},ensureAuth:fake,checkCsrf:fake});
  const paths=router.routes.filter(r=>r[1].startsWith('/pluggy'));
  assert.deepEqual(paths.map(r=>[r[0],r[1]]),[['GET','/pluggy'],['GET','/pluggy/items/:id']]);
  assert.ok(paths.every(r=>r[2]===fake));
  const normal=fs.readFileSync(path.join(ROOT,'server.runtime.js'),'utf8');
  assert.doesNotMatch(normal,/mariadbOperationalPluggy|mariadb-m2c-pluggy/);
});
test('M2C Pluggy tables reuse four M1 shadows, creating only four additional temporary tables',async()=>{
  const queries=[];const lease={query:async sql=>{queries.push(sql);}};
  const created=[],templates=[];
  await createPluggyShadows(lease,{created,templates,baseCreated:[...M1_TABLES]});
  assert.equal(TABLES.length,8);
  assert.deepEqual(SHARED_TABLES,['pluggy_items','pluggy_accounts','pluggy_bills','pluggy_bank_accounts']);
  assert.deepEqual(ADDITIONAL_TABLES,['pluggy_transactions','pluggy_bank_transactions','pluggy_sync_runs','pluggy_credentials']);
  assert.deepEqual(created,ADDITIONAL_TABLES);assert.equal(templates.length,0);
  assert.ok(queries.every(sql=>/^(CREATE|DROP) TEMPORARY TABLE/.test(sql)));
  assert.equal(queries.length,12);
  assert.ok(queries.every(sql=>!SHARED_TABLES.some(name=>sql.includes('`'+name+'`'))));
  await dropPluggyShadows(lease,created,templates);
  assert.equal(queries.length,16);
  assert.ok(queries.slice(-4).every(sql=>sql.startsWith('DROP TEMPORARY TABLE IF EXISTS')));
  const bad=[],templatesBad=[];const broken={query:async sql=>{
    if(sql.startsWith('CREATE TEMPORARY TABLE `pluggy_bank_transactions` LIKE'))throw Error('injected failure');
  }};
  await assert.rejects(createPluggyShadows(broken,{created:bad,templates:templatesBad,baseCreated:[...M1_TABLES]}),/injected failure/);
  assert.deepEqual(bad,['pluggy_transactions']);
  assert.deepEqual(templatesBad,['pluggy_bank_transactions']);
  const clean=[];await dropPluggyShadows({query:async sql=>{clean.push(sql);}},bad,templatesBad);
  assert.equal(clean.length,2);
  assert.ok(clean.every(sql=>!SHARED_TABLES.some(name=>sql.includes('`'+name+'`'))));
});
test('M2C real M1 + Pluggy temporary DDL never creates an already existing name',async()=>{
  const alive=new Set(), created=[],templates=[],pluggyCreated=[],pluggyTemplates=[];
  const lease={query:async sql=>{
    const create=/^CREATE TEMPORARY TABLE `?([a-z][a-z0-9_]*)`?(?:\s|$)/.exec(sql);
    const drop=/^DROP TEMPORARY TABLE(?: IF EXISTS)? `?([a-z][a-z0-9_]*)`?(?:\s|$)/.exec(sql);
    if(create){
      if(alive.has(create[1])){const error=Error('TABLE_EXISTS');error.code='ER_TABLE_EXISTS_ERROR';throw error;}
      alive.add(create[1]);
    } else if(drop){
      alive.delete(drop[1]);
    } else throw Error('UNEXPECTED_SQL_IN_TEMP_TEST');
  }};
  await createTemporaryShadows(lease,{created,templates});
  assert.equal(alive.size,34);
  await createPluggyShadows(lease,{created:pluggyCreated,templates:pluggyTemplates,baseCreated:created});
  assert.equal(alive.size,38);
  assert.equal(new Set([...created,...pluggyCreated]).size,38);
  await lease.query(SESSION_TEMP_DDL);
  assert.equal(alive.size,39);
  await lease.query('DROP TEMPORARY TABLE IF EXISTS app_http_sessions');
  await dropPluggyShadows(lease,pluggyCreated,pluggyTemplates);
  await dropTemporaryShadows(lease,created,templates);
  assert.equal(alive.size,0);
});
test('M2C refuses missing or incomplete M1 shadows before any CREATE and protects shared tables on cleanup',async()=>{
  const queries=[];const lease={query:async sql=>{queries.push(sql);}};
  await assert.rejects(createPluggyShadows(lease,{created:[],templates:[],baseCreated:[]}),/M2C_SHARED_SHADOWS_NOT_READY/);
  await assert.rejects(createPluggyShadows(lease,{created:[],templates:[],baseCreated:M1_TABLES.slice(1)}),/M2C_SHARED_SHADOWS_NOT_READY/);
  await assert.rejects(createPluggyShadows(lease,{created:['pluggy_transactions'],templates:[],baseCreated:[...M1_TABLES]}),/M2C_SHARED_SHADOWS_NOT_READY/);
  assert.equal(queries.length,0);
  await assert.rejects(dropPluggyShadows(lease,['pluggy_items'],[]),/M2C_PLUGGY_ADDITIONAL_TABLE_INVALID/);
  assert.equal(queries.length,0);
});
test('M2C fixture uses only invented identities, no real Pluggy API, and scoped temporary tables',async()=>{
  const calls=[];await seedPluggy({execute:async(sql,params)=>{calls.push({sql,params});}});
  assert.equal(calls.length,9);
  assert.ok(calls.every(c=>/^INSERT INTO pluggy_/.test(c.sql)));
  assert.ok(calls.every(c=>!/pluggy_webhook_events/.test(c.sql)));
  assert.match(JSON.stringify(calls),/example|ficticio|ficticia|inventad/);
  assert.doesNotMatch(JSON.stringify(calls),/apiKey|accessToken|clientSecret|api\.pluggy/);
  assert.ok(calls.some(c=>c.sql.includes('pluggy_items')&&c.sql.includes('42')));
});
test('M2C runner includes read-only HTTP isolation, true template cleanup and no external API calls',()=>{
  const runner=fs.readFileSync(path.join(ROOT,'scripts/mariadb-m2-operational-web.js'),'utf8');
  assert.match(runner,/M2D_OPERATIONAL_SNAPSHOT_INBOX_PASS/);
  assert.match(runner,/M2C_FOREIGN_PLUGGY_DETAIL_DENIED/);
  assert.match(runner,/dropPluggyShadows/);
  assert.match(runner,/dropWebhookShadow/);
  assert.match(runner,/baseCreated:created/);
  assert.match(runner,/temporaryTablesPlanned:TABLES.length\+PLUGGY_ADDITIONAL_TABLES.length\+M2F_EXTRA.length\+2/);
  assert.doesNotMatch(runner,/(?:createPluggyClient|syncAndReconcile|api\.pluggy)/);
});
const {createMariaDbPluggyJobLeaseService}=require('../../src/services/mariadbPluggyJobLease.service');
test('M2C async claim is atomic, locks the item before checking RUNNING and never calls Pluggy',async()=>{
  const calls=[];
  const tx={queryOne:async(sql,args)=>{calls.push(['select',sql,args]);return sql.includes('FROM pluggy_items')?
    {item_id:'item-demo-41',auto_sync_enabled:1,credential_enabled:1,next_sync_at:'2026-12-23T00:00:00.000Z'}:null;},
    execute:async(sql,args)=>{calls.push(['write',sql,args]);return {changes:1n,lastInsertRowid:9007199254740993n};}};
  const repo=createMariaDbPluggyJobLeaseService({persistence:fakeDb([],{})});
  // Need an injected transaction that owns a MariaDB row lock, not a fake SQLite transaction.
  const store=fakeDb([]);store.withTransaction=async fn=>fn(tx);
  const svc=createMariaDbPluggyJobLeaseService({persistence:store,clock:()=> '2026-12-24T12:00:00.000Z'});
  assert.deepEqual(await svc.claim(41,'item-demo-41',{triggerKind:'scheduled'}),
    {claimed:true,runId:'9007199254740993'});
  assert.match(calls[0][1],/FOR UPDATE/);
  assert.match(calls[1][1],/FOR UPDATE/);
  assert.ok(calls[2][1].startsWith('INSERT INTO pluggy_sync_runs'));
  assert.deepEqual(calls[2][2].slice(0,2),[41,'item-demo-41']);
  assert.ok(calls.every(c=>!c[1].includes('SELECT *')));
  assert.ok(repo);
});
test('M2C scheduler refuses disabled credentials, not due, wrong owner and unknown trigger',async()=>{
  const calls=[];
  const store=fakeDb([]);
  store.withTransaction=async fn=>fn({queryOne:async(sql)=>{calls.push(sql);return {auto_sync_enabled:0,credential_enabled:0,next_sync_at:null};},
    execute:async()=>{throw Error('NOT_ALLOWED');}});
  const svc=createMariaDbPluggyJobLeaseService({persistence:store,clock:()=> '2026-12-24T12:00:00.000Z'});
  assert.deepEqual(await svc.claim(41,'item-demo-41',{triggerKind:'scheduled'}),
    {claimed:false,reason:'not_due'});
  assert.equal(calls.length,1);
  await assert.rejects(svc.claim(41,'item-demo-41',{triggerKind:'external_unknown'}),/TRIGGER_INVALID/);
  await assert.rejects(svc.claim(0,'item-demo-41',{triggerKind:'manual'}),/AUTH_ID_INVALID/);
});
test('M2C job abort only for own RUNNING record, with checked affected rows',async()=>{
  const store=fakeDb([]);let rows=0,writes=0;
  store.withTransaction=async fn=>fn({queryOne:async()=>{rows++;return {id:1n,status:'RUNNING'};},
    execute:async(sql,args)=>{writes++;assert.match(sql,/status='ABANDONED'/);assert.deepEqual(args.slice(1),[1n,41,'item-demo-41']);return {changes:1n};}});
  const svc=createMariaDbPluggyJobLeaseService({persistence:store,clock:()=> '2026-12-24T12:00:00.000Z'});
  assert.equal(await svc.abandon(41,'item-demo-41',1),true);
  assert.equal(rows,1);assert.equal(writes,1);
});
test('M2C two concurrent job claims accept only one owner after an atomic item lock',async()=>{
  let busy=false,sequence=0,unlock=Promise.resolve();
  const store=fakeDb([]);
  store.withTransaction=async work=>{
    const before=unlock;let release;
    unlock=new Promise(resolve=>{release=resolve;});
    await before;
    try{return await work({
      queryOne:async sql=>sql.includes('FROM pluggy_items')?
        {auto_sync_enabled:1,credential_enabled:1,next_sync_at:'2026-12-23T00:00:00.000Z'}:
        busy?{id:11n}:null,
      execute:async()=>{busy=true;return {changes:1n,lastInsertRowid:BigInt(++sequence)};}
    });}finally{release();}
  };
  const a=createMariaDbPluggyJobLeaseService({persistence:store,clock:()=> '2026-12-24T12:00:00.000Z'});
  const b=createMariaDbPluggyJobLeaseService({persistence:store,clock:()=> '2026-12-24T12:00:00.000Z'});
  const answers=await Promise.all([a.claim(41,'item-demo-41'),b.claim(41,'item-demo-41')]);
  assert.equal(answers.filter(x=>x.claimed).length,1);
  assert.equal(answers.filter(x=>x.reason==='already_running').length,1);
  assert.equal(sequence,1);
});
test('M2C claim rejects unconfirmed insert and never returns a false success',async()=>{
  const store=fakeDb([]);
  store.withTransaction=async fn=>fn({
    queryOne:async sql=>sql.includes('FROM pluggy_items')?
      {auto_sync_enabled:1,credential_enabled:1,next_sync_at:'2026-12-23T00:00:00.000Z'}:null,
    execute:async()=>({changes:0n,lastInsertRowid:1n})
  });
  const svc=createMariaDbPluggyJobLeaseService({persistence:store,clock:()=> '2026-12-24T12:00:00.000Z'});
  await assert.rejects(svc.claim(41,'item-demo-41'),/CLAIM_UNCONFIRMED/);
  await assert.rejects(svc.abandon(41,'item-demo-41','9223372036854775808'),/RUN_ID_INVALID/);
});
