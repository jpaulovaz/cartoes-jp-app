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

test('8.0.0 materializa, sincroniza, mapeia e respeita mês fechado', () => {
  const f = createFixture();
  const sourceId = f.addSource({ amount: 10000 });
  const first = f.service.syncForOwner(1, { notify: true });
  assert.equal(first.created, 1);
  let projection = f.service.repo.getProjection(1, sourceId, 2);
  assert.equal(projection.state, 'active');
  assert.ok(projection.synthetic_card_id);
  assert.equal(f.notifications.length, 1);

  f.service.setCardMapping(2, 1, f.ownerCard, f.recipientCard);
  projection = f.service.repo.getProjection(1, sourceId, 2);
  let recipient = f.db.prepare('SELECT card_id,due_month,due_year,amount_cents FROM transactions WHERE user_id=2 AND id=?').get(projection.recipient_txn_id);
  assert.equal(recipient.card_id, f.recipientCard);
  assert.deepEqual([recipient.due_month, recipient.due_year], [12, 2026]);

  f.db.prepare("INSERT INTO closed_months(user_id,month,year,closed_at) VALUES(2,12,2026,'x')").run();
  f.db.prepare('UPDATE transactions SET amount_cents=13000 WHERE user_id=1 AND id=?').run(sourceId);
  f.db.prepare('UPDATE allocations SET share_cents=13000 WHERE user_id=1 AND transaction_id=? AND person_id=11').run(sourceId);
  f.service.syncForOwner(1, { notify: false });
  projection = f.service.repo.getProjection(1, sourceId, 2);
  assert.equal(projection.state, 'source_change_pending');
  recipient = f.db.prepare('SELECT amount_cents FROM transactions WHERE user_id=2 AND id=?').get(projection.recipient_txn_id);
  assert.equal(recipient.amount_cents, 10000);

  f.db.prepare('DELETE FROM closed_months WHERE user_id=2 AND month=12 AND year=2026').run();
  assert.equal(f.service.applyPendingForUser(2).applied, 1);
  projection = f.service.repo.getProjection(1, sourceId, 2);
  recipient = f.db.prepare('SELECT amount_cents FROM transactions WHERE user_id=2 AND id=?').get(projection.recipient_txn_id);
  assert.equal(recipient.amount_cents, 13000);
});

test('8.0.0 não envia histórico automaticamente e envio explícito é idempotente', () => {
  const f = createFixture();
  const sourceId = f.addSource({ description: 'Histórica', amount: 7000, createdAt: '2026-12-01T00:00:00.000Z' });
  f.service.syncForOwner(1, { notify: false });
  assert.equal(f.service.repo.getProjection(1, sourceId, 2), null);
  assert.equal(f.service.previewHistoricalSend(1, [sourceId]).processable, 1);
  f.service.executeHistoricalSend(1, [sourceId]);
  assert.equal(f.service.repo.getProjection(1, sourceId, 2).state, 'active');
  const second = f.service.previewHistoricalSend(1, [sourceId]);
  assert.equal(second.processable, 0);
  assert.equal(second.alreadySent, 1);
});

test('8.0.0 detecta duplicidade em qualquer cartão e permite mostrar ambas', () => {
  const f = createFixture();
  const sourceId = f.addSource({ description: 'Padaria', amount: 5000 });
  f.db.prepare("INSERT INTO transactions(user_id,card_id,txn_date,description,amount_cents,due_month,due_year,created_at) VALUES(2,?,'2026-12-10','Padaria local',5000,12,2026,?)").run(f.recipientCard, EFFECTIVE);
  f.service.syncForOwner(1, { notify: false });
  let projection = f.service.repo.getProjection(1, sourceId, 2);
  assert.equal(projection.state, 'duplicate_pending');
  assert.ok(projection.duplicate_candidates.some((row) => row.cardId === f.recipientCard));
  f.service.resolveDuplicate(2, projection.id, 'show_both');
  projection = f.service.repo.getProjection(1, sourceId, 2);
  assert.equal(projection.state, 'active');
});

test('8.0.0 aceita contestação devolvendo exatamente a parte ao self do remetente', () => {
  const f = createFixture();
  const sourceId = f.addSource({ amount: 8000 });
  f.db.prepare('UPDATE transactions SET amount_cents=10000 WHERE user_id=1 AND id=?').run(sourceId);
  f.db.prepare('INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(1,?,?,?,?)').run(sourceId, 10, 2000, EFFECTIVE);
  f.service.syncForOwner(1, { notify: false });
  const projection = f.service.repo.getProjection(1, sourceId, 2);
  const group = f.service.contest(2, projection.id, 'single');
  f.service.respondContest(1, group.contestGroupId, 'accept');
  assert.equal(f.service.repo.getProjection(1, sourceId, 2).state, 'contest_accepted');
  const shares = f.db.prepare('SELECT person_id,share_cents FROM allocations WHERE user_id=1 AND transaction_id=? ORDER BY person_id').all(sourceId)
    .map((row) => ({ person_id: Number(row.person_id), share_cents: Number(row.share_cents) }));
  assert.deepEqual(shares, [{ person_id: 10, share_cents: 10000 }]);
});

