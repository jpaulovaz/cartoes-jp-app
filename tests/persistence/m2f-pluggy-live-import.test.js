'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const {encryptSecret}=require('../../src/pluggy/crypto');
const {createMariaDbPluggyTrustedClientFactory}=require('../../src/services/mariadbPluggyTrustedClient.service');
const {createMariaDbPluggyScheduledSyncService}=require('../../src/services/mariadbPluggyScheduledSync.service');
const {createMariaDbPluggyFinancialImportService,ready,exact}=require('../../src/services/mariadbPluggyFinancialImport.service');
const {EXTRA,createM2FShadows,dropM2FShadows}=require('../../scripts/mariadb-m2f-shadows');
const {createTemporaryShadows,dropTemporaryShadows,TABLES:M1}=require('../../scripts/mariadb-m1-integrated-http');
const {createPluggyShadows,dropPluggyShadows,ADDITIONAL_TABLES:M2C}=require('../../scripts/mariadb-m2c-pluggy-shadows');
const {createWebhookShadow,dropWebhookShadow,TABLE:WEBHOOK}=require('../../scripts/mariadb-m2d-webhook-shadow');
const {parseSnapshot}=require('../../src/services/mariadbPluggySnapshot.service');
const {createMariaDbPluggyRemoteCollector}=require('../../src/services/mariadbPluggyRemoteCollector.service');
const root=path.resolve(__dirname,'../..');
const TODAY='2026-12-24T12:00:00.000Z';
const clock=()=>new Date(TODAY);
const db=(override={})=>({engine:'mariadb',capabilities:{asyncTransactions:true},
  queryOne:async()=>null,queryAll:async()=>[],execute:async()=>({changes:1n}),
  withTransaction:async fn=>fn({queryOne:async()=>null,queryAll:async()=>[],execute:async()=>({changes:1n})}),
  ...override});
const makeRow=(extras={})=>({user_id:41,item_id:'item-demo-41',account_id:'account-card-41',
  transaction_id:'import-demo-41',description:'Compra valida',transaction_date:'2026-12-18',
  amount_cents:1234n,type:'DEBIT',status:'POSTED',operation_type:'PURCHASE',
  installment_number:null,total_installments:null,card_last4:'4512',
  category_name:'Mercado',card_id:401,card_active:1,synthetic_card_id:null,
  shared_card_id:null,ending_classification:'card',ending_person_id:51,self_person_id:51,
  link_state:null,close_day:10,due_day:20,forecast_month:'2027-01',bill_id:null,
  possible_duplicate:0,...extras});
