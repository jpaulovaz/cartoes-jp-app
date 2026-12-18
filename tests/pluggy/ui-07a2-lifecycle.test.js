'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {createRepository}=require('../../src/pluggy/repository');

function dbWithLifecycleState(){
  const db=new DatabaseSync(':memory:');
  db.transaction=fn=>(...args)=>{db.exec('BEGIN');try{const out=fn(...args);db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}};
  db.exec(`
    CREATE TABLE pluggy_credentials(user_id INTEGER PRIMARY KEY,client_id TEXT,encrypted_secret TEXT,enabled INTEGER,created_at TEXT,updated_at TEXT);
    CREATE TABLE pluggy_items(user_id INTEGER,item_id TEXT,label TEXT,connector_name TEXT,remote_status TEXT,execution_status TEXT,consent_expires_at TEXT,remote_updated_at TEXT,last_checked_at TEXT,last_success_at TEXT,last_error TEXT,created_at TEXT,updated_at TEXT,PRIMARY KEY(user_id,item_id));
    CREATE TABLE pluggy_accounts(user_id INTEGER,item_id TEXT,account_id TEXT,name TEXT,last4 TEXT,brand TEXT,account_status TEXT,additional_cards_json TEXT,PRIMARY KEY(user_id,item_id,account_id));
    CREATE TABLE pluggy_bills(user_id INTEGER,item_id TEXT,account_id TEXT,bill_id TEXT,due_date TEXT,closing_date TEXT,total_cents INTEGER,PRIMARY KEY(user_id,item_id,account_id,bill_id));
    CREATE TABLE pluggy_transactions(user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,transaction_date TEXT,description TEXT,amount_cents INTEGER,type TEXT,status TEXT,operation_type TEXT,card_last4 TEXT,bill_id TEXT,forecast_month TEXT,installment_number INTEGER,total_installments INTEGER,purchase_date TEXT,transaction_datetime TEXT,bill_post_date TEXT,PRIMARY KEY(user_id,item_id,account_id,transaction_id));
    CREATE TABLE pluggy_sync_runs(id INTEGER PRIMARY KEY,user_id INTEGER,item_id TEXT,status TEXT,started_at TEXT,finished_at TEXT,accounts_count INTEGER,bills_count INTEGER,transactions_count INTEGER,pages_count INTEGER,error_code TEXT,trigger_kind TEXT,imported_count INTEGER,updated_count INTEGER,confirmed_count INTEGER,removed_count INTEGER,review_count INTEGER);
    CREATE TABLE pluggy_account_links(user_id INTEGER,item_id TEXT,account_id TEXT,card_id INTEGER,updated_at TEXT,PRIMARY KEY(user_id,item_id,account_id));
    CREATE TABLE pluggy_card_endings(user_id INTEGER,item_id TEXT,account_id TEXT,last4 TEXT,classification TEXT,person_id INTEGER,manually_added INTEGER,updated_at TEXT,PRIMARY KEY(user_id,item_id,account_id,last4));
    CREATE TABLE pluggy_import_policies(user_id INTEGER,item_id TEXT,scope TEXT,mode TEXT,created_at TEXT,updated_at TEXT,PRIMARY KEY(user_id,item_id));
    CREATE TABLE pluggy_import_baseline(user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,recorded_at TEXT,PRIMARY KEY(user_id,item_id,account_id,transaction_id));
    CREATE TABLE pluggy_review_decisions(user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,decision TEXT,source_digest TEXT,updated_at TEXT,PRIMARY KEY(user_id,item_id,account_id,transaction_id));
    CREATE TABLE pluggy_seen_transactions(user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,first_seen_at TEXT,last_notified_at TEXT,PRIMARY KEY(user_id,item_id,account_id,transaction_id));
    CREATE TABLE pluggy_remote_absences(user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,missing_streak INTEGER,first_missing_at TEXT,last_missing_at TEXT,PRIMARY KEY(user_id,item_id,account_id,transaction_id));
    CREATE TABLE pluggy_reconciliation_queue(id INTEGER PRIMARY KEY,user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,local_txn_id INTEGER,issue_type TEXT,status TEXT,source_digest TEXT,details_json TEXT,detected_at TEXT,updated_at TEXT,resolved_at TEXT);
    CREATE TABLE pluggy_duplicate_cases(id INTEGER PRIMARY KEY,viewer_user_id INTEGER,owner_user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,context TEXT,share_id INTEGER,status TEXT,decision TEXT,updated_at TEXT,resolved_at TEXT);
    CREATE TABLE pluggy_financial_links(user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,local_txn_id INTEGER,state TEXT,bank_status TEXT,kind TEXT,source_digest TEXT,imported_at TEXT,updated_at TEXT,deleted_at TEXT,PRIMARY KEY(user_id,item_id,account_id,transaction_id));
    CREATE TABLE pluggy_audit_events(id INTEGER PRIMARY KEY,user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,local_txn_id INTEGER,event_type TEXT,before_json TEXT,after_json TEXT,created_at TEXT);
    CREATE TABLE transactions(id INTEGER PRIMARY KEY,user_id INTEGER,description TEXT);
  `);
  const stamp='2026-12-11T23:00:00Z';
  db.prepare("INSERT INTO pluggy_credentials VALUES(1,'client','secret',1,?,?)").run(stamp,stamp);
  db.prepare("INSERT INTO pluggy_items(user_id,item_id,label,created_at,updated_at) VALUES(1,'item-x','Banco X',?,?)").run(stamp,stamp);
  db.prepare("INSERT INTO pluggy_accounts(user_id,item_id,account_id,name,additional_cards_json) VALUES(1,'item-x','acc-x','BLACK','[]')").run();
  db.prepare("INSERT INTO pluggy_bills(user_id,item_id,account_id,bill_id) VALUES(1,'item-x','acc-x','bill-x')").run();
  db.prepare("INSERT INTO pluggy_transactions(user_id,item_id,account_id,transaction_id,description,amount_cents) VALUES(1,'item-x','acc-x','remote-x','Compra',1000)").run();
  db.prepare("INSERT INTO pluggy_sync_runs VALUES(1,1,'item-x','SUCCESS',?,NULL,1,1,1,1,'','manual',0,0,0,0,0)").run(stamp);
  db.prepare("INSERT INTO pluggy_account_links VALUES(1,'item-x','acc-x',9,?)").run(stamp);
  db.prepare("INSERT INTO pluggy_card_endings VALUES(1,'item-x','acc-x','1234','card',7,0,?)").run(stamp);
  db.prepare("INSERT INTO pluggy_import_policies(user_id,item_id,scope,mode,created_at,updated_at) VALUES(1,'item-x','all','auto',?,?)").run(stamp,stamp);
  db.prepare("INSERT INTO pluggy_import_baseline VALUES(1,'item-x','acc-x','remote-x',?)").run(stamp);
  db.prepare("INSERT INTO pluggy_review_decisions VALUES(1,'item-x','acc-x','remote-x','include','d',?)").run(stamp);
  db.prepare("INSERT INTO pluggy_seen_transactions VALUES(1,'item-x','acc-x','remote-x',?,NULL)").run(stamp);
  db.prepare("INSERT INTO pluggy_remote_absences VALUES(1,'item-x','acc-x','remote-x',1,?,?)").run(stamp,stamp);
  db.prepare("INSERT INTO pluggy_reconciliation_queue VALUES(1,1,'item-x','acc-x','remote-x',500,'closed_month_change','open','d','{}',?, ?,NULL)").run(stamp,stamp);
  db.prepare("INSERT INTO pluggy_duplicate_cases VALUES(1,1,1,'item-x','acc-x','remote-x','owner',0,'open',NULL,?,NULL)").run(stamp);
  db.prepare("INSERT INTO transactions VALUES(500,1,'Compra Via Pluggy')").run();
  db.prepare("INSERT INTO pluggy_financial_links VALUES(1,'item-x','acc-x','remote-x',500,'active','POSTED','purchase','d',?,?,NULL)").run(stamp,stamp);
  db.prepare("INSERT INTO pluggy_audit_events VALUES(1,1,'item-x','acc-x','remote-x',500,'imported',NULL,NULL,?)").run(stamp);
  return db;
}

