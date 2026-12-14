'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {migratePluggyAll}=require('../../src/pluggy/migrations');
const {createInstallmentGroupService,pairScore}=require('../../src/pluggy/installments-v61');

function makeDb(){
  const db=new DatabaseSync(':memory:');
  db.transaction=fn=>(...args)=>{db.exec('BEGIN');try{const out=fn(...args);db.exec('COMMIT');return out;}catch(error){db.exec('ROLLBACK');throw error;}};
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,email TEXT,status TEXT DEFAULT 'active');
    CREATE TABLE cards(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1,close_day INTEGER,due_day INTEGER,holiday_scope TEXT,brand TEXT,created_at TEXT);
    CREATE TABLE people(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1,is_owner INTEGER DEFAULT 0,status TEXT DEFAULT 'active',profile_kind TEXT);
    CREATE TABLE imports(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,month INTEGER,year INTEGER);
    CREATE TABLE transactions(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,import_id INTEGER,card_id INTEGER,txn_date TEXT,description TEXT,amount_cents INTEGER,card_number TEXT,raw_json TEXT,due_month INTEGER,due_year INTEGER,parent_txn_id INTEGER,recurring_rule_id INTEGER,purchase_category_id INTEGER,created_at TEXT);
    CREATE TABLE allocations(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,transaction_id INTEGER,person_id INTEGER,share_cents INTEGER,created_at TEXT);
    CREATE TABLE closed_months(user_id INTEGER,month INTEGER,year INTEGER);
    CREATE TABLE friendships(id INTEGER PRIMARY KEY AUTOINCREMENT,user_low_id INTEGER,user_high_id INTEGER,status TEXT,created_at TEXT,updated_at TEXT);
    CREATE TABLE person_app_links(owner_user_id INTEGER,person_id INTEGER,linked_user_id INTEGER,created_at TEXT,PRIMARY KEY(owner_user_id,person_id));
    CREATE TABLE notifications(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,type TEXT,title TEXT,body TEXT,href TEXT,related_type TEXT,related_id INTEGER,created_at TEXT);
  `);
  migratePluggyAll(db);
  return db;
}

function insertRemote(db,{id,date,month,number=null,total=3,amount=3333,cnpj='12345678000199',purchaseDate='2027-01-10',description='LOJA EXEMPLO'}={}){
  db.prepare(`INSERT INTO pluggy_transactions
    (user_id,item_id,account_id,transaction_id,transaction_date,description,amount_cents,type,status,operation_type,card_last4,bill_id,forecast_month,installment_number,total_installments,purchase_date,transaction_datetime,bill_post_date,merchant_cnpj,merchant_name,merchant_business_name)
    VALUES(1,'item','acc',?,?,?,?, 'DEBIT','POSTED','PURCHASE','0111',NULL,?,?,?,?,NULL,NULL,?,'Loja Exemplo','Loja Exemplo Ltda')`)
    .run(id,date,description,amount,month,number,total,purchaseDate,cnpj);
}
function insertLocal(db,{amount,month,year=2027}={}){
  return Number(db.prepare(`INSERT INTO transactions(user_id,card_id,txn_date,description,amount_cents,due_month,due_year,created_at)
    VALUES(1,1,'2027-01-10','LOJA EXEMPLO',?,?,?,datetime('now')) RETURNING id`).get(amount,month,year).id);
}
function linkRemote(db,transactionId,localId){
  db.prepare(`INSERT INTO pluggy_financial_links(user_id,item_id,account_id,transaction_id,local_txn_id,state,bank_status,kind,source_digest,imported_at,updated_at)
    VALUES(1,'item','acc',?,?,'active','POSTED','purchase','digest',datetime('now'),datetime('now'))`).run(transactionId,localId);
}

test('6.1 migration adds merchant evidence and inferred installment family tables idempotently',()=>{
  const db=makeDb();
  try{
    migratePluggyAll(db);
    const txnCols=new Set(db.prepare('PRAGMA table_info(pluggy_transactions)').all().map(r=>r.name));
    for(const name of ['merchant_cnpj','merchant_name','merchant_business_name'])assert.ok(txnCols.has(name),name);
    for(const table of ['pluggy_installment_groups','pluggy_installment_members','pluggy_installment_rules']){
      assert.equal(db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type='table' AND name=?").get(table).n,1,table);
    }
  }finally{db.close();}
});

test('6.1 groups installments without requiring identical cents and can infer a missing installment number',()=>{
  const db=makeDb();
  try{
    insertRemote(db,{id:'t1',date:'2027-01-10',month:'2027-01',number:1,amount:3333});
    insertRemote(db,{id:'t2',date:'2027-02-10',month:'2027-02',number:2,amount:3333});
    insertRemote(db,{id:'t3',date:'2027-03-10',month:'2027-03',number:null,amount:3334});
    const service=createInstallmentGroupService(db);
    const outcome=service.reconcileItem(1,'item');
    assert.equal(outcome.groupsCreated,1);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM pluggy_installment_groups').get().n,1);
    const members=db.prepare('SELECT transaction_id,installment_number,number_source FROM pluggy_installment_members ORDER BY transaction_id').all();
    assert.deepEqual(members.map(r=>[r.transaction_id,r.installment_number,r.number_source]),[
      ['t1',1,'reported'],['t2',2,'reported'],['t3',3,'inferred']
    ]);
    const display=service.getRemoteDisplayMeta(1,'item','acc','t3');
    assert.equal(display.installmentNumber,3);
    assert.equal(display.numberSource,'inferred');
  }finally{db.close();}
});

test('6.1 refuses a strong family link when institutional merchant evidence conflicts',()=>{
  const common={accountId:'acc',total:6,number:1,purchaseDate:'2027-01-10',merchantName:'loja exemplo',descriptionNorm:'loja exemplo',amountCents:10000,competenceMonth:'2027-01'};
  assert.equal(pairScore({...common,merchantCnpj:'11111111000111'},{...common,number:2,merchantCnpj:'22222222000122',competenceMonth:'2027-02'}),-1);
});

test('6.1 exact-value rule becomes proportional for future Pluggy installments and closes cent remainder deterministically',()=>{
  const db=makeDb();
  try{
    insertRemote(db,{id:'t1',date:'2027-01-10',month:'2027-01',number:1,amount:3333});
    insertRemote(db,{id:'t2',date:'2027-02-10',month:'2027-02',number:2,amount:3333});
    insertRemote(db,{id:'t3',date:'2027-03-10',month:'2027-03',number:3,amount:3334});
    const service=createInstallmentGroupService(db);service.reconcileItem(1,'item');
    const local1=insertLocal(db,{amount:3333,month:1});linkRemote(db,'t1',local1);
    const local2=insertLocal(db,{amount:3333,month:2});linkRemote(db,'t2',local2);
    assert.equal(service.hasFutureForLocalTxn(1,local1),true);
    assert.deepEqual(service.localScopeRows(1,local1).map(r=>r.id),[local1,local2]);
    const saved=service.saveAllocationRule(1,local1,{personIds:[10,20],splitMode:'exact',shareMap:{10:2000,20:1333}});
    assert.equal(saved.splitMode,'ratio');
    const local3=insertLocal(db,{amount:3334,month:3});linkRemote(db,'t3',local3);
    assert.equal(service.applyRuleToLocalTxn(1,'item','acc','t3',local3,3334,'2027-03'),true);
    const allocations=db.prepare('SELECT person_id,share_cents FROM allocations WHERE user_id=1 AND transaction_id=? ORDER BY person_id').all(local3);
    assert.deepEqual(allocations.map(r=>[r.person_id,r.share_cents]),[[10,2001],[20,1333]]);
    assert.equal(allocations.reduce((sum,r)=>sum+r.share_cents,0),3334);
  }finally{db.close();}
});

test('6.1 equal split rule recalculates each future installment from its actual amount',()=>{
  const db=makeDb();
  try{
    insertRemote(db,{id:'t1',date:'2027-01-10',month:'2027-01',number:1,amount:1000,total:2});
    insertRemote(db,{id:'t2',date:'2027-02-10',month:'2027-02',number:2,amount:1001,total:2});
    const service=createInstallmentGroupService(db);service.reconcileItem(1,'item');
    const local1=insertLocal(db,{amount:1000,month:1});linkRemote(db,'t1',local1);
    service.saveAllocationRule(1,local1,{personIds:[10,20,30],splitMode:'equal'});
    const local2=insertLocal(db,{amount:1001,month:2});linkRemote(db,'t2',local2);
    assert.equal(service.applyRuleToLocalTxn(1,'item','acc','t2',local2,1001,'2027-02'),true);
    const rows=db.prepare('SELECT person_id,share_cents FROM allocations WHERE transaction_id=? ORDER BY person_id').all(local2);
    assert.deepEqual(rows.map(r=>r.share_cents),[334,334,333]);
    assert.equal(rows.reduce((sum,r)=>sum+r.share_cents,0),1001);
  }finally{db.close();}
});
