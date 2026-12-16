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

test('7.8 migration preserves card final and full original purchase timestamp on installment families',()=>{
  const db=makeDb();
  try{
    migratePluggyAll(db);
    for(const table of ['pluggy_installment_groups','pluggy_installment_members']){
      const cols=new Set(db.prepare(`PRAGMA table_info(${table})`).all().map(r=>r.name));
      assert.ok(cols.has('card_last4'),`${table}.card_last4`);
      assert.ok(cols.has('purchase_datetime'),`${table}.purchase_datetime`);
    }
    assert.equal(db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type='index' AND name='idx_pluggy_installment_groups_identity_v780'").get().n,1);
  }finally{db.close();}
});

test('7.8 consolidates a fragmented Pluggy family, preserves explicit allocations and reapplies one compatible rule',()=>{
  const db=makeDb();
  try{
    const purchase='2026-12-14T18:51:06.000Z';
    const description='DROG - GV1             NOVA IGUACU   BRA';
    insertRemote(db,{id:'drog-1',date:'2026-12-14T18:51:06.000Z',month:'2027-01',number:1,total:3,amount:6198,cnpj:'',purchaseDate:purchase,description});
    insertRemote(db,{id:'drog-2',date:'2027-02-02T03:00:00.000Z',month:'2027-02',number:2,total:3,amount:6197,cnpj:'',purchaseDate:purchase,description});
    insertRemote(db,{id:'drog-3',date:'2027-03-02T03:00:00.000Z',month:'2027-03',number:3,total:3,amount:6197,cnpj:'',purchaseDate:purchase,description});

    const stamp='2026-12-16T16:30:56.981Z';
    const insertGroup=db.prepare(`INSERT INTO pluggy_installment_groups
      (user_id,item_id,account_id,card_last4,total_installments,purchase_date,purchase_datetime,merchant_cnpj,merchant_name,description_norm,anchor_amount_cents,anchor_competence_month,confidence,match_source,created_at,updated_at)
      VALUES(1,'item','acc','',3,'2026-12-14',NULL,'','','drog gv1 nova iguacu bra',?,?,0.88,'metadata_anchor',?,?) RETURNING id`);
    const insertMember=db.prepare(`INSERT INTO pluggy_installment_members
      (group_id,user_id,item_id,account_id,card_last4,transaction_id,installment_number,total_installments,number_source,competence_month,purchase_date,purchase_datetime,bank_date,amount_cents,confidence,match_source,first_seen_at,last_seen_at)
      VALUES(?,1,'item','acc','',?,?,3,'reported',?,'2026-12-14',NULL,?,?,0.88,'metadata_anchor',?,?)`);
    const families=[['drog-1',1,'2027-01','2026-12-14',6198],['drog-2',2,'2027-02','2027-02-02',6197],['drog-3',3,'2027-03','2027-03-02',6197]];
    const groupIds=[];
    for(const [tx,number,month,bankDate,amount] of families){
      const groupId=Number(insertGroup.get(amount,month,stamp,stamp).id);
      groupIds.push(groupId);
      insertMember.run(groupId,tx,number,month,bankDate,amount,stamp,stamp);
    }

    const local1=insertLocal(db,{amount:6198,month:1,year:2027});linkRemote(db,'drog-1',local1);
    const local2=insertLocal(db,{amount:6197,month:2,year:2027});linkRemote(db,'drog-2',local2);
    const local3=insertLocal(db,{amount:6197,month:3,year:2027});linkRemote(db,'drog-3',local3);
    db.prepare('INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(1,?,?,?,?)').run(local1,25,6198,stamp);
    db.prepare('INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(1,?,?,?,?)').run(local2,99,6197,stamp);
    db.prepare(`INSERT INTO pluggy_installment_rules(group_id,user_id,from_installment,from_competence_month,split_mode,people_json,source_local_txn_id,created_at,updated_at)
      VALUES(?,1,1,'2027-01','equal','[{"personId":25,"weight":1}]',?,?,?)`).run(groupIds[0],local1,stamp,stamp);

    const service=createInstallmentGroupService(db);
    const result=service.reconcileItem(1,'item');
    assert.equal(result.groupsMerged,2);
    assert.equal(result.ruleConflicts,0);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM pluggy_installment_groups').get().n,1);
    const group=db.prepare('SELECT * FROM pluggy_installment_groups').get();
    assert.equal(group.card_last4,'0111');
    assert.equal(group.purchase_datetime,purchase);
    const members=db.prepare('SELECT installment_number,amount_cents,group_id FROM pluggy_installment_members ORDER BY installment_number').all();
    assert.deepEqual(members.map(r=>[r.installment_number,r.amount_cents]),[[1,6198],[2,6197],[3,6197]]);
    assert.equal(new Set(members.map(r=>r.group_id)).size,1);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM pluggy_installment_rules').get().n,1);

    const alloc1=db.prepare('SELECT person_id,share_cents FROM allocations WHERE transaction_id=?').all(local1);
    const alloc2=db.prepare('SELECT person_id,share_cents FROM allocations WHERE transaction_id=?').all(local2);
    const alloc3=db.prepare('SELECT person_id,share_cents FROM allocations WHERE transaction_id=?').all(local3);
    assert.deepEqual(alloc1.map(r=>[r.person_id,r.share_cents]),[[25,6198]]);
    assert.deepEqual(alloc2.map(r=>[r.person_id,r.share_cents]),[[99,6197]],'decisão explícita da parcela 02/03 deve ser preservada');
    assert.deepEqual(alloc3.map(r=>[r.person_id,r.share_cents]),[[25,6197]],'parcela futura já existente e sem decisão deve receber a regra');

    assert.equal(service.hasFutureForLocalTxn(1,local1),true);
    assert.equal(service.hasFutureForLocalTxn(1,local2),true);
    assert.equal(service.hasFutureForLocalTxn(1,local3),false,'03/03 não pode abrir pergunta de profundidade');
    assert.deepEqual(service.localScopeRows(1,local2).map(r=>r.id),[local2,local3]);
  }finally{db.close();}
});

test('7.8 keeps ambiguous duplicated installment identities separated instead of propagating silently',()=>{
  const db=makeDb();
  try{
    const purchase='2026-12-06T10:30:00.000Z';
    for(const row of [
      {id:'a1-pending',number:1,month:'2027-01',date:'2026-12-06T10:30:00.000Z'},
      {id:'a1-posted',number:1,month:'2027-01',date:'2026-12-07T10:30:00.000Z'},
      {id:'a2',number:2,month:'2027-02',date:'2027-02-02T03:00:00.000Z'}
    ]) insertRemote(db,{...row,total:2,amount:5600,cnpj:'',purchaseDate:purchase,description:'MERCADOLIVRE MERCADOL OSASCO BRA'});
    const service=createInstallmentGroupService(db);
    const result=service.reconcileItem(1,'item');
    assert.ok(result.ambiguousFamilies>=1);
    const grouped=db.prepare(`SELECT group_id,COUNT(*) n,COUNT(DISTINCT installment_number) distinct_n
      FROM pluggy_installment_members GROUP BY group_id`).all();
    assert.ok(grouped.every(r=>r.n<3),'família ambígua inteira não deve virar um único grupo');
    assert.ok(grouped.every(r=>r.n===r.distinct_n),'nenhum grupo automático pode conter duas ocorrências da mesma parcela');
    assert.ok(db.prepare('SELECT COUNT(*) n FROM pluggy_installment_members').get().n<3,'ao menos uma ocorrência ambígua deve permanecer sem vínculo automático');
  }finally{db.close();}
});

test('7.8 known last installment never reports a future allocation scope',()=>{
  const db=makeDb();
  try{
    insertRemote(db,{id:'last-1',date:'2027-01-02',month:'2027-01',number:1,total:2,amount:1000,purchaseDate:'2026-12-02T12:00:00Z'});
    insertRemote(db,{id:'last-2',date:'2027-02-02',month:'2027-02',number:2,total:2,amount:1000,purchaseDate:'2026-12-02T12:00:00Z'});
    const service=createInstallmentGroupService(db);service.reconcileItem(1,'item');
    const first=insertLocal(db,{amount:1000,month:1});linkRemote(db,'last-1',first);
    const last=insertLocal(db,{amount:1000,month:2});linkRemote(db,'last-2',last);
    assert.equal(service.hasFutureForLocalTxn(1,first),true);
    assert.equal(service.hasFutureForLocalTxn(1,last),false);
  }finally{db.close();}
});

test('7.8 refuses to merge a strong family when pre-existing installment rules conflict',()=>{
  const db=makeDb();
  try{
    const purchase='2026-12-20T14:15:16.000Z';
    insertRemote(db,{id:'conflict-1',date:'2026-12-20T14:15:16.000Z',month:'2027-01',number:1,total:2,amount:5000,cnpj:'',purchaseDate:purchase,description:'LOJA CONFLITO'});
    insertRemote(db,{id:'conflict-2',date:'2027-02-02T03:00:00.000Z',month:'2027-02',number:2,total:2,amount:5000,cnpj:'',purchaseDate:purchase,description:'LOJA CONFLITO'});
    const stamp='2026-12-16T17:00:00.000Z';
    const groupStmt=db.prepare(`INSERT INTO pluggy_installment_groups
      (user_id,item_id,account_id,card_last4,total_installments,purchase_date,purchase_datetime,merchant_cnpj,merchant_name,description_norm,anchor_amount_cents,anchor_competence_month,confidence,match_source,created_at,updated_at)
      VALUES(1,'item','acc','0111',2,'2026-12-20',?,'','','loja conflito',5000,?,0.88,'metadata_anchor',?,?) RETURNING id`);
    const memberStmt=db.prepare(`INSERT INTO pluggy_installment_members
      (group_id,user_id,item_id,account_id,card_last4,transaction_id,installment_number,total_installments,number_source,competence_month,purchase_date,purchase_datetime,bank_date,amount_cents,confidence,match_source,first_seen_at,last_seen_at)
      VALUES(?,1,'item','acc','0111',?,?,2,'reported',?,'2026-12-20',?,?,5000,0.88,'metadata_anchor',?,?)`);
    const g1=Number(groupStmt.get(purchase,'2027-01',stamp,stamp).id);
    const g2=Number(groupStmt.get(purchase,'2027-02',stamp,stamp).id);
    memberStmt.run(g1,'conflict-1',1,'2027-01',purchase,'2026-12-20',stamp,stamp);
    memberStmt.run(g2,'conflict-2',2,'2027-02',purchase,'2027-02-02',stamp,stamp);
    const rule=db.prepare(`INSERT INTO pluggy_installment_rules(group_id,user_id,from_installment,from_competence_month,split_mode,people_json,source_local_txn_id,created_at,updated_at)
      VALUES(?,1,?,'2027-01','equal',?,NULL,?,?)`);
    rule.run(g1,1,'[{"personId":25,"weight":1}]',stamp,stamp);
    rule.run(g2,2,'[{"personId":26,"weight":1}]',stamp,stamp);

    const result=createInstallmentGroupService(db).reconcileItem(1,'item');
    assert.equal(result.ruleConflicts,1);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM pluggy_installment_groups').get().n,2);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM pluggy_installment_rules').get().n,2);
  }finally{db.close();}
});
