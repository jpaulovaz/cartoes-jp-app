'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {createCompetenceResolver}=require('../../src/pluggy/competence-l79');
const {classify}=require('../../src/pluggy/preview-l3');

const ITEM='item-1', ACCOUNT='account-1';
function createDb(){
  const db=new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE pluggy_bills(
      user_id INTEGER,item_id TEXT,account_id TEXT,bill_id TEXT,
      due_date TEXT,closing_date TEXT,total_cents INTEGER,
      PRIMARY KEY(user_id,item_id,account_id,bill_id)
    );
    CREATE TABLE pluggy_transactions(
      user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,
      transaction_date TEXT,description TEXT,amount_cents INTEGER,type TEXT,status TEXT,operation_type TEXT,
      card_last4 TEXT,bill_id TEXT,forecast_month TEXT,installment_number INTEGER,total_installments INTEGER,
      purchase_date TEXT,transaction_datetime TEXT,bill_post_date TEXT,merchant_cnpj TEXT DEFAULT '',merchant_name TEXT DEFAULT '',merchant_business_name TEXT DEFAULT '',
      PRIMARY KEY(user_id,item_id,account_id,transaction_id)
    );
    CREATE TABLE pluggy_installment_groups(
      id INTEGER PRIMARY KEY,user_id INTEGER,item_id TEXT,account_id TEXT,total_installments INTEGER,
      confidence REAL,match_source TEXT
    );
    CREATE TABLE pluggy_installment_members(
      group_id INTEGER,user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,
      installment_number INTEGER,total_installments INTEGER,
      PRIMARY KEY(user_id,item_id,account_id,transaction_id)
    );
  `);
  return db;
}
function bill(db,id,due,close){
  db.prepare('INSERT INTO pluggy_bills VALUES(1,?,?,?,?,?,0)').run(ITEM,ACCOUNT,id,due,close);
}
function row(overrides={}){
  return {
    user_id:1,item_id:ITEM,account_id:ACCOUNT,transaction_id:'tx',
    transaction_date:'2026-12-08T03:00:00.000Z',description:'COMPRA',amount_cents:3601,type:'DEBIT',
    status:'PENDING',operation_type:'PAGAMENTO',card_last4:'0941',bill_id:null,forecast_month:'2026-12',
    installment_number:null,total_installments:null,purchase_date:null,transaction_datetime:'2026-12-08T00:00:00.000Z',
    close_day:7,due_day:14,bill_due_date:null,bill_closing_date:null,
    ...overrides
  };
}
function insertTxn(db,r){
  db.prepare(`INSERT INTO pluggy_transactions
    (user_id,item_id,account_id,transaction_id,transaction_date,description,amount_cents,type,status,operation_type,card_last4,bill_id,forecast_month,installment_number,total_installments,purchase_date,transaction_datetime,bill_post_date,merchant_cnpj,merchant_name,merchant_business_name)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      r.user_id,r.item_id,r.account_id,r.transaction_id,r.transaction_date,r.description,r.amount_cents,r.type,r.status,r.operation_type,
      r.card_last4,r.bill_id,r.forecast_month,r.installment_number,r.total_installments,r.purchase_date,r.transaction_datetime,r.bill_post_date||null,'','',''
    );
}

test('POSTED uses concrete bill due month even when forecast disagrees',()=>{
  const db=createDb();try{
    bill(db,'bill-dec','2026-12-14T00:00:00.000Z','2026-12-07T00:00:00.000Z');
    const r=row({status:'POSTED',bill_id:'bill-dec',bill_due_date:'2026-12-14T00:00:00.000Z',forecast_month:'2027-01'});
    const got=createCompetenceResolver(db).resolve(r);
    assert.equal(got.month,'2026-12');assert.equal(got.source,'posted_bill_due_date');assert.equal(got.forecastMismatch,true);assert.equal(got.ambiguous,false);
  }finally{db.close();}
});

test('Sam Club pattern: PENDING after latest closing moves to next competence and ignores stale forecast',()=>{
  const db=createDb();try{
    bill(db,'bill-dec','2026-12-14T00:00:00.000Z','2026-12-07T00:00:00.000Z');
    const got=createCompetenceResolver(db).resolve(row());
    assert.equal(got.month,'2027-01');assert.equal(got.source,'pending_after_latest_close');assert.equal(got.forecastMismatch,true);assert.equal(got.ambiguous,false);
  }finally{db.close();}
});

test('PENDING inside a known open bill cycle uses that bill due month',()=>{
  const db=createDb();try{
    bill(db,'bill-jan','2027-01-12T00:00:00.000Z','2027-01-04T00:00:00.000Z');
    const got=createCompetenceResolver(db).resolve(row({transaction_date:'2026-12-11T15:00:00Z',forecast_month:'2026-12',close_day:4,due_day:12}));
    assert.equal(got.month,'2027-01');assert.equal(got.source,'pending_known_bill_cycle');assert.equal(got.forecastMismatch,true);
  }finally{db.close();}
});

test('stale historical PENDING too far from known cycle stays ambiguous instead of trusting forecast',()=>{
  const db=createDb();try{
    bill(db,'bill-oct','2026-10-13T00:00:00.000Z','2026-10-01T00:00:00.000Z');
    const got=createCompetenceResolver(db).resolve(row({transaction_date:'2025-12-14T03:00:00.000Z',forecast_month:'2026-01'}));
    assert.equal(got.month,null);assert.equal(got.ambiguous,true);assert.equal(got.source,'historical_pending_before_known_cycle');
  }finally{db.close();}
});