test('8.0.0 mantém bloqueio de contestação futura até reenvio aceito', () => {
  const f = createFixture();
  const current = f.addSource({ description: 'Recorrente 1', amount: 4000, month: 12, year: 2026, recurringRuleId: 99 });
  const next = f.addSource({ description: 'Recorrente 2', amount: 4000, month: 1, year: 2027, recurringRuleId: 99 });
  f.service.syncForOwner(1, { notify: false });
  const currentProjection = f.service.repo.getProjection(1, current, 2);
  const contested = f.service.contest(2, currentProjection.id, 'future');
  f.service.respondContest(1, contested.contestGroupId, 'reject');

  const later = f.addSource({ description: 'Recorrente 3', amount: 4000, month: 2, year: 2027, recurringRuleId: 99 });
  f.service.syncForOwner(1, { notify: false });
  assert.equal(f.service.repo.getProjection(1, later, 2), null);

  f.service.requestResend(1, contested.contestGroupId);
  f.service.respondResend(2, contested.contestGroupId, 'accept');
  f.service.syncForOwner(1, { notify: false });
  assert.equal(f.service.repo.getProjection(1, later, 2).state, 'active');
  assert.equal(f.service.repo.getProjection(1, next, 2).state, 'active');
});

test('8.0.0 cartão sintético não pode ser destino de mapeamento', () => {
  const f = createFixture();
  const sourceId = f.addSource();
  f.service.syncForOwner(1, { notify: false });
  const projection = f.service.repo.getProjection(1, sourceId, 2);
  assert.throws(() => f.service.setCardMapping(2, 1, f.ownerCard, projection.synthetic_card_id), /cartão local ativo/i);
});

test('8.0.0 contestação atual + próximas também encerra revisão futura ainda não materializada', () => {
  const f = createFixture();
  const current = f.addSource({ description: 'Série 1', amount: 6000, month: 12, year: 2026, recurringRuleId: 501 });
  const next = f.addSource({ description: 'Série 2', amount: 6000, month: 1, year: 2027, recurringRuleId: 501 });
  f.db.prepare("INSERT INTO transactions(user_id,card_id,txn_date,description,amount_cents,due_month,due_year,created_at) VALUES(2,?,'2026-12-10','Possível duplicata',6000,1,2027,?)").run(f.recipientCard, EFFECTIVE);
  f.service.syncForOwner(1, { notify: false });
  assert.equal(f.service.repo.getProjection(1, current, 2).state, 'active');
  assert.equal(f.service.repo.getProjection(1, next, 2).state, 'duplicate_pending');

  const out = f.service.contest(2, f.service.repo.getProjection(1, current, 2).id, 'future');
  assert.equal(f.service.repo.getProjection(1, current, 2).state, 'contested');
  assert.equal(f.service.repo.getProjection(1, next, 2).state, 'contested');
  f.service.respondContest(1, out.contestGroupId, 'accept');
  assert.equal(f.service.repo.getProjection(1, next, 2).state, 'contest_accepted');
  const nextAlloc = f.db.prepare('SELECT person_id,share_cents FROM allocations WHERE user_id=1 AND transaction_id=?').all(next);
  assert.ok(nextAlloc.some((row) => Number(row.person_id) === 10 && Number(row.share_cents) === 6000));
  assert.ok(!nextAlloc.some((row) => Number(row.person_id) === 11));
});

test('8.0.0 nova atribuição após contestação aceita cria um novo grupo granular de aprovação', () => {
  const f = createFixture();
  const current = f.addSource({ description: 'Parcela 1', amount: 5000, month: 12, year: 2026, recurringRuleId: 701 });
  const next = f.addSource({ description: 'Parcela 2', amount: 5000, month: 1, year: 2027, recurringRuleId: 701 });
  f.service.syncForOwner(1, { notify: false });
  const original = f.service.contest(2, f.service.repo.getProjection(1, current, 2).id, 'future');
  f.service.respondContest(1, original.contestGroupId, 'accept');

  const before = new Map([[next, f.service.repo.listAllocations(1, next)]]);
  f.db.prepare('DELETE FROM allocations WHERE user_id=1 AND transaction_id=?').run(next);
  f.db.prepare('INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(1,?,?,?,?)').run(next, 11, 5000, EFFECTIVE);
  f.service.syncAfterAllocationChange(1, [next], before, { notify: false });
  const pending = f.service.repo.getProjection(1, next, 2);
  assert.equal(pending.state, 'resend_pending');
  assert.notEqual(pending.contest_group_id, original.contestGroupId);
  assert.equal(pending.pending.kind, 'new_assignment_after_contest');

  f.service.respondResend(2, pending.contest_group_id, 'accept');
  assert.equal(f.service.repo.getProjection(1, next, 2).state, 'active');
  const block = f.service.repo.listFutureBlocks(1, 2).find((row) => String(row.family_key) === '701');
  assert.equal(block.state, 'accepted');
});

