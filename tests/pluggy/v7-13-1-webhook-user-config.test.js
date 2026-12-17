'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { migratePluggyV713 } = require('../../src/pluggy/schema-v713');
const { migratePluggyV7131 } = require('../../src/pluggy/schema-v7131');
const { createPluggyWebhookConfigRepository } = require('../../src/repositories/pluggyWebhookConfig.repository');
const { createPluggyWebhookConfigService } = require('../../src/services/pluggyWebhookConfig.service');
const { createPluggyWebhookService } = require('../../src/services/pluggyWebhook.service');

const KEY = Buffer.alloc(32, 7).toString('base64');
const CLIENT_A = 'client-a-personal-app';
const CLIENT_B = 'client-b-personal-app';
const ITEM_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ITEM_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const HEADER_A = 'a'.repeat(64);
const HEADER_B = 'b'.repeat(64);
const SIGN_A = `whsec_${'1'.repeat(64)}`;
const SIGN_B = `whsec_${'2'.repeat(64)}`;

function dbFixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY, email TEXT, name TEXT, role TEXT, status TEXT DEFAULT 'active');
    INSERT INTO users VALUES(1,'a@test','A','user','active');
    INSERT INTO users VALUES(2,'b@test','B','admin','active');
    CREATE TABLE pluggy_credentials(user_id INTEGER PRIMARY KEY, client_id TEXT NOT NULL, encrypted_secret TEXT NOT NULL DEFAULT '', enabled INTEGER NOT NULL DEFAULT 1, created_at TEXT, updated_at TEXT);
    INSERT INTO pluggy_credentials(user_id,client_id,enabled) VALUES(1,'${CLIENT_A}',1),(2,'${CLIENT_B}',1);
    CREATE TABLE pluggy_items(user_id INTEGER NOT NULL,item_id TEXT NOT NULL,label TEXT DEFAULT '',institution_name TEXT DEFAULT '',institution_custom_name TEXT DEFAULT '',connector_name TEXT DEFAULT '',auto_sync_enabled INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(user_id,item_id));
    INSERT INTO pluggy_items(user_id,item_id,label,auto_sync_enabled) VALUES(1,'${ITEM_A}','A',1),(2,'${ITEM_B}','B',1);
    CREATE TABLE pluggy_import_policies(user_id INTEGER NOT NULL,item_id TEXT NOT NULL,mode TEXT,activated_at TEXT,PRIMARY KEY(user_id,item_id));
    INSERT INTO pluggy_import_policies VALUES(1,'${ITEM_A}','auto','2026-12-17T00:00:00Z'),(2,'${ITEM_B}','auto','2026-12-17T00:00:00Z');
  `);
  migratePluggyV713(db);
  migratePluggyV7131(db);
  return db;
}

function sign(body, secret, nowMs) {
  const t = Math.floor(nowMs / 1000);
  return `t=${t},v1=${crypto.createHmac('sha256', secret).update(Buffer.concat([Buffer.from(`${t}.`), body])).digest('hex')}`;
}

function saveUserConfig(repo, userId, headerSecret, signingSecret, extra = {}) {
  repo.saveConfig(userId, { enabled: true, headerSecret, signingSecret, autoSync: true, notifyOwner: true, ...extra });
}

test('7.13.1 stores one encrypted webhook configuration per user and never exposes secrets in status', () => {
  const db = dbFixture();
  const repo = createPluggyWebhookConfigRepository({ db, env: { PLUGGY_ENCRYPTION_KEY: KEY } });
  try {
    saveUserConfig(repo, 1, HEADER_A, SIGN_A);
    saveUserConfig(repo, 2, HEADER_B, SIGN_B, { autoSync: false });
    const raw = db.prepare('SELECT * FROM pluggy_webhook_configs ORDER BY user_id').all();
    assert.equal(raw.length, 2);
    assert.notEqual(raw[0].encrypted_header_secret, HEADER_A);
    assert.notEqual(raw[0].encrypted_signing_secret, SIGN_A);
    assert.equal(repo.privateConfig(1).headerSecret, HEADER_A);
    assert.equal(repo.privateConfig(2).signingSecret, SIGN_B);
    assert.equal(repo.privateConfig(2).autoSync, false);
    const status = repo.status(1);
    assert.equal(status.headerSecretConfigured, true);
    assert.equal(status.signingSecretConfigured, true);
    assert.equal(Object.prototype.hasOwnProperty.call(status, 'headerSecret'), false);
  } finally { db.close(); }
});

test('7.13.1 service preserves blank secrets, supports explicit rotation clear and blocks incomplete activation', () => {
  const db = dbFixture();
  const repo = createPluggyWebhookConfigRepository({ db, env: { PLUGGY_ENCRYPTION_KEY: KEY } });
  const service = createPluggyWebhookConfigService({ repository: repo });
  try {
    service.save({ userId: 1, body: { enabled: '1', autoSync: '1', notifyOwner: '1', headerSecret: HEADER_A, signingSecret: SIGN_A } });
    service.save({ userId: 1, body: { enabled: '1', autoSync: '1', notifyOwner: '1', headerSecretPrevious: 'c'.repeat(64), signingSecretPrevious: `whsec_${'3'.repeat(64)}` } });
    assert.equal(repo.privateConfig(1).headerSecret, HEADER_A);
    assert.equal(repo.privateConfig(1).headerSecretPrevious, 'c'.repeat(64));
    service.save({ userId: 1, body: { enabled: '1', autoSync: '1', notifyOwner: '1', clearHeaderSecretPrevious: '1', clearSigningSecretPrevious: '1' } });
    assert.equal(repo.privateConfig(1).headerSecretPrevious, '');
    assert.throws(() => service.save({ userId: 2, body: { enabled: '1', autoSync: '1', notifyOwner: '1' } }), /secret do header/i);
  } finally { db.close(); }
});

test('7.13.1 authenticates each clientId only with its owner secrets and journals by user', () => {
  const db = dbFixture();
  const configRepo = createPluggyWebhookConfigRepository({ db, env: { PLUGGY_ENCRYPTION_KEY: KEY } });
  saveUserConfig(configRepo, 1, HEADER_A, SIGN_A);
  saveUserConfig(configRepo, 2, HEADER_B, SIGN_B);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'acerttapay-wh-user-'));
  const nowMs = Date.parse('2026-12-17T04:00:00Z');
  const notifications = [];
  const service = createPluggyWebhookService({ db, configRepository: configRepo, appRoot: root, coalesceMs: 0, now: () => new Date(nowMs), createNotification: (p) => notifications.push(p), logger: { error() {} } });
  try {
    const payloadA = { event: 'item/error', eventId: 'evt-user-a', clientId: CLIENT_A, itemId: ITEM_A };
    const rawA = Buffer.from(JSON.stringify(payloadA));
    const accepted = service.acceptWebhook({ headerSecret: HEADER_A, signatureHeader: sign(rawA, SIGN_A, nowMs), rawBodyBuffer: rawA, body: payloadA });
    assert.equal(accepted.userId, 1);
    assert.throws(() => service.acceptWebhook({ headerSecret: HEADER_B, signatureHeader: sign(rawA, SIGN_B, nowMs), rawBodyBuffer: rawA, body: { ...payloadA, eventId: 'wrong-owner' } }), /Autenticação/);
    const journalPath = path.join(root, 'data', 'pluggy-webhooks', 'user-1', '2026-12-17.jsonl');
    assert.equal(fs.existsSync(journalPath), true);
  } finally { db.close(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('7.13.1 notification is sent only to the webhook owner even when another user is admin', async () => {
  const db = dbFixture();
  const configRepo = createPluggyWebhookConfigRepository({ db, env: { PLUGGY_ENCRYPTION_KEY: KEY } });
  saveUserConfig(configRepo, 1, HEADER_A, SIGN_A);
  saveUserConfig(configRepo, 2, HEADER_B, SIGN_B);
  const nowMs = Date.parse('2026-12-17T04:00:00Z');
  const notifications = [];
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'acerttapay-wh-notify-'));
  const service = createPluggyWebhookService({ db, configRepository: configRepo, appRoot: root, coalesceMs: 0, now: () => new Date(nowMs), createNotification: (p) => notifications.push(p), logger: { error() {} } });
  try {
    const payload = { event: 'item/error', eventId: 'evt-notify-owner', clientId: CLIENT_A, itemId: ITEM_A };
    const raw = Buffer.from(JSON.stringify(payload));
    service.acceptWebhook({ headerSecret: HEADER_A, signatureHeader: sign(raw, SIGN_A, nowMs), rawBodyBuffer: raw, body: payload });
    await service.processPendingNow();
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0].userId, 1);
    assert.equal(notifications.some((n) => n.userId === 2), false);
  } finally { db.close(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('7.13.1 has no global webhook secrets in appConfig or env templates', () => {
  const root = path.resolve(__dirname, '..', '..');
  for (const file of ['src/appConfig.js', '.env.example', 'env.minimal', 'server.runtime.js']) {
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    assert.doesNotMatch(text, /PLUGGY_WEBHOOK_(?:ENABLED|HEADER_SECRET|SIGNING_SECRET|AUTO_SYNC|ADMIN_NOTIFY)/);
  }
  const settings = fs.readFileSync(path.join(root, 'views/partials/settings/pluggy-section.ejs'), 'utf8');
  assert.match(settings, /action="\/pluggy\/webhook-config"/);
  assert.match(settings, /Webhook da sua conta/);
  assert.match(settings, /X-AcerttaPay-Webhook-Secret/);
  assert.doesNotMatch(settings, /value="<%=\s*w\.(?:headerSecret|signingSecret)/);
});
