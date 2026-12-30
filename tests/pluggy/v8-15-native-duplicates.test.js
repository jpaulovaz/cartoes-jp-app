'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {createDuplicateService}=require('../../src/pluggy/duplicates-fin07b1');
const ID='9a50e31a-3005-4e4e-9be6-9294426657e5';
const A='00000000-0000-4000-8000-000000000001';
const B='00000000-0000-4000-8000-000000000002';
function dbFixture(){
  const db=new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT);
    CREATE TABLE cards(user_id INTEGER,id INTEGER,name TEXT);
    CREATE TABLE imports(id INTEGER,user_id INTEGER,year INTEGER,month INTEGER);
    CREATE TABLE transactions(id INTEGER PRIMARY KEY,user_id INTEGER,card_id INTEGER,txn_date TEXT,description TEXT,amount_cents INTEGER,import_id INTEGER,parent_txn_id INTEGER,raw_json TEXT,due_month INTEGER,due_year INTEGER);
    CREATE TABLE pluggy_financial_links(user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,local_txn_id INTEGER,state TEXT);
    CREATE TABLE pluggy_item_replacement_legacy(user_id INTEGER,local_item_id TEXT,kind TEXT,local_account_id TEXT,local_record_id TEXT,last_seen_run_id INTEGER);
    CREATE TABLE pluggy_transactions(user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,description TEXT,amount_cents INTEGER,card_last4 TEXT,purchase_date TEXT,transaction_datetime TEXT,forecast_month TEXT,status TEXT,installment_number INTEGER,total_installments INTEGER);
    CREATE TABLE pluggy_duplicate_cases(id INTEGER PRIMARY KEY,viewer_user_id INTEGER,owner_user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,context TEXT,share_id INTEGER,card_last4 TEXT,local_candidate_txn_id INTEGER,pluggy_local_txn_id INTEGER,status TEXT,decision TEXT,details_json TEXT,detected_at TEXT,updated_at TEXT,resolved_at TEXT,notified_at TEXT);
  `);
  db.prepare('INSERT INTO users VALUES(?,?)').run(1,'Proprietário');
  db.prepare('INSERT INTO cards VALUES(?,?,?)').run(1,7,'Inter Black');
  return db;
}
function row(account=A,remoteId=B){return {user_id:1,item_id:ID,account_id:account,transaction_id:remoteId,
  transaction_date:'2026-12-28',purchase_date:'2026-12-28',amount_cents:11549,
  description:'PICPAY',card_id:7,month:'2027-01',card_last4:'1234'};}
function putLocal(db,id){db.prepare('INSERT INTO transactions VALUES(?,?,?,?,?,?,?,?,?,?,?)')
  .run(id,1,7,'2026-12-28','PICPAY',11549,null,null,'{}',1,2027);}
test('same local Item, different new remote transaction: normal duplicates see preserved Pluggy history',()=>{
  const db=dbFixture();
  putLocal(db,100);
  db.prepare('INSERT INTO pluggy_financial_links VALUES(?,?,?,?,?,?)').run(1,ID,A,'00000000-0000-4000-8000-000000000003',100,'active');
  db.prepare('INSERT INTO pluggy_item_replacement_legacy VALUES(?,?,?,?,?,?)').run(1,ID,'credit',A,'00000000-0000-4000-8000-000000000003',1);
  const service=createDuplicateService(db);
  const got=service.ownerCheck(1,row());
  assert.equal(got.blocked,true);
  assert.equal(got.case.status,'open');
  const detail=JSON.parse(got.case.details_json);
  assert.equal(detail.legacySameItemMatch,true);
  assert.deepEqual(detail.candidateIds,[100]);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM transactions').get().n,1);
  db.close();
});
test('deleted matching manual purchase reopens a prior keep-existing choice safely',()=>{
  const db=dbFixture();
  putLocal(db,44);
  const service=createDuplicateService(db);
  const first=service.ownerCheck(1,row());
  assert.equal(first.blocked,true);
  service.resolve(1,first.case.id,'keep_existing');
  db.prepare('DELETE FROM transactions WHERE id=44').run();
  const after=service.ownerCheck(1,row());
  assert.equal(after.blocked,false);
  const saved=db.prepare('SELECT status,decision FROM pluggy_duplicate_cases WHERE id=?').get(first.case.id);
  assert.equal(saved.decision,'no_longer_match');
  db.close();
});
test('identical manual candidate remains protected until user decides in original duplicates center',()=>{
  const db=dbFixture();
  putLocal(db,44);
  const result=createDuplicateService(db).ownerCheck(1,row());
  assert.equal(result.blocked,true);
  assert.ok(result.case.id>0);
  assert.equal(JSON.parse(result.case.details_json).matches[0].origin,'MANUAL');
  db.close();
});