test('8.0.0 fim da amizade desacopla a projeção mas mantém mapeamento local do histórico aberto', () => {
  const f = createFixture();
  const sourceId = f.addSource({ amount: 9000 });
  f.service.syncForOwner(1, { notify: false });
  let projection = f.service.repo.getProjection(1, sourceId, 2);
  const synthetic = projection.synthetic_card_id;
  f.service.detachFriendship(1, 2);
  projection = f.service.repo.getProjection(1, sourceId, 2);
  assert.equal(projection.state, 'friendship_ended');
  assert.equal(f.db.prepare('SELECT card_id FROM transactions WHERE user_id=2 AND id=?').get(projection.recipient_txn_id).card_id, synthetic);

  f.service.setCardMapping(2, 1, f.ownerCard, f.recipientCard);
  projection = f.service.repo.getProjection(1, sourceId, 2);
  assert.equal(f.db.prepare('SELECT card_id FROM transactions WHERE user_id=2 AND id=?').get(projection.recipient_txn_id).card_id, f.recipientCard);
  assert.equal(projection.state, 'friendship_ended');
});

test('8.0.0 histórico desacoplado continua controlável localmente mesmo se a origem for apagada depois', () => {
  const f = createFixture();
  const sourceId = f.addSource({ amount: 9100 });
  f.service.syncForOwner(1, { notify: false });
  let projection = f.service.repo.getProjection(1, sourceId, 2);
  f.service.detachFriendship(1, 2);
  f.db.prepare('DELETE FROM allocations WHERE user_id=1 AND transaction_id=?').run(sourceId);
  f.db.prepare('DELETE FROM transactions WHERE user_id=1 AND id=?').run(sourceId);

  f.service.setCardMapping(2, 1, f.ownerCard, f.recipientCard);
  projection = f.service.repo.getProjection(1, sourceId, 2);
  assert.equal(projection.state, 'friendship_ended');
  assert.equal(f.db.prepare('SELECT card_id FROM transactions WHERE user_id=2 AND id=?').get(projection.recipient_txn_id).card_id, f.recipientCard);

  f.service.setCardMapping(2, 1, f.ownerCard, null);
  projection = f.service.repo.getProjection(1, sourceId, 2);
  assert.equal(f.db.prepare('SELECT card_id FROM transactions WHERE user_id=2 AND id=?').get(projection.recipient_txn_id).card_id, projection.synthetic_card_id);
  const stmt = f.db.prepare('SELECT computed_due_date FROM card_statements WHERE user_id=2 AND card_id=? AND month=12 AND year=2026').get(projection.synthetic_card_id);
  assert.ok(stmt?.computed_due_date);
});

test('8.0.0 substituição manual restaura integralmente a compra local ao remover o vínculo', () => {
  const f = createFixture();
  const sourceId = f.addSource({ description: 'Cinema', amount: 4500 });
  const localId = Number(f.db.prepare("INSERT INTO transactions(user_id,card_id,txn_date,description,amount_cents,due_month,due_year,raw_json,created_at) VALUES(2,?,'2026-12-10','Cinema local',4500,12,2026,'{\"local\":true}',?)").run(f.recipientCard, EFFECTIVE).lastInsertRowid);
  f.db.prepare('INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(2,?,?,?,?)').run(localId, 20, 4500, EFFECTIVE);
  f.service.syncForOwner(1, { notify: false });
  let p = f.service.repo.getProjection(1, sourceId, 2);
  assert.equal(p.state, 'duplicate_pending');
  f.service.resolveDuplicate(2, p.id, 'replace_manual', localId);
  p = f.service.repo.getProjection(1, sourceId, 2);
  assert.equal(p.recipient_txn_id, localId);
  assert.equal(f.db.prepare('SELECT description FROM transactions WHERE id=?').get(localId).description, 'Cinema');

  f.db.prepare('DELETE FROM allocations WHERE user_id=1 AND transaction_id=? AND person_id=11').run(sourceId);
  f.db.prepare('INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(1,?,?,?,?)').run(sourceId, 10, 4500, EFFECTIVE);
  f.service.syncForOwner(1, { notify: false });
  p = f.service.repo.getProjection(1, sourceId, 2);
  assert.equal(p.state, 'removed');
  const restored = f.db.prepare('SELECT description,amount_cents,raw_json FROM transactions WHERE user_id=2 AND id=?').get(localId);
  assert.equal(restored.description, 'Cinema local');
  assert.equal(restored.amount_cents, 4500);
  assert.equal(restored.raw_json, '{"local":true}');
});

