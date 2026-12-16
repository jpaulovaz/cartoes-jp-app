'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { createPurchaseAttentionService } = require('../../src/services/purchaseAttention.service');
const { getMessageCatalogByKey } = require('../../src/messageCatalog');

function makeDb() {
  const db = new DatabaseSync(':memory:');
  db.transaction = (fn) => (...args) => {
    db.exec('BEGIN');
    try {
      const result = fn(...args);
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  };
  db.exec(`
    CREATE TABLE transactions(
      id INTEGER PRIMARY KEY, user_id INTEGER, import_id INTEGER, card_id INTEGER,
      txn_date TEXT, description TEXT, amount_cents INTEGER, due_month INTEGER, due_year INTEGER, created_at TEXT
    );
    CREATE TABLE imports(id INTEGER PRIMARY KEY, user_id INTEGER, month INTEGER, year INTEGER);
    CREATE TABLE cards(id INTEGER PRIMARY KEY, user_id INTEGER, name TEXT);
    CREATE TABLE allocations(id INTEGER PRIMARY KEY, user_id INTEGER, transaction_id INTEGER, person_id INTEGER, share_cents INTEGER, created_at TEXT);
    CREATE TABLE closed_months(user_id INTEGER, month INTEGER, year INTEGER);
    CREATE TABLE attention_notification_state(
      user_id INTEGER NOT NULL, attention_type TEXT NOT NULL, source_key TEXT NOT NULL,
      first_seen_at TEXT NOT NULL, first_notified_at TEXT, last_seen_at TEXT NOT NULL, resolved_at TEXT,
      PRIMARY KEY(user_id, attention_type, source_key)
    );
    CREATE TABLE pluggy_duplicate_cases(
      id INTEGER PRIMARY KEY, viewer_user_id INTEGER, owner_user_id INTEGER,
      item_id TEXT, account_id TEXT, transaction_id TEXT, status TEXT
    );
    CREATE TABLE pluggy_transactions(
      user_id INTEGER, item_id TEXT, account_id TEXT, transaction_id TEXT,
      description TEXT, amount_cents INTEGER
    );
  `);
  return db;
}

function makeHarness(db) {
  const notifications = [];
  const logs = [];
  let stampCounter = 0;
  let zonedNow = { dateKey: '2026-12-16', minutesOfDay: 11 * 60 };
  const service = createPurchaseAttentionService({
    db,
    nowIso: () => `2026-12-16T15:00:${String(stampCounter++).padStart(2, '0')}.000Z`,
    formatBRLFromCents: (cents) => `R$ ${(Number(cents || 0) / 100).toFixed(2).replace('.', ',')}`,
    createNotification: (payload) => {
      notifications.push(payload);
      return { lastInsertRowid: notifications.length };
    },
    isUserNotificationGroupEnabled: () => true,
    getAutomaticAlertScheduleRuntimeConfig: () => ({ timezone: 'America/Sao_Paulo', hour: 10, minute: 0, checkIntervalMinutes: 10 }),
    getZonedDateParts: () => ({ ...zonedNow }),
    getScheduledPushLogs: (userId, eventType, dateKey) => logs.filter((row) => row.userId === Number(userId) && row.eventType === eventType && row.dateKey === dateKey),
    recordScheduledPushLog: (payload) => {
      if (!logs.some((row) => row.userId === Number(payload.userId) && row.eventType === payload.eventType && row.dateKey === payload.dateKey && row.sequenceNo === payload.sequenceNo)) {
        logs.push({ ...payload, userId: Number(payload.userId) });
      }
    }
  });
  return {
    service,
    notifications,
    logs,
    setDateKey(dateKey, minutesOfDay = 11 * 60) { zonedNow = { dateKey, minutesOfDay }; }
  };
}

test('compra sem pessoa avisa ao detectar, relembra uma vez por dia e reabre se voltar a ficar sem rateio', async () => {
  const db = makeDb();
  try {
    db.prepare(`INSERT INTO transactions(id,user_id,txn_date,description,amount_cents,due_month,due_year,created_at)
      VALUES(1,1,'2026-12-16','Farmacia',6198,1,2027,'created-1')`).run();
    const h = makeHarness(db);

    h.service.runUnassignedPurchaseDiscovery({ userIds: [1], dateKey: '2026-12-16' });
    assert.equal(h.notifications.length, 1);
    assert.equal(h.notifications[0].messageKey, 'notification.purchase.unassigned.new.single');
    assert.equal(h.notifications[0].href, '/month/2027/1?f_allocated=nao');
    assert.equal(h.logs.filter((row) => row.eventType === 'purchase_unassigned_reminder').length, 1, 'o aviso inicial bloqueia lembrete no mesmo dia');

    await h.service.runPurchaseAttentionSweep({ forceReminder: true });
    assert.equal(h.notifications.length, 1, 'nao repete no mesmo dia');

    h.setDateKey('2026-12-17');
    await h.service.runPurchaseAttentionSweep({ forceReminder: true });
    assert.equal(h.notifications.length, 2);
    assert.equal(h.notifications[1].messageKey, 'notification.purchase.unassigned.reminder.single');

    db.prepare(`INSERT INTO allocations(id,user_id,transaction_id,person_id,share_cents,created_at) VALUES(1,1,1,25,6198,'x')`).run();
    h.service.runUnassignedPurchaseDiscovery();
    const resolved = db.prepare(`SELECT resolved_at FROM attention_notification_state WHERE user_id=1 AND source_key='txn:1:created-1'`).get();
    assert.ok(resolved.resolved_at, 'estado fica resolvido mesmo quando nao sobra nenhuma compra sem pessoa');

    db.prepare('DELETE FROM allocations WHERE id=1').run();
    h.service.runUnassignedPurchaseDiscovery({ userIds: [1], dateKey: '2026-12-17' });
    assert.equal(h.notifications.length, 3);
    assert.equal(h.notifications[2].messageKey, 'notification.purchase.unassigned.new.single', 'voltou a ficar sem pessoa, então gera novo aviso inicial');
  } finally {
    db.close();
  }
});

test('duplicidade Pluggy aberta recebe no maximo um lembrete diario no horario compartilhado', async () => {
  const db = makeDb();
  try {
    db.prepare(`INSERT INTO pluggy_duplicate_cases(id,viewer_user_id,owner_user_id,item_id,account_id,transaction_id,status)
      VALUES(9,1,1,'item','account','remote','open')`).run();
    db.prepare(`INSERT INTO pluggy_transactions(user_id,item_id,account_id,transaction_id,description,amount_cents)
      VALUES(1,'item','account','remote','Mercado',9200)`).run();
    const h = makeHarness(db);

    await h.service.runPurchaseAttentionSweep({ forceReminder: true });
    assert.equal(h.notifications.length, 1);
    assert.equal(h.notifications[0].messageKey, 'notification.pluggy.duplicate.reminder.single');
    assert.equal(h.notifications[0].href, '/pluggy?duplicidades=1');

    await h.service.runPurchaseAttentionSweep({ forceReminder: true });
    assert.equal(h.notifications.length, 1, 'nao duplica lembrete no mesmo dia');

    h.setDateKey('2026-12-17');
    await h.service.runPurchaseAttentionSweep({ forceReminder: true });
    assert.equal(h.notifications.length, 2, 'repete somente no dia seguinte enquanto aberta');
  } finally {
    db.close();
  }
});

test('novas mensagens de insistencia ficam cadastradas na Central de Mensagens', () => {
  for (const key of [
    'notification.pluggy.duplicate.reminder.single',
    'notification.pluggy.duplicate.reminder.multi',
    'notification.purchase.unassigned.new.single',
    'notification.purchase.unassigned.new.multi',
    'notification.purchase.unassigned.reminder.single',
    'notification.purchase.unassigned.reminder.multi'
  ]) {
    const entry = getMessageCatalogByKey(key);
    assert.ok(entry, key);
    assert.equal(entry.channel, 'Central de avisos do app + Push');
  }
});

test('migration 7.10.0 de alertas e aditiva e idempotente', () => {
  const { migrateAttentionNotifications } = require('../../src/db/attentionNotificationMigration');
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(`
      PRAGMA foreign_keys=ON;
      CREATE TABLE users(id INTEGER PRIMARY KEY);
      CREATE TABLE user_notification_preferences(
        user_id INTEGER PRIMARY KEY,
        friendship_activity INTEGER NOT NULL DEFAULT 1,
        card_due_today INTEGER NOT NULL DEFAULT 1,
        finance_date_alerts INTEGER NOT NULL DEFAULT 1,
        due_date_alerts INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT,
        FOREIGN KEY(user_id) REFERENCES users(id)
      );
      INSERT INTO users(id) VALUES(1);
      INSERT INTO user_notification_preferences(user_id) VALUES(1);
    `);
    const first = migrateAttentionNotifications(db);
    const second = migrateAttentionNotifications(db);
    assert.deepEqual(first.addedColumns.sort(), ['pluggy_review_reminders', 'unassigned_purchase_reminders']);
    assert.deepEqual(second.addedColumns, []);
    const cols = db.prepare('PRAGMA table_info(user_notification_preferences)').all().map((row) => row.name);
    assert.ok(cols.includes('pluggy_review_reminders'));
    assert.ok(cols.includes('unassigned_purchase_reminders'));
    assert.equal(db.prepare('SELECT pluggy_review_reminders,unassigned_purchase_reminders FROM user_notification_preferences WHERE user_id=1').get().pluggy_review_reminders, 1);
    assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='attention_notification_state'").get());
    assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='idx_attention_notification_state_open'").get());
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  } finally {
    db.close();
  }
});
