'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {migratePluggyL1}=require('../../src/pluggy/schema');
const {migratePluggyL2}=require('../../src/pluggy/schema-l2');
const {migratePluggyL3}=require('../../src/pluggy/schema-l3');
const {migratePluggyL4}=require('../../src/pluggy/schema-l4');
const {migratePluggyL4A}=require('../../src/pluggy/schema-l4a');
const {createRepository}=require('../../src/pluggy/repository');
const {createLinkService}=require('../../src/pluggy/links');
const {createPolicyService}=require('../../src/pluggy/policy-l3');
const {createPreviewService}=require('../../src/pluggy/preview-l3');
const {createFinanceService}=require('../../src/pluggy/finance-l4');
const {planReset,applyReset}=require('../../src/pluggy/reset-lab-l4a');
const ITEM='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',ACC='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ID=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const REMOTE={id:ITEM,status:'UPDATED',executionStatus:'SUCCESS',connector:{name:'Banco demonstracao'}};
const ACCOUNT={id:ACC,type:'CREDIT',subtype:'CREDIT_CARD',name:'BLACK',number:'1702',creditData:{brand:'MASTERCARD',status:'ACTIVE'}};
const BILL={id:ID(600),dueDate:'2027-08-12',billClosingDate:'2027-08-04',totalAmount:0};
function txn(n,props={}){return {id:ID(n),accountId:ACC,date:'2027-08-02T03:00:00.000Z',
    amount:92,description:'MP ANDREIADESIGN',status:'PENDING',type:'DEBIT',operationType:'PAGAMENTO',
    creditCardMetadata:{cardNumber:'1702',billForecastDate:'2027-08',billId:null,
      installmentNumber:10,totalInstallments:10,purchaseDate:'2026-10-14T18:07:21Z',
      transactionDateTime:'2026-10-14T18:07:21Z',billPostDate:null},...props};}
