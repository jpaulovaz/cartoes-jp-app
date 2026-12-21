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
    CREATE TABLE scheduled_push_logs(
      user_id INTEGER NOT NULL, event_type TEXT NOT NULL, date_key TEXT NOT NULL,
      sequence_no INTEGER NOT NULL, created_at TEXT NOT NULL,
      UNIQUE(user_id,event_type,date_key,sequence_no)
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

function makeHarness(db, { enabled = true } = {}) {
  const notifications = [];
  const logs = [];
  let clockMs = Date.parse('2026-12-16T15:00:00.000Z');
  let zonedNow = { dateKey: '2026-12-16', minutesOfDay: 11 * 60 };
  const nowIso = () => new Date(clockMs).toISOString();
  const service = createPurchaseAttentionService({
    db,
    nowIso,
    formatBRLFromCents: (cents) => `R$ ${(Number(cents || 0) / 100).toFixed(2).replace('.', ',')}`,
    createNotification: (payload) => {
      notifications.push(payload);
      return { lastInsertRowid: notifications.length };
    },
    isUserNotificationGroupEnabled: () => enabled,
    getAutomaticAlertScheduleRuntimeConfig: () => ({ timezone: 'America/Sao_Paulo', hour: 10, minute: 0, checkIntervalMinutes: 10 }),
    getZonedDateParts: () => ({ ...zonedNow }),
    getScheduledPushLogs: (userId, eventType, dateKey) => logs.filter((row) => row.userId === Number(userId) && row.eventType === eventType && row.dateKey === dateKey),
    recordScheduledPushLog: (payload) => {
      const values = [Number(payload.userId), payload.eventType, payload.dateKey, payload.sequenceNo, nowIso()];
      const result = db.prepare(`INSERT OR IGNORE INTO scheduled_push_logs(user_id,event_type,date_key,sequence_no,created_at) VALUES (?,?,?,?,?)`).run(...values);
      if (result.changes) logs.push({ ...payload, userId: Number(payload.userId), createdAt: nowIso() });
    }
  });
  return {
    service,
    notifications,
    logs,
    nowIso,
    advanceHours(hours) {
      clockMs += hours * 60 * 60 * 1000;
      const br = new Date(clockMs - (3 * 60 * 60 * 1000));
      zonedNow = { dateKey: br.toISOString().slice(0,10), minutesOfDay: (br.getUTCHours() * 60) + br.getUTCMinutes() };
    },
    setDateKey(dateKey, minutesOfDay = 11 * 60) {
      clockMs = Date.parse(`${dateKey}T${String(Math.floor(minutesOfDay / 60)+3).padStart(2, '0')}:${String(minutesOfDay%60).padStart(2, '0')}:00Z`);
      zonedNow = { dateKey, minutesOfDay };
    }
  };
}

test('compra sem pessoa aguarda 24h desde a criacao e notifica somente se ainda pendente', async () => {
  const db = makeDb();
  try {
    const h = makeHarness(db);
    const createdAt = h.nowIso();
    db.prepare(`INSERT INTO transactions(id,user_id,txn_date,description,amount_cents,due_month,due_year,created_at)
      VALUES(1,1,'2026-12-16','Farmacia',6198,1,2027,?)`).run(createdAt);

    h.service.runUnassignedPurchaseDiscovery({ userIds: [1], dateKey: '2026-12-16' });
    assert.equal(h.notifications.length, 0, 'na criacao a pessoa ja recebe aviso Pluggy, sem alerta de distribuicao');
    const first = db.prepare('SELECT first_seen_at, first_notified_at FROM attention_notification_state WHERE user_id=1').get();
    assert.equal(first.first_seen_at, createdAt);
    assert.equal(first.first_notified_at, null);

    h.advanceHours(23);
    await h.service.runPurchaseAttentionSweep({ forceReminder: true });
    assert.equal(h.notifications.length, 0, '23 horas nao bastam');
    h.advanceHours(1);
    await h.service.runPurchaseAttentionSweep({ forceReminder: true });
    assert.equal(h.notifications.length, 1, 'primeiro aviso depois de 24h completas');
    assert.equal(h.notifications[0].messageKey, 'notification.purchase.unassigned.new.single');
    assert.equal(h.notifications[0].href, '/month/2027/1?f_allocated=nao');
    assert.equal(h.logs.filter((row) => row.eventType === 'purchase_unassigned_reminder').length, 1);

    h.advanceHours(23);
    await h.service.runPurchaseAttentionSweep({ forceReminder: true });
    assert.equal(h.notifications.length, 1, 'o lembrete nao pode sair em menos de 24h do primeiro aviso');
    h.advanceHours(1);
    await h.service.runPurchaseAttentionSweep({ forceReminder: true });
    assert.equal(h.notifications.length, 2);
    assert.equal(h.notifications[1].messageKey, 'notification.purchase.unassigned.reminder.single');

    db.prepare(`INSERT INTO allocations(id,user_id,transaction_id,person_id,share_cents,created_at) VALUES(1,1,1,25,6198,'x')`).run();
    h.service.runUnassignedPurchaseDiscovery();
    const resolved = db.prepare('SELECT resolved_at FROM attention_notification_state WHERE user_id=1').get();
    assert.ok(resolved.resolved_at);
    h.advanceHours(24);
    await h.service.runPurchaseAttentionSweep({ forceReminder: true });
    assert.equal(h.notifications.length, 2, 'compra distribuida nao gera lembrete');

    db.prepare('DELETE FROM allocations WHERE id=1').run();
    h.service.runUnassignedPurchaseDiscovery({ userIds: [1] });
    assert.equal(h.notifications.length, 2, 'a pendencia reaberta deve aguardar novamente 24h');
    const reopen = db.prepare('SELECT first_seen_at, first_notified_at FROM attention_notification_state WHERE user_id=1').get();
    assert.equal(reopen.first_seen_at, h.nowIso());
    assert.equal(reopen.first_notified_at, null);
    h.advanceHours(23);
    h.service.runUnassignedPurchaseDiscovery({ userIds: [1] });
    assert.equal(h.notifications.length, 2);
    h.advanceHours(1);
    h.service.runUnassignedPurchaseDiscovery({ userIds: [1] });
    assert.equal(h.notifications.length, 3);
    assert.equal(h.notifications[2].messageKey, 'notification.purchase.unassigned.new.single');
  } finally {
    db.close();
  }
});

test('criacao antiga e identificador sem data: 24h sao respeitadas e os casos nao notificados nao entram no lembrete', async () => {
  const db = makeDb();
  try {
    const h = makeHarness(db);
    // Uma compra de ontem, descoberta agora, torna-se elegivel pela data real de criacao.
    db.prepare(`INSERT INTO transactions(id,user_id,description,amount_cents,due_month,due_year,created_at) VALUES(1,1,'Antiga',3000,12,2026,?)`)
      .run('2026-12-15T15:00:00.000Z');
    h.service.runUnassignedPurchaseDiscovery({ userIds: [1] });
    assert.equal(h.notifications.length, 1);

    // A segunda compra acabou de ser criada. Nao pode entrar no lembrete da compra antiga.
    db.prepare(`INSERT INTO transactions(id,user_id,description,amount_cents,due_month,due_year,created_at) VALUES(2,1,'Nova',7000,12,2026,?)`)
      .run(h.nowIso());
    h.service.runUnassignedPurchaseDiscovery({ userIds: [1] });
    h.advanceHours(24);
    await h.service.runPurchaseAttentionSweep({ forceReminder: true });
    assert.equal(h.notifications.length, 2);
    assert.equal(h.notifications[1].messageKey, 'notification.purchase.unassigned.new.single', 'compra nova passa a ter aviso inicial proprio');
    h.advanceHours(24);
    await h.service.runPurchaseAttentionSweep({ forceReminder: true });
    assert.equal(h.notifications[2].messageKey, 'notification.purchase.unassigned.reminder.multi');
  } finally { db.close(); }
});

test('created_at ausente ou invalido nunca provoca alerta imediato', async () => {
  const db = makeDb();
  try {
    const h = makeHarness(db);
    db.prepare(`INSERT INTO transactions(id,user_id,description,amount_cents,due_month,due_year,created_at) VALUES(1,1,'Legada',1000,12,2026,NULL)`).run();
    h.service.runUnassignedPurchaseDiscovery({ userIds: [1] });
    assert.equal(h.notifications.length, 0);
    h.advanceHours(24);
    h.service.runUnassignedPurchaseDiscovery({ userIds: [1] });
    assert.equal(h.notifications.length, 1);
  } finally { db.close(); }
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

test('migration 7.11.0 de alertas e aditiva e idempotente', () => {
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
