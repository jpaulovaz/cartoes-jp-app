'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const crypto=require('node:crypto');
const {migratePluggyL1}=require('../../src/pluggy/schema');
const {migratePluggyL2}=require('../../src/pluggy/schema-l2');
const {migratePluggyL3}=require('../../src/pluggy/schema-l3');
const {migratePluggyL4}=require('../../src/pluggy/schema-l4');
const {migratePluggyL5}=require('../../src/pluggy/schema-l5');
const {createRepository}=require('../../src/pluggy/repository');
const {createLinkService}=require('../../src/pluggy/links');
const {createPolicyService}=require('../../src/pluggy/policy-l3');
const {createPreviewService}=require('../../src/pluggy/preview-l3');
const {createFinanceService}=require('../../src/pluggy/finance-l4');
const {createL5Service}=require('../../src/pluggy/sync-l5');
const {createPluggyScheduler}=require('../../src/pluggy/scheduler-l5');

const ITEM='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ACC='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ID=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const REMOTE={id:ITEM,status:'UPDATED',executionStatus:'SUCCESS',connector:{name:'Banco teste'},lastUpdatedAt:'2026-12-11T10:00:00Z'};
const ACCOUNT={id:ACC,type:'CREDIT',subtype:'CREDIT_CARD',name:'BLACK',number:'1702',creditData:{brand:'MASTERCARD',status:'ACTIVE'}};
const BILL={id:ID(900),dueDate:'2027-01-12',billClosingDate:'2027-01-04',totalAmount:100};
function txn(n,{status='PENDING',amount=10,date='2026-12-11T10:00:00Z',purchaseDate='2026-12-10T10:00:00Z',month='2027-01',description='COMPRA TESTE',billId=null,last4='1702'}={}){
  return {id:ID(n),accountId:ACC,date,amount,description,status,type:amount<0?'CREDIT':'DEBIT',operationType:'PAGAMENTO',
    creditCardMetadata:{cardNumber:last4,billForecastDate:month,billId,transactionDateTime:purchaseDate,purchaseDate}};
}
function fixture(rows=[txn(1)],{mode='auto'}={}){
  const db=new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY);INSERT INTO users VALUES(1);
    CREATE TABLE cards(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1,close_day INTEGER,due_day INTEGER,holiday_scope TEXT,brand TEXT,created_at TEXT);
    CREATE TABLE people(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1,status TEXT DEFAULT 'active');
    CREATE TABLE transactions(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,import_id INTEGER,card_id INTEGER,txn_date TEXT,description TEXT,amount_cents INTEGER,card_number TEXT,raw_json TEXT,due_month INTEGER,due_year INTEGER,parent_txn_id INTEGER,recurring_rule_id INTEGER,purchase_category_id INTEGER,created_at TEXT);
    CREATE TABLE allocations(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,transaction_id INTEGER,person_id INTEGER,share_cents INTEGER,created_at TEXT);
    CREATE TABLE closed_months(user_id INTEGER,month INTEGER,year INTEGER);
    CREATE TABLE person_payments(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,person_id INTEGER,month INTEGER,year INTEGER,paid_cents INTEGER,created_at TEXT,updated_at TEXT);
  `);
  db.transaction=fn=>(...args)=>{db.exec('BEGIN');try{const x=fn(...args);db.exec('COMMIT');return x;}catch(e){db.exec('ROLLBACK');throw e;}};
  migratePluggyL1(db);migratePluggyL2(db);migratePluggyL3(db);migratePluggyL4(db);migratePluggyL5(db);migratePluggyL5(db);
  db.prepare("INSERT INTO pluggy_credentials(user_id,client_id,encrypted_secret,enabled,created_at,updated_at) VALUES(1,'client-test','encrypted',1,'x','x')").run();
  const repo=createRepository(db);repo.addItem(1,ITEM,'Inter',REMOTE);
  const run=repo.beginRun(1,ITEM);repo.commitSnapshot(1,ITEM,run,REMOTE,[{account:ACCOUNT,bills:[BILL],transactions:rows}],3);
  const links=createLinkService(db);
  const cardId=Number(db.prepare("INSERT INTO cards(user_id,name,active,close_day,created_at) VALUES(1,'Inter',1,4,'x')").run().lastInsertRowid);
  const personId=Number(db.prepare("INSERT INTO people(user_id,name,active,status) VALUES(1,'Pessoa',1,'active')").run().lastInsertRowid);
  links.accountCardLink(1,ITEM,ACC,cardId);links.saveEnding(1,ITEM,ACC,'1702','card',personId);
  const policies=createPolicyService(db),preview=createPreviewService(db),finance=createFinanceService(db,policies,preview);
  let policy=policies.savePolicy(1,ITEM,{scope:'all',mode});
  const view=preview.preview(1,ITEM,policy);policies.approvePreview(1,ITEM,view.digest,(u,i,p)=>preview.preview(u,i,p));
  const digest=preview.preview(1,ITEM,policies.getPolicy(1,ITEM)).digest;
  finance.apply(1,ITEM,digest);
  const l5=createL5Service(db);
  l5.activateAfterFinancialConfirmation(1,ITEM);
  return {db,repo,links,policies,preview,finance,l5,cardId,personId};
}

function preL5UpgradeFixture({finalMode='auto'}={}){
  const db=new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY);INSERT INTO users VALUES(1);
    CREATE TABLE cards(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1,close_day INTEGER,due_day INTEGER,holiday_scope TEXT,brand TEXT,created_at TEXT);
    CREATE TABLE people(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1,status TEXT DEFAULT 'active');
    CREATE TABLE transactions(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,import_id INTEGER,card_id INTEGER,txn_date TEXT,description TEXT,amount_cents INTEGER,card_number TEXT,raw_json TEXT,due_month INTEGER,due_year INTEGER,parent_txn_id INTEGER,recurring_rule_id INTEGER,purchase_category_id INTEGER,created_at TEXT);
    CREATE TABLE allocations(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,transaction_id INTEGER,person_id INTEGER,share_cents INTEGER,created_at TEXT);
    CREATE TABLE closed_months(user_id INTEGER,month INTEGER,year INTEGER);
    CREATE TABLE person_payments(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,person_id INTEGER,month INTEGER,year INTEGER,paid_cents INTEGER,created_at TEXT,updated_at TEXT);
  `);
  db.transaction=fn=>(...args)=>{db.exec('BEGIN');try{const x=fn(...args);db.exec('COMMIT');return x;}catch(e){db.exec('ROLLBACK');throw e;}};
  migratePluggyL1(db);migratePluggyL2(db);migratePluggyL3(db);migratePluggyL4(db);
  db.prepare("INSERT INTO pluggy_credentials(user_id,client_id,encrypted_secret,enabled,created_at,updated_at) VALUES(1,'client-test','encrypted',1,'x','x')").run();
  const repo=createRepository(db);repo.addItem(1,ITEM,'Inter',REMOTE);
  const run=repo.beginRun(1,ITEM);repo.commitSnapshot(1,ITEM,run,REMOTE,[{account:ACCOUNT,bills:[BILL],transactions:[txn(1,{status:'POSTED',billId:BILL.id})]}],3);
  const links=createLinkService(db);
  const cardId=Number(db.prepare("INSERT INTO cards(user_id,name,active,close_day,created_at) VALUES(1,'Inter',1,4,'x')").run().lastInsertRowid);
  const personId=Number(db.prepare("INSERT INTO people(user_id,name,active,status) VALUES(1,'Pessoa',1,'active')").run().lastInsertRowid);
  links.accountCardLink(1,ITEM,ACC,cardId);links.saveEnding(1,ITEM,ACC,'1702','card',personId);
  const policies=createPolicyService(db),preview=createPreviewService(db),finance=createFinanceService(db,policies,preview);
  let policy=policies.savePolicy(1,ITEM,{scope:'all',mode:'auto'});
  let view=preview.preview(1,ITEM,policy);policies.approvePreview(1,ITEM,view.digest,(u,i,p)=>preview.preview(u,i,p));
  finance.apply(1,ITEM,preview.preview(1,ITEM,policies.getPolicy(1,ITEM)).digest);
  if(finalMode!=='auto')policies.savePolicy(1,ITEM,{scope:'all',mode:finalMode});
  return {db};
}

