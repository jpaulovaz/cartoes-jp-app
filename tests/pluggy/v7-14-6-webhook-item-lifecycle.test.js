'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { migratePluggyV713 } = require('../../src/pluggy/schema-v713');
const { createRepository } = require('../../src/pluggy/repository');
const { createPluggyItemLifecycleService } = require('../../src/services/pluggyItemLifecycle.service');
const { createPluggyWebhookService } = require('../../src/services/pluggyWebhook.service');
const { getMessageCatalogByKey } = require('../../src/messageCatalog');
const { getMessagePreviewFixture } = require('../../src/messagePreviewFixtures');

const CLIENT = 'client-personal-passport';
const ITEM = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ITEM_NEW = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const HEADER_SECRET = 'a'.repeat(64);
const SIGNING_SECRET = `whsec_${'1'.repeat(64)}`;
const NOW_MS = Date.parse('2026-12-18T02:00:00.000Z');

function signature(rawBody) {
  const timestamp = Math.floor(NOW_MS / 1000);
  const digest = crypto.createHmac('sha256', SIGNING_SECRET)
    .update(Buffer.concat([Buffer.from(`${timestamp}.`), rawBody]))
    .digest('hex');
  return `t=${timestamp},v1=${digest}`;
}

function webhookDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY, email TEXT, name TEXT, role TEXT, status TEXT DEFAULT 'active');
    INSERT INTO users VALUES(1,'owner@test','Owner','user','active');
    CREATE TABLE pluggy_credentials(
      user_id INTEGER PRIMARY KEY,
      client_id TEXT NOT NULL,
      encrypted_secret TEXT NOT NULL DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT,
      updated_at TEXT
    );
    INSERT INTO pluggy_credentials(user_id,client_id,enabled) VALUES(1,'${CLIENT}',1);
    CREATE TABLE pluggy_items(
      user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      label TEXT NOT NULL DEFAULT '',
      institution_name TEXT NOT NULL DEFAULT '',
      institution_custom_name TEXT NOT NULL DEFAULT '',
      connector_name TEXT NOT NULL DEFAULT '',
      auto_sync_enabled INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY(user_id,item_id)
    );
    INSERT INTO pluggy_items(user_id,item_id,label,institution_name,connector_name,auto_sync_enabled)
      VALUES(1,'${ITEM}','Banco Antigo','Banco Antigo','MeuPluggy',1);
    CREATE TABLE pluggy_import_policies(
      user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      mode TEXT,
      activated_at TEXT,
      PRIMARY KEY(user_id,item_id)
    );
  `);
  migratePluggyV713(db);
  return db;
}

function accept(service, payload) {
  const rawBody = Buffer.from(JSON.stringify(payload));
  return service.acceptWebhook({
    headerSecret: HEADER_SECRET,
    signatureHeader: signature(rawBody),
    rawBodyBuffer: rawBody,
    body: payload
  });
}

function serviceForLifecycle(db, itemLifecycleService, notifications) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'acerttapay-v7146-webhook-'));
  const configRepository = {
    privateConfig(userId) {
      if (Number(userId) !== 1) return null;
      return {
        enabled: true,
        headerSecret: HEADER_SECRET,
        headerSecretPrevious: '',
        signingSecret: SIGNING_SECRET,
        signingSecretPrevious: '',
        autoSync: true,
        notifyOwner: true
      };
    }
  };
  const service = createPluggyWebhookService({
    db,
    configRepository,
    itemLifecycleService,
    createNotification(payload) { notifications.push(payload); return { changes: 1 }; },
    appRoot: root,
    logDir: path.join(root, 'data', 'pluggy-webhooks'),
    coalesceMs: 0,
    now: () => new Date(NOW_MS),
    logger: { error() {} }
  });
  return { service, root };
}

test('7.14.6 registers item/created and optionally runs the first sync', async () => {
  let current = null;
  const calls = { register: 0, bank: 0, sync: 0 };
  const repository = {
    getItem() { return current; },
    markItemRemoteDeleted() { throw new Error('not expected'); }
  };
  const service = createPluggyItemLifecycleService({
    repository,
    async registerItem(repo, userId, itemId) {
      calls.register += 1;
      assert.equal(repo, repository);
      assert.equal(userId, 1);
      assert.equal(itemId, ITEM_NEW);
      current = { item_id: ITEM_NEW, institution_name: 'Banco Novo', remote_status: 'UPDATED' };
      return { accounts: [{ id: 'acc-1' }], metadataWarning: null };
    },
    bankAccountService: {
      discoverAccounts(userId, itemId, accounts) {
        calls.bank += 1;
        assert.equal(userId, 1);
        assert.equal(itemId, ITEM_NEW);
        assert.equal(accounts.length, 1);
        return { available: true };
      }
    },
    l5Service: {
      async syncAndReconcile(userId, itemId, meta) {
        calls.sync += 1;
        assert.deepEqual({ userId, itemId, meta }, { userId: 1, itemId: ITEM_NEW, meta: { triggerKind: 'webhook_created' } });
        return { runId: 77, accounts: 1, bills: 0, transactions: 2 };
      }
    }
  });

  const result = await service.handleCreated({ userId: 1, itemId: ITEM_NEW, autoSync: true });
  assert.equal(result.action, 'registered');
  assert.equal(result.institution, 'Banco Novo');
  assert.equal(result.syncPerformed, true);
  assert.equal(result.syncRunId, 77);
  assert.deepEqual(calls, { register: 1, bank: 1, sync: 1 });
});

test('7.14.6 item/deleted deactivates locally without deleting the item', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE pluggy_items(
      user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      label TEXT NOT NULL DEFAULT '',
      connector_name TEXT NOT NULL DEFAULT '',
      institution_name TEXT NOT NULL DEFAULT '',
      owner_name TEXT NOT NULL DEFAULT '',
      connector_image_url TEXT NOT NULL DEFAULT '',
      remote_status TEXT NOT NULL DEFAULT '',
      execution_status TEXT NOT NULL DEFAULT '',
      consent_expires_at TEXT,
      remote_updated_at TEXT,
      last_checked_at TEXT,
      last_success_at TEXT,
      last_error TEXT,
      institution_custom_name TEXT NOT NULL DEFAULT '',
      auto_sync_enabled INTEGER NOT NULL DEFAULT 1,
      next_sync_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY(user_id,item_id)
    );
    INSERT INTO pluggy_items(user_id,item_id,label,institution_name,remote_status,auto_sync_enabled,next_sync_at,created_at,updated_at)
    VALUES(1,'${ITEM}','Banco Antigo','Banco Antigo','UPDATED',1,'2026-12-19T00:00:00.000Z','2026-12-01T00:00:00.000Z','2026-12-17T00:00:00.000Z');
  `);
  const repository = createRepository(db);
  let bankRemoved = false;
  const service = createPluggyItemLifecycleService({
    repository,
    bankAccountService: { handleItemRemoved(userId, itemId) { bankRemoved = userId === 1 && itemId === ITEM; } }
  });
  try {
    const result = service.handleDeleted({ userId: 1, itemId: ITEM });
    const row = db.prepare('SELECT * FROM pluggy_items WHERE user_id=1 AND item_id=?').get(ITEM);
    assert.equal(result.action, 'deactivated');
    assert.equal(result.institution, 'Banco Antigo');
    assert.equal(row.remote_status, 'DELETED');
    assert.equal(row.auto_sync_enabled, 0);
    assert.equal(row.next_sync_at, null);
    assert.equal(row.last_error, 'ITEM_DELETED_REMOTE');
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM pluggy_items').get().n, 1);
    assert.equal(bankRemoved, true);
  } finally { db.close(); }
});

