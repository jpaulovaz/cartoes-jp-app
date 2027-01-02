'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { migratePluggyAll } = require('../../src/pluggy/migrations');
const { createRepository } = require('../../src/pluggy/repository');
const { createCardsService } = require('../../src/services/cards.service');

function dbFixture() {
  const db = new DatabaseSync(':memory:');
  db.transaction = fn => (...args) => {
    db.exec('BEGIN');
    try { const result = fn(...args); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  };
  // This fixture reflects the prerequisites of the consolidated Pluggy chain.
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
  db.prepare('INSERT INTO users(id,name) VALUES(1,?)').run('User 1');
  db.prepare('INSERT INTO users(id,name) VALUES(2,?)').run('User 2');
  const pluggy = createRepository(db);
  pluggy.addItem(1,'item1',{connector:{name:'Banco Demo'},status:'UPDATED',executionStatus:'SUCCESS'},[]);
  db.prepare("INSERT INTO cards(id,user_id,name,active,due_day,close_day,brand) VALUES(10,1,'Z Manual',1,15,8,'visa')").run();
  db.prepare("INSERT INTO cards(id,user_id,name,active,due_day,close_day,brand) VALUES(11,1,'A Vinculado',0,17,9,'visa')").run();
  db.prepare("INSERT INTO cards(id,user_id,name,active,due_day,close_day,brand) VALUES(12,1,'B Manual',0,19,10,'visa')").run();
  db.prepare("INSERT INTO cards(id,user_id,name,active,due_day,close_day,brand) VALUES(13,1,'C Vinculado',1,12,6,'visa')").run();
  db.prepare("INSERT INTO cards(id,user_id,name,active,due_day,close_day,brand) VALUES(99,2,'Outro usuário',1,12,6,'visa')").run();
  const svc = createCardsService({db,normalizeDayNumber:()=>null,normalizeCardBrand:val=>String(val||'').toLowerCase(),findCardByNameForUser:()=>null});
  return {db,pluggy,svc};
}
function snapshot({db,pluggy,accountId='acc1',total=10000.10,available=3800.75,balance=999999}) {
  const id=pluggy.beginRun(1,'item1');
  pluggy.commitSnapshot(1,'item1',id,{connector:{name:'Banco Demo'},status:'UPDATED',executionStatus:'SUCCESS'},
    [{account:{id:accountId,type:'CREDIT',subtype:'CREDIT_CARD',name:'Cartão Demo',number:'xxxx1234',balance,
      creditData:{creditLimit:total,availableCreditLimit:available,brand:'VISA',status:'ACTIVE'}},bills:[],transactions:[]}],1);
  return db.prepare('SELECT * FROM pluggy_accounts WHERE user_id=1 AND account_id=?').get(accountId);
}
test('8.17.0: migration is additive/idempotent and preserves existing available limit', () => {
  const {db} = dbFixture();
  try {
    db.prepare("INSERT INTO pluggy_accounts(user_id,item_id,account_id,available_credit_limit_cents) VALUES(1,'item1','old',5000)").run();
    const { migratePluggyV817 } = require('../../src/pluggy/schema-v817');
    assert.doesNotThrow(()=>migratePluggyV817(db));
    assert.equal(db.prepare("SELECT available_credit_limit_cents FROM pluggy_accounts WHERE account_id='old'").get().available_credit_limit_cents,5000);
    assert.equal(db.prepare("SELECT credit_limit_cents FROM pluggy_accounts WHERE account_id='old'").get().credit_limit_cents,null);
  } finally { db.close(); }
});
test('8.17.0: snapshot persists both Pluggy limits in cents, never the bill balance', () => {
  const {db,pluggy,svc} = dbFixture();
  try {
    const row = snapshot({db,pluggy});
    assert.equal(row.credit_limit_cents,1000010);
    assert.equal(row.available_credit_limit_cents,380075);
    db.prepare("INSERT INTO pluggy_account_links(user_id,item_id,account_id,card_id,updated_at) VALUES(1,'item1','acc1',13,'2027-01-01')").run();
    const cards = svc.getCardsPage(1).cards;
    const linked=cards.find(c=>c.id===13);
    assert.equal(linked.credit_limit_complete,true);
    assert.equal(linked.credit_used_percent,61.99);
    assert.match(linked.credit_total_label,/10\.000,10/);
    assert.match(linked.credit_used_label,/6\.199,35/);
    assert.match(linked.available_limit_label,/3\.800,75/);
    assert.deepEqual(cards.map(c=>c.id),[13,10,11,12]);
    assert.ok(cards.every(c=>c.id!==99),'never mixes other users');
  } finally { db.close(); }
});
test('8.17.0: no total/available reports unknown used, not zero; inconsistent limits have no progress', () => {
  const {db,pluggy,svc}=dbFixture();
  try {
    snapshot({db,pluggy,total:null,available:400});
    db.prepare("INSERT INTO pluggy_account_links(user_id,item_id,account_id,card_id,updated_at) VALUES(1,'item1','acc1',13,'2027-01-01')").run();
    let card=svc.getCardsPage(1).cards.find(c=>c.id===13);
    assert.equal(card.credit_limit_complete,false);
    assert.equal(card.credit_used_label,'');
    assert.equal(card.credit_total_label,'');
    assert.match(card.available_limit_label,/400,00/);
    snapshot({db,pluggy,total:100,available:150});
    card=svc.getCardsPage(1).cards.find(c=>c.id===13);
    assert.equal(card.credit_limit_inconsistent,true);
    assert.equal(card.credit_used_percent,null);
  } finally {db.close();}
});
test('8.17.0: linked order stays before manual for inactive cards, full sorting only on /cards', () => {
  const {db,pluggy,svc}=dbFixture();
  try {
    snapshot({db,pluggy,total:2000,available:1000});
    db.prepare("INSERT INTO pluggy_account_links(user_id,item_id,account_id,card_id,updated_at) VALUES(1,'item1','acc1',11,'2027-01-01')").run();
    const rows=svc.getCardsPage(1).cards;
    assert.equal(rows[0].id,11);
    assert.equal(rows[1].id,13);
    assert.equal(rows[2].id,10);
    assert.equal(rows[3].id,12);
    assert.ok(rows.slice(1).every(c=>!c.pluggy_linked));
  } finally {db.close();}
});
test('8.17.0: wallet uses a single limits block and default Pluggy priority in browser', () => {
  const root=path.resolve(__dirname,'../..');
  const read=file=>fs.readFileSync(path.join(root,file),'utf8');
  const view=read('views/cards.ejs'),js=read('public/cards-wallet.js'),css=read('public/cards-wallet.css');
  assert.match(view,/ap-wallet-limit-track/);
  assert.match(view,/Limite de crédito/);
  assert.match(view,/credit_used_percent/);
  assert.match(view,/<option value="linked">Vinculados primeiro<\/option>/);
  assert.doesNotMatch(view,/<span>Limite disponível<\/span>/);
  assert.match(js,/dataset\.walletOrigin === 'pluggy'/);
  assert.match(css,/\.ap-wallet-limit-values\{/);
});