test('8.0.0 categoria local e rateio local da destinatária sobrevivem a atualização da origem', () => {
  const f = createFixture();
  const catOwner = Number(f.db.prepare("INSERT INTO purchase_categories(user_id,name,active) VALUES(1,'Mercado',1)").run().lastInsertRowid);
  const catRecipient = Number(f.db.prepare("INSERT INTO purchase_categories(user_id,name,active) VALUES(2,'Lazer',1)").run().lastInsertRowid);
  f.db.prepare("INSERT INTO people(id,user_id,name,is_owner,profile_kind) VALUES(21,2,'Casa',0,'contact')").run();
  const sourceId = f.addSource({ amount: 10000 });
  f.db.prepare('UPDATE transactions SET purchase_category_id=? WHERE user_id=1 AND id=?').run(catOwner, sourceId);
  f.service.syncForOwner(1, { notify: false });
  let p = f.service.repo.getProjection(1, sourceId, 2);
  f.db.prepare('UPDATE transactions SET purchase_category_id=? WHERE user_id=2 AND id=?').run(catRecipient, p.recipient_txn_id);
  f.service.markCategoryOverride(2, p.recipient_txn_id);
  f.db.prepare('DELETE FROM allocations WHERE user_id=2 AND transaction_id=?').run(p.recipient_txn_id);
  f.db.prepare('INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(2,?,?,?,?),(2,?,?,?,?)')
    .run(p.recipient_txn_id, 20, 2500, EFFECTIVE, p.recipient_txn_id, 21, 7500, EFFECTIVE);

  f.db.prepare('UPDATE transactions SET amount_cents=12000 WHERE user_id=1 AND id=?').run(sourceId);
  f.db.prepare('UPDATE allocations SET share_cents=12000 WHERE user_id=1 AND transaction_id=? AND person_id=11').run(sourceId);
  f.service.syncForOwner(1, { notify: false });
  p = f.service.repo.getProjection(1, sourceId, 2);
  const received = f.db.prepare('SELECT amount_cents,purchase_category_id FROM transactions WHERE user_id=2 AND id=?').get(p.recipient_txn_id);
  assert.equal(received.amount_cents, 12000);
  assert.equal(received.purchase_category_id, catRecipient);
  const splits = f.db.prepare('SELECT person_id,share_cents FROM allocations WHERE user_id=2 AND transaction_id=? ORDER BY person_id').all(p.recipient_txn_id)
    .map(r => [Number(r.person_id), Number(r.share_cents)]);
  assert.deepEqual(splits, [[20, 3000], [21, 9000]]);
});

test('8.0.0 múltiplos destinatários permanecem independentes na contestação', () => {
  const f = createFixture();
  f.db.prepare("INSERT INTO users(id,name,email) VALUES(3,'Pedro','p@x')").run();
  f.db.prepare("INSERT INTO people(id,user_id,name,is_owner,profile_kind) VALUES(12,1,'Pedro',0,'contact'),(30,3,'Pedro',1,'self')").run();
  f.db.prepare("INSERT INTO person_app_links(id,owner_user_id,person_id,linked_user_id,created_at,updated_at) VALUES(2,1,12,3,'x','x')").run();
  f.db.prepare("INSERT INTO friendships(id,user_low_id,user_high_id,status) VALUES(2,1,3,'active')").run();
  const sourceId = f.addSource({ amount: 10000 });
  f.db.prepare('DELETE FROM allocations WHERE user_id=1 AND transaction_id=?').run(sourceId);
  const ins=f.db.prepare('INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(1,?,?,?,?)');
  ins.run(sourceId,10,3000,EFFECTIVE); ins.run(sourceId,11,3000,EFFECTIVE); ins.run(sourceId,12,4000,EFFECTIVE);
  f.service.syncForOwner(1,{notify:false});
  const maria=f.service.repo.getProjection(1,sourceId,2); const pedro=f.service.repo.getProjection(1,sourceId,3);
  assert.equal(maria.state,'active'); assert.equal(pedro.state,'active');
  const group=f.service.contest(2,maria.id,'single'); f.service.respondContest(1,group.contestGroupId,'accept');
  assert.equal(f.service.repo.getProjection(1,sourceId,3).state,'active');
  const ownerSplits=f.db.prepare('SELECT person_id,share_cents FROM allocations WHERE user_id=1 AND transaction_id=? ORDER BY person_id').all(sourceId).map(r=>[Number(r.person_id),Number(r.share_cents)]);
  assert.deepEqual(ownerSplits,[[10,6000],[12,4000]]);
});

