'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { migratePluggyV713 } = require('../../src/pluggy/schema-v713');
const {
  PluggyWebhookHttpError,
  createPluggyWebhookService,
  verifyPluggySignature
} = require('../../src/services/pluggyWebhook.service');

const CLIENT = '65a8c757-ef2c-4bc3-94ed-99218f6a0ee8';
const ITEM = 'a5c763cb-0952-457b-9936-630f79c5b016';
const ACCOUNT = '0d5a0de2-9c82-4ea2-af50-31643a632a33';
const HEADER_SECRET = 'a'.repeat(64);
const HEADER_PREVIOUS = 'b'.repeat(64);
const SIGNING_SECRET = `whsec_${'1'.repeat(64)}`;
const SIGNING_PREVIOUS = `whsec_${'2'.repeat(64)}`;

function makeDb({ autoSync = 1, mode = 'auto', activated = true, credentialEnabled = 1 } = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE users(
      id INTEGER PRIMARY KEY,
      email TEXT,
      name TEXT,
      role TEXT,
      status TEXT DEFAULT 'active'
    );
    INSERT INTO users(id,email,name,role,status) VALUES(1,'admin@example.test','Admin','admin','active');

    CREATE TABLE pluggy_credentials(
      user_id INTEGER PRIMARY KEY,
      client_id TEXT NOT NULL,
      encrypted_secret TEXT NOT NULL DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT,
      updated_at TEXT
    );
    INSERT INTO pluggy_credentials(user_id,client_id,enabled) VALUES(1,'${CLIENT}',${credentialEnabled});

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
      VALUES(1,'${ITEM}','Meu banco','Banco teste','Conector teste',${autoSync});

    CREATE TABLE pluggy_import_policies(
      user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      mode TEXT,
      activated_at TEXT,
      PRIMARY KEY(user_id,item_id)
    );
  `);
  db.prepare('INSERT INTO pluggy_import_policies(user_id,item_id,mode,activated_at) VALUES(?,?,?,?)')
    .run(1, ITEM, mode, activated ? '2026-12-17T00:00:00.000Z' : null);
  migratePluggyV713(db);
  return db;
}

function signature(rawBody, secret, nowMs) {
  const timestamp = Math.floor(nowMs / 1000);
  const digest = crypto.createHmac('sha256', secret)
    .update(Buffer.concat([Buffer.from(`${timestamp}.`), rawBody]))
    .digest('hex');
  return `t=${timestamp},v1=${digest}`;
}

function buildPayload(event = 'item/updated', eventId = crypto.randomUUID()) {
  const payload = {
    event,
    eventId,
    clientId: CLIENT,
    itemId: ITEM,
    triggeredBy: 'SYNC'
  };
  if (event.startsWith('transactions/')) {
    payload.accountId = ACCOUNT;
    payload.transactionIds = [crypto.randomUUID()];
  }
  return payload;
}

function makeService(db, options = {}) {
  const clock = options.clock || { nowMs: Date.parse('2026-12-17T03:00:00.000Z') };
  const tempRoot = options.tempRoot || fs.mkdtempSync(path.join(os.tmpdir(), 'acerttapay-webhook-test-'));
  const notifications = options.notifications || [];
  const syncCalls = options.syncCalls || [];
  const l5Service = options.l5Service || {
    async syncAndReconcile(userId, itemId, meta) {
      syncCalls.push({ userId, itemId, meta });
      return { runId: 91, accounts: 1, bills: 2, transactions: 3, imported: 1 };
    }
  };
  const config = {
    enabled: true,
    headerSecret: HEADER_SECRET,
    headerSecretPrevious: HEADER_PREVIOUS,
    signingSecret: SIGNING_SECRET,
    signingSecretPrevious: SIGNING_PREVIOUS,
    notifyOwner: true,
    autoSync: true,
    ...(options.config || {})
  };
  const configRepository = options.configRepository || {
    privateConfig(userId) { return Number(userId) === 1 ? config : null; }
  };
  const service = createPluggyWebhookService({
    db,
    configRepository,
    l5Service,
    itemLifecycleService: options.itemLifecycleService || null,
    createNotification(payload) { notifications.push(payload); return { changes: 1 }; },
    appRoot: tempRoot,
    logDir: path.join(tempRoot, 'data', 'pluggy-webhooks'),
    signatureToleranceSeconds: 300,
    coalesceMs: 0,
    retryBaseMs: 1000,
    maxAttempts: 3,
    now: () => new Date(clock.nowMs),
    logger: { error() {} }
  });
  return { service, clock, tempRoot, notifications, syncCalls, config };
}

function accept(service, clock, payload, { headerSecret = HEADER_SECRET, signingSecret = SIGNING_SECRET } = {}) {
  const rawBody = Buffer.from(JSON.stringify(payload));
  return service.acceptWebhook({
    headerSecret,
    signatureHeader: signature(rawBody, signingSecret, clock.nowMs),
    rawBodyBuffer: rawBody,
    body: payload
  });
}

test('7.13.0 validates HMAC over exact raw body and rejects stale signatures', () => {
  const raw = Buffer.from('{"event":"item/updated"}');
  const nowMs = Date.parse('2026-12-17T03:00:00.000Z');
  assert.equal(verifyPluggySignature({
    headerValue: signature(raw, SIGNING_SECRET, nowMs),
    rawBodyBuffer: raw,
    secrets: [SIGNING_SECRET],
    nowMs,
    toleranceSeconds: 300
  }).ok, true);
  assert.equal(verifyPluggySignature({
    headerValue: signature(raw, SIGNING_SECRET, nowMs - (301 * 1000)),
    rawBodyBuffer: raw,
    secrets: [SIGNING_SECRET],
    nowMs,
    toleranceSeconds: 300
  }).ok, false);
});

test('accepted webhook is idempotent in SQLite while every authenticated delivery is journaled', () => {
  const db = makeDb();
  const ctx = makeService(db);
  try {
    const payload = buildPayload('item/updated', 'event-fixed-1');
    const first = accept(ctx.service, ctx.clock, payload);
    const second = accept(ctx.service, ctx.clock, payload);
    assert.equal(first.duplicate, false);
    assert.equal(second.duplicate, true);
    const row = db.prepare('SELECT * FROM pluggy_webhook_events WHERE event_id=?').get('event-fixed-1');
    assert.equal(row.delivery_count, 2);
    assert.equal(row.processing_status, 'pending');
    assert.equal(row.header_secret_verified, 1);
    assert.equal(row.signature_verified, 1);
    const journal = fs.readFileSync(path.join(ctx.tempRoot, 'data', 'pluggy-webhooks', 'user-1', '2026-12-17.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
    assert.equal(journal.length, 2);
    assert.equal(journal[0].duplicate, false);
    assert.equal(journal[1].duplicate, true);
    assert.equal(journal[0].payload.eventId, 'event-fixed-1');
    assert.ok(!journal[0].headerSecret);
  } finally { db.close(); fs.rmSync(ctx.tempRoot, { recursive: true, force: true }); }
});

test('current and previous header/signing secrets are accepted during rotation', () => {
  const db = makeDb();
  const ctx = makeService(db);
  try {
    assert.doesNotThrow(() => accept(ctx.service, ctx.clock, buildPayload('item/updated', 'rotation-current')));
    assert.doesNotThrow(() => accept(ctx.service, ctx.clock, buildPayload('item/updated', 'rotation-previous'), {
      headerSecret: HEADER_PREVIOUS,
      signingSecret: SIGNING_PREVIOUS
    }));
  } finally { db.close(); fs.rmSync(ctx.tempRoot, { recursive: true, force: true }); }
});

test('invalid secret, invalid signature and unknown client are rejected before persistence', () => {
  const db = makeDb();
  const ctx = makeService(db);
  try {
    const payload = buildPayload('item/updated', 'reject-1');
    assert.throws(() => accept(ctx.service, ctx.clock, payload, { headerSecret: 'wrong' }), (error) => {
      assert.ok(error instanceof PluggyWebhookHttpError); assert.equal(error.status, 401); return true;
    });

    const rawBody = Buffer.from(JSON.stringify(payload));
    assert.throws(() => ctx.service.acceptWebhook({
      headerSecret: HEADER_SECRET,
      signatureHeader: signature(rawBody, `whsec_${'9'.repeat(64)}`, ctx.clock.nowMs),
      rawBodyBuffer: rawBody,
      body: payload
    }), (error) => { assert.equal(error.status, 401); return true; });

    const foreign = { ...payload, eventId: 'reject-foreign', clientId: 'foreign-client' };
    const foreignRaw = Buffer.from(JSON.stringify(foreign));
    assert.throws(() => ctx.service.acceptWebhook({
      headerSecret: HEADER_SECRET,
      signatureHeader: signature(foreignRaw, SIGNING_SECRET, ctx.clock.nowMs),
      rawBodyBuffer: foreignRaw,
      body: foreign
    }), (error) => { assert.equal(error.status, 403); return true; });

    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM pluggy_webhook_events').get().n, 0);
  } finally { db.close(); fs.rmSync(ctx.tempRoot, { recursive: true, force: true }); }
});

test('multiple financial webhooks for the same Item coalesce into one existing L5 sync', async () => {
  const db = makeDb();
  const ctx = makeService(db);
  try {
    accept(ctx.service, ctx.clock, buildPayload('transactions/created', 'batch-1'));
    accept(ctx.service, ctx.clock, buildPayload('item/updated', 'batch-2'));
    const result = await ctx.service.processPendingNow();
    assert.equal(result.syncedItems, 1);
    assert.equal(ctx.syncCalls.length, 1);
    assert.deepEqual(ctx.syncCalls[0], { userId: 1, itemId: ITEM, meta: { triggerKind: 'webhook' } });
    const rows = db.prepare('SELECT * FROM pluggy_webhook_events ORDER BY id').all();
    assert.equal(rows.length, 2);
    assert.ok(rows.every((row) => row.processing_status === 'processed'));
    assert.ok(rows.every((row) => row.sync_performed === 1));
    assert.ok(rows.every((row) => row.sync_run_id === 91));
    assert.equal(ctx.notifications.length, 2);
  } finally { db.close(); fs.rmSync(ctx.tempRoot, { recursive: true, force: true }); }
});

test('paused Item, manual policy and user-disabled webhook sync never bypass existing policy', async () => {
  for (const fixture of [
    { dbOptions: { autoSync: 0 }, config: {}, reason: 'ITEM_AUTO_SYNC_PAUSED' },
    { dbOptions: { mode: 'manual' }, config: {}, reason: 'POLICY_MANUAL' },
    { dbOptions: {}, config: { autoSync: false }, reason: 'WEBHOOK_AUTO_SYNC_DISABLED' }
  ]) {
    const db = makeDb(fixture.dbOptions);
    const ctx = makeService(db, { config: fixture.config });
    try {
      accept(ctx.service, ctx.clock, buildPayload('transactions/updated'));
      await ctx.service.processPendingNow();
      assert.equal(ctx.syncCalls.length, 0);
      const row = db.prepare('SELECT processing_status,result_json FROM pluggy_webhook_events').get();
      assert.equal(row.processing_status, 'ignored');
      assert.equal(JSON.parse(row.result_json).reason, fixture.reason);
    } finally { db.close(); fs.rmSync(ctx.tempRoot, { recursive: true, force: true }); }
  }
});

test('non-financial and future events are preserved and notify owner without mutating finance', async () => {
  const db = makeDb();
  const ctx = makeService(db);
  try {
    const payload = buildPayload('connector/status_updated');
    delete payload.itemId;
    payload.connectorId = crypto.randomUUID();
    accept(ctx.service, ctx.clock, payload);
    await ctx.service.processPendingNow();
    assert.equal(ctx.syncCalls.length, 0);
    assert.equal(ctx.notifications.length, 1);
    const row = db.prepare('SELECT * FROM pluggy_webhook_events').get();
    assert.equal(row.processing_status, 'ignored');
    assert.equal(JSON.parse(row.result_json).reason, 'OBSERVED_ONLY');
  } finally { db.close(); fs.rmSync(ctx.tempRoot, { recursive: true, force: true }); }
});

test('duplicate deliveries do not duplicate owner notification', async () => {
  const db = makeDb();
  const ctx = makeService(db);
  try {
    const payload = buildPayload('item/error', 'notify-once');
    accept(ctx.service, ctx.clock, payload);
    accept(ctx.service, ctx.clock, payload);
    await ctx.service.processPendingNow();
    assert.equal(ctx.notifications.length, 1);
    assert.equal(db.prepare('SELECT delivery_count FROM pluggy_webhook_events').get().delivery_count, 2);
  } finally { db.close(); fs.rmSync(ctx.tempRoot, { recursive: true, force: true }); }
});

test('concurrent L5 sync is retried from durable queue instead of being discarded', async () => {
  const db = makeDb();
  let calls = 0;
  const ctx = makeService(db, {
    l5Service: {
      async syncAndReconcile() {
        calls += 1;
        if (calls === 1) throw Object.assign(new Error('busy'), { code: 'SYNC_ALREADY_RUNNING' });
        return { runId: 92, transactions: 4 };
      }
    }
  });
  try {
    accept(ctx.service, ctx.clock, buildPayload('transactions/deleted', 'retry-1'));
    await ctx.service.processPendingNow();
    let row = db.prepare('SELECT * FROM pluggy_webhook_events').get();
    assert.equal(row.processing_status, 'pending');
    assert.equal(row.attempt_count, 1);
    assert.equal(row.last_error, 'SYNC_ALREADY_RUNNING');

    ctx.clock.nowMs += 2000;
    await ctx.service.processPendingNow();
    row = db.prepare('SELECT * FROM pluggy_webhook_events').get();
    assert.equal(row.processing_status, 'processed');
    assert.equal(row.sync_performed, 1);
    assert.equal(row.sync_run_id, 92);
    assert.equal(calls, 2);
  } finally { db.close(); fs.rmSync(ctx.tempRoot, { recursive: true, force: true }); }
});

test('item/deleted delegates to non-destructive lifecycle handling and never deletes local finance records', async () => {
  const db = makeDb();
  const ctx = makeService(db, {
    itemLifecycleService: {
      async handleCreated() { throw new Error('not expected'); },
      async handleDeleted({ userId, itemId }) {
        assert.equal(userId, 1);
        assert.equal(itemId, ITEM);
        return { action: 'deactivated', institution: 'Banco teste', syncPerformed: false, syncRunId: null };
      }
    }
  });
  try {
    accept(ctx.service, ctx.clock, buildPayload('item/deleted', 'item-delete-deactivate'));
    await ctx.service.processPendingNow();
    assert.equal(ctx.syncCalls.length, 0);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM pluggy_items WHERE user_id=1 AND item_id=?').get(ITEM).n, 1);
    const row = db.prepare('SELECT processing_status,result_json FROM pluggy_webhook_events WHERE event_id=?').get('item-delete-deactivate');
    assert.equal(row.processing_status, 'processed');
    assert.equal(JSON.parse(row.result_json).lifecycle, 'deactivated');
    assert.equal(ctx.notifications.length, 1);
    assert.equal(ctx.notifications[0].messageKey, 'notification.pluggy.item.deleted');
  } finally { db.close(); fs.rmSync(ctx.tempRoot, { recursive: true, force: true }); }
});