function resnapshot(x,rows,bills=[BILL]){
  const run=x.repo.beginRun(1,ITEM);assert.ok(run);return x.repo.commitSnapshot(1,ITEM,run,REMOTE,[{account:ACCOUNT,bills,transactions:rows}],3);
}
function local(x){return x.db.prepare('SELECT * FROM transactions WHERE user_id=1 ORDER BY id LIMIT 1').get();}
function link(x){return x.db.prepare('SELECT * FROM pluggy_financial_links WHERE user_id=1 ORDER BY transaction_id LIMIT 1').get();}

test('L5 migration is idempotent and external edit remains blocked',()=>{
  const x=fixture();try{
    migratePluggyL5(x.db);migratePluggyL5(x.db);
    assert.ok(x.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_reconciliation_queue'").get());
    assert.throws(()=>x.db.prepare('UPDATE transactions SET amount_cents=999 WHERE id=?').run(local(x).id),/PLUGGY_FINANCIAL_IMMUTABLE/);
  }finally{x.db.close();}
});

test('PENDING to POSTED updates same purchase and keeps person allocation',()=>{
  const x=fixture();try{
    const id=local(x).id;
    resnapshot(x,[txn(1,{status:'POSTED',billId:BILL.id})]);
    const out=x.db.transaction(()=>x.l5.reconcileExisting(1,ITEM))();
    assert.equal(out.confirmed,1);assert.equal(out.updated,0);
    assert.equal(local(x).id,id);assert.equal(link(x).bank_status,'POSTED');
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM allocations WHERE transaction_id=?').get(id).n,1);
    assert.equal(JSON.parse(local(x).raw_json).status,'POSTED');
  }finally{x.db.close();}
});

test('safe amount and competence change updates open month and rebalances allocations',()=>{
  const x=fixture();try{
    const id=local(x).id;
    resnapshot(x,[txn(1,{status:'POSTED',amount:15,month:'2027-02',purchaseDate:'2026-12-12T10:00:00Z',billId:BILL.id})],
      [{...BILL,dueDate:'2027-02-12'}]);
    const out=x.db.transaction(()=>x.l5.reconcileExisting(1,ITEM))();
    assert.equal(out.updated,1);assert.equal(out.changes.length,1);assert.equal(out.changes[0].before.amount_cents,1000);assert.equal(out.changes[0].after.amountCents,1500);
    const row=local(x);assert.equal(row.id,id);assert.equal(row.amount_cents,1500);assert.equal(row.due_month,2);assert.equal(row.due_year,2027);assert.equal(row.txn_date,'2026-12-12');
    assert.equal(x.db.prepare('SELECT share_cents FROM allocations WHERE transaction_id=?').get(id).share_cents,1500);
  }finally{x.db.close();}
});

test('closed month blocks sensitive bank change and creates reconciliation issue',()=>{
  const x=fixture();try{
    x.db.prepare('INSERT INTO closed_months(user_id,month,year) VALUES(1,1,2027)').run();
    resnapshot(x,[txn(1,{status:'POSTED',amount:25,billId:BILL.id})]);
    const out=x.db.transaction(()=>x.l5.reconcileExisting(1,ITEM))();
    assert.equal(out.review,1);assert.equal(out.protectedChanges.length,1);assert.equal(local(x).amount_cents,1000);assert.equal(link(x).bank_status,'PENDING');
    const q=x.db.prepare("SELECT issue_type FROM pluggy_reconciliation_queue WHERE status='open'").get();assert.equal(q.issue_type,'protected_financial_change');
  }finally{x.db.close();}
});

test('recorded local payment also protects sensitive bank change',()=>{
  const x=fixture();try{
    x.db.prepare("INSERT INTO person_payments(user_id,person_id,month,year,paid_cents,created_at,updated_at) VALUES(1,?,1,2027,1000,'x','x')").run(x.personId);
    resnapshot(x,[txn(1,{status:'POSTED',amount:22,billId:BILL.id})]);
    const out=x.db.transaction(()=>x.l5.reconcileExisting(1,ITEM))();
    assert.equal(out.review,1);assert.equal(local(x).amount_cents,1000);
    const q=x.db.prepare("SELECT details_json FROM pluggy_reconciliation_queue WHERE issue_type='protected_financial_change'").get();assert.match(q.details_json,/paid/);
  }finally{x.db.close();}
});

test('one complete absence never deletes; second consecutive complete absence confirms bank deletion',()=>{
  const x=fixture();try{
    const id=local(x).id;
    resnapshot(x,[]);let out=x.db.transaction(()=>x.l5.reconcileExisting(1,ITEM))();
    assert.equal(out.removed,0);assert.ok(x.db.prepare('SELECT 1 FROM transactions WHERE id=?').get(id));
    assert.equal(x.db.prepare('SELECT missing_streak FROM pluggy_remote_absences').get().missing_streak,1);
    resnapshot(x,[]);out=x.db.transaction(()=>x.l5.reconcileExisting(1,ITEM))();
    assert.equal(out.removed,1);assert.equal(x.db.prepare('SELECT 1 FROM transactions WHERE id=?').get(id),undefined);
    assert.equal(link(x).state,'bank_deleted');
  }finally{x.db.close();}
});

test('transaction reappearing after first absence clears suspicion without deletion',()=>{
  const x=fixture();try{
    const id=local(x).id;
    resnapshot(x,[]);x.db.transaction(()=>x.l5.reconcileExisting(1,ITEM))();
    resnapshot(x,[txn(1)]);const out=x.db.transaction(()=>x.l5.reconcileExisting(1,ITEM))();
    assert.equal(out.removed,0);assert.ok(x.db.prepare('SELECT 1 FROM transactions WHERE id=?').get(id));
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM pluggy_remote_absences').get().n,0);
  }finally{x.db.close();}
});

test('automatic mode imports newly discovered remote ID after activation; review mode does not',()=>{
  const a=fixture([txn(1)],{mode:'auto'});try{
    resnapshot(a,[txn(1),txn(2,{status:'POSTED',billId:BILL.id,description:'NOVA'})]);
    const out=a.db.transaction(()=>{const e=a.l5.reconcileExisting(1,ITEM);const i=a.finance.applyAutomatic(1,ITEM,{withinTransaction:true});return {e,i};})();
    assert.equal(out.i.created,1);assert.equal(a.db.prepare('SELECT COUNT(*) n FROM transactions').get().n,2);
  }finally{a.db.close();}
  const r=fixture([txn(1)],{mode:'review'});try{
    resnapshot(r,[txn(1),txn(2,{status:'POSTED',billId:BILL.id,description:'NOVA'})]);
    assert.equal(r.finance.applyAutomatic(1,ITEM).created,0);assert.equal(r.db.prepare('SELECT COUNT(*) n FROM transactions').get().n,0);
  }finally{r.db.close();}
});

test('mode-only changes preserve activation and take effect immediately',()=>{
  const x=fixture([txn(1)],{mode:'review'});try{
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM transactions').get().n,0);
    const before=x.policies.getPolicy(1,ITEM).activated_at;assert.ok(before);
    const saved=x.policies.savePolicy(1,ITEM,{scope:'all',mode:'auto'});
    assert.equal(saved.scopeChanged,false);assert.equal(saved.modeChanged,true);assert.equal(saved.activated_at,before);
    const applied=x.l5.applyModeChangeImmediately(1,ITEM);
    assert.equal(applied.requiresInitialActivation,false);assert.equal(applied.imported,1);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM transactions').get().n,1);
    assert.ok(x.policies.getPolicy(1,ITEM).activated_at);assert.ok(x.repo.getItem(1,ITEM).next_sync_at);
    x.policies.savePolicy(1,ITEM,{scope:'all',mode:'manual'});
    const manual=x.l5.applyModeChangeImmediately(1,ITEM);
    assert.equal(manual.imported,0);assert.equal(x.repo.getItem(1,ITEM).next_sync_at,null);
    assert.equal(x.l5.dueItems(new Date('2099-01-01T00:00:00Z')).length,0);
  }finally{x.db.close();}
});

test('scope change still requires a new preview and activation',()=>{
  const x=fixture([txn(1)],{mode:'auto'});try{
    const saved=x.policies.savePolicy(1,ITEM,{scope:'current',mode:'auto',reference_month:'2027-01'});
    assert.equal(saved.scopeChanged,true);assert.equal(saved.activated_at,null);
    assert.equal(x.l5.dueItems(new Date('2099-01-01T00:00:00Z')).length,0);
  }finally{x.db.close();}
});

test('hotfix recovers a policy disabled by the old mode-change behavior when prior activation evidence exists',()=>{
  const x=fixture([txn(1)],{mode:'review'});try{
    x.db.prepare("UPDATE pluggy_import_policies SET activated_at=NULL WHERE user_id=1 AND item_id=?").run(ITEM);
    x.db.prepare("UPDATE pluggy_items SET next_sync_at='2027-01-01T00:00:00.000Z' WHERE user_id=1 AND item_id=?").run(ITEM);
    x.policies.savePolicy(1,ITEM,{scope:'all',mode:'auto'});
    const applied=x.l5.applyModeChangeImmediately(1,ITEM);
    assert.equal(applied.requiresInitialActivation,false);assert.equal(applied.imported,1);
    assert.ok(x.policies.getPolicy(1,ITEM).activated_at);
  }finally{x.db.close();}
});

test('scheduler sweep is non-overlapping and processes due item once',async()=>{
  let calls=0,release;
  const gate=new Promise(resolve=>{release=resolve;});
  const service={dueItems:()=>[{user_id:1,item_id:ITEM}],syncAndReconcile:async()=>{calls++;await gate;return {transactions:1};}};
  const scheduler=createPluggyScheduler(service,{logger:{error(){}}});
  const first=scheduler.sweep(new Date());
  const second=await scheduler.sweep(new Date());
  assert.equal(second.skipped,true);assert.equal(calls,1);
  release();await first;assert.equal(calls,1);scheduler.stop();
});

test('POSTED purchases have no extra Pluggy label in monthly UI',()=>{
  const fs=require('node:fs'),path=require('node:path');
  const html=(fs.readFileSync(path.join(__dirname,'../../views/month.ejs'),'utf8') + fs.readFileSync(path.join(__dirname,'../../views/partials/month-ledger-rows.ejs'),'utf8'));
  assert.match(html,/pluggy_status==='PENDING'/);assert.doesNotMatch(html,/• Pluggy/);
});


test('failed transaction pagination never advances absence confirmation or deletes local purchase',async()=>{
  const x=fixture();
  const env={PLUGGY_ENCRYPTION_KEY:crypto.randomBytes(32).toString('base64')};
  try{
    // A first complete empty snapshot creates only a suspicion.
    resnapshot(x,[]);
    x.db.transaction(()=>x.l5.reconcileExisting(1,ITEM))();
    assert.equal(x.db.prepare('SELECT missing_streak FROM pluggy_remote_absences').get().missing_streak,1);
    const localId=local(x).id;
    x.repo.saveCredentials(1,'client-test','secret-test',env);
    const fetchImpl=async(url,opt={})=>{
      const u=new URL(url);
      let data;
      if(u.pathname==='/auth')data={apiKey:'key'};
      else if(u.pathname===`/items/${ITEM}`)data=REMOTE;
      else if(u.pathname==='/accounts')data={results:[ACCOUNT],totalPages:1};
      else if(u.pathname==='/bills')data={results:[BILL],totalPages:1};
      else if(u.pathname==='/v2/transactions'&&!u.searchParams.has('after')){
        data={results:[txn(1)],next:`?accountId=${ACC}&after=page2`};
      }else if(u.pathname==='/v2/transactions'&&u.searchParams.get('after')==='page2'){
        return {ok:false,status:503,json:async()=>({})};
      }else throw new Error('unexpected '+url);
      return {ok:true,status:200,json:async()=>data};
    };
    const service=createL5Service(x.db,{fetchImpl,env});
    await assert.rejects(service.syncAndReconcile(1,ITEM,{triggerKind:'scheduled'}),/HTTP_503/);
    // Failed/partial collection never reaches reconciliation: suspicion remains 1, local row survives.
    assert.equal(x.db.prepare('SELECT missing_streak FROM pluggy_remote_absences').get().missing_streak,1);
    assert.ok(x.db.prepare('SELECT 1 FROM transactions WHERE id=?').get(localId));
    assert.equal(link(x).state,'active');
    const last=x.db.prepare('SELECT status,error_code,trigger_kind FROM pluggy_sync_runs ORDER BY id DESC LIMIT 1').get();
    assert.equal(last.status,'FAILED');assert.equal(last.error_code,'HTTP_503');assert.equal(last.trigger_kind,'scheduled');
  }finally{x.db.close();}
});

test('successful sync propagates meaningful existing transaction changes to notification callback',async()=>{
  const x=fixture();
  const env={PLUGGY_ENCRYPTION_KEY:crypto.randomBytes(32).toString('base64')};
  const notifications=[];
  try{
    x.repo.saveCredentials(1,'client-test','secret-test',env);
    const changed=txn(1,{status:'POSTED',amount:15,month:'2027-02',purchaseDate:'2026-12-12T10:00:00Z',billId:BILL.id});
    const changedBill={...BILL,dueDate:'2027-02-12'};
    const fetchImpl=async(url,opt={})=>{
      const u=new URL(url);
      let data;
      if(u.pathname==='/auth')data={apiKey:'key'};
      else if(u.pathname===`/items/${ITEM}`)data=REMOTE;
      else if(u.pathname==='/accounts')data={results:[ACCOUNT],totalPages:1};
      else if(u.pathname==='/bills')data={results:[changedBill],totalPages:1};
      else if(u.pathname==='/v2/transactions')data={results:[changed],next:null};
      else if(u.pathname==='/identity')data={};
      else throw new Error('unexpected '+url);
      return {ok:true,status:200,json:async()=>data};
    };
    const service=createL5Service(x.db,{fetchImpl,env,onTransactionChanges:payload=>notifications.push(payload)});
    const outcome=await service.syncAndReconcile(1,ITEM,{triggerKind:'scheduled'});
    assert.equal(outcome.changes.length,1);
    assert.equal(outcome.protectedChanges.length,0);
    assert.equal(outcome.changes[0].before.amount_cents,1000);
    assert.equal(outcome.changes[0].after.amountCents,1500);
    assert.equal(notifications.length,1);
    assert.equal(notifications[0].triggerKind,'scheduled');
    assert.equal(notifications[0].changes.length,1);
    assert.equal(notifications[0].changes[0].before.amount_cents,1000);
    assert.equal(notifications[0].changes[0].after.amountCents,1500);
  }finally{x.db.close();}
});

test('persistent run lock blocks duplicate sync after restart and stale lock is recoverable',()=>{
  const x=fixture();try{
    const first=x.repo.beginRun(1,ITEM,'scheduled');assert.ok(first);
    assert.equal(x.repo.beginRun(1,ITEM,'scheduled'),null);
    const fresh=x.db.prepare('SELECT status FROM pluggy_sync_runs WHERE id=?').get(first);assert.equal(fresh.status,'RUNNING');
    x.db.prepare("UPDATE pluggy_sync_runs SET started_at='2000-01-01T00:00:00.000Z' WHERE id=?").run(first);
    const replacement=x.repo.beginRun(1,ITEM,'scheduled');assert.ok(replacement);assert.notEqual(replacement,first);
    assert.equal(x.db.prepare('SELECT status FROM pluggy_sync_runs WHERE id=?').get(first).status,'ABANDONED');
    assert.equal(x.db.prepare('SELECT status FROM pluggy_sync_runs WHERE id=?').get(replacement).status,'RUNNING');
  }finally{x.db.close();}
});


test('L4A upgrade schedules first L5 automatic check six hours from migration, never immediately',()=>{
  const before=Date.now();
  const a=preL5UpgradeFixture({finalMode:'auto'});try{
    migratePluggyL5(a.db);
    const policy=a.db.prepare('SELECT activated_at FROM pluggy_import_policies WHERE user_id=1 AND item_id=?').get(ITEM);
    const item=a.db.prepare('SELECT next_sync_at FROM pluggy_items WHERE user_id=1 AND item_id=?').get(ITEM);
    assert.ok(policy.activated_at);assert.ok(item.next_sync_at);
    const delta=Date.parse(item.next_sync_at)-before;
    assert.ok(delta>=6*60*60*1000-5000 && delta<=6*60*60*1000+5000,`delta=${delta}`);
  }finally{a.db.close();}
  const m=preL5UpgradeFixture({finalMode:'manual'});try{
    migratePluggyL5(m.db);
    const policy=m.db.prepare('SELECT activated_at,mode FROM pluggy_import_policies WHERE user_id=1 AND item_id=?').get(ITEM);
    const item=m.db.prepare('SELECT next_sync_at FROM pluggy_items WHERE user_id=1 AND item_id=?').get(ITEM);
    assert.ok(policy.activated_at);assert.equal(policy.mode,'manual');assert.equal(item.next_sync_at,null);
  }finally{m.db.close();}
});

function v837MockFetch(){
  return async function fetchImpl(url){
    const pathname=new URL(url).pathname;
    let data;
    if(pathname==='/auth')data={apiKey:'key'};
    else if(pathname===`/items/${ITEM}`)data=REMOTE;
    else if(pathname==='/accounts')data={results:[ACCOUNT],totalPages:1};
    else if(pathname==='/bills')data={results:[BILL],totalPages:1};
    else if(pathname==='/v2/transactions')data={results:[txn(1)],next:null};
    else if(pathname==='/identity')data={};
    else throw new Error('unexpected '+url);
    return {ok:true,status:200,json:async()=>data};
  };
}

test('8.3.7: missing local shared purchase pauses Pluggy retries without marking reconciliation successful',async()=>{
  const x=fixture();const env={PLUGGY_ENCRYPTION_KEY:crypto.randomBytes(32).toString('base64')};
  try{
    x.repo.saveCredentials(1,'client-test','secret-test',env);
    const previous=x.repo.getItem(1,ITEM).last_reconciled_at;
    const service=createL5Service(x.db,{fetchImpl:v837MockFetch(),env,
      shareService:{syncRecipientProjectionsForOwner(){const e=new Error('Compra de destino inexistente');e.code='SHARE_RECIPIENT_TXN_MISSING';throw e;}}});
    await assert.rejects(service.syncAndReconcile(1,ITEM,{triggerKind:'scheduled'}),{code:'SHARE_RECIPIENT_TXN_MISSING'});
    const item=x.repo.getItem(1,ITEM);
    assert.equal(item.remote_status,'UPDATED');
    assert.equal(item.last_error,'SHARE_RECIPIENT_TXN_MISSING');
    assert.equal(item.auto_sync_enabled,0);
    assert.equal(item.next_sync_at,null);
    assert.equal(item.last_reconciled_at,previous);
    const run=x.db.prepare('SELECT status,error_code FROM pluggy_sync_runs WHERE user_id=1 AND item_id=? ORDER BY id DESC LIMIT 1').get(ITEM);
    assert.equal(run.status,'RECONCILE_FAILED');
    assert.equal(run.error_code,'SHARE_RECIPIENT_TXN_MISSING');
    assert.equal(service.dueItems(new Date('2099-01-01T00:00:00Z')).length,0);
  }finally{x.db.close();}
});

test('8.3.7: successful full processing records final success and schedules next sync',async()=>{
  const x=fixture();const env={PLUGGY_ENCRYPTION_KEY:crypto.randomBytes(32).toString('base64')};
  try{
    x.repo.saveCredentials(1,'client-test','secret-test',env);
    let checkedPrematureSuccess=false;
    const service=createL5Service(x.db,{fetchImpl:v837MockFetch(),env,
      shareService:{syncRecipientProjectionsForOwner(){
        const run=x.db.prepare('SELECT status FROM pluggy_sync_runs WHERE user_id=1 AND item_id=? ORDER BY id DESC LIMIT 1').get(ITEM);
        checkedPrematureSuccess=run.status!=='SUCCESS';
      }}});
    const result=await service.syncAndReconcile(1,ITEM,{triggerKind:'scheduled'});
    assert.equal(checkedPrematureSuccess,true);
    assert.ok(result);
    const item=x.repo.getItem(1,ITEM);
    assert.ok(item.last_reconciled_at);
    assert.ok(item.next_sync_at);
    const run=x.db.prepare('SELECT status,error_code FROM pluggy_sync_runs WHERE user_id=1 AND item_id=? ORDER BY id DESC LIMIT 1').get(ITEM);
    assert.equal(run.status,'SUCCESS');
  }finally{x.db.close();}
});


test('status reconciliation does not silently repair historical midnight dates from older releases',()=>{
  const pending=txn(1,{status:'PENDING',date:'2026-12-29T03:00:00.000Z',
    purchaseDate:'2026-12-29T00:00:00.000Z'});
  const x=fixture([pending]);try{
    const imported=local(x);
    assert.equal(imported.txn_date,'2026-12-29');
    // Simulate a local row written by the pre-8.16.1 parser. The test uses
    // the official financial write guard; no production database is touched.
    const token='old-date-fixture';
    x.db.prepare('INSERT INTO pluggy_financial_write_guards(user_id,local_txn_id,token,created_at) VALUES(?,?,?,?)')
      .run(1,imported.id,token,'2026-12-01');
    const oldRaw={...JSON.parse(imported.raw_json),originalPurchaseDate:'2026-12-28'};
    x.db.prepare('UPDATE transactions SET txn_date=?,raw_json=? WHERE user_id=1 AND id=?')
      .run('2026-12-28',JSON.stringify(oldRaw),imported.id);
    x.db.prepare('DELETE FROM pluggy_financial_write_guards WHERE user_id=1 AND local_txn_id=? AND token=?')
      .run(imported.id,token);
    assert.equal(local(x).txn_date,'2026-12-28');
    const posted=txn(1,{status:'POSTED',date:pending.date,purchaseDate:'2026-12-29T00:00:00.000Z',billId:BILL.id});
    resnapshot(x,[posted]);
    const result=x.db.transaction(()=>x.l5.reconcileExisting(1,ITEM))();
    assert.equal(result.confirmed,1);
    assert.equal(local(x).id,imported.id);
    assert.equal(link(x).bank_status,'POSTED');
    assert.equal(local(x).txn_date,'2026-12-28');
    assert.equal(JSON.parse(local(x).raw_json).originalPurchaseDate,'2026-12-28');
    assert.equal(local(x).due_month,1);
    assert.equal(local(x).due_year,2027);
  }finally{x.db.close();}
});

// 8.16.6 — diffs financeiros confiáveis para a reconciliação direcionada.
test('8.16.6: sync sem novas transacoes entrega escopo vazio ao compartilhamento',async()=>{
  const x=fixture();const env={PLUGGY_ENCRYPTION_KEY:crypto.randomBytes(32).toString('base64')};
  const scopes=[];
  try{
    x.repo.saveCredentials(1,'client-test','secret-test',env);
    const service=createL5Service(x.db,{fetchImpl:v837MockFetch(),env,
      shareService:{syncRecipientProjectionsForOwner(uid,item,options){scopes.push({uid,item,options});return {sources:0};}}});
    const out=await service.syncAndReconcile(1,ITEM,{triggerKind:'manual'});
    assert.equal(out.imported,0);
    assert.equal(scopes.length,1);
    assert.equal(scopes[0].options.source,'pluggy.sync');
    assert.deepEqual(scopes[0].options.txnIds,[]);
  }finally{x.db.close();}
});

test('8.16.6: compra bancária nova gera somente o ID local recém importado',async()=>{
  const x=fixture();const env={PLUGGY_ENCRYPTION_KEY:crypto.randomBytes(32).toString('base64')};
  const scopes=[];
  try{
    x.repo.saveCredentials(1,'client-test','secret-test',env);
    const base=v837MockFetch();
    const fetchImpl=async(url,...args)=>{
      if(new URL(url).pathname==='/v2/transactions')return {ok:true,status:200,json:async()=>({results:[txn(1),txn(2,{status:'POSTED',billId:BILL.id,description:'NOVA'})],next:null})};
      return base(url,...args);
    };
    const service=createL5Service(x.db,{fetchImpl,env,
      shareService:{syncRecipientProjectionsForOwner(uid,item,options){scopes.push(options.txnIds);return {sources:0};}}});
    const out=await service.syncAndReconcile(1,ITEM,{triggerKind:'manual'});
    assert.equal(out.imported,1);
    assert.equal(scopes.length,1);
    assert.equal(scopes[0].length,1);
    const inserted=x.db.prepare('SELECT id FROM transactions WHERE user_id=1 ORDER BY id DESC LIMIT 1').get().id;
    assert.deepEqual(scopes[0],[inserted]);
    assert.deepEqual(out.touchedTxnIds,[inserted]);
  }finally{x.db.close();}
});

test('8.16.6: alteracao de valor existente entrega ID local, sem copiar financeiro remoto',async()=>{
  const x=fixture();const env={PLUGGY_ENCRYPTION_KEY:crypto.randomBytes(32).toString('base64')};
  const scopes=[];const original=local(x).id;
  try{
    x.repo.saveCredentials(1,'client-test','secret-test',env);
    const base=v837MockFetch();
    const fetchImpl=async(url,...args)=>{
      if(new URL(url).pathname==='/bills')return {ok:true,status:200,json:async()=>({results:[{...BILL,dueDate:'2027-02-12'}],totalPages:1})};
      if(new URL(url).pathname==='/v2/transactions')return {ok:true,status:200,json:async()=>({results:[txn(1,{status:'POSTED',amount:15,month:'2027-02',purchaseDate:'2026-12-12T10:00:00Z',billId:BILL.id})],next:null})};
      return base(url,...args);
    };
    const service=createL5Service(x.db,{fetchImpl,env,
      shareService:{syncRecipientProjectionsForOwner(uid,item,options){scopes.push(options.txnIds);return {sources:0};}}});
    const out=await service.syncAndReconcile(1,ITEM,{triggerKind:'manual'});
    assert.equal(out.updated,1);
    assert.deepEqual(scopes,[[original]]);
    assert.equal(local(x).amount_cents,1500);
  }finally{x.db.close();}
});

test('8.16.6: alteração protegida por mês fechado não propaga ID ao compartilhamento',async()=>{
  const x=fixture();const env={PLUGGY_ENCRYPTION_KEY:crypto.randomBytes(32).toString('base64')};
  const scopes=[];
  try{
    x.db.prepare('INSERT INTO closed_months(user_id,month,year) VALUES(1,1,2027)').run();
    x.repo.saveCredentials(1,'client-test','secret-test',env);
    const base=v837MockFetch();
    const fetchImpl=async(url,...args)=>new URL(url).pathname==='/v2/transactions'
      ? {ok:true,status:200,json:async()=>({results:[txn(1,{status:'POSTED',amount:25,billId:BILL.id})],next:null})}
      : base(url,...args);
    const service=createL5Service(x.db,{fetchImpl,env,
      shareService:{syncRecipientProjectionsForOwner(uid,item,options){scopes.push(options.txnIds);return {sources:0};}}});
    const out=await service.syncAndReconcile(1,ITEM,{triggerKind:'manual'});
    assert.equal(out.protectedChanges.length,1);
    assert.deepEqual(scopes,[[]]);
    assert.equal(local(x).amount_cents,1000);
  }finally{x.db.close();}
});