test('8.0.0 remoção da origem aguarda reabertura da competência da destinatária', () => {
  const f=createFixture(); const sourceId=f.addSource({amount:8000}); f.service.syncForOwner(1,{notify:false});
  let p=f.service.repo.getProjection(1,sourceId,2); const recipientTxnId=p.recipient_txn_id;
  f.db.prepare("INSERT INTO closed_months(user_id,month,year,closed_at) VALUES(2,12,2026,'x')").run();
  f.db.prepare('DELETE FROM allocations WHERE user_id=1 AND transaction_id=? AND person_id=11').run(sourceId);
  f.db.prepare('INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(1,?,?,?,?)').run(sourceId,10,8000,EFFECTIVE);
  f.service.syncForOwner(1,{notify:false}); p=f.service.repo.getProjection(1,sourceId,2);
  assert.equal(p.state,'source_removed_pending'); assert.ok(f.db.prepare('SELECT 1 FROM transactions WHERE user_id=2 AND id=?').get(recipientTxnId));
  f.db.prepare('DELETE FROM closed_months WHERE user_id=2 AND month=12 AND year=2026').run();
  f.service.applyPendingForUser(2); p=f.service.repo.getProjection(1,sourceId,2);
  assert.equal(p.state,'removed'); assert.equal(f.db.prepare('SELECT 1 FROM transactions WHERE user_id=2 AND id=?').get(recipientTxnId),undefined);
});

test('8.0.0 regra Pluggy usa a data financeira e não o momento tardio do sync', () => {
  const f=createFixture();
  f.db.prepare("INSERT INTO pluggy_card_endings(user_id,item_id,account_id,last4,classification,person_id) VALUES(1,'item','acct','1111','card',11)").run();
  f.service.syncPluggyEndingRule(1,'item','acct','1111');
  const old=f.addSource({description:'Antiga banco',amount:3000,createdAt:'2026-12-19T00:00:00.000Z'});
  const fresh=f.addSource({description:'Nova banco',amount:4000,createdAt:'2026-12-19T00:00:00.000Z'});
  const addIdentity=(id,remote,purchaseDate)=>{f.db.prepare("INSERT INTO pluggy_financial_links(user_id,item_id,account_id,transaction_id,local_txn_id,state,bank_status,kind) VALUES(1,'item','acct',?,?, 'active','POSTED','purchase')").run(remote,id);f.db.prepare("INSERT INTO pluggy_transactions(user_id,item_id,account_id,transaction_id,card_last4,purchase_date,transaction_date,transaction_datetime) VALUES(1,'item','acct',?,'1111',?,?,?)").run(remote,purchaseDate,purchaseDate,purchaseDate+'T12:00:00Z');};
  addIdentity(old,'r-old','2026-12-17'); addIdentity(fresh,'r-new','2026-12-18');
  f.service.syncForOwner(1,{notify:false});
  assert.equal(f.service.repo.getProjection(1,old,2),null);
  assert.equal(f.service.repo.getProjection(1,fresh,2).state,'active');
});

test('8.0.0 reconciliação Pluggy aplica 100% somente quando o histórico não tem rateio manual', () => {
  const f=createFixture();
  f.db.prepare("INSERT INTO pluggy_card_endings(user_id,item_id,account_id,last4,classification,person_id) VALUES(1,'item-r','acct-r','1111','card',11)").run();
  const rule=f.service.syncPluggyEndingRule(1,'item-r','acct-r','1111');
  const sourceId=Number(f.db.prepare("INSERT INTO transactions(user_id,card_id,txn_date,description,amount_cents,due_month,due_year,created_at) VALUES(1,?,'2026-11-10','Histórico Pluggy',7500,11,2026,'2026-11-10T10:00:00Z')").run(f.ownerCard).lastInsertRowid);
  f.db.prepare("INSERT INTO pluggy_financial_links(user_id,item_id,account_id,transaction_id,local_txn_id,state,bank_status,kind) VALUES(1,'item-r','acct-r','remote-r',?,'active','POSTED','purchase')").run(sourceId);
  f.db.prepare("INSERT INTO pluggy_transactions(user_id,item_id,account_id,transaction_id,card_last4,purchase_date,transaction_date,transaction_datetime) VALUES(1,'item-r','acct-r','remote-r','1111','2026-11-10','2026-11-10','2026-11-10T10:00:00Z')").run();
  const preview=f.service.previewReconcile(1,rule.id,{scope:'all'});
  assert.equal(preview.summary.reconcile,1);
  assert.equal(preview.summary.items[0].needsAllocationChange,true);
  const result=f.service.executeReconcile(1,rule.id,{scope:'all'});
  assert.equal(result.executed.reconciled,1);
  const splits=f.db.prepare('SELECT person_id,share_cents FROM allocations WHERE user_id=1 AND transaction_id=?').all(sourceId);
  assert.deepEqual(splits.map(r=>[Number(r.person_id),Number(r.share_cents)]),[[11,7500]]);
  assert.equal(f.service.repo.getProjection(1,sourceId,2).state,'active');
});

