'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {migratePluggyL1}=require('../../src/pluggy/schema');
const {migratePluggyL2}=require('../../src/pluggy/schema-l2');
const {migratePluggyL3}=require('../../src/pluggy/schema-l3');
const {migratePluggyL4}=require('../../src/pluggy/schema-l4');
const {migratePluggyL5}=require('../../src/pluggy/schema-l5');
const {migratePluggyV56}=require('../../src/pluggy/schema-v56');
const {migratePluggyFin07B1}=require('../../src/pluggy/schema-fin07b1');
const {createDuplicateService}=require('../../src/pluggy/duplicates-fin07b1');
const {migratePluggyV812}=require('../../src/pluggy/schema-v812');
const {migratePluggyV814}=require('../../src/pluggy/schema-v814');
const {migratePluggyV8141}=require('../../src/pluggy/schema-v8141');
const {migratePluggyV8145}=require('../../src/pluggy/schema-v8145');
const {createRepository}=require('../../src/pluggy/repository');
const {createPolicyService}=require('../../src/pluggy/policy-l3');
const {createPreviewService}=require('../../src/pluggy/preview-l3');
const {createFinanceService}=require('../../src/pluggy/finance-l4');
const {createReconnectionImportService}=require('../../src/pluggy/reconnection-import-v8145');
const OLD='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',NEW='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const LOCAL='cccccccc-cccc-4ccc-8ccc-cccccccccccc',REMOTE='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const OLD_TX='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const APPROVED='11111111-1111-4111-8111-111111111111';
const IGNORED='22222222-2222-4222-8222-222222222222';
const BILL='33333333-3333-4333-8333-333333333333';
const card=id=>({id,owner:'João',type:'CREDIT',subtype:'CREDIT_CARD',name:'Cartão local',number:'1234',creditData:{brand:'VISA',status:'ACTIVE'}});
const bill={id:BILL,dueDate:'2027-01-12',billClosingDate:'2027-01-05',totalAmount:123.40};
const item=id=>({id,status:'UPDATED',executionStatus:'SUCCESS',connector:{name:'MeuPluggy',id:11},lastUpdatedAt:'2026-12-30T12:00:00Z'});
const tx=(id,amount=12.34)=>({id,accountId:REMOTE,date:'2026-12-29',amount,description:'COMPRA HOMOLOGADA',type:'DEBIT',status:'POSTED',
  creditCardMetadata:{cardNumber:'1234',billId:BILL,billForecastDate:'2027-01',purchaseDate:'2026-12-29'}});