test('installment family projects PENDING installment from POSTED family anchors, not forecast_month',()=>{
  const db=createDb();try{
    bill(db,'bill-dec','2026-12-11T00:00:00.000Z','2026-12-06T00:00:00.000Z');
    db.prepare("INSERT INTO pluggy_installment_groups VALUES(10,1,?,?,10,0.99,'strong_family')").run(ITEM,ACCOUNT);
    const posted=row({transaction_id:'p7',status:'POSTED',bill_id:'bill-dec',forecast_month:'2026-12',installment_number:7,total_installments:10,
      transaction_date:'2026-11-10T03:00:00.000Z',purchase_date:'2026-05-14T00:00:00.000Z',transaction_datetime:'2026-05-14T00:00:00.000Z'});
    const pending=row({transaction_id:'p8',status:'PENDING',bill_id:null,forecast_month:'2026-05',installment_number:8,total_installments:10,
      transaction_date:'2026-12-10T03:00:00.000Z',purchase_date:'2026-05-14T00:00:00.000Z',transaction_datetime:'2026-05-14T00:00:00.000Z',close_day:6,due_day:11});
    insertTxn(db,posted);insertTxn(db,pending);
    db.prepare('INSERT INTO pluggy_installment_members VALUES(10,1,?,?,?,?,?)').run(ITEM,ACCOUNT,'p7',7,10);
    db.prepare('INSERT INTO pluggy_installment_members VALUES(10,1,?,?,?,?,?)').run(ITEM,ACCOUNT,'p8',8,10);
    const got=createCompetenceResolver(db).resolve(pending);
    assert.equal(got.month,'2027-01');assert.equal(got.source,'pending_installment_family');assert.equal(got.forecastMismatch,true);assert.equal(got.ambiguous,false);
  }finally{db.close();}
});

test('duplicate installment numbers make family ambiguous',()=>{
  const db=createDb();try{
    bill(db,'bill-dec','2026-12-11T00:00:00.000Z','2026-12-06T00:00:00.000Z');
    db.prepare("INSERT INTO pluggy_installment_groups VALUES(11,1,?,?,3,0.50,'ambiguous')").run(ITEM,ACCOUNT);
    const a=row({transaction_id:'a',installment_number:2,total_installments:3,transaction_date:'2026-12-10T03:00:00.000Z'});
    const b=row({transaction_id:'b',installment_number:2,total_installments:3,transaction_date:'2026-12-10T03:00:00.000Z'});
    insertTxn(db,a);insertTxn(db,b);
    db.prepare('INSERT INTO pluggy_installment_members VALUES(11,1,?,?,?,?,?)').run(ITEM,ACCOUNT,'a',2,3);
    db.prepare('INSERT INTO pluggy_installment_members VALUES(11,1,?,?,?,?,?)').run(ITEM,ACCOUNT,'b',2,3);
    const got=createCompetenceResolver(db).resolve(a);
    assert.equal(got.month,null);assert.equal(got.source,'duplicate_installment_numbers');assert.equal(got.ambiguous,true);
  }finally{db.close();}
});

test('PAGAMENTO_FATURA operation is payment even when bank sends positive DEBIT',()=>{
  assert.equal(classify({type:'DEBIT',amount_cents:180519,operation_type:'PAGAMENTO_FATURA',description:'PAGAMENTO PIX'}),'payment');
});

test('all-PENDING family uses the current-cycle installment as anchor for future installments',()=>{
  const db=createDb();try{
    bill(db,'bill-dec','2026-12-12T00:00:00.000Z','2026-12-04T00:00:00.000Z');
    db.prepare("INSERT INTO pluggy_installment_groups VALUES(12,1,?,?,3,0.99,'strong_family')").run(ITEM,ACCOUNT);
    const rows=[
      row({transaction_id:'d1',installment_number:1,total_installments:3,forecast_month:'2027-01',transaction_date:'2026-12-14T18:51:06.000Z',purchase_date:'2026-12-14T18:51:06.000Z',transaction_datetime:'2026-12-14T18:51:06.000Z',close_day:4,due_day:12}),
      row({transaction_id:'d2',installment_number:2,total_installments:3,forecast_month:'2027-02',transaction_date:'2027-02-02T03:00:00.000Z',purchase_date:'2026-12-14T18:51:06.000Z',transaction_datetime:'2026-12-14T18:51:06.000Z',close_day:4,due_day:12}),
      row({transaction_id:'d3',installment_number:3,total_installments:3,forecast_month:'2027-03',transaction_date:'2027-03-02T03:00:00.000Z',purchase_date:'2026-12-14T18:51:06.000Z',transaction_datetime:'2026-12-14T18:51:06.000Z',close_day:4,due_day:12})
    ];
    for(const r of rows)insertTxn(db,r);
    for(let n=1;n<=3;n++)db.prepare('INSERT INTO pluggy_installment_members VALUES(12,1,?,?,?,?,?)').run(ITEM,ACCOUNT,`d${n}`,n,3);
    const resolver=createCompetenceResolver(db);
    assert.equal(resolver.resolve(rows[0]).month,'2027-01');
    assert.equal(resolver.resolve(rows[1]).month,'2027-02');
    assert.equal(resolver.resolve(rows[2]).month,'2027-03');
    assert.equal(resolver.resolve(rows[2]).source,'pending_installment_family');
  }finally{db.close();}
});