test('8.0.0 reconciliação Pluggy preserva rateio histórico parcial existente', () => {
  const f=createFixture();
  f.db.prepare("INSERT INTO pluggy_card_endings(user_id,item_id,account_id,last4,classification,person_id) VALUES(1,'item-p','acct-p','1111','card',11)").run();
  const rule=f.service.syncPluggyEndingRule(1,'item-p','acct-p','1111');
  const sourceId=f.addSource({description:'Rateio histórico',amount:10000,month:11,year:2026,createdAt:'2026-11-10T10:00:00Z'});
  f.db.prepare('UPDATE allocations SET share_cents=4000 WHERE user_id=1 AND transaction_id=? AND person_id=11').run(sourceId);
  f.db.prepare('INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(1,?,?,?,?)').run(sourceId,10,6000,EFFECTIVE);
  f.db.prepare("INSERT INTO pluggy_financial_links(user_id,item_id,account_id,transaction_id,local_txn_id,state,bank_status,kind) VALUES(1,'item-p','acct-p','remote-p',?,'active','POSTED','purchase')").run(sourceId);
  f.db.prepare("INSERT INTO pluggy_transactions(user_id,item_id,account_id,transaction_id,card_last4,purchase_date,transaction_date,transaction_datetime) VALUES(1,'item-p','acct-p','remote-p','1111','2026-11-10','2026-11-10','2026-11-10T10:00:00Z')").run();
  const preview=f.service.previewReconcile(1,rule.id,{scope:'all'});
  assert.equal(preview.summary.reconcile,1);
  assert.equal(preview.summary.items[0].amountCents,4000);
  assert.equal(preview.summary.items[0].needsAllocationChange,false);
  f.service.executeReconcile(1,rule.id,{scope:'all'});
  const splits=f.db.prepare('SELECT person_id,share_cents FROM allocations WHERE user_id=1 AND transaction_id=? ORDER BY person_id').all(sourceId).map(r=>[Number(r.person_id),Number(r.share_cents)]);
  assert.deepEqual(splits,[[10,6000],[11,4000]]);
  assert.equal(f.service.repo.getProjection(1,sourceId,2).shared_amount_cents,4000);
});


test('8.0.21: /month batch capabilities preserves pending, resend, friendship and user scope', () => {
  const f = createFixture();
  const first = f.addSource({ amount: 3990 });
  const second = f.addSource({ amount: 4500, recurringRuleId: 5 });
  const third = f.addSource({ amount: 1200 });
  const original = f.service.getSendCapabilities(1, [first, second, third]);
  assert.equal(original[first].canSend, true);
  assert.equal(original[first].canPreviewSend, true);
  assert.equal(original[first].pendingRecipients, 1);
  assert.equal(original[first].canIncludeFuture, false);
  assert.equal(original[second].canIncludeFuture, true);
  assert.deepEqual(original[first].resendGroups, []);
  assert.equal(f.service.getSendCapabilities(2, [first])[first].canSend, false, 'foreign user cannot send the purchase');

  const fRepo = f.service.repo;
  const created = fRepo.ensureProjection({ownerUserId:1,ownerTxnId:first,recipientUserId:2,
    ownerPersonId:11,ownerCardId:f.ownerCard,state:'contest_rejected'});
  const blocked = f.service.getSendCapabilities(1, [first, second]);
  assert.equal(blocked[first].canSend, false);
  assert.equal(blocked[first].canPreviewSend, false);
  assert.deepEqual(blocked[first].resendGroups, [{
    projectionId:created.id, groupId:null, recipientUserId:2, recipientName:'Maria'
  }]);
  f.db.prepare("UPDATE users SET status='deleted' WHERE id=2").run();
  assert.equal(f.service.getSendCapabilities(1, [first])[first].resendGroups[0].recipientName, '',
    'deleted linked user name must not leak');
  f.db.prepare("UPDATE friendships SET status='inactive' WHERE user_low_id=1 AND user_high_id=2").run();
  assert.deepEqual(f.service.getSendCapabilities(1, [first])[first].resendGroups, [],
    'resend requires an active friendship');
  assert.equal(f.service.getSendCapabilities(1, [third])[third].canSend, false);
  assert.equal(f.service.getSendCapabilities(1, [third])[third].canPreviewSend, true);
});