test('M2-F trusted client: no network on import/construction; uses only enabled user credential',async()=>{
  const env={PLUGGY_ENCRYPTION_KEY:crypto.randomBytes(32).toString('base64')};
  const ciphertext=encryptSecret('fixture-password',41,env),queries=[],auth=[];
  const store=db({queryOne:async(sql,args)=>{queries.push(args);
    return args[0]===41?{client_id:'fixture-client',encrypted_secret:ciphertext,enabled:1}:null;}});
  const provider=createMariaDbPluggyTrustedClientFactory({persistence:store,env,
    clientFactory:(id,secret)=>{auth.push([id,secret]);return {auth:async()=>true,
      item:()=>{},allAccounts:()=>{},bills:()=>{},transactions:()=>{}};}});
  assert.equal(auth.length,0);assert.equal(queries.length,0);
  const client=await provider.getClient({userId:41});assert.equal(typeof client.item,'function');
  assert.deepEqual(queries,[[41]]);assert.deepEqual(auth,[['fixture-client','fixture-password']]);
  await assert.rejects(provider.getClient({userId:42}),/CREDENTIALS_NOT_AVAILABLE/);
  assert.deepEqual(queries,[[41],[42]]);
});
test('M2-F credentials fail closed for wrong key, disabled and unknown engines',async()=>{
  assert.throws(()=>createMariaDbPluggyTrustedClientFactory({persistence:db({engine:'sqlite'})}),/MARIADB/);
  const key=crypto.randomBytes(32).toString('base64');
  const stored=encryptSecret('example',41,{PLUGGY_ENCRYPTION_KEY:key});
  const make=options=>createMariaDbPluggyTrustedClientFactory({persistence:db({queryOne:async()=>options})});
  await assert.rejects(make({client_id:'x',encrypted_secret:stored,enabled:0}).getClient({userId:41}),/NOT_AVAILABLE/);
  await assert.rejects(make({client_id:'x',encrypted_secret:stored,enabled:1}).getClient({userId:41}),/AUTH_UNAVAILABLE/);
  await assert.rejects(make({client_id:'x',encrypted_secret:'text-secret',enabled:1}).getClient({userId:41}),/NOT_AVAILABLE/);
});
test('M2-F scheduler selects only due/policy-active rows, is bounded and has no timer',async()=>{
  const sql=[],visited=[];
  const service=createMariaDbPluggyScheduledSyncService({persistence:db({queryOne:async()=>({item_id:'item-demo-41'}),queryAll:async(q,a)=>{
    sql.push([q,a]);return [{user_id:41,item_id:'item-demo-41'},{user_id:42,item_id:'item-demo-42'}];}}),
  collector:{collect:async()=>({complete:true})},
  jobService:{claim:async(u)=>({claimed:false,reason:u===41?'not_due':'already_running'}),abandon:async()=>{}},
  snapshotService:{commit:async()=>{throw Error('NOT_CALLED');}},clock});
  const result=await service.sweepOnce({limit:2});
  assert.equal(result.selected,2);assert.equal(result.processed,0);
  assert.deepEqual(result.results.map(x=>x.reason),['not_due','already_running']);
  assert.match(sql[0][0],/JOIN pluggy_import_policies/);
  assert.match(sql[0][0],/next_sync_at<=\?/);
  assert.match(sql[0][0],/ORDER BY.*LIMIT \?/s);
  assert.deepEqual(sql[0][1],[TODAY,2]);
  assert.deepEqual(visited,[]);
  await assert.rejects(service.sweepOnce({limit:20}),/LIMIT_INVALID/);
});
test('M2-F scheduled claim/collector/commit and nextAt are scoped and ordered',async()=>{
  const events=[];
  const tx={queryOne:async()=>({auto_sync_enabled:1,next_sync_at:'2026-12-23T00:00:00.000Z'}),
    execute:async(sql,args)=>{events.push(['update',args]);return {changes:1n};}};
  const service=createMariaDbPluggyScheduledSyncService({persistence:db({queryOne:async()=>({item_id:'item-demo-41'}),withTransaction:fn=>fn(tx)}),
    collector:{collect:async opts=>{events.push(['collect',opts]);return {complete:true};}},
    jobService:{claim:async(...args)=>{events.push(['claim',args]);return {claimed:true,runId:'123'};},
      abandon:async()=>events.push(['abandon'])},
    snapshotService:{commit:async(...args)=>{events.push(['commit',args]);return {applied:true,counts:{accounts:1}};}},clock});
  const result=await service.processOne(41,'item-demo-41');
  assert.deepEqual(result,{processed:true,runId:'123',accounts:1});
  assert.deepEqual(events.map(x=>x[0]),['claim','collect','commit','update']);
  assert.equal(events[0][1][2].triggerKind,'scheduled');
  assert.equal(events[3][1][0],'2026-12-24T12:30:00.000Z');
  assert.equal(events[3][1][2],41);
});
test('M2-F scheduler never retries after ambiguous snapshot commit or postcommit SQL failure',async()=>{
  for(const failure of ['commit','schedule']){
    let abandon=0,collect=0;
    const service=createMariaDbPluggyScheduledSyncService({persistence:db({queryOne:async()=>({item_id:'item-demo-41'}),withTransaction:async()=>{
        if(failure==='schedule')throw Error('POSTCOMMIT_SCHEDULE_FAILED');}}),
      collector:{collect:async()=>{collect++;return {};}},
      jobService:{claim:async()=>({claimed:true,runId:'9'}),abandon:async()=>{abandon++;}},
      snapshotService:{commit:async()=>failure==='commit'?Promise.reject(Error('UNKNOWN_COMMIT')):{applied:true,counts:{}}},clock});
    await assert.rejects(service.processOne(41,'item-demo-41'),/POST_COMMIT_RECONCILIATION_REQUIRED/);
    assert.equal(collect,1);assert.equal(abandon,0);
  }
});
test('M2-F scheduler abandons only failed collection before the transaction',async()=>{
  let abandon=0;
  const service=createMariaDbPluggyScheduledSyncService({persistence:db({queryOne:async()=>({item_id:'item-demo-41'})}),
    collector:{collect:async()=>{throw Error('TOP_SECRET');}},
    jobService:{claim:async()=>({claimed:true,runId:'8'}),abandon:async()=>{abandon++;}},
    snapshotService:{commit:async()=>{}},clock});
  await assert.rejects(service.processOne(41,'item-demo-41'),/M2F_SCHEDULED_ITEM_FAILED/);
  assert.equal(abandon,1);
});
test('M2-F import eligibility accepts only explicitly owner-classified, posted single positive debit',()=>{
  const row=makeRow();const success=ready(row);
  assert.equal(success.eligible,true);
  assert.deepEqual(success.due,{year:2027,month:1});
  assert.equal(success.amount,1234n);
  assert.equal(success.category.name,'Mercado');
  assert.match(success.digest,/^[a-f0-9]{64}$/);
  const cases=[
    [{link_state:'user_deleted'},'EXISTING_LINK_REVIEW_REQUIRED'],
    [{card_active:0},'CARD_REVIEW_REQUIRED'],
    [{shared_card_id:11},'CARD_REVIEW_REQUIRED'],
    [{synthetic_card_id:11},'CARD_REVIEW_REQUIRED'],
    [{ending_person_id:99},'CARD_ENDING_REVIEW_REQUIRED'],
    [{ending_classification:'ignored'},'CARD_ENDING_REVIEW_REQUIRED'],
    [{type:'CREDIT'},'SOURCE_STATUS_REVIEW_REQUIRED'],
    [{status:'PENDING'},'SOURCE_STATUS_REVIEW_REQUIRED'],
    [{operation_type:'PAGAMENTO_FATURA'},'SOURCE_OPERATION_REVIEW_REQUIRED'],
    [{installment_number:1,total_installments:3},'INSTALLMENT_REVIEW_REQUIRED'],
    [{amount_cents:-1234},'SIGN_REVIEW_REQUIRED'],
    [{amount_cents:0},'SIGN_REVIEW_REQUIRED'],
    [{forecast_month:'2026-12'},'BANK_CYCLE_REVIEW_REQUIRED'],
    [{bill_id:'bill-x'},'BANK_CYCLE_REVIEW_REQUIRED'],
    [{possible_duplicate:1},'POSSIBLE_DUPLICATE_REVIEW_REQUIRED'],
    [{due_day:null},'COMPETENCE_REVIEW_REQUIRED']
  ];
  for(const [input,reason] of cases)assert.deepEqual(ready(makeRow(input)),{eligible:false,reason});
  assert.throws(()=>exact('9007199254740993'),/OUT_OF_RANGE/);
});
function importDb({row=makeRow(),paid=false,closed=false,writeFailure=null,policy=true}={}) {
  const calls=[],commits=[];
  const tx={
    queryOne:async(sql,args=[])=>{
      calls.push({kind:'read',sql,args});
      if(/FROM users/.test(sql))return {id:41};
      if(/FROM pluggy_items/.test(sql))return {last_success_at:TODAY};
      if(/FROM pluggy_import_policies/.test(sql))return policy?{
        scope:'all',mode:'review',activated_at:TODAY,approved_at:TODAY,
        approved_snapshot_at:TODAY,approved_digest:'f'.repeat(64)}:null;
      if(/FROM pluggy_transactions/.test(sql))return row;
      if(/FROM closed_months/.test(sql))return closed?{one:1}:null;
      if(/FROM card_statements/.test(sql))return paid?{id:1}:null;
      if(/MAX\(sort_order\)/.test(sql))return {n:1};
      if(/FROM purchase_categories/.test(sql))return null;
      throw Error('M2F_UNEXPECTED_QUERY');
    },
    execute:async(sql,args=[])=>{
      calls.push({kind:'write',sql,args});
      if(writeFailure && sql.includes(writeFailure))throw Error('M2F_SIMULATED_SQL_FAILURE');
      if(/INSERT INTO purchase_categories/.test(sql))return {changes:1n,lastInsertRowid:201n};
      if(/INSERT INTO transactions/.test(sql))return {changes:1n,lastInsertRowid:900n};
      if(/INSERT INTO allocations/.test(sql)||/INSERT INTO pluggy_financial_links/.test(sql))
        return {changes:1n,lastInsertRowid:1n};
      throw Error('M2F_UNEXPECTED_WRITE');
    }
  };
  const persistence=db({queryOne:async()=>{throw Error('ROOT_READ_FORBIDDEN');},
    execute:async()=>{throw Error('ROOT_WRITE_FORBIDDEN');},withTransaction:async fn=>{
      try{const result=await fn(tx);commits.push(result);return result;}
      catch(e){calls.push({kind:'rollback'});throw e;}
    }});
  return {calls,commits,persistence};
}
test('M2-F import queries only known schema columns and detects linked card sharing',async()=>{
  const schema=require('../../src/persistence/mariadb/schema-snapshot.json');
  const tab=n=>schema.tables.find(t=>t.name===n)?.columns.map(c=>c.name);
  assert.ok(tab('local_card_shares').includes('status'));
  assert.ok(!tab('local_card_shares').includes('active'));
  const f=importDb();
  const svc=createMariaDbPluggyFinancialImportService({persistence:f.persistence,clock});
  assert.deepEqual(await svc.inspect(41,'item-demo-41','account-card-41','import-demo-41'),{
    eligible:true,digest:ready(makeRow()).digest,competence:'2027-01'});
  const source=f.calls.find(c=>/FROM pluggy_transactions/.test(c.sql));
  assert.ok(source,'query must read Pluggy transaction');
  assert.match(source.sql,/ls\.status IN \('pending','accepted'\)/);
  assert.doesNotMatch(source.sql,/ls\.active/);
  assert.doesNotMatch(source.sql,/cm\.year=YEAR\(t\.transaction_date\)/);
  assert.match(source.sql,/l\.user_id=t\.user_id/);
  assert.match(source.sql,/fl\.user_id=t\.user_id/);
  assert.deepEqual(source.args,[41,'item-demo-41','account-card-41','import-demo-41']);
  assert.equal(f.calls.some(c=>c.kind==='write'),false,'inspection must not mutate');
});
test('M2-F import is an explicit, pinned, atomic SQL transaction with exact cents and self allocation',async()=>{
  const f=importDb(),svc=createMariaDbPluggyFinancialImportService({persistence:f.persistence,clock});
  const digest=ready(makeRow()).digest;
  await assert.rejects(svc.importOne({userId:41,itemId:'item-demo-41',accountId:'account-card-41',
    transactionId:'import-demo-41',expectedDigest:digest}),/EXPLICIT_CONFIRMATION/);
  assert.equal(f.calls.length,0);
  const result=await svc.importOne({userId:41,itemId:'item-demo-41',accountId:'account-card-41',
    transactionId:'import-demo-41',expectedDigest:digest,confirmation:'IMPORTAR_COMPRA_UNICA'});
  assert.deepEqual(result,{imported:true,localId:'900',competence:'2027-01'});
  assert.equal(f.commits.length,1);
  const written=f.calls.filter(c=>c.kind==='write');
  assert.deepEqual(written.map(c=>c.sql.match(/INSERT INTO (\w+)/)[1]),
    ['purchase_categories','transactions','allocations','pluggy_financial_links']);
  assert.ok(written.every(c=>!/(?:DROP|DELETE|CREATE)\s+/i.test(c.sql)));
  const purchase=written.find(c=>/INSERT INTO transactions/.test(c.sql));
  assert.ok(purchase.sql.includes('WHERE c.user_id=? AND c.id=? AND c.active=1'));
  assert.equal(purchase.args[3],'1234');
  assert.equal(purchase.args[6],1);assert.equal(purchase.args[7],2027);
  assert.equal(purchase.args[10],41);assert.equal(purchase.args[11],401);
  const allocation=written.find(c=>/INSERT INTO allocations/.test(c.sql));
  assert.deepEqual(allocation.args.slice(0,4),[41,900,51,'1234']);
  const link=written.find(c=>/INSERT INTO pluggy_financial_links/.test(c.sql));
  assert.equal(link.args[4],900);assert.equal(link.args[6],digest);
  assert.equal(written.some(c=>c.args.some(a=>String(a).includes('fixture-secret-only'))),false);
});
test('M2-F import blocks closed/paid financial months, missing policy and stale digest without writes',async()=>{
  const digest=ready(makeRow()).digest;
  for(const setup of [{closed:true,reason:'PROTECTED_MONTH'},
    {paid:true,reason:'PROTECTED_PAID_STATEMENT'},
    {policy:false,reason:'IMPORT_POLICY_APPROVAL_REQUIRED'}]){
    const f=importDb(setup),svc=createMariaDbPluggyFinancialImportService({persistence:f.persistence,clock});
    await assert.rejects(svc.importOne({userId:41,itemId:'item-demo-41',accountId:'account-card-41',
      transactionId:'import-demo-41',expectedDigest:digest,confirmation:'IMPORTAR_COMPRA_UNICA'}),
      new RegExp(setup.reason));
    assert.equal(f.calls.some(c=>c.kind==='write'),false);
    assert.equal(f.commits.length,0);
  }
  const f=importDb(),svc=createMariaDbPluggyFinancialImportService({persistence:f.persistence,clock});
  await assert.rejects(svc.importOne({userId:41,itemId:'item-demo-41',accountId:'account-card-41',
    transactionId:'import-demo-41',expectedDigest:'0'.repeat(64),confirmation:'IMPORTAR_COMPRA_UNICA'}),
  /PREVIEW_STALE/);
  assert.equal(f.calls.some(c=>c.kind==='write'),false);
});
test('M2-F import cannot acknowledge partial writes or leak a failed transaction',async()=>{
  for(const table of ['INSERT INTO transactions','INSERT INTO allocations','INSERT INTO pluggy_financial_links']){
    const f=importDb({writeFailure:table});
    const svc=createMariaDbPluggyFinancialImportService({persistence:f.persistence,clock});
    await assert.rejects(svc.importOne({userId:41,itemId:'item-demo-41',accountId:'account-card-41',
      transactionId:'import-demo-41',expectedDigest:ready(makeRow()).digest,
      confirmation:'IMPORTAR_COMPRA_UNICA'}),/M2F_SIMULATED_SQL_FAILURE/);
    assert.equal(f.commits.length,0);
    assert.equal(f.calls.at(-1).kind,'rollback');
  }
});
test('M2-F temporary shadows have zero name collision, use TEMPORARY only and fully clean',async()=>{
  const alive=new Set(),created=[],templates=[],pluggyCreated=[],pluggyTemplates=[];
  const webhook={},extra={created:[],templates:[]};
  const lease={query:async sql=>{
    const create=/^CREATE TEMPORARY TABLE `?([a-z][a-z0-9_]*)`?(?:\s|$)/.exec(sql);
    const drop=/^DROP TEMPORARY TABLE(?: IF EXISTS)? `?([a-z][a-z0-9_]*)`?(?:\s|$)/.exec(sql);
    if(create){if(alive.has(create[1]))throw Error('ER_TABLE_EXISTS_ERROR');alive.add(create[1]);}
    else if(drop){if(!alive.has(drop[1]) && !sql.includes('IF EXISTS'))throw Error('MISSING_TEMP');alive.delete(drop[1]);}
    else throw Error('M2F_NON_TEMP_DDL');
  }};
  await createTemporaryShadows(lease,{created,templates});
  await createPluggyShadows(lease,{created:pluggyCreated,templates:pluggyTemplates,baseCreated:created});
  await createWebhookShadow(lease,webhook,{baseCreated:created,pluggyCreated});
  await createM2FShadows(lease,extra);
  assert.equal(created.length+pluggyCreated.length+EXTRA.length+1,41);
  assert.equal(alive.size,41);
  assert.equal(new Set([...M1,...M2C,WEBHOOK,...EXTRA]).size,41);
  await dropM2FShadows(lease,extra);
  await dropWebhookShadow(lease,webhook);
  await dropPluggyShadows(lease,pluggyCreated,pluggyTemplates);
  await dropTemporaryShadows(lease,created,templates);
  assert.equal(alive.size,0);
});
test('M2-F import and scheduler remain outside app startup, webhooks, migrations and SQLite',()=>{
  const base=fs.readFileSync(path.join(root,'scripts/mariadb-m2-operational-web.js'),'utf8');
  assert.match(base,/m2f_scheduled_and_import/);
  assert.match(base,/runM2FFixture\(db\)/);
  assert.match(base,/M2F_OPERATIONAL_API_SCHEDULE_IMPORT_PASS/);
  assert.ok(!base.includes('drop table ') && !base.includes('DROP TABLE '));
  const paths=['src/services/mariadbPluggyTrustedClient.service.js',
    'src/services/mariadbPluggyScheduledSync.service.js',
    'src/services/mariadbPluggyFinancialImport.service.js',
    'scripts/mariadb-m2f-fixture.js','scripts/mariadb-m2f-shadows.js'];
  for(const relative of paths){
    const source=fs.readFileSync(path.join(root,relative),'utf8');
    assert.doesNotMatch(source,/ACERTTAPAY_DB_ENGINE\s*=/);
    assert.doesNotMatch(source,/(?:drop\s+table|truncate\s+table|delete\s+from\s+users)/i);
    assert.doesNotMatch(source,/scheduler\.start\(/);
  }
});

test('M2-F direct scheduled tick refuses unknown, disabled, foreign and not-due items before claim',async()=>{
  let claims=0,requests=0;
  const svc=createMariaDbPluggyScheduledSyncService({persistence:db({queryOne:async(sql,args)=>{
    requests++;
    assert.match(sql,/JOIN pluggy_import_policies/);
    assert.match(sql,/i\.user_id=\? AND i\.item_id=\?/);
    assert.match(sql,/next_sync_at<=\?/);
    assert.deepEqual(args,[41,'item-demo-41',TODAY]);
    return null;
  }}),collector:{collect:async()=>{throw Error('NETWORK_MUST_NOT_START');}},
  jobService:{claim:async()=>{claims++;return {claimed:true,runId:'1'};},abandon:async()=>{}},
  snapshotService:{commit:async()=>{throw Error('WRITE_MUST_NOT_START');}},clock});
  assert.deepEqual(await svc.processOne(41,'item-demo-41'),
    {processed:false,reason:'not_due_or_not_authorized'});
  assert.equal(requests,1);assert.equal(claims,0);
});


// Regression for real Odroid M2-F HTTP step 39: the scheduler has already
// consumed the original due date when the EJS Pluggy home is rendered.
test('M2-F HTTP Pluggy schedule reflects committed next_sync_at, never stale fixture date',()=>{
  const {assertM2FScheduledPreview}=require('../../scripts/mariadb-m2-operational-web');
  const next='2026-12-24T12:30:00.000Z';
  const old='Programada: 2026-12-23T00:00:00.000Z';
  const future='Programada: '+next;
  const none='N&atilde;o h&aacute; consultas vencidas habilitadas.';
  assert.doesNotThrow(()=>assertM2FScheduledPreview(future,next,Date.parse(next)+60_000));
  assert.doesNotThrow(()=>assertM2FScheduledPreview(none,next,Date.parse(next)-60_000));
  assert.throws(()=>assertM2FScheduledPreview(old,next,Date.parse(next)+60_000),
    /M2F_REPROGRAMMED_SCHEDULE_VISIBILITY/);
  assert.throws(()=>assertM2FScheduledPreview(none,next,Date.parse(next)+60_000),
    /M2F_REPROGRAMMED_SCHEDULE_VISIBILITY/);
  assert.throws(()=>assertM2FScheduledPreview(future,next,Date.parse(next)-60_000),
    /M2F_REPROGRAMMED_SCHEDULE_VISIBILITY/);
  assert.throws(()=>assertM2FScheduledPreview(future+' '+old,next,Date.parse(next)+60_000),
    /M2F_STALE_SCHEDULE_MUST_NOT_RENDER/);
});
