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
    PRAGMA foreign_keys=OFF;
    CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,email TEXT,status TEXT DEFAULT 'active');
    CREATE TABLE people(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1,status TEXT DEFAULT 'active',is_owner INTEGER DEFAULT 0,profile_kind TEXT);
    CREATE TABLE cards(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,name TEXT NOT NULL,due_day INTEGER,close_day INTEGER,holiday_scope TEXT,brand TEXT,active INTEGER DEFAULT 1,created_at TEXT,last4 TEXT,UNIQUE(user_id,name));
    CREATE TABLE imports(id INTEGER PRIMARY KEY,user_id INTEGER,card_id INTEGER,month INTEGER,year INTEGER);
    CREATE TABLE purchase_categories(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1);
    CREATE TABLE transactions(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,card_id INTEGER,txn_date TEXT,description TEXT,amount_cents INTEGER,card_number TEXT,raw_json TEXT,due_month INTEGER,due_year INTEGER,import_id INTEGER,parent_txn_id INTEGER,recurring_rule_id INTEGER,purchase_category_id INTEGER,created_at TEXT);
    CREATE TABLE allocations(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,transaction_id INTEGER,person_id INTEGER,share_cents INTEGER,created_at TEXT);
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



test('8.0.64: contestacoes pendentes sao listadas por grupo do titular, com o grupo da notificacao primeiro', () => {
  const f = createFixture({ withAvatars: true });
  f.db.prepare("UPDATE people SET photo_url='/uploads/contato.jpg' WHERE id=11").run();
  const a=f.addSource({ description: 'Mercado', amount: 19850 });
  const b=f.addSource({ description: 'Farmacia', amount: 12790 });
  f.service.syncForOwner(1, { notify:false });
  const pa=f.service.repo.getProjection(1,a,2);
  const pb=f.service.repo.getProjection(1,b,2);
  const ga=f.service.contest(2,pa.id,'single').contestGroupId;
  const gb=f.service.contest(2,pb.id,'single').contestGroupId;
  assert.notEqual(ga,gb);
  const view=f.service.getPendingContestReviews(1,gb);
  assert.equal(view.pendingCount,2);
  assert.deepEqual(view.groups.map((g)=>g.groupId),[gb,ga]);
  assert.equal(view.groups[0].summary.totalCents,12790);
  assert.equal(view.groups[0].summary.cardLabel,'Nubank');
  assert.equal(view.groups[0].recipientAvatar,'/uploads/contato.jpg');
  assert.equal(f.service.getPendingContestReviews(2,gb),null,'destinatario nao acessa decisao do titular');
  assert.equal(f.service.getPendingResendReviews(2,gb),null,'contestacao nao e reenvio');
  f.service.respondContest(1,ga,'reject');
  assert.equal(f.service.getNextContestReviewGroupId(1),gb);
  f.service.respondContest(1,gb,'reject');
  assert.equal(f.service.getNextContestReviewGroupId(1),null);
  assert.equal(f.service.getPendingContestReviews(1,gb),null);
});

test('8.0.64: reenvios pertencem ao destinatario e decisoes continuam por grupo', () => {
  const f = createFixture({ withAvatars: true });
  f.db.prepare("UPDATE users SET profile_photo_url='/uploads/titular.jpg',profile_photo_mode='manual' WHERE id=1").run();
  const a=f.addSource({description:'A',amount:4000});
  const b=f.addSource({description:'B',amount:6000});
  f.service.syncForOwner(1,{notify:false});
  const ga=f.service.contest(2,f.service.repo.getProjection(1,a,2).id,'single').contestGroupId;
  const gb=f.service.contest(2,f.service.repo.getProjection(1,b,2).id,'single').contestGroupId;
  f.service.respondContest(1,ga,'reject');
  f.service.respondContest(1,gb,'reject');
  f.service.requestResend(1,ga);
  f.service.requestResend(1,gb);
  const view=f.service.getPendingResendReviews(2,gb);
  assert.equal(view.pendingCount,2);
  assert.deepEqual(view.groups.map((g)=>g.groupId),[gb,ga]);
  assert.equal(view.groups[0].ownerAvatar,'/uploads/titular.jpg');
  assert.equal(view.groups[0].summary.totalCents,6000);
  assert.equal(f.service.getPendingResendReviews(1,gb),null,'titular nao decide o reenvio');
  assert.equal(f.service.getPendingContestReviews(1,gb),null);
  f.service.respondResend(2,ga,'reject');
  assert.equal(f.service.getNextResendReviewGroupId(2),gb);
  assert.equal(f.service.getPendingResendReviews(2,ga),null);
  f.service.respondResend(2,gb,'reject');
  assert.equal(f.service.getNextResendReviewGroupId(2),null);
});

test('8.0.64: resumo agrega centavos do grupo e identifica competencias diferentes', () => {
  const f=createFixture();
  const a=f.addSource({description:'Recorrente 1',amount:12001,month:12,year:2026,recurringRuleId:887});
  const b=f.addSource({description:'Recorrente 2',amount:24002,month:1,year:2027,recurringRuleId:887});
  f.service.syncForOwner(1,{notify:false});
  const projection=f.service.repo.getProjection(1,a,2);
  const group=f.service.contest(2,projection.id,'future');
  const view=f.service.getPendingContestReviews(1,group.contestGroupId);
  assert.ok(view);
  assert.equal(view.groups[0].summary.totalCents,36003);
  assert.equal(view.groups[0].summary.purchaseCount,2);
  assert.equal(view.groups[0].summary.monthLabel,'Várias competências');
  assert.equal(view.pendingCount,1,'duas compras do mesmo grupo nao viram duas decisoes');
});

test('8.0.65: pontos de atencao contam GRUPOS do titular e do destinatario, sem restringir competencia', () => {
  const f = createFixture();
  const a = f.addSource({ description:'Compra A', amount:12345, month:12, year:2026 });
  const b = f.addSource({ description:'Compra B', amount:6789, month:1, year:2027 });
  f.service.syncForOwner(1, { notify:false });
  const ga = f.service.contest(2, f.service.repo.getProjection(1,a,2).id, 'single').contestGroupId;
  const gb = f.service.contest(2, f.service.repo.getProjection(1,b,2).id, 'single').contestGroupId;
  assert.deepEqual(f.service.getContestAttentionSummary(1), { pendingCount:2, firstGroupId:ga });
  assert.deepEqual(f.service.getContestAttentionSummary(2), { pendingCount:0, firstGroupId:null });
  assert.deepEqual(f.service.getResendAttentionSummary(2), { pendingCount:0, firstGroupId:null });
  f.service.respondContest(1, ga, 'reject');
  assert.deepEqual(f.service.getContestAttentionSummary(1), { pendingCount:1, firstGroupId:gb });
  f.service.requestResend(1, ga);
  assert.deepEqual(f.service.getResendAttentionSummary(2), { pendingCount:1, firstGroupId:ga });
  assert.deepEqual(f.service.getResendAttentionSummary(1), { pendingCount:0, firstGroupId:null });
  f.service.respondResend(2, ga, 'reject');
  assert.deepEqual(f.service.getResendAttentionSummary(2), { pendingCount:0, firstGroupId:null });
  f.service.respondContest(1, gb, 'reject');
  assert.deepEqual(f.service.getContestAttentionSummary(1), { pendingCount:0, firstGroupId:null });
});
