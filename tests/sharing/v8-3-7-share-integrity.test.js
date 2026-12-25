'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const { DatabaseSync } = require('node:sqlite');

// O teste de domínio não depende do calendário externo. Em instalações completas,
// date-holidays real continua sendo usado pela aplicação.
let restoreLoader = null;
try { require.resolve('date-holidays'); }
catch (_) {
  const originalLoad = Module._load;
  Module._load = function load(request, parent, isMain) {
    if (request === 'date-holidays') return class Holidays { getHolidays() { return []; } };
    return originalLoad.call(this, request, parent, isMain);
  };
  restoreLoader = () => { Module._load = originalLoad; };
}
const { migratePurchaseSharingV800 } = require('../../src/sharing/schema-v800');
const { createPurchaseSharingService } = require('../../src/sharing/service');
if (restoreLoader) restoreLoader();

const EFFECTIVE = '2026-12-18T12:00:00.000Z';

function wrapDb(db) {
  let depth = 0;
  db.transaction = (fn) => (...args) => {
    const level = depth++;
    const savepoint = `share_test_${level}`;
    try {
      if (level === 0) db.exec('BEGIN IMMEDIATE');
      else db.exec(`SAVEPOINT ${savepoint}`);
      const result = fn(...args);
      if (level === 0) db.exec('COMMIT');
      else db.exec(`RELEASE SAVEPOINT ${savepoint}`);
      depth -= 1;
      return result;
    } catch (error) {
      try {
        if (level === 0) db.exec('ROLLBACK');
        else {
          db.exec(`ROLLBACK TO SAVEPOINT ${savepoint}`);
          db.exec(`RELEASE SAVEPOINT ${savepoint}`);
        }
      } catch (_) {}
      depth -= 1;
      throw error;
    }
  };
  return db;
}