test('7.14.6 item/created and item/deleted use editable lifecycle notifications instead of generic webhook alerts', async () => {
  const db = webhookDb();
  const notifications = [];
  const lifecycleCalls = [];
  const lifecycle = {
    async handleCreated(input) {
      lifecycleCalls.push({ kind: 'created', ...input });
      return { action: 'registered', institution: 'Banco Novo', syncPerformed: true, syncRunId: 101 };
    },
    async handleDeleted(input) {
      lifecycleCalls.push({ kind: 'deleted', ...input });
      return { action: 'deactivated', institution: 'Banco Antigo', syncPerformed: false, syncRunId: null };
    }
  };
  const ctx = serviceForLifecycle(db, lifecycle, notifications);
  try {
    accept(ctx.service, { event: 'item/created', eventId: 'created-1', clientId: CLIENT, itemId: ITEM_NEW, triggeredBy: 'USER' });
    accept(ctx.service, { event: 'item/deleted', eventId: 'deleted-1', clientId: CLIENT, itemId: ITEM, triggeredBy: 'USER' });
    const result = await ctx.service.processPendingNow();

    assert.equal(result.processed, 2);
    assert.equal(result.syncedItems, 1);
    assert.equal(lifecycleCalls.length, 2);
    assert.equal(notifications.length, 2);
    assert.deepEqual(notifications.map((n) => n.messageKey).sort(), [
      'notification.pluggy.item.created',
      'notification.pluggy.item.deleted'
    ]);
    assert.ok(notifications.every((n) => n.type !== 'pluggy_webhook_received'));
    assert.equal(notifications.find((n) => n.messageKey.endsWith('.created')).messageVariables.instituicao, 'Banco Novo');
    assert.equal(notifications.find((n) => n.messageKey.endsWith('.deleted')).messageVariables.instituicao, 'Banco Antigo');
    const rows = db.prepare('SELECT event_name,processing_status,sync_performed FROM pluggy_webhook_events ORDER BY id').all();
    assert.deepEqual(rows.map((r) => r.processing_status), ['processed', 'processed']);
    assert.equal(rows[0].sync_performed, 1);
    assert.equal(rows[1].sync_performed, 0);
  } finally {
    db.close();
    fs.rmSync(ctx.root, { recursive: true, force: true });
  }
});

test('7.14.6 lifecycle notification templates are registered in the editable message catalog', () => {
  const created = getMessageCatalogByKey('notification.pluggy.item.created');
  const deleted = getMessageCatalogByKey('notification.pluggy.item.deleted');
  assert.equal(created.catalogId, 'NTF-069');
  assert.equal(deleted.catalogId, 'NTF-070');
  assert.equal(created.category, 'Pluggy');
  assert.equal(deleted.category, 'Pluggy');
  assert.equal(getMessagePreviewFixture(created.messageKey).instituicao, 'Banco Inter');
  assert.equal(getMessagePreviewFixture(deleted.messageKey).instituicao, 'Banco Inter');
});

test('7.14.6 compact people menu stays above following grid rows', () => {
  const root = path.resolve(__dirname, '..', '..');
  const css = fs.readFileSync(path.join(root, 'public', 'rebrand.css'), 'utf8');
  assert.match(css, /\.op-network-card:has\(\.op-people-card-menu\[open\]\)\s*\{\s*z-index:80;\s*\}/);
  assert.match(css, /\.op-people-card-menu\[open\]\s*\{\s*z-index:90;\s*\}/);
});