function dbFixture(txs){
  const db=new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY);INSERT INTO users VALUES(1),(2);
    CREATE TABLE cards(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1,close_day INTEGER,due_day INTEGER,holiday_scope TEXT,brand TEXT,created_at TEXT);
    CREATE TABLE people(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1,is_owner INTEGER DEFAULT 0,status TEXT);
    CREATE TABLE transactions(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,import_id INTEGER,card_id INTEGER,txn_date TEXT,description TEXT,amount_cents INTEGER,card_number TEXT,raw_json TEXT,due_month INTEGER,due_year INTEGER,parent_txn_id INTEGER,recurring_rule_id INTEGER,purchase_category_id INTEGER,created_at TEXT);
    CREATE TABLE allocations(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,transaction_id INTEGER,person_id INTEGER,share_cents INTEGER,created_at TEXT);
    CREATE TABLE closed_months(user_id INTEGER,month INTEGER,year INTEGER);
    INSERT INTO cards(id,user_id,name,active) VALUES(10,1,'Cartao antigo',1),(11,1,'Cartao de teste Pluggy',1),(20,2,'Outro usuario',1);
    INSERT INTO people(id,user_id,name,active) VALUES(1,1,'Pessoa persistente',1);
    INSERT INTO transactions(user_id,card_id,txn_date,description,amount_cents,due_month,due_year,created_at)
       VALUES(1,10,'2026-12-02','COMPRA MANUAL',5000,12,2026,'2026'),(2,20,'2026-12-02','OUTRO USUARIO',123,12,2026,'2026');`);
  db.transaction=fn=>(...args)=>{db.exec('BEGIN');try{const x=fn(...args);db.exec('COMMIT');return x;}catch(e){db.exec('ROLLBACK');throw e;}};
  migratePluggyL1(db);migratePluggyL2(db);migratePluggyL3(db);migratePluggyL4(db);
  migratePluggyL4A(db);migratePluggyL4A(db);
  db.prepare("INSERT INTO pluggy_credentials(user_id,client_id,encrypted_secret,enabled,created_at,updated_at) VALUES(1,'id de teste','secret criptografado',1,'x','x')").run();
  const repo=createRepository(db);
  repo.addItem(1,ITEM,'Inter',REMOTE);
  const run=repo.beginRun(1,ITEM);
  repo.commitSnapshot(1,ITEM,run,REMOTE,[{account:ACCOUNT,bills:[BILL],transactions:txs}],1);
  const links=createLinkService(db);links.accountCardLink(1,ITEM,ACC,11);links.saveEnding(1,ITEM,ACC,'1702','card',1);
  const policies=createPolicyService(db),preview=createPreviewService(db),finance=createFinanceService(db,policies,preview);
  function importAll(){const p=policies.savePolicy(1,ITEM,{scope:'all',mode:'auto'});
    const v=preview.preview(1,ITEM,p);policies.approvePreview(1,ITEM,v.digest,(u,i,q)=>preview.preview(u,i,q));
    const digest=preview.preview(1,ITEM,policies.getPolicy(1,ITEM)).digest;
    return finance.apply(1,ITEM,digest);}
  return {db,repo,links,policies,preview,finance,importAll};
}
test('Pending 10/10 uses original Oct 2026 purchase date but Aug 2027 statement',()=>{
  const x=dbFixture([txn(1)]);try{
    const raw=x.db.prepare('SELECT * FROM pluggy_transactions').get();
    assert.equal(raw.transaction_date,'2027-08-02T03:00:00.000Z');
    assert.equal(raw.purchase_date,'2026-10-14T18:07:21Z');
    assert.equal(raw.transaction_datetime,'2026-10-14T18:07:21Z');
    const row=x.preview.preview(1,ITEM,{scope:'all',mode:'auto'}).rows[0];
    assert.equal(row.original_date,'2026-10-14');assert.equal(row.bank_date,'2027-08-02');
    assert.equal(x.importAll().created,1);
    const purchase=x.db.prepare('SELECT * FROM transactions WHERE user_id=1 AND card_id=11').get();
    assert.equal(purchase.txn_date,'2026-10-14');assert.equal(purchase.due_month,8);assert.equal(purchase.due_year,2027);
    assert.equal(JSON.parse(purchase.raw_json).originalPurchaseDate,'2026-10-14');
    assert.equal(JSON.parse(purchase.raw_json).bankDate,'2027-08-02T03:00:00.000Z');
  }finally{x.db.close();}
});
test('Absent original dates on installment block import, preventing invented future purchase',()=>{
  const r=txn(1);delete r.creditCardMetadata.purchaseDate;delete r.creditCardMetadata.transactionDateTime;
  const x=dbFixture([r]);try{
    const row=x.preview.preview(1,ITEM,{scope:'all',mode:'auto'}).rows[0];
    assert.equal(row.original_date,null);assert.equal(row.canInclude,false);
    assert.equal(x.importAll().created,0);
  }finally{x.db.close();}
});
test('Original purchase survives payment POSTED re-snapshot by ID without duplicating',()=>{
  const x=dbFixture([txn(1)]);try{
    x.importAll();let first=x.db.prepare('SELECT id,txn_date FROM transactions WHERE card_id=11').get();
    const posted=txn(1,{status:'POSTED',date:'2027-08-05T13:00:00Z'});
    posted.creditCardMetadata.billId=BILL.id;
    const run=x.repo.beginRun(1,ITEM);
    x.repo.commitSnapshot(1,ITEM,run,REMOTE,[{account:ACCOUNT,bills:[BILL],transactions:[posted]}],1);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM transactions WHERE card_id=11').get().n,1);
    assert.deepEqual(x.db.prepare('SELECT id,txn_date FROM transactions WHERE card_id=11').get(),first);
  }finally{x.db.close();}
});
test('reset scoped to one user keeps encrypted credentials and manual transactions',()=>{
  const x=dbFixture([txn(1),txn(2,{description:'OUTRA COMPRA PARCELADA'})]);try{
    x.importAll();const c=x.db.prepare('SELECT * FROM pluggy_credentials WHERE user_id=1').get();
    const initial=planReset(x.db,1);
    assert.equal(initial.activePurchases,2);assert.equal(initial.cards.length,1);assert.equal(initial.cards[0].id,11);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM transactions WHERE user_id=1').get().n,3);
    const out=applyReset(x.db,1,{deleteCardIds:[11]});
    assert.equal(out.activePurchases,2);
    assert.deepEqual(x.db.prepare('SELECT * FROM pluggy_credentials WHERE user_id=1').get(),c);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM transactions WHERE user_id=1').get().n,1);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM transactions WHERE user_id=2').get().n,1);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM cards WHERE id=11').get().n,0);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM cards WHERE id=10').get().n,1);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM people WHERE id=1').get().n,1);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM pluggy_items WHERE user_id=1').get().n,0);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM pluggy_financial_links WHERE user_id=1').get().n,0);
  }finally{x.db.close();}
});
test('never delete linked existing card carrying purchases outside Pluggy',()=>{
  const x=dbFixture([txn(1)]);try{
    x.importAll();
    // 7.6.3 persists the Pluggy name on the linked card; free that unique name before deliberately moving the same account to another local card.
    x.db.prepare("UPDATE cards SET name='Cartao de teste Pluggy' WHERE id=11").run();
    x.links.accountCardLink(1,ITEM,ACC,10);
    assert.match(String(planReset(x.db,1).cards[0].blockers),/transactions/);
    assert.throws(()=>planReset(x.db,1,{deleteCardIds:[10]}),/CARD_HAS_OTHER_REFERENCES/);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM transactions WHERE card_id=10').get().n,1);
  }finally{x.db.close();}
});
test('orphaned financial marker aborts destructive reset before any deletion',()=>{
  const x=dbFixture([txn(1)]);try{
    x.db.prepare(`INSERT INTO transactions(user_id,card_id,txn_date,description,amount_cents,raw_json,created_at)
       VALUES(1,11,'2026-12-01','Orfao',900,'{"pluggy":true}','2026')`).run();
    assert.throws(()=>planReset(x.db,1),/ORPHANED_BANK_PURCHASE/);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM pluggy_items').get().n,1);
  }finally{x.db.close();}
});
test('person linked only to Pluggy can be removed only by explicit ID',()=>{
  const x=dbFixture([txn(1)]);try{
    x.importAll();
    const p=planReset(x.db,1);
    assert.equal(p.people.length,1);assert.equal(p.people[0].id,1);
    assert.equal(p.deletePersonIds.length,0);
    const out=applyReset(x.db,1,{deletePersonIds:[1]});
    assert.deepEqual(out.deletePersonIds,[1]);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM people WHERE id=1').get().n,0);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM transactions WHERE card_id=10').get().n,1);
  }finally{x.db.close();}
});
test('person linked to manual expense cannot be deleted through Pluggy reset',()=>{
  const x=dbFixture([txn(1)]);try{
    x.db.prepare("INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(1,1,1,5000,'2026')").run();
    assert.match(String(planReset(x.db,1).people[0].blockers),/allocations/);
    assert.throws(()=>planReset(x.db,1,{deletePersonIds:[1]}),/PERSON_HAS_OTHER_REFERENCES/);
  }finally{x.db.close();}
});
