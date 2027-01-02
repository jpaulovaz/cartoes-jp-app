'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {migratePluggyAll}=require('../../src/pluggy/migrations');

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
  return db;
}

test('migratePluggyAll aplica a cadeia final na ordem e e idempotente',()=>{
  const db=makeDb();
  try{
    const first=migratePluggyAll(db);
    const second=migratePluggyAll(db);
    assert.deepEqual(first.steps,second.steps);
    assert.deepEqual(first.steps,['L1','L2','L3','L4','L4A','L5','L5.1','L5.2','L6.1','FIN-07B1','FIN-07C1','UI-07E','5.6','5.7','6.1','7.1','7.3.4','7.4.0','7.8.0','7.11.0','7.13.0','7.13.1','8.12.0','8.14.0','8.14.1','8.14.5','8.17.0','8.18.0']);
    assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='idx_pluggy_financial_bank_identity'").get());
    assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='idx_txn_duplicate_lookup'").get());
    assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='idx_pluggy_webhook_events_pending'").get());
    assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='idx_pluggy_webhook_configs_enabled'").get());
    const tables=new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r=>r.name));
    for(const name of ['pluggy_credentials','pluggy_items','pluggy_account_links','pluggy_card_endings','pluggy_import_policies','pluggy_financial_links','pluggy_seen_transactions','pluggy_card_ending_shares','pluggy_duplicate_cases','pluggy_shared_financial_links','pluggy_openfinance_directory_meta','pluggy_openfinance_organisations','pluggy_institution_logo_cache','pluggy_category_catalog','pluggy_category_mappings','pluggy_webhook_events','pluggy_webhook_configs']) assert.ok(tables.has(name),name);
    assert.ok(tables.has('pluggy_reconnection_import_jobs'));
    assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='ux_pluggy_reconnection_import_active'").get());
    const cols=db.prepare('PRAGMA table_info(pluggy_card_ending_shares)').all().map(r=>r.name);
    assert.ok(cols.includes('recipient_card_id'));
    const itemCols=db.prepare('PRAGMA table_info(pluggy_items)').all().map(r=>r.name);
    for(const name of ['institution_name','owner_name','connector_image_url','institution_cnpj','institution_legal_name','institution_friendly_name','institution_custom_name','institution_logo_url','institution_name_source','institution_logo_source','institution_match_source','institution_match_confidence','institution_identity_updated_at']) assert.ok(itemCols.includes(name),name);
    const txCols=db.prepare('PRAGMA table_info(pluggy_transactions)').all().map(r=>r.name);
    assert.ok(txCols.includes('category_name'));
    assert.ok(txCols.includes('category_id'));
    const accountCols=db.prepare('PRAGMA table_info(pluggy_accounts)').all().map(r=>r.name);
    assert.ok(accountCols.includes('level'));
    assert.ok(accountCols.includes('available_credit_limit_cents'));
    assert.ok(accountCols.includes('credit_limit_cents'));
    assert.ok(accountCols.includes('holder_type')); // 8.18.0: bank-declared holder type
    const cardCols=db.prepare('PRAGMA table_info(cards)').all().map(r=>r.name);
    assert.ok(cardCols.includes('last4'));
    for(const name of ['institution_manual_organisation_id','institution_manual_authorisation_server_id','institution_manual_registration_number','institution_manual_legal_name','institution_manual_friendly_name','institution_manual_logo_url','institution_manual_updated_at']) assert.ok(itemCols.includes(name),name);
    const localTxnId=Number(db.prepare("INSERT INTO transactions(user_id,txn_date,description,amount_cents,raw_json,created_at) VALUES(1,'2026-12-01','Teste Pluggy',1000,'{}','x')").run().lastInsertRowid);
    db.prepare(`INSERT INTO pluggy_financial_links(user_id,item_id,account_id,transaction_id,local_txn_id,state,bank_status,kind,source_digest,imported_at,updated_at)
      VALUES(1,'item','account','remote',?,'active','POSTED','purchase','digest','x','x')`).run(localTxnId);
    assert.doesNotThrow(()=>db.prepare('UPDATE transactions SET purchase_category_id=77 WHERE id=?').run(localTxnId));
    assert.throws(()=>db.prepare('UPDATE transactions SET amount_cents=1001 WHERE id=?').run(localTxnId),/PLUGGY_FINANCIAL_IMMUTABLE/);
  }finally{db.close();}
});