test('8.0.21: /month batch uses fewer read queries and supports more than one SQLite chunk', () => {
  const f = createFixture();
  const ids = Array.from({length: 270}, (_, i) => f.addSource({amount: 1000 + i}));
  const repo = f.service.repo;
  const originalPrepare = f.db.prepare.bind(f.db);
  let reads = 0;
  f.db.prepare = (...args) => { reads++; return originalPrepare(...args); };
  try {
    // Reproduce the read operations of the old loop without performing writes.
    for (const id of ids) {
      repo.getSourceTransaction(1, id);
      repo.getProjectionByRecipientTxn(1, id);
      for (const a of repo.listAllocations(1, id)) {
        if (a.share_cents === 0 || Number(a.linked_user_id || 0) <= 0) continue;
        repo.getProjection(1, id, a.linked_user_id);
        repo.activeFriendship(1, a.linked_user_id);
      }
    }
    const legacyReads = reads;
    reads = 0;
    const output = f.service.getSendCapabilities(1, ids);
    const batchReads = reads;
    assert.equal(Object.keys(output).length, ids.length);
    assert.ok(ids.every((id) => output[id].canSend && output[id].canPreviewSend));
    assert.ok(batchReads < legacyReads / 2, `batch ${batchReads} vs legacy ${legacyReads} prepares`);
    console.log(`v8.0.21 consultas preparadas: antigo=${legacyReads}, lote=${batchReads} (${((1-batchReads/legacyReads)*100).toFixed(1)}% menos na fixture)`);
  } finally {
    f.db.prepare = originalPrepare;
  }
});


test('8.0.21: share family eligibility includes local installments and Pluggy group without changing allocations', () => {
  const f = createFixture();
  const localRoot = f.addSource({ description:'Pai local' });
  const localChild = f.addSource({ description:'Filho local' });
  f.db.prepare('UPDATE transactions SET parent_txn_id=? WHERE id=? AND user_id=1').run(localRoot, localChild);
  const pluggy = f.addSource({ description:'Pluggy' });
  f.db.prepare("INSERT INTO pluggy_financial_links(user_id,item_id,account_id,transaction_id,local_txn_id,state) VALUES(1,'i','a','t',?,'active')").run(pluggy);
  f.db.prepare("INSERT INTO pluggy_installment_members(user_id,item_id,account_id,transaction_id,group_id) VALUES(1,'i','a','t',123)").run();
  const caps = f.service.getSendCapabilities(1,[localRoot,localChild,pluggy]);
  assert.equal(caps[localRoot].canIncludeFuture,true,'root has future installment');
  assert.equal(caps[localChild].canIncludeFuture,true,'child knows parent');
  assert.equal(caps[pluggy].canIncludeFuture,true,'Pluggy installment family');
  assert.ok([localRoot,localChild,pluggy].every(id=>caps[id].pendingRecipients===1));
});


test('8.0.61: sanfonas listam somente duplicidades do destinatario e preservam decisoes individuais', () => {
  const f = createFixture();
  const sources = [18990, 24560, 12000, 8650].map((amount, idx) => {
    const id = f.addSource({ description: `Compra compartilhada ${idx + 1}`, amount });
    f.db.prepare(`INSERT INTO transactions(user_id,card_id,txn_date,description,amount_cents,due_month,due_year,created_at)
      VALUES(2,?,'2026-12-10',?,?,12,2026,?)`).run(f.recipientCard, `Compra local ${idx + 1}`, amount, EFFECTIVE);
    return id;
  });
  f.service.syncForOwner(1, { notify: false });
  const projections = sources.map((id) => f.service.repo.getProjection(1, id, 2));
  assert.ok(projections.every((p) => p.state === 'duplicate_pending'));
  const pending = f.service.getPendingDuplicateReviews(2, projections[2].id);
  assert.equal(pending.pendingCount, 4);
  assert.equal(pending.reviews.length, 4);
  assert.equal(pending.reviews[0].projection.id, projections[2].id, 'notification entry remains expanded');
  assert.equal(new Set(pending.reviews.map((row) => row.projection.id)).size, 4);
  assert.ok(pending.reviews.every((row) => row.candidates.length === 1));
  assert.equal(f.service.getPendingDuplicateReviews(1, projections[2].id), null, 'other users cannot view these reviews');
  assert.equal(f.service.getPendingDuplicateReviews(999, projections[2].id), null);

  f.service.resolveDuplicate(2, projections[2].id, 'keep_existing');
  const next = f.service.getNextDuplicateReviewId(2);
  assert.ok(next && next !== projections[2].id);
  assert.equal(f.service.getPendingDuplicateReviews(2, next).pendingCount, 3);
  assert.equal(f.service.repo.getProjectionById(projections[2].id).state, 'duplicate_kept_existing');
  assert.equal(f.service.repo.getProjectionById(projections[0].id).state, 'duplicate_pending');
});

