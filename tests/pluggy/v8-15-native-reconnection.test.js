'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {createPreviewService,characterize}=require('../../src/pluggy/preview-l3');
const {createRemoteIdBridge}=require('../../src/pluggy/remote-id-bridge');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
function fixture(){
  const db=new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE pluggy_items(user_id INTEGER,item_id TEXT,remote_item_id TEXT,remote_item_changed_at TEXT,last_success_at TEXT);
    CREATE TABLE pluggy_item_account_aliases(user_id INTEGER,local_item_id TEXT,remote_account_id TEXT,local_account_id TEXT,kind TEXT,change_history_id INTEGER);
    CREATE TABLE pluggy_item_transaction_aliases(user_id INTEGER,local_item_id TEXT,remote_account_id TEXT,remote_transaction_id TEXT,local_transaction_id TEXT);
    CREATE TABLE pluggy_item_bill_aliases(user_id INTEGER,local_item_id TEXT,remote_account_id TEXT,remote_bill_id TEXT,local_bill_id TEXT);
    CREATE TABLE pluggy_item_id_change_history(id INTEGER PRIMARY KEY,user_id INTEGER,local_item_id TEXT,new_remote_item_id TEXT,committed_at TEXT);
    CREATE TABLE pluggy_item_replacement_holds(user_id INTEGER,local_item_id TEXT,remote_account_id TEXT,remote_transaction_id TEXT,reason TEXT,review_decision TEXT,reviewed_at TEXT,change_history_id INTEGER);
    CREATE TABLE pluggy_item_replacement_legacy(user_id INTEGER,local_item_id TEXT,kind TEXT,local_account_id TEXT,local_record_id TEXT,last_seen_run_id INTEGER);
    CREATE TABLE pluggy_transactions(user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,transaction_date TEXT,description TEXT,amount_cents INTEGER,type TEXT,status TEXT,operation_type TEXT,card_last4 TEXT,bill_id TEXT,forecast_month TEXT,installment_number INTEGER,total_installments INTEGER,purchase_date TEXT,transaction_datetime TEXT,bill_post_date TEXT);
    CREATE TABLE pluggy_accounts(user_id INTEGER,item_id TEXT,account_id TEXT,name TEXT);
    CREATE TABLE pluggy_account_links(user_id INTEGER,item_id TEXT,account_id TEXT,card_id INTEGER);
    CREATE TABLE cards(user_id INTEGER,id INTEGER,name TEXT,active INTEGER,close_day INTEGER,due_day INTEGER);
    CREATE TABLE pluggy_card_endings(user_id INTEGER,item_id TEXT,account_id TEXT,last4 TEXT,classification TEXT,person_id INTEGER);
    CREATE TABLE people(user_id INTEGER,id INTEGER,name TEXT);
    CREATE TABLE pluggy_bills(user_id INTEGER,item_id TEXT,account_id TEXT,bill_id TEXT,due_date TEXT,closing_date TEXT,total_cents INTEGER);
    CREATE TABLE pluggy_review_decisions(user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,decision TEXT,source_digest TEXT);
    CREATE TABLE pluggy_import_baseline(user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT);
    CREATE TABLE transactions(user_id INTEGER,id INTEGER,card_id INTEGER,txn_date TEXT,description TEXT,amount_cents INTEGER,due_month INTEGER,due_year INTEGER);
    CREATE TABLE pluggy_financial_links(user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,local_txn_id INTEGER,state TEXT);
  `);
  db.prepare('INSERT INTO pluggy_items VALUES(?,?,?,?,?)').run(1,id(1),id(2),'2026-12-30T16:00:00Z','2026-12-30T17:00:00Z');
  db.prepare('INSERT INTO pluggy_item_account_aliases VALUES(?,?,?,?,?,?)').run(1,id(1),id(4),id(3),'credit',1);
  db.prepare('INSERT INTO pluggy_item_id_change_history(user_id,local_item_id,new_remote_item_id,committed_at) VALUES(?,?,?,?)').run(1,id(1),id(2),'2026-12-30T16:00:00Z');
  db.prepare('INSERT INTO pluggy_accounts VALUES(?,?,?,?)').run(1,id(1),id(3),'Cartão');
  db.prepare('INSERT INTO cards VALUES(?,?,?,?,?,?)').run(1,7,'Inter Black',1,5,15);
  db.prepare('INSERT INTO pluggy_account_links VALUES(?,?,?,?)').run(1,id(1),id(3),7);
  db.prepare('INSERT INTO pluggy_card_endings VALUES(?,?,?,?,?,?)').run(1,id(1),id(3),'1234','card',null);
  db.prepare('INSERT INTO pluggy_bills VALUES(?,?,?,?,?,?,?)').run(1,id(1),id(3),id(5),'2027-01-15','2027-01-05',20000);
  function tx(n,date){db.prepare('INSERT INTO pluggy_transactions VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(1,id(1),id(3),id(n),date,'COMPRA',11549,'DEBIT','POSTED','PURCHASE','1234',id(5),'2027-01',null,null,date,null,null);}
  tx(11,'2026-12-28');tx(12,'2027-01-04');tx(13,'2026-12-28');tx(14,'2026-12-28');tx(15,'2026-12-28');
  tx(16,'2027-02-02');
  db.prepare('UPDATE pluggy_transactions SET purchase_date=?,installment_number=2,total_installments=4 WHERE transaction_id=?')
    .run('2026-12-21',id(16));
  db.prepare('INSERT INTO pluggy_item_replacement_holds VALUES(?,?,?,?,?,?,?,?)').run(1,id(1),id(4),id(13),'AMBIGUOUS_HISTORY',null,null,1);
  db.prepare('INSERT INTO pluggy_item_replacement_holds VALUES(?,?,?,?,?,?,?,?)').run(1,id(1),id(4),id(14),'NO_MATCH','ignored','2026-12-30',1);
  db.prepare('INSERT INTO pluggy_item_replacement_holds VALUES(?,?,?,?,?,?,?,?)').run(1,id(1),id(4),id(15),'NO_MATCH','independent','2026-12-30',1);
  return {db,policy:{mode:'auto',scope:'all',reference_month:null,initial_month:null}};
}
test('existing import: historic unmatched and ambiguous rows are review-only, future is automatic',()=>{
  const {db,policy}=fixture();
  const view=createPreviewService(db).preview(1,id(1),policy);
  const byId=new Map(view.rows.map(x=>[x.transaction_id,x]));
  assert.equal(byId.get(id(11)).state,'review');
  assert.equal(byId.get(id(12)).state,'ready');
  assert.equal(byId.get(id(13)).state,'review');
  assert.equal(byId.get(id(16)).state,'review','future bank installment from old purchase must not auto-import');
  assert.equal(byId.get(id(14)).state,'ignored');
  assert.equal(byId.get(id(15)).state,'ready');
  assert.equal(byId.get(id(11)).canInclude,true);
  assert.equal(byId.get(id(13)).autoReady,false);
  assert.equal(byId.get(id(14)).canInclude,false);
  db.close();
});
test('auto/next: prior transactions remain available for manual review without widening auto imports',()=>{
  const {db,policy}=fixture();
  const view=createPreviewService(db).preview(1,id(1),{...policy,scope:'next',reference_month:'2027-01'},
    {state:'review'});
  const ids=new Set(view.rows.map(row=>row.transaction_id));
  assert.ok(ids.has(id(11)),'the past unknown entry must be visible in the regular review');
  assert.ok(ids.has(id(13)),'the ambiguous past entry must remain visible');
  const unknown=view.rows.find(row=>row.transaction_id===id(11));
  assert.equal(unknown.autoReady,false);
  assert.equal(unknown.canInclude,true);
  assert.equal(unknown.scopeEligible,false);
  const full=createPreviewService(db).preview(1,id(1),{...policy,scope:'next',reference_month:'2027-01'});
  assert.equal(full.rows.find(row=>row.transaction_id===id(11)).state,'review');
  assert.equal(full.rows.find(row=>row.transaction_id===id(12)).state,'outside');
  db.close();
});
test('explicit include in the existing import flow overrides historical default without changing policy',()=>{
  const {db,policy}=fixture();
  const resolved=createPreviewService(db);
  const row=db.prepare('SELECT * FROM pluggy_transactions WHERE transaction_id=?').get(id(11));
  row.card_id=7;row.local_card_name='Inter Black';row.classification='card';row.bill_due_date='2027-01-15';row.bill_closing_date='2027-01-05';
  row.decision='include';
  const fingerprint=require('../../src/pluggy/policy-l3').sourceDigest(row);
  row.decision_digest=fingerprint;
  assert.equal(resolved.characterize(row,policy).state,'selected');
  db.close();
});
test('bridge preserves ignored old IDs and approved decisions, while exposing historical candidates',()=>{
  const {db}=fixture();
  const b=createRemoteIdBridge(db,1,id(1));
  assert.equal(b.active,true);
  assert.equal(b.localAccount(id(4)),id(3));
  assert.equal(b.isIgnored(id(4),id(14)),true);
  assert.equal(b.isIgnored(id(4),id(13)),false);
  assert.equal(b.holdReason(id(4),{id:id(13),date:'2026-12-28',amount:115.49,description:'COMPRA'}),'PREEXISTING_HOLD');
  assert.equal(b.holdReason(id(4),{id:id(15),date:'2026-12-28',amount:115.49,description:'COMPRA'}),null);
  assert.equal(b.holdReason(id(4),{id:id(12),date:'2027-01-04',amount:115.49,description:'COMPRA'}),null);
  assert.equal(b.holdReason(id(4),{id:id(17),date:'2027-02-02',amount:115.49,description:'COMPRA',
    creditCardMetadata:{purchaseDate:'2026-12-21',installmentNumber:2,totalInstallments:4}}),
    'LATE_HISTORICAL_BACKFILL');
  db.close();
});
test('UI contains one import and duplicate route, without separate reconnection review UI',()=>{
  const read=f=>fs.readFileSync(path.join(root,f),'utf8');
  const nav=read('views/partials/pluggy/page-nav.ejs');
  const modal=read('views/partials/pluggy/institution-edit-modal.ejs');
  const header=read('views/partials/pluggy/institution-header.ejs');
  const scripts=read('public/pluggy-institution-edit.js');
  const importView=read('views/pluggy-import.ejs');
  assert.match(nav,/\/importacao/);
  assert.match(importView,/Ver lançamentos para conferir/);
  for(const content of [modal,header,scripts]){
    assert.doesNotMatch(content,/data-item-id-review|Revisar pendências da reconexão|Confirmar todas sem candidato local/);
  }
  assert.match(read('src/pluggy/routes.js'),/router\.post\('\/duplicidades\/resolve-bulk'/);
});
