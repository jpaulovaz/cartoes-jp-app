'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { migratePluggyAll } = require('../../src/pluggy/migrations');
const { createRepository } = require('../../src/pluggy/repository');
const { createLinkService } = require('../../src/pluggy/links');
const { holderType, holderLabel, additionalEndings, endingRole, linkedPurchaseRole } = require('../../src/pluggy/card-identity');

function fixture() {
  const db = new DatabaseSync(':memory:');
  db.transaction = fn => (...args) => {
    db.exec('BEGIN');
    try { const result = fn(...args); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  };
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
  db.prepare("INSERT INTO users(id,name) VALUES(1,'Teste'),(2,'Outro usuario')").run();
  const repo = createRepository(db);
  for (const user of [1, 2]) repo.addItem(user,'item1',{connector:{name:'Banco Teste'},status:'UPDATED',executionStatus:'SUCCESS'},[]);
  return { db, repo, links:createLinkService(db) };
}
function sync({db,repo}, {userId=1, holder='MAIN', additionals=['xxxx5678'], ending='1234', accountId='acc1', transactionEnding='5678'}={}) {
  const runId = repo.beginRun(userId,'item1');
  assert.ok(runId);
  const entry = {
    account: {
      id:accountId, type:'CREDIT', subtype:'CREDIT_CARD', name:'Cartão Exemplo',
      number:'xxxx'+ending,
      creditData: {holderType:holder,additionalCards:additionals.map(number=>({number})),brand:'VISA',status:'ACTIVE'}
    },
    bills:[],
    transactions: transactionEnding ? [{id:'tx1',accountId,amount:17.50,date:'2027-01-01',description:'Compra teste',type:'DEBIT',status:'POSTED',creditCardMetadata:{cardNumber:'xxxx'+transactionEnding}}] : []
  };
  repo.commitSnapshot(userId,'item1',runId,{connector:{name:'Banco Teste'},status:'UPDATED',executionStatus:'SUCCESS'},[entry],1);
  return db.prepare('SELECT * FROM pluggy_accounts WHERE user_id=? AND account_id=?').get(userId,accountId);
}

test('8.18.0: holderType keeps only bank-declared MAIN/ADDITIONAL values',()=>{
  assert.equal(holderType('MAIN'),'MAIN');
  assert.equal(holderType(' additional '),'ADDITIONAL');
  for (const value of ['OWNER','VIRTUAL','PHYSICAL','',null,undefined,{}]) assert.equal(holderType(value),null);
  assert.equal(holderLabel('MAIN'),'Principal');
  assert.equal(holderLabel('ADDITIONAL'),'Adicional');
  assert.equal(holderLabel(null),'');
});
test('8.18.0: malformed or absent additional card list cannot create a false label',()=>{
  assert.deepEqual(additionalEndings('["xxxx5678","5678",{"number":"xxxx4321"}]'),['5678','4321']);
  assert.deepEqual(additionalEndings('{malformed'),[]);
  assert.deepEqual(additionalEndings('null'),[]);
  assert.deepEqual(additionalEndings(['12','xxx',null]),[]);
  assert.equal(endingRole({cardLast4:'5678',accountLast4:'1234',additionalCards:'["5678"]'}),'additional');
  assert.equal(endingRole({cardLast4:'9999',accountLast4:'1234',additionalCards:'["5678"]'}),'');
  assert.equal(endingRole({cardLast4:'1234',accountLast4:'1234',additionalCards:'["1234"]',bankHolderType:'MAIN'}),'main');
  assert.equal(endingRole({cardLast4:'1234',accountLast4:'1234',additionalCards:'["1234"]'}),'');
});
test('8.18.0: transaction classification requires bank link and exact bank/local ending',()=>{
  const base={hasFinancialLink:true,receivedShare:false,bankCardLast4:'5678',localCardNumber:'5678',accountLast4:'1234',bankHolderType:'MAIN',additionalCards:'["5678"]'};
  assert.equal(linkedPurchaseRole(base),'additional');
  assert.equal(linkedPurchaseRole({...base,hasFinancialLink:false}),'');
  assert.equal(linkedPurchaseRole({...base,receivedShare:true}),'');
  assert.equal(linkedPurchaseRole({...base,localCardNumber:'9999'}),'');
  assert.equal(linkedPurchaseRole({...base,bankCardLast4:''}),'');
  assert.equal(linkedPurchaseRole({...base,additionalCards:'[]'}),'');
  assert.equal(linkedPurchaseRole({...base,additionalCards:'[]',bankHolderType:'ADDITIONAL',accountLast4:'5678'}),'additional');
  assert.equal(linkedPurchaseRole({...base,additionalCards:'[]',bankHolderType:'MAIN',accountLast4:'5678'}),'main');
});
test('8.18.0: additive migration is idempotent and does not mutate bank rows',()=>{
  const {db}=fixture();
  try {
    db.prepare("INSERT INTO pluggy_accounts(user_id,item_id,account_id,name,additional_cards_json) VALUES(1,'item1','older','Original','[\"7777\"]')").run();
    const {migratePluggyV818}=require('../../src/pluggy/schema-v818');
    migratePluggyV818(db);migratePluggyV818(db);
    const row=db.prepare("SELECT name,holder_type,additional_cards_json FROM pluggy_accounts WHERE account_id='older'").get();
    assert.equal(row.name,'Original');
    assert.equal(row.holder_type,null);
    assert.equal(row.additional_cards_json,'["7777"]');
  } finally {db.close();}
});
test('8.18.0: snapshot stores account holder type; account list and detected endings show evidence',()=>{
  const testDb=fixture(); const {db,links}=testDb;
  try {
    const row=sync(testDb);
    assert.equal(row.holder_type,'MAIN');
    assert.equal(row.additional_cards_json,'["5678"]');
    const account=links.getAccount(1,'item1','acc1');
    assert.equal(account.bank_holder_label,'Principal');
    assert.deepEqual(account.additional_card_endings,['5678']);
    const ends=links.detectEndings(1,'item1','acc1');
    assert.equal(ends.find(e=>e.last4==='5678')?.bank_role,'additional');
    assert.equal(ends.find(e=>e.last4==='1234')?.bank_role,'main');
    assert.equal(links.listAccounts(1,'item1')[0].bank_holder_label,'Principal');
  } finally {db.close();}
});
test('8.18.0: additional account identifies its own card; missing type remains unclassified',()=>{
  const testDb=fixture(); const {db,links}=testDb;
  try {
    sync(testDb,{holder:'ADDITIONAL',additionals:[],ending:'1234',transactionEnding:'1234'});
    assert.equal(links.getAccount(1,'item1','acc1').bank_holder_label,'Adicional');
    assert.equal(links.detectEndings(1,'item1','acc1').find(e=>e.last4==='1234').bank_role,'additional');
    sync(testDb,{holder:null,additionals:[],ending:'1234',transactionEnding:'1234'});
    assert.equal(links.getAccount(1,'item1','acc1').bank_holder_label,'');
    assert.equal(links.detectEndings(1,'item1','acc1').find(e=>e.last4==='1234').bank_role,'');
  } finally {db.close();}
});
test('8.18.0: account and transaction identities are scoped by user/item/account, never merely last four',()=>{
  const testDb=fixture(); const {db,repo}=testDb;
  try {
    sync(testDb,{userId:1});
    sync(testDb,{userId:2,additionals:[],holder:'MAIN'});
    const read=db.prepare(`SELECT pt.card_last4,pca.last4 AS account_last4,pca.additional_cards_json,pca.holder_type
      FROM pluggy_transactions pt JOIN pluggy_accounts pca ON pca.user_id=pt.user_id
      AND pca.item_id=pt.item_id AND pca.account_id=pt.account_id
      WHERE pt.user_id=? AND pt.item_id=? AND pt.account_id=? AND pt.transaction_id='tx1'`);
    const owner=read.get(1,'item1','acc1');
    const other=read.get(2,'item1','acc1');
    assert.equal(linkedPurchaseRole({hasFinancialLink:true,bankCardLast4:owner.card_last4,
      localCardNumber:'5678',accountLast4:owner.account_last4,bankHolderType:owner.holder_type,
      additionalCards:owner.additional_cards_json}),'additional');
    assert.equal(linkedPurchaseRole({hasFinancialLink:true,bankCardLast4:other.card_last4,
      localCardNumber:'5678',accountLast4:other.account_last4,bankHolderType:other.holder_type,
      additionalCards:other.additional_cards_json}),'');
    assert.equal(repo.listAccounts(1,'item1').length,1);
  } finally {db.close();}
});
test('8.18.0: the month page, fragments, details and institution view use one non-financial role',()=>{
  const root=path.resolve(__dirname,'../..');
  const read=name=>fs.readFileSync(path.join(root,name),'utf8');
  const server=read('server.runtime.js'),rows=read('views/partials/month-ledger-rows.ejs'),month=read('views/month.ejs');
  assert.match(server,/LEFT JOIN pluggy_transactions pt ON pt\.user_id=pfl\.user_id/);
  assert.match(server,/LEFT JOIN pluggy_accounts pca ON pca\.user_id=pfl\.user_id/);
  assert.match(server,/linkedPurchaseRole\(/);
  assert.match(server,/pluggy_card_role: t\.pluggy_card_role \|\| ''/);
  assert.match(month,/pluggy_card_role: t\.pluggy_card_role \|\| ''/);
  assert.match(month,/Cartão adicional/);
  assert.match(rows,/t\.pluggy_card_role==='additional'/);
  assert.doesNotMatch(rows,/Cartão virtual|Cartão físico/);
  assert.match(read('views/pluggy-item.ejs'),/a\.bank_holder_label/);
  assert.match(read('views/pluggy-account.ejs'),/e\.bank_role/);
  assert.match(read('public/month-concept.css'),/\.op-month-bank-card-role/);
  assert.match(read('public/month-concept.css'),/html\.dark \.op-month-bank-card-role \{ color: #a9bac8; \}/);
});