function createFixture(options = {}) {
  const db = wrapDb(new DatabaseSync(':memory:'));
  db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,email TEXT,status TEXT DEFAULT 'active');
    CREATE TABLE people(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1,status TEXT DEFAULT 'active',is_owner INTEGER DEFAULT 0,profile_kind TEXT);
    CREATE TABLE cards(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,name TEXT NOT NULL,due_day INTEGER,close_day INTEGER,holiday_scope TEXT,brand TEXT,active INTEGER DEFAULT 1,created_at TEXT,last4 TEXT,UNIQUE(user_id,name));
    CREATE TABLE imports(id INTEGER PRIMARY KEY,user_id INTEGER,card_id INTEGER,month INTEGER,year INTEGER);
    CREATE TABLE purchase_categories(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1);
    CREATE TABLE transactions(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,card_id INTEGER,txn_date TEXT,description TEXT,amount_cents INTEGER,card_number TEXT,raw_json TEXT,due_month INTEGER,due_year INTEGER,import_id INTEGER,parent_txn_id INTEGER,recurring_rule_id INTEGER,purchase_category_id INTEGER,created_at TEXT);
    CREATE TABLE allocations(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,transaction_id INTEGER,person_id INTEGER,share_cents INTEGER,created_at TEXT, FOREIGN KEY(transaction_id) REFERENCES transactions(id));
    CREATE TABLE friendships(id INTEGER PRIMARY KEY,user_low_id INTEGER,user_high_id INTEGER,status TEXT,created_at TEXT,updated_at TEXT);
    CREATE TABLE person_app_links(id INTEGER PRIMARY KEY,owner_user_id INTEGER,person_id INTEGER,linked_user_id INTEGER,created_at TEXT,updated_at TEXT,UNIQUE(owner_user_id,person_id));
    CREATE TABLE app_settings(key TEXT PRIMARY KEY,value TEXT,updated_at TEXT NOT NULL,updated_by_user_id INTEGER);
    CREATE TABLE closed_months(user_id INTEGER,month INTEGER,year INTEGER,closed_at TEXT,PRIMARY KEY(user_id,month,year));
    CREATE TABLE card_statements(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,card_id INTEGER,month INTEGER,year INTEGER,computed_due_date TEXT,override_due_date TEXT,paid_cents INTEGER DEFAULT 0,created_at TEXT,updated_at TEXT,UNIQUE(user_id,card_id,month,year));
    CREATE TABLE pluggy_account_links(user_id INTEGER,item_id TEXT,account_id TEXT,card_id INTEGER,updated_at TEXT);
    CREATE TABLE pluggy_bills(user_id INTEGER,item_id TEXT,account_id TEXT,bill_id TEXT,due_date TEXT,closing_date TEXT,total_cents INTEGER);
    CREATE TABLE pluggy_financial_links(user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,local_txn_id INTEGER,state TEXT,bank_status TEXT,kind TEXT);
    CREATE TABLE pluggy_transactions(user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,card_last4 TEXT,purchase_date TEXT,transaction_date TEXT,transaction_datetime TEXT);
    CREATE TABLE pluggy_installment_members(user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,group_id INTEGER);
    CREATE TABLE pluggy_card_endings(user_id INTEGER,item_id TEXT,account_id TEXT,last4 TEXT,classification TEXT,person_id INTEGER);
  `);
  migratePurchaseSharingV800(db);
  if (options.withAvatars) db.exec(`
    ALTER TABLE users ADD COLUMN profile_photo_url TEXT;
    ALTER TABLE users ADD COLUMN google_photo_url TEXT;
    ALTER TABLE users ADD COLUMN profile_photo_mode TEXT DEFAULT 'default';
    ALTER TABLE people ADD COLUMN photo_url TEXT;
  `);
  db.prepare("UPDATE app_settings SET value=? WHERE key='purchase_sharing_effective_from'").run(EFFECTIVE);
  db.prepare('INSERT INTO users(id,name,email) VALUES(1,?,?),(2,?,?)').run('João', 'j@x', 'Maria', 'm@x');
  db.prepare("INSERT INTO people(id,user_id,name,is_owner,profile_kind) VALUES(10,1,'João',1,'self'),(11,1,'Maria',0,'contact'),(20,2,'Maria',1,'self')").run();
  db.prepare("INSERT INTO person_app_links(id,owner_user_id,person_id,linked_user_id,created_at,updated_at) VALUES(1,1,11,2,'x','x')").run();
  db.prepare("INSERT INTO friendships(id,user_low_id,user_high_id,status) VALUES(1,1,2,'active')").run();
  const ownerCard = Number(db.prepare("INSERT INTO cards(user_id,name,due_day,close_day,holiday_scope,brand,last4) VALUES(1,'Nubank',12,5,'BR','visa','1111')").run().lastInsertRowid);
  const recipientCard = Number(db.prepare("INSERT INTO cards(user_id,name,due_day,close_day,holiday_scope,brand,last4) VALUES(2,'Meu Nubank',20,10,'BR','visa','2222')").run().lastInsertRowid);
  const notifications = [];
  const service = createPurchaseSharingService({
    db,
    nowIso: () => EFFECTIVE,
    createNotification: (notification) => { notifications.push(notification); return notification; },
    resolveCatalogText: (_key, _vars, fallback) => ({ title: fallback.fallbackTitle, body: fallback.fallbackBody }),
    resolvePurchaseCategoryId: (userId, name) => {
      const existing = db.prepare('SELECT id FROM purchase_categories WHERE user_id=? AND name=?').get(userId, name);
      if (existing) return existing.id;
      return Number(db.prepare('INSERT INTO purchase_categories(user_id,name,active) VALUES(?,?,1)').run(userId, name).lastInsertRowid);
    }
  });
  function addSource({ description = 'Mercado', amount = 10000, month = 12, year = 2026, createdAt = '2026-12-18T12:01:00.000Z', recurringRuleId = null } = {}) {
    const id = Number(db.prepare(`INSERT INTO transactions(user_id,card_id,txn_date,description,amount_cents,due_month,due_year,recurring_rule_id,created_at)
      VALUES(1,?,?,?,?,?,?,?,?)`).run(ownerCard, '2026-12-10', description, amount, month, year, recurringRuleId, createdAt).lastInsertRowid);
    db.prepare('INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(1,?,?,?,?)').run(id, 11, amount, EFFECTIVE);
    return id;
  }
  return { db, service, ownerCard, recipientCard, notifications, addSource };
}


function replacedManualFixture() {
  const f=createFixture();
  const sourceId=f.addSource({description:'TEST INSTALLMENT (03/03)',amount:29213,month:2,year:2027});
  const root=Number(f.db.prepare("INSERT INTO transactions(user_id,card_id,txn_date,description,amount_cents,due_month,due_year,created_at) VALUES(2,?,'2026-12-10','MANUAL (01/03)',29213,12,2026,?)")
    .run(f.recipientCard,EFFECTIVE).lastInsertRowid);
  const candidateId=Number(f.db.prepare("INSERT INTO transactions(user_id,card_id,txn_date,description,amount_cents,due_month,due_year,parent_txn_id,created_at) VALUES(2,?,'2026-12-10','MANUAL (03/03)',29213,2,2027,?,?)")
    .run(f.recipientCard,root,EFFECTIVE).lastInsertRowid);
  f.db.prepare('INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(2,?,?,29213,?)').run(candidateId,20,EFFECTIVE);
  f.service.syncForOwner(1,{notify:false});
  const projection=f.service.repo.getProjection(1,sourceId,2);
  assert.equal(projection.state,'duplicate_pending');
  return {...f,sourceId,root,candidateId,projection};
}

test('8.3.7: replacing installment retains original manual snapshot and does not change source centavos',()=>{
  const f=replacedManualFixture();try{
    const active=f.service.resolveDuplicate(2,f.projection.id,'replace_manual',f.candidateId);
    assert.equal(active.state,'active');
    assert.equal(active.recipient_txn_id,f.candidateId);
    assert.equal(active.manual_snapshot.transaction.parent_txn_id,f.root);
    assert.equal(active.manual_snapshot.transaction.amount_cents,29213);
    assert.equal(f.db.prepare('SELECT parent_txn_id FROM transactions WHERE id=?').get(f.candidateId).parent_txn_id,f.root);
    assert.equal(f.db.prepare('SELECT amount_cents FROM transactions WHERE id=?').get(f.sourceId).amount_cents,29213);
  }finally{f.db.close();}
});

test('8.3.7: missing recipient stops before allocation write or projection mutation',()=>{
  const f=replacedManualFixture();try{
    const p=f.service.resolveDuplicate(2,f.projection.id,'replace_manual',f.candidateId);
    f.db.prepare('DELETE FROM allocations WHERE user_id=2 AND transaction_id=?').run(f.candidateId);
    f.db.prepare('DELETE FROM transactions WHERE user_id=2 AND id=?').run(f.candidateId);
    const before=f.service.repo.getProjectionById(p.id);
    assert.throws(()=>f.service.syncForOwner(1,{notify:false}),{code:'SHARE_RECIPIENT_TXN_MISSING'});
    const after=f.service.repo.getProjectionById(p.id);
    assert.equal(after.state,'active');
    assert.equal(after.recipient_txn_id,f.candidateId);
    assert.equal(after.updated_at,before.updated_at);
    assert.equal(f.db.prepare('SELECT COUNT(*) AS count FROM allocations WHERE user_id=2 AND transaction_id=?').get(f.candidateId).count,0);
    assert.equal(f.db.prepare('PRAGMA foreign_key_check').all().length,0);
  }finally{f.db.close();}
});

test('8.3.7: duplicate decision rolls back when materialization event fails',()=>{
  const f=replacedManualFixture();try{
    const original=f.service.repo.addEvent;
    f.service.repo.addEvent=(projection,event,meta)=>{
      if(event==='updated')throw new Error('SIMULATED_EVENT_FAILURE');
      return original(projection,event,meta);
    };
    assert.throws(()=>f.service.resolveDuplicate(2,f.projection.id,'replace_manual',f.candidateId),/SIMULATED_EVENT_FAILURE/);
    const p=f.service.repo.getProjectionById(f.projection.id);
    assert.equal(p.state,'duplicate_pending');
    assert.equal(p.recipient_txn_id,null);
    assert.equal(f.db.prepare('SELECT description FROM transactions WHERE id=?').get(f.candidateId).description,'MANUAL (03/03)');
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM allocations WHERE user_id=2 AND transaction_id=?').get(f.candidateId).n,1);
  }finally{f.db.close();}
});

test('8.3.7: returning replaced manual purchase restores installment parent and allocations',()=>{
  const f=replacedManualFixture();try{
    const p=f.service.resolveDuplicate(2,f.projection.id,'replace_manual',f.candidateId);
    const group=f.service.contest(2,p.id,'single');
    f.service.respondContest(1,group.contestGroupId,'accept');
    const restored=f.db.prepare('SELECT description,parent_txn_id,amount_cents FROM transactions WHERE id=?').get(f.candidateId);
    assert.equal(restored.description,'MANUAL (03/03)');
    assert.equal(restored.parent_txn_id,f.root);
    assert.equal(restored.amount_cents,29213);
    assert.equal(f.service.repo.getProjectionById(p.id).recipient_txn_id,null);
    assert.equal(f.db.prepare('SELECT SUM(share_cents) AS total FROM allocations WHERE transaction_id=?').get(f.candidateId).total,29213);
  }finally{f.db.close();}
});

test('8.3.7: scope-guard checked after expansion in edit, delete and move',()=>{
  const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../../server.runtime.js'),'utf8');
  for(const stmt of [
    /getEditableTransactionScopeRows\(userId, txn, applyScope\);\s*if \(hasProtectedPluggyRows\(userId, targetRows\)\)/,
    /getInstallmentScopeRows\(userId, txn, applyScope\);\s*if \(hasProtectedPluggyRows\(userId, targetRows\)\)/,
    /collectScopedTxnRows\(userId, regularRows, applyScope\) : \[\];\s*if \(hasProtectedPluggyRows\(userId, targetRows\)\)/,
    /if \(hasProtectedPluggyRows\(userId, moveTargets\)\)/,
    /assertNoProtectedFinancialTargets\(userId, uniqueRows\)/
  ]) assert.match(source,stmt);
});


test('8.3.7: show_both decision rolls back when projection materialization event fails',()=>{
  const f=replacedManualFixture();try{
    const original=f.service.repo.addEvent;
    f.service.repo.addEvent=()=>{throw new Error('SIMULATED_EVENT_FAILURE');};
    assert.throws(()=>f.service.resolveDuplicate(2,f.projection.id,'show_both'),/SIMULATED_EVENT_FAILURE/);
    f.service.repo.addEvent=original;
    assert.equal(f.service.repo.getProjectionById(f.projection.id).state,'duplicate_pending');
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM transactions WHERE user_id=2').get().n,2);
  }finally{f.db.close();}
});

test('8.3.7: keep_existing decision rolls back when audit event fails',()=>{
  const f=replacedManualFixture();try{
    const original=f.service.repo.addEvent;
    f.service.repo.addEvent=()=>{throw new Error('SIMULATED_EVENT_FAILURE');};
    assert.throws(()=>f.service.resolveDuplicate(2,f.projection.id,'keep_existing'),/SIMULATED_EVENT_FAILURE/);
    f.service.repo.addEvent=original;
    assert.equal(f.service.repo.getProjectionById(f.projection.id).state,'duplicate_pending');
  }finally{f.db.close();}
});

test('8.3.8: card mapping refuses an orphaned active projection without partial writes',()=>{
  const f=replacedManualFixture();
  try {
    const active=f.service.resolveDuplicate(2,f.projection.id,'replace_manual',f.candidateId);
    const mappingBefore=f.service.repo.getMapping(2,1,f.ownerCard);
    f.db.prepare('DELETE FROM allocations WHERE user_id=2 AND transaction_id=?').run(f.candidateId);
    f.db.prepare('DELETE FROM transactions WHERE user_id=2 AND id=?').run(f.candidateId);
    assert.throws(()=>f.service.setCardMapping(2,1,f.ownerCard,f.recipientCard),{code:'SHARE_RECIPIENT_TXN_MISSING'});
    assert.deepEqual(f.service.repo.getMapping(2,1,f.ownerCard),mappingBefore);
    const after=f.service.repo.getProjectionById(active.id);
    assert.equal(after.state,'active');
    assert.equal(after.recipient_txn_id,f.candidateId);
    assert.equal(f.db.prepare('PRAGMA foreign_key_check').all().length,0);
  } finally {f.db.close();}
});

test('8.3.8: card mapping rollback also restores mapping when projection update fails',()=>{
  const f=createFixture();
  try {
    const sourceId=f.addSource();
    f.service.syncForOwner(1,{notify:false});
    const p=f.service.repo.getProjection(1,sourceId,2);
    const cardBefore=f.db.prepare('SELECT card_id FROM transactions WHERE id=?').get(p.recipient_txn_id).card_id;
    const mappingBefore=f.service.repo.getMapping(2,1,f.ownerCard);
    const update=f.service.repo.updateProjection;
    f.service.repo.updateProjection=()=>{throw new Error('SIMULATED_MAPPING_PROJECTION_FAILURE');};
    assert.throws(()=>f.service.setCardMapping(2,1,f.ownerCard,f.recipientCard),/SIMULATED_MAPPING_PROJECTION_FAILURE/);
    f.service.repo.updateProjection=update;
    assert.deepEqual(f.service.repo.getMapping(2,1,f.ownerCard),mappingBefore);
    assert.equal(f.db.prepare('SELECT card_id FROM transactions WHERE id=?').get(p.recipient_txn_id).card_id,cardBefore);
  } finally {f.db.close();}
});

test('8.3.8: detached_legacy tombstone prevents automatic re-materialization, keeping owner allocation',()=>{
  const f=replacedManualFixture();
  try {
    const active=f.service.resolveDuplicate(2,f.projection.id,'replace_manual',f.candidateId);
    f.db.prepare('DELETE FROM allocations WHERE user_id=2 AND transaction_id=?').run(f.candidateId);
    f.db.prepare('DELETE FROM transactions WHERE user_id=2 AND id=?').run(f.candidateId);
    const ownerBefore=f.db.prepare('SELECT share_cents FROM allocations WHERE user_id=1 AND transaction_id=? AND person_id=11').get(f.sourceId).share_cents;
    // Simula o efeito proposto do FUTURO script de limpeza, sem afetar dados reais.
    const archived=f.service.repo.updateProjection(active.id,{
      state:'detached_legacy',recipientTxnId:null,recipientCardId:null,pending:null,resendStatus:null,detachedAt:EFFECTIVE
    });
    assert.equal(archived.state,'detached_legacy');
    assert.equal(f.service.syncForOwner(1,{notify:false}).created,0);
    assert.equal(f.service.repo.getProjectionById(active.id).state,'detached_legacy');
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM transactions WHERE user_id=2 AND id=?').get(f.candidateId).n,0);
    assert.equal(f.db.prepare('SELECT share_cents FROM allocations WHERE user_id=1 AND transaction_id=? AND person_id=11').get(f.sourceId).share_cents,ownerBefore);
    assert.equal(f.service.previewHistoricalSend(1,[f.sourceId]).processable,0);
  } finally {f.db.close();}
});
