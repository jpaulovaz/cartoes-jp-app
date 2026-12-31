'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {migratePluggyL1}=require('../../src/pluggy/schema');
const {migratePluggyL2}=require('../../src/pluggy/schema-l2');
const {migratePluggyL3}=require('../../src/pluggy/schema-l3');
const {migratePluggyL4}=require('../../src/pluggy/schema-l4');
const {createRepository}=require('../../src/pluggy/repository');
const {createLinkService}=require('../../src/pluggy/links');
const {createPolicyService}=require('../../src/pluggy/policy-l3');
const {createPreviewService}=require('../../src/pluggy/preview-l3');
const {createFinanceService,formatBankDate}=require('../../src/pluggy/finance-l4');
const ITEM='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ACC='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const tid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const REMOTE={id:ITEM,status:'UPDATED',executionStatus:'SUCCESS',connector:{name:'Banco teste'}};
const ACCOUNT={id:ACC,type:'CREDIT',subtype:'CREDIT_CARD',name:'BLACK',number:'1702',creditData:{brand:'MASTERCARD',status:'ACTIVE',additionalCards:[{number:'0402'}]}};
const BILL={id:tid(600),dueDate:'2027-01-12',billClosingDate:'2027-01-04',totalAmount:0};
function txn(n,description,amount,other={}){
  return {id:tid(n),accountId:ACC,date:'2026-12-11T15:00:00Z',amount,
    description,status:'POSTED',type:amount<0?'CREDIT':'DEBIT',operationType:'PAGAMENTO',
    creditCardMetadata:{cardNumber:'0402',billForecastDate:'2027-01',billId:BILL.id,
      transactionDateTime:'2026-12-11T15:00:00Z',...other}};
}
function fixture(txs,{person=false,card=true}={}){
  const db=new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY);INSERT INTO users VALUES(1),(2);
    CREATE TABLE cards(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1,close_day INTEGER,due_day INTEGER,holiday_scope TEXT,brand TEXT,created_at TEXT);
    CREATE TABLE people(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1,status TEXT DEFAULT 'active');
    CREATE TABLE transactions(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,import_id INTEGER,card_id INTEGER,txn_date TEXT,description TEXT,amount_cents INTEGER,card_number TEXT,raw_json TEXT,due_month INTEGER,due_year INTEGER,parent_txn_id INTEGER,recurring_rule_id INTEGER,purchase_category_id INTEGER,created_at TEXT);
    CREATE TABLE allocations(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,transaction_id INTEGER,person_id INTEGER,share_cents INTEGER,created_at TEXT);
    CREATE TABLE closed_months(user_id INTEGER,month INTEGER,year INTEGER);
    INSERT INTO transactions(user_id,card_id,txn_date,description,amount_cents,due_month,due_year,created_at) VALUES(1,999,'2026-12-01','LEGADA PDF',200,1,2027,'2026');
  `);
  db.transaction=(fn)=>(...args)=>{db.exec('BEGIN');try{const r=fn(...args);db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};
  migratePluggyL1(db);migratePluggyL2(db);migratePluggyL3(db);migratePluggyL4(db);
  const repo=createRepository(db);
  repo.addItem(1,ITEM,'Inter',REMOTE);
  const run=repo.beginRun(1,ITEM);
  repo.commitSnapshot(1,ITEM,run,REMOTE,[{account:ACCOUNT,bills:[BILL],transactions:txs}],1);
  const link=createLinkService(db);
  let cardId=null,personId=null;
  if(card){
    cardId=Number(db.prepare("INSERT INTO cards(user_id,name,active,close_day) VALUES(1,'Inter',1,4)").run().lastInsertRowid);
    link.accountCardLink(1,ITEM,ACC,cardId);
    if(person)personId=Number(db.prepare("INSERT INTO people(user_id,name,active) VALUES(1,'Pessoa privada',1)").run().lastInsertRowid);
    link.saveEnding(1,ITEM,ACC,'0402','card',personId||'');
  }
  const policy=createPolicyService(db),preview=createPreviewService(db),finance=createFinanceService(db,policy,preview);
  function approve(input={scope:'all',mode:'auto'}){
    const p=policy.savePolicy(1,ITEM,input);
    const v=preview.preview(1,ITEM,p);
    policy.approvePreview(1,ITEM,v.digest,(u,i,c)=>preview.preview(u,i,c));
    return preview.preview(1,ITEM,policy.getPolicy(1,ITEM)).digest;
  }
  return {db,repo,link,policy,preview,finance,cardId,personId,approve};
}
function close(x){x.db.close();}
function count(x){return Number(x.db.prepare('SELECT count(*) n FROM transactions WHERE user_id=1').get().n);}
function list(x){return x.db.prepare('SELECT * FROM transactions WHERE user_id=1 AND card_id<>999 ORDER BY id').all();}
const errorCode=code=>e=>e.code===code;
test('L4 migration idempotent and legacy financial table unchanged',()=>{
  const x=fixture([]);try{
    migratePluggyL4(x.db);migratePluggyL4(x.db);
    assert.equal(count(x),1);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM pluggy_financial_links').get().n,0);
    assert.equal(x.db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type='trigger' AND name LIKE 'trg_pluggy_l4_%'").get().n,2);
  }finally{close(x);}
});
test('financial apply uses current preview digest; forged/stale digest is rejected without a separate approval step',()=>{
  const x=fixture([txn(1,'ÁGUA',2)]);try{
    assert.throws(()=>x.finance.apply(1,ITEM,'bad'),errorCode('L3_POLICY_REQUIRED'));
    let p=x.policy.savePolicy(1,ITEM,{scope:'all',mode:'auto'});
    assert.throws(()=>x.finance.apply(1,ITEM,'bad'),errorCode('L3_PREVIEW_STALE'));
    assert.equal(count(x),1);
    const current=x.preview.preview(1,ITEM,p).digest;
    assert.throws(()=>x.finance.apply(1,ITEM,'old'),errorCode('L3_PREVIEW_STALE'));
    assert.equal(x.finance.summary(1,ITEM).eligible,1);
    assert.equal(count(x),1);
    assert.equal(x.finance.apply(1,ITEM,current).created,1);
    assert.equal(count(x),2);
  }finally{close(x);}
});
test('distinct bank IDs, even matching date/merchant/amount, create independent purchases',()=>{
  const x=fixture([txn(1,'AGUA',2),txn(2,'AGUA',2)],{person:true});try{
    const approved=x.approve();const result=x.finance.apply(1,ITEM,approved);
    assert.equal(result.created,2);assert.equal(list(x).length,2);
    assert.equal(x.db.prepare('SELECT count(*) n FROM allocations WHERE user_id=1').get().n,2);
    const rows=x.db.prepare('SELECT transaction_id FROM pluggy_financial_links ORDER BY transaction_id').all();
    assert.notEqual(rows[0].transaction_id,rows[1].transaction_id);
    assert.equal(x.finance.summary(1,ITEM).already,2);
    const again=x.approve();assert.equal(x.finance.apply(1,ITEM,again).created,0);
  }finally{close(x);}
});
test('ten installments in one bank competence plus compensating credit do not create future installments',()=>{
  const rows=Array.from({length:10},(_,i)=>txn(i+1,'TESTE PARCELADO',173,{installmentNumber:i+1,totalInstallments:10}));
  rows.push(txn(20,'ESTORNO TESTE PARCELADO',-1730));rows[10].operationType='ESTORNO';
  const x=fixture(rows);try{
    const d=x.approve(),out=x.finance.apply(1,ITEM,d);
    assert.equal(out.created,11);
    assert.equal(list(x).reduce((s,r)=>s+r.amount_cents,0),0);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM transactions WHERE due_year=2027 AND due_month=2').get().n,0);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM transactions WHERE due_year=2027 AND due_month=1 AND card_id<>999').get().n,11);
  }finally{close(x);}
});
test('payment of invoice never enters financial purchases, including positive DEBIT PAGAMENTO_FATURA',()=>{
  const data=[txn(1,'PAGTO DEBITO AUTOMATICO',-250),txn(2,'AJUSTE',-3.56),txn(3,'IOF',4),txn(4,'PAGAMENTO PIX',1805.19)];
  data[2].operationType='TARIFA';
  data[3].operationType='PAGAMENTO_FATURA';
  const x=fixture(data);try{
    let d=x.approve();let v=x.finance.summary(1,ITEM);assert.equal(v.eligible,1);
    x.finance.apply(1,ITEM,d);assert.equal(list(x).length,1);
    const credit=x.preview.preview(1,ITEM,x.policy.getPolicy(1,ITEM)).rows.find(r=>r.transaction_id===tid(2));
    x.policy.saveDecision(1,ITEM,ACC,tid(2),'include',credit.fingerprint);
    d=x.approve();x.finance.apply(1,ITEM,d);
    assert.equal(list(x).length,2);
    assert.equal(list(x).filter(r=>r.amount_cents<0).length,1);
  }finally{close(x);}
});
test('PENDING accepted and status tracked; L4 never invents posted or changes bank data',()=>{
  const row=txn(1,'LANÇAMENTO',14);row.status='PENDING';row.creditCardMetadata.billId=null;
  const x=fixture([row]);try{
    const d=x.approve();assert.equal(x.finance.apply(1,ITEM,d).created,1);
    assert.equal(x.db.prepare('SELECT bank_status FROM pluggy_financial_links').get().bank_status,'PENDING');
    assert.equal(list(x)[0].amount_cents,1400);
  }finally{close(x);}
});
test('database triggers block changes to bank financial data and bulk SQL deletes, allocation stays editable',()=>{
  const x=fixture([txn(1,'COMPRA',42)],{person:true});try{
    x.finance.apply(1,ITEM,x.approve());const r=list(x)[0];
    assert.throws(()=>x.db.prepare('UPDATE transactions SET amount_cents=999 WHERE id=?').run(r.id),/PLUGGY_FINANCIAL_IMMUTABLE/);
    assert.throws(()=>x.db.prepare('UPDATE transactions SET purchase_category_id=10 WHERE id=?').run(r.id),/PLUGGY_FINANCIAL_IMMUTABLE/);
    assert.throws(()=>x.db.prepare('DELETE FROM transactions WHERE id=?').run(r.id),/PLUGGY_INDIVIDUAL_DELETE_ONLY/);
    x.db.prepare('UPDATE allocations SET share_cents=21 WHERE transaction_id=?').run(r.id);
    assert.equal(x.db.prepare('SELECT share_cents FROM allocations WHERE transaction_id=?').get(r.id).share_cents,21);
  }finally{close(x);}
});
test('individual exclusion tombstones external ID and restore is explicit, does not re-import in batch',()=>{
  const x=fixture([txn(1,'CAFÉ',20)],{person:true});try{
    let digest=x.approve();x.finance.apply(1,ITEM,digest);const id=list(x)[0].id;
    x.finance.deleteIndividual(1,id);
    assert.equal(list(x).length,0);
    assert.equal(x.db.prepare('SELECT state FROM pluggy_financial_links').get().state,'user_deleted');
    digest=x.approve();const applied=x.finance.apply(1,ITEM,digest);
    assert.equal(applied.created,0);assert.equal(list(x).length,0);
    assert.equal(x.finance.excluded(1,ITEM).length,1);
    x.finance.restore(1,ITEM,ACC,tid(1));
    assert.equal(list(x).length,1);
    assert.notEqual(list(x)[0].id,id);
    assert.equal(x.db.prepare('SELECT state FROM pluggy_financial_links').get().state,'active');
  }finally{close(x);}
});
test('closed months skip imports and prevent individual removal',()=>{
  const x=fixture([txn(1,'PENDENTE',45)]);try{
    x.db.prepare('INSERT INTO closed_months VALUES(1,1,2027)').run();
    let digest=x.approve();assert.equal(x.finance.apply(1,ITEM,digest).created,0);
    assert.equal(x.finance.summary(1,ITEM).closed,1);
    x.db.prepare('DELETE FROM closed_months').run();
    digest=x.approve();x.finance.apply(1,ITEM,digest);
    const id=list(x)[0].id;x.db.prepare('INSERT INTO closed_months VALUES(1,1,2027)').run();
    assert.throws(()=>x.finance.deleteIndividual(1,id),errorCode('L4_CLOSED_MONTH'));
  }finally{close(x);}
});
test('unlinked card and unknown end remain blocked, and cross-user cannot import bank item',()=>{
  const x=fixture([txn(1,'COMPRA',25)],{card:false});try{
    let d=x.approve();assert.equal(x.finance.summary(1,ITEM).eligible,0);
    assert.equal(x.finance.apply(1,ITEM,d).created,0);
    assert.throws(()=>x.finance.apply(2,ITEM,d),errorCode('L3_ITEM_NOT_FOUND'));
    assert.equal(count(x),1);
  }finally{close(x);}
});
test('manual/review mode imports only explicitly selected IDs, not all',()=>{
  const x=fixture([txn(1,'A',10),txn(2,'B',20)]);try{
    x.policy.savePolicy(1,ITEM,{scope:'all',mode:'review'});
    const view=x.preview.preview(1,ITEM,x.policy.getPolicy(1,ITEM));
    const r=view.rows.find(r=>r.transaction_id===tid(2));
    x.policy.saveDecision(1,ITEM,ACC,tid(2),'include',r.fingerprint);
    const d=x.approve({scope:'all',mode:'review'});assert.equal(x.finance.apply(1,ITEM,d).created,1);
    assert.equal(list(x)[0].description,'B');
  }finally{close(x);}
});
test('assigning a person to a card ending is prospective and never rewrites already imported purchases',()=>{
  const x=fixture([txn(1,'SEM PESSOA',10)]);try{
    x.finance.apply(1,ITEM,x.approve());
    const first=list(x)[0];
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM allocations WHERE transaction_id=?').get(first.id).n,0);
    const personId=Number(x.db.prepare("INSERT INTO people(user_id,name,active,status) VALUES(1,'Pessoa futura',1,'active')").run().lastInsertRowid);
    x.link.saveEnding(1,ITEM,ACC,'0402','card',personId);
    const run=x.repo.beginRun(1,ITEM);
    x.repo.commitSnapshot(1,ITEM,run,REMOTE,[{account:ACCOUNT,bills:[BILL],transactions:[txn(1,'SEM PESSOA',10),txn(2,'COM PESSOA',20)]}],1);
    x.finance.apply(1,ITEM,x.approve());
    const rows=list(x);assert.equal(rows.length,2);
    const firstAlloc=x.db.prepare('SELECT * FROM allocations WHERE transaction_id=?').all(rows[0].id);
    const secondAlloc=x.db.prepare('SELECT * FROM allocations WHERE transaction_id=?').all(rows[1].id);
    assert.equal(firstAlloc.length,0);assert.equal(secondAlloc.length,1);assert.equal(secondAlloc[0].person_id,personId);
  }finally{close(x);}
});

test('snapshot change after approval prevents financial writes',()=>{
  const x=fixture([txn(1,'A',10)]);try{
    const old=x.approve();
    const run=x.repo.beginRun(1,ITEM);
    x.repo.commitSnapshot(1,ITEM,run,REMOTE,[{account:ACCOUNT,bills:[BILL],transactions:[txn(1,'A',10),txn(2,'B',20)]}],1);
    assert.throws(()=>x.finance.apply(1,ITEM,old),errorCode('L3_PREVIEW_STALE'));
    assert.equal(count(x),1);
  }finally{close(x);}
});

test('calendar-only bank date retains date and immutable trigger also protects row identity',()=>{
  assert.equal(formatBankDate('2026-12-12'),'2026-12-12');
  assert.equal(formatBankDate('2026-02-30'),null);
  const x=fixture([txn(1,'COMPRA',42)]);try {
    x.finance.apply(1,ITEM,x.approve());
    const r=list(x)[0];
    assert.throws(()=>x.db.prepare('UPDATE transactions SET id=9999 WHERE id=?').run(r.id),/PLUGGY_FINANCIAL_IMMUTABLE/);
    assert.throws(()=>x.db.prepare("UPDATE transactions SET created_at='test' WHERE id=?").run(r.id),/PLUGGY_FINANCIAL_IMMUTABLE/);
  }finally{close(x);}
});


test('UTC midnight placeholder imports correct purchase date without shifting invoice competence',()=>{
  const row=txn(808,'COMPRA CSF',12.99,{transactionDateTime:'2026-12-29T00:00:00.000Z'});
  row.date='2026-12-29T03:00:00.000Z';
  const x=fixture([row]);try{
    assert.equal(x.finance.apply(1,ITEM,x.approve()).created,1);
    const imported=list(x)[0];
    assert.equal(imported.txn_date,'2026-12-29');
    assert.equal(imported.due_month,1);
    assert.equal(imported.due_year,2027);
    const provenance=JSON.parse(imported.raw_json);
    assert.equal(provenance.originalPurchaseDate,'2026-12-29');
    assert.equal(provenance.bankTransactionDateTime,'2026-12-29T00:00:00.000Z');
    assert.equal(provenance.bankDate,'2026-12-29T03:00:00.000Z');
  }finally{close(x);}
});