function fixture(){
  const db=new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT);INSERT INTO users VALUES(1,'João'),(2,'Outro');
    CREATE TABLE cards(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1,close_day INTEGER,due_day INTEGER);
    CREATE TABLE imports(id INTEGER PRIMARY KEY,user_id INTEGER,year INTEGER,month INTEGER);
    CREATE TABLE people(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1,status TEXT DEFAULT 'active');
    CREATE TABLE transactions(id INTEGER PRIMARY KEY,user_id INTEGER,import_id INTEGER,card_id INTEGER,txn_date TEXT,description TEXT,amount_cents INTEGER,card_number TEXT,raw_json TEXT,due_month INTEGER,due_year INTEGER,parent_txn_id INTEGER,recurring_rule_id INTEGER,purchase_category_id INTEGER,created_at TEXT);
    CREATE TABLE allocations(id INTEGER PRIMARY KEY,user_id INTEGER,transaction_id INTEGER,person_id INTEGER,share_cents INTEGER,created_at TEXT);
    CREATE TABLE closed_months(user_id INTEGER,month INTEGER,year INTEGER);
    INSERT INTO cards(id,user_id,name,active,close_day,due_day) VALUES(1,1,'Cartão local',1,5,12);`);
  db.transaction=fn=>{const run=begin=>(...args)=>{db.exec(begin);try{const r=fn(...args);db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};const deferred=run('BEGIN');deferred.immediate=run('BEGIN IMMEDIATE');return deferred;};
  migratePluggyL1(db);migratePluggyL2(db);migratePluggyL3(db);migratePluggyL4(db);migratePluggyL5(db);
  migratePluggyFin07B1(db);migratePluggyV56(db);migratePluggyV812(db);migratePluggyV814(db);migratePluggyV8141(db);migratePluggyV8145(db);
  const repo=createRepository(db);
  repo.addItem(1,OLD,item(OLD),[card(LOCAL)]);
  const first=repo.beginRun(1,OLD);
  repo.commitSnapshot(1,OLD,first,item(OLD),[{account:card(LOCAL),bills:[bill],transactions:[{...tx(OLD_TX),accountId:LOCAL}]}],1,[card(LOCAL)]);
  db.prepare(`UPDATE pluggy_items SET remote_item_id=?,remote_status='UPDATED',auto_sync_enabled=0,replacement_review_required=0 WHERE user_id=1 AND item_id=?`).run(NEW,OLD);
  db.prepare(`INSERT INTO pluggy_item_id_change_history(user_id,local_item_id,previous_remote_item_id,new_remote_item_id,verified_at,committed_at,local_evidence_sha256,remote_evidence_sha256,accounts_verified,bills_verified,transactions_verified,backup_filename)
    VALUES(1,?,?,?,'2026-12-30T12:00:00Z','2026-12-30T12:00:00Z','x','y',1,1,1,'fake.db')`).run(OLD,OLD,NEW);
  const history=db.prepare('SELECT id FROM pluggy_item_id_change_history').get().id;
  db.prepare('INSERT INTO pluggy_item_account_aliases(user_id,local_item_id,remote_account_id,local_account_id,kind,change_history_id,created_at) VALUES(1,?,?,?,\'credit\',?,\'x\')').run(OLD,REMOTE,LOCAL,history);
  db.prepare(`INSERT INTO pluggy_item_replacement_legacy(user_id,local_item_id,local_account_id,local_record_id,kind,change_history_id,created_at)
    VALUES(1,?,?,?,'credit',?,'x')`).run(OLD,LOCAL,OLD_TX,history);
  const addHold=db.prepare(`INSERT INTO pluggy_item_replacement_holds(user_id,local_item_id,remote_account_id,remote_transaction_id,
    kind,reason,change_history_id,created_at,transaction_date,amount_cents,description,status,reviewed_at,review_decision)
    VALUES(1,?,?,?,'credit','UNMATCHED_AT_REPLACEMENT',?,'x','2026-12-29',1234,'COMPRA HOMOLOGADA','POSTED','2026-12-30T12:00:00Z',?)`);
  addHold.run(OLD,REMOTE,APPROVED,history,'independent');
  addHold.run(OLD,REMOTE,IGNORED,history,'ignored');
  db.prepare(`INSERT INTO pluggy_account_links(user_id,item_id,account_id,card_id,updated_at) VALUES(1,?,?,1,'x')`).run(OLD,LOCAL);
  db.prepare(`INSERT INTO pluggy_card_endings(user_id,item_id,account_id,last4,classification,updated_at) VALUES(1,?,?,'1234','card','x')`).run(OLD,LOCAL);
  db.prepare(`INSERT INTO pluggy_import_policies(user_id,item_id,mode,scope,reference_month,created_at,updated_at,activated_at)
    VALUES(1,?,'auto','next','2027-01','x','x','x')`).run(OLD);
  let amount=12.34;
  const fetchImpl=async url=>{
    const u=new URL(url),p=u.pathname;
    let data;
    if(p==='/auth')data={apiKey:'fake-key'};
    else if(p==='/items/'+NEW)data=item(NEW);
    else if(p==='/accounts')data={results:[card(REMOTE)],totalPages:1};
    else if(p==='/bills')data={results:[bill],totalPages:1};
    else if(p==='/v2/transactions')data={results:[tx(APPROVED,amount),tx(IGNORED)],next:null};
    else if(p==='/identity')data={results:[]};
    else throw Error('unexpected '+p);
    return {ok:true,json:async()=>data};
  };
  repo.privateCredentials=()=>({clientId:'test',clientSecret:'test'});
  const policy=createPolicyService(db),preview=createPreviewService(db),duplicates=createDuplicateService(db);
  const finance=createFinanceService(db,policy,preview,{duplicateService:duplicates});
  const service=createReconnectionImportService({db,repo,finance,fetchOptions:{fetchImpl,directoryFetchImpl:null},launch:()=>{},recover:true});
  return {db,repo,service,amount:n=>{amount=n;},close:()=>db.close()};
}
function runSelection(f,ids=[APPROVED]){
  const v=f.service.list(1,OLD);
  return f.service.start(1,OLD,{entries:ids.map(id=>({account_id:REMOTE,transaction_id:id})),confirm:'yes',expectedDigest:v.digest});
}
test('additive migration is idempotent and does not change financial tables',()=>{
 const f=fixture();try{
  migratePluggyV8145(f.db);migratePluggyV8145(f.db);
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM transactions').get().n,0);
  assert.equal(f.service.list(1,OLD).summary.ready,1);
  assert.throws(()=>f.service.list(2,OLD),/ITEM_NOT_FOUND/);
 }finally{f.close();}
});
test('approved old purchase crosses historical bridge, bypasses auto/next only for explicit batch',async()=>{
 const f=fixture();try{
  const bridge=f.repo.getRemoteBridge(1,OLD);
  assert.equal(bridge.holdReason(REMOTE,tx(APPROVED)),null);
  assert.equal(bridge.holdReason(REMOTE,tx(IGNORED)),'PREEXISTING_HOLD');
  assert.equal(bridge.holdReason(REMOTE,tx('44444444-4444-4444-8444-444444444444')),'LATE_HISTORICAL_MATCH');
  const job=runSelection(f);
  assert.equal(f.service.latest(1,OLD).status,'queued');
  const report=await f.service.execute(job.id);
  assert.equal(f.service.get(1,OLD,job.id).status,'completed');
  assert.equal(report.created,1,JSON.stringify(report));
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM transactions WHERE user_id=1').get().n,1);
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM pluggy_financial_links WHERE user_id=1').get().n,1);
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM pluggy_transactions WHERE user_id=1 AND transaction_id=?').get(APPROVED).n,1);
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM pluggy_transactions WHERE user_id=1 AND transaction_id=?').get(IGNORED).n,0);
  assert.equal(f.db.prepare('SELECT mode,scope FROM pluggy_import_policies').get().scope,'next');
  assert.equal(f.service.list(1,OLD).summary.already,1);
 }finally{f.close();}
});
test('explicit re-import is idempotent and does not create duplicate purchases',async()=>{
 const f=fixture();try{
  await f.service.execute(runSelection(f).id);
  const again=await f.service.execute(runSelection(f).id);
  assert.equal(again.created,0);assert.equal(again.already,1);
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM transactions').get().n,1);
 }finally{f.close();}
});
test('changed bank amount is not silently imported; source is protected for review',async()=>{
 const f=fixture();try{
  f.amount(55.55);
  const report=await f.service.execute(runSelection(f).id);
  assert.equal(report.created,0);assert.equal(report.blocked,1);
  assert.equal(report.results[0].reason,'IMPORT_SOURCE_CHANGED');
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM transactions').get().n,0);
 }finally{f.close();}
});
test('unapproved/ignored and other-user references are rejected without snapshot fetch',()=>{
 const f=fixture();try{
  assert.throws(()=>runSelection(f,[IGNORED]),/IMPORT_NOT_APPROVED/);
  assert.throws(()=>f.service.start(2,OLD,{entries:[{account_id:REMOTE,transaction_id:APPROVED}],confirm:'yes',expectedDigest:'x'}),/ITEM_NOT_FOUND/);
  assert.throws(()=>f.service.start(1,OLD,{entries:[{account_id:REMOTE,transaction_id:APPROVED}],confirm:'no',expectedDigest:'x'}),/IMPORT_CONFIRM_REQUIRED/);
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM pluggy_reconnection_import_jobs').get().n,0);
 }finally{f.close();}
});

test('closed competence prevents import even with approved remote decision',async()=>{
 const f=fixture();try{
  f.db.prepare('INSERT INTO closed_months(user_id,month,year) VALUES(1,1,2027)').run();
  const result=await f.service.execute(runSelection(f).id);
  assert.equal(result.created,0);
  assert.equal(result.blocked,1);
  assert.equal(result.results[0].reason,'closed');
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM transactions').get().n,0);
 }finally{f.close();}
});
test('existing manual purchase remains untouched; duplicate case is created for review',async()=>{
 const f=fixture();try{
  f.db.prepare(`INSERT INTO transactions(user_id,card_id,txn_date,description,amount_cents,due_month,due_year,created_at)
   VALUES(1,1,'2026-12-29','COMPRA MANUAL EXISTENTE',1234,1,2027,'x')`).run();
  const result=await f.service.execute(runSelection(f).id);
  assert.equal(result.created,0,JSON.stringify(result));
  assert.equal(result.duplicate_review,1,JSON.stringify(result));
  assert.equal(result.duplicate_new,1,JSON.stringify(result));
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM transactions').get().n,1);
  const caseRow=f.db.prepare("SELECT status,local_candidate_txn_id FROM pluggy_duplicate_cases WHERE context='owner' AND viewer_user_id=1").get();
  assert.equal(caseRow.status,'open');
  assert.equal(caseRow.local_candidate_txn_id,1);
  const unchanged=f.db.prepare('SELECT description,amount_cents FROM transactions WHERE id=1').get();
  assert.equal(unchanged.description,'COMPRA MANUAL EXISTENTE');
  assert.equal(unchanged.amount_cents,1234);
 }finally{f.close();}
});
test('a second batch is blocked while the first is queued; restart marks job interrupted',()=>{
 const f=fixture();try{
  const job=runSelection(f);
  assert.throws(()=>runSelection(f),/IMPORT_ALREADY_RUNNING/);
  f.service.recoverInterrupted();
  const previous=f.service.get(1,OLD,job.id);
  assert.equal(previous.status,'interrupted');
  assert.equal(previous.errorCode,'IMPORT_INTERRUPTED');
  assert.equal(runSelection(f).status,'queued');
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM transactions').get().n,0);
 }finally{f.close();}
});