test('8.0.61: avatar prioriza foto do contato; respeita estado e vinculacao da conta', () => {
  const f = createFixture({ withAvatars: true });
  f.db.prepare("INSERT INTO people(id,user_id,name,photo_url,is_owner) VALUES(30,2,'Contato Joao','/uploads/local-avatar.png',0)").run();
  f.db.prepare("INSERT INTO person_app_links(id,owner_user_id,person_id,linked_user_id) VALUES(2,2,30,1)").run();
  f.db.prepare("UPDATE users SET profile_photo_url='/uploads/user-avatar.png',google_photo_url='https://example.test/avatar.jpg',profile_photo_mode='manual' WHERE id=1").run();
  const id = f.addSource({description:'Compra',amount:3900});
  f.db.prepare("INSERT INTO transactions(user_id,card_id,txn_date,description,amount_cents,due_month,due_year,created_at) VALUES(2,?,'2026-12-10','Compra local',3900,12,2026,?)").run(f.recipientCard,EFFECTIVE);
  f.service.syncForOwner(1,{ notify:false });
  const projection = f.service.repo.getProjection(1,id,2);
  assert.equal(f.service.getDuplicateReview(2,projection.id).ownerAvatar,'/uploads/local-avatar.png');
  f.db.prepare('UPDATE people SET photo_url=NULL WHERE id=30').run();
  assert.equal(f.service.getDuplicateReview(2,projection.id).ownerAvatar,'/uploads/user-avatar.png');
  f.db.prepare("UPDATE users SET profile_photo_url='',profile_photo_mode='default' WHERE id=1").run();
  assert.equal(f.service.getDuplicateReview(2,projection.id).ownerAvatar,'https://example.test/avatar.jpg');
  f.db.prepare("UPDATE users SET profile_photo_mode='none' WHERE id=1").run();
  assert.equal(f.service.getDuplicateReview(2,projection.id).ownerAvatar,'');
  f.db.prepare("UPDATE users SET profile_photo_mode='default' WHERE id=1").run();
  f.db.prepare("UPDATE friendships SET status='ended' WHERE id=1").run();
  assert.equal(f.service.getDuplicateReview(2,projection.id).ownerAvatar,'', 'no linked photo after friendship ends');
});

test('8.0.61: controller processa uma compra por vez e continua nas demais pendencias', () => {
  const { createPurchaseSharingController } = require('../../src/controllers/purchaseSharing.controller');
  let resolved, rendered, redirected;
  const service = {
    getPendingDuplicateReviews: (userId,id) => ({ reviews:[{ projection:{ id } }], pendingCount:4 }),
    resolveDuplicate: (...args) => { resolved=args; },
    getNextDuplicateReviewId: () => 402
  };
  const controller = createPurchaseSharingController({
    service, formatBRLFromCents:(cents) => cents,
    safeRenderView: (res, view, vm) => { rendered={view,vm}; return res; },
    setFlash: () => {}
  });
  const req={ user:{id:2}, params:{id:'401'}, body:{decision:'show_both',_csrf:'test'}, query:{} };
  const res={ redirect:(href) => { redirected=href; return href; }, status:() => res, send:() => null };
  controller.duplicatePage(req,res);
  assert.equal(rendered.view,'sharing-duplicate');
  assert.equal(rendered.vm.pendingCount,4);
  controller.resolveDuplicate(req,res);
  assert.deepEqual(resolved,[2,401,'show_both',null]);
  assert.equal(redirected,'/sharing/duplicates/402');
  service.getNextDuplicateReviewId=()=>null;
  controller.resolveDuplicate(req,res);
  // /month exige ano e mes: sem origem informada, a navegacao segura e /.
  // A regressao 8.0.65 cobre retorno explicito a /month/:year/:month.
  assert.equal(redirected,'/');
});

test('8.0.62 pontos de atencao conta duplicidades apenas do destinatario, em todas as competencias', () => {
  const f = createFixture();
  const firstSource = f.addSource({ description: 'Mercado dezembro', amount: 10000, month: 12, year: 2026 });
  const secondSource = f.addSource({ description: 'Mercado janeiro', amount: 12000, month: 1, year: 2027 });
  const otherSource = f.addSource({ description: 'Outro estado', amount: 2000, month: 2, year: 2027 });
  const add = (ownerTxnId, state, recipientUserId = 2) => f.service.repo.ensureProjection({
    ownerUserId: 1, ownerTxnId, recipientUserId, ownerPersonId: 11, ownerCardId: f.ownerCard,
    sharedAmountCents: 10000, state
  });
  const first = add(firstSource, 'duplicate_pending');
  const second = add(secondSource, 'duplicate_pending');
  add(otherSource, 'active');
  assert.deepEqual(f.service.getDuplicateAttentionSummary(2), { pendingCount: 2, firstProjectionId: first.id });
  assert.deepEqual(f.service.getDuplicateAttentionSummary(1), { pendingCount: 0, firstProjectionId: null });
  f.service.repo.updateProjection(first.id, { state: 'duplicate_kept_existing' });
  assert.deepEqual(f.service.getDuplicateAttentionSummary(2), { pendingCount: 1, firstProjectionId: second.id });
  f.service.repo.updateProjection(second.id, { state: 'active' });
  assert.deepEqual(f.service.getDuplicateAttentionSummary(2), { pendingCount: 0, firstProjectionId: null });
});
