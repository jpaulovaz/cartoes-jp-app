'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { makeClient } = require('../../src/pluggy/client');
const { connectClientUserId, createPluggyConnectService } = require('../../src/pluggy/connect');
const { createPluggyWebhookService } = require('../../src/services/pluggyWebhook.service');
const { migratePluggyV713 } = require('../../src/pluggy/schema-v713');

const KEY = Buffer.alloc(32, 9).toString('base64');
const CLIENT = 'client-personal-passport';
const ITEM = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const HEADER_SECRET = 'a'.repeat(64);
const SIGNING_SECRET = `whsec_${'1'.repeat(64)}`;

function response(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() { return body; }
  };
}

test('7.15.0 client authenticates server-side, discovers MeuPluggy and creates scoped Connect Token', async () => {
  const calls = [];
  const fakeFetch = async (url, options = {}) => {
    calls.push({ url, options });
    if (url.endsWith('/auth')) return response({ apiKey: 'api-key-1' });
    if (url.includes('/connectors?')) return response({ results: [{ id: 200, name: 'MeuPluggy', isSandbox: false }] });
    if (url.endsWith('/connect_token')) return response({ accessToken: 'connect-token-1' });
    throw new Error(`unexpected ${url}`);
  };
  const api = makeClient('client-id', 'client-secret', { fetchImpl: fakeFetch });
  await api.auth();
  const connectors = await api.connectors({ name: 'MeuPluggy', sandbox: false });
  const token = await api.connectToken({ options: { clientUserId: 'opaque', avoidDuplicates: true } });
  assert.equal(connectors.results[0].id, 200);
  assert.equal(token.accessToken, 'connect-token-1');
  assert.equal(calls[0].options.headers['X-API-KEY'], undefined);
  assert.equal(calls[1].options.headers['X-API-KEY'], 'api-key-1');
  assert.equal(calls[2].options.headers['X-API-KEY'], 'api-key-1');
  assert.deepEqual(JSON.parse(calls[2].options.body), { options: { clientUserId: 'opaque', avoidDuplicates: true } });
});

test('7.15.0 connect clientUserId is stable, opaque and tied to the AcerttaPay encryption key', () => {
  const env = { PLUGGY_ENCRYPTION_KEY: KEY };
  const first = connectClientUserId(17, env);
  const second = connectClientUserId(17, env);
  const other = connectClientUserId(18, env);
  assert.equal(first, second);
  assert.notEqual(first, other);
  assert.match(first, /^ap_[a-f0-9]{40}$/);
  assert.equal(first.includes('17'), false);
});

test('7.15.0 connect service uses the current user credentials and forces the live MeuPluggy connector', async () => {
  const env = { PLUGGY_ENCRYPTION_KEY: KEY };
  const calls = [];
  const repo = {
    privateCredentials(userId) {
      assert.equal(userId, 7);
      return { clientId: 'client-id-7', clientSecret: 'secret-7' };
    },
    getItem() { return null; }
  };
  const fakeFetch = async (url, options = {}) => {
    calls.push({ url, options });
    if (url.endsWith('/auth')) return response({ apiKey: 'api-key-7' });
    if (url.includes('/connectors?')) return response({ results: [{ id: 200, name: 'MeuPluggy' }, { id: 999, name: 'Outro' }] });
    if (url.endsWith('/connect_token')) return response({ accessToken: 'token-7' });
    throw new Error(`unexpected ${url}`);
  };
  const service = createPluggyConnectService({ repo, fetchImpl: fakeFetch, env });
  const result = await service.issueToken(7);
  assert.equal(result.connectorId, 200);
  assert.equal(result.accessToken, 'token-7');
  const payload = JSON.parse(calls.find((call) => call.url.endsWith('/connect_token')).options.body);
  assert.equal(payload.options.avoidDuplicates, true);
  assert.equal(payload.options.clientUserId, service.expectedClientUserId(7));
  assert.equal(Object.prototype.hasOwnProperty.call(payload.options, 'webhookUrl'), false);
});

function makeWebhookDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY, email TEXT, name TEXT, role TEXT, status TEXT DEFAULT 'active');
    INSERT INTO users VALUES(1,'owner@test','Owner','user','active');
    CREATE TABLE pluggy_credentials(user_id INTEGER PRIMARY KEY, client_id TEXT NOT NULL, encrypted_secret TEXT NOT NULL DEFAULT '', enabled INTEGER NOT NULL DEFAULT 1, created_at TEXT, updated_at TEXT);
    INSERT INTO pluggy_credentials(user_id,client_id,enabled) VALUES(1,'${CLIENT}',1);
    CREATE TABLE pluggy_items(user_id INTEGER NOT NULL,item_id TEXT NOT NULL,label TEXT DEFAULT '',institution_name TEXT DEFAULT '',institution_custom_name TEXT DEFAULT '',connector_name TEXT DEFAULT '',auto_sync_enabled INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(user_id,item_id));
    CREATE TABLE pluggy_import_policies(user_id INTEGER NOT NULL,item_id TEXT NOT NULL,mode TEXT,activated_at TEXT,PRIMARY KEY(user_id,item_id));
  `);
  migratePluggyV713(db);
  return db;
}

function sign(rawBody, nowMs) {
  const t = Math.floor(nowMs / 1000);
  const digest = crypto.createHmac('sha256', SIGNING_SECRET).update(Buffer.concat([Buffer.from(`${t}.`), rawBody])).digest('hex');
  return `t=${t},v1=${digest}`;
}

function webhookContext({ matchClientUserId = true, autoSync = true } = {}) {
  const db = makeWebhookDb();
  const nowMs = Date.parse('2026-12-17T22:00:00.000Z');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'acerttapay-v715-connect-'));
  const finalizeCalls = [];
  const connectService = {
    matchesClientUserId(userId, value) {
      assert.equal(userId, 1);
      return matchClientUserId && value === 'opaque-user-1';
    },
    async finalizeItemBestEffort(userId, itemId, options) {
      finalizeCalls.push({ userId, itemId, options });
      return { created: true, sync: { runId: 77, accounts: 3, bills: 2, transactions: 15 } };
    }
  };
  const service = createPluggyWebhookService({
    db,
    connectService,
    configRepository: {
      privateConfig(userId) {
        return Number(userId) === 1 ? { enabled: true, headerSecret: HEADER_SECRET, signingSecret: SIGNING_SECRET, autoSync, notifyOwner: false } : null;
      }
    },
    appRoot: root,
    logDir: path.join(root, 'data', 'pluggy-webhooks'),
    coalesceMs: 0,
    now: () => new Date(nowMs),
    logger: { error() {} }
  });
  return { db, root, service, finalizeCalls, nowMs };
}

function acceptCreated(ctx, clientUserId) {
  const payload = { event: 'item/created', eventId: crypto.randomUUID(), clientId: CLIENT, itemId: ITEM, clientUserId, triggeredBy: 'USER' };
  const rawBody = Buffer.from(JSON.stringify(payload));
  ctx.service.acceptWebhook({ headerSecret: HEADER_SECRET, signatureHeader: sign(rawBody, ctx.nowMs), rawBodyBuffer: rawBody, body: payload });
}

test('7.15.0 item/created from an AcerttaPay Connect session is auto-registered even before local Item mapping exists', async () => {
  const ctx = webhookContext();
  try {
    acceptCreated(ctx, 'opaque-user-1');
    const summary = await ctx.service.processPendingNow();
    assert.equal(ctx.finalizeCalls.length, 1);
    assert.deepEqual(ctx.finalizeCalls[0], { userId: 1, itemId: ITEM, options: { triggerKind: 'connect-webhook', skipSyncIfFreshExisting: true } });
    assert.equal(summary.processed, 1);
    const row = ctx.db.prepare('SELECT processing_status,sync_performed,sync_run_id,result_json FROM pluggy_webhook_events').get();
    assert.equal(row.processing_status, 'processed');
    assert.equal(row.sync_performed, 1);
    assert.equal(row.sync_run_id, 77);
    assert.equal(JSON.parse(row.result_json).connected, true);
  } finally { ctx.db.close(); fs.rmSync(ctx.root, { recursive: true, force: true }); }
});

test('7.15.0 item/created without the AcerttaPay clientUserId is observed but never auto-registered', async () => {
  const ctx = webhookContext({ matchClientUserId: false });
  try {
    acceptCreated(ctx, 'foreign-session');
    await ctx.service.processPendingNow();
    assert.equal(ctx.finalizeCalls.length, 0);
    const row = ctx.db.prepare('SELECT processing_status,result_json FROM pluggy_webhook_events').get();
    assert.equal(row.processing_status, 'ignored');
    assert.equal(JSON.parse(row.result_json).reason, 'CONNECT_CLIENT_USER_MISMATCH');
  } finally { ctx.db.close(); fs.rmSync(ctx.root, { recursive: true, force: true }); }
});



test('7.15.0 item/created is observation-only when webhook auto sync is disabled', async () => {
  const ctx = webhookContext({ autoSync: false });
  try {
    acceptCreated(ctx, 'opaque-user-1');
    await ctx.service.processPendingNow();
    assert.equal(ctx.finalizeCalls.length, 0);
    const row = ctx.db.prepare('SELECT processing_status,result_json FROM pluggy_webhook_events').get();
    assert.equal(row.processing_status, 'ignored');
    assert.equal(JSON.parse(row.result_json).reason, 'WEBHOOK_AUTO_SYNC_DISABLED');
  } finally { ctx.db.close(); fs.rmSync(ctx.root, { recursive: true, force: true }); }
});

test('7.15.0 UI uses Connect/Passport instead of manual Item ID and keeps people menus above following rows', () => {
  const root = path.resolve(__dirname, '..', '..');
  const view = fs.readFileSync(path.join(root, 'views', 'pluggy.ejs'), 'utf8');
  const routes = fs.readFileSync(path.join(root, 'src', 'pluggy', 'routes.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'public', 'rebrand.css'), 'utf8');
  assert.match(view, /Conectar Meu Pluggy/);
  assert.match(view, /pluggy-connect\/v2\.8\.2\/pluggy-connect\.js/);
  assert.match(view, /selectedConnectorId:token\.connectorId/);
  assert.doesNotMatch(view, /name="item_id"/);
  assert.match(routes, /router\.post\('\/connect\/token'/);
  assert.match(routes, /WEBHOOK_NOT_READY/);
  assert.match(routes, /pluggyWebhookConfig\.autoSync/);
  assert.match(routes, /!webhook\.enabled\|\|!webhook\.autoSync/);
  assert.match(css, /op-network-card:has\(\.op-people-card-menu\[open\]\).*z-index:80/);
});