test('UI-07A2 removes operational institution state but preserves credentials and imported financial provenance',()=>{
  const db=dbWithLifecycleState();
  const repo=createRepository(db);
  assert.equal(repo.removeItem(1,'item-x'),true);
  assert.equal(repo.getItem(1,'item-x'),undefined);
  for(const table of ['pluggy_accounts','pluggy_bills','pluggy_transactions','pluggy_sync_runs','pluggy_account_links','pluggy_card_endings','pluggy_import_policies','pluggy_import_baseline','pluggy_review_decisions','pluggy_seen_transactions','pluggy_remote_absences']){
    assert.equal(Number(db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE user_id=1`).get().n),0,table);
  }
  assert.equal(Number(db.prepare("SELECT COUNT(*) AS n FROM pluggy_credentials WHERE user_id=1").get().n),1);
  assert.equal(Number(db.prepare("SELECT COUNT(*) AS n FROM transactions WHERE user_id=1 AND id=500").get().n),1);
  assert.equal(Number(db.prepare("SELECT COUNT(*) AS n FROM pluggy_financial_links WHERE user_id=1 AND local_txn_id=500").get().n),1);
  assert.equal(Number(db.prepare("SELECT COUNT(*) AS n FROM pluggy_audit_events WHERE user_id=1 AND local_txn_id=500").get().n),1);
  assert.equal(db.prepare("SELECT status FROM pluggy_reconciliation_queue WHERE id=1").get().status,'resolved');
  assert.equal(db.prepare("SELECT status FROM pluggy_duplicate_cases WHERE id=1").get().status,'resolved');
  db.close();
});

test('UI-07A2 consolidates add institution in a modal and exposes safe lifecycle actions',()=>{
  const root=path.join(__dirname,'../..');
  const pluggy=fs.readFileSync(path.join(root,'views/pluggy.ejs'),'utf8');
  const item=fs.readFileSync(path.join(root,'views/pluggy-item.ejs'),'utf8');
  const shares=fs.readFileSync(path.join(root,'views/pluggy-shares.ejs'),'utf8');
  const routes=fs.readFileSync(path.join(root,'src/pluggy/routes.js'),'utf8');
  assert.match(pluggy,/data-pluggy-add-modal/);
  assert.match(pluggy,/data-pluggy-add-open/);
  assert.doesNotMatch(pluggy,/Adicionar outra instituição pelo Item ID/);
  assert.doesNotMatch(pluggy,/href="#nova-conexao"/);
  assert.match(item,/Remover instituição/);
  assert.match(shares,/Reconciliar compras/);
  assert.doesNotMatch(shares,/\/pluggy\/shares\/<%= share\.id %>\/leave/);
  assert.match(routes,/\/items\/:itemId\/remove/);
  assert.match(routes,/\/shares\/:shareId\/leave/);
  assert.match(routes,/Esse fluxo foi substituído pelo compartilhamento por compra/);
});
