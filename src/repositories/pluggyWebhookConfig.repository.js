'use strict';

const { encryptWebhookSecret, decryptWebhookSecret } = require('../pluggy/crypto');

const ISO = () => new Date().toISOString();

function createPluggyWebhookConfigRepository({ db, env = process.env } = {}) {
  if (!db) throw new Error('DB_REQUIRED');

  const selectStmt = db.prepare(`SELECT * FROM pluggy_webhook_configs WHERE user_id = ? LIMIT 1`);
  const credentialsStmt = db.prepare(`SELECT user_id, client_id, enabled FROM pluggy_credentials WHERE user_id = ? LIMIT 1`);
  const upsertStmt = db.prepare(`
    INSERT INTO pluggy_webhook_configs(
      user_id, enabled,
      encrypted_header_secret, encrypted_header_secret_previous,
      encrypted_signing_secret, encrypted_signing_secret_previous,
      auto_sync, notify_owner, created_at, updated_at
    ) VALUES(?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET
      enabled=excluded.enabled,
      encrypted_header_secret=excluded.encrypted_header_secret,
      encrypted_header_secret_previous=excluded.encrypted_header_secret_previous,
      encrypted_signing_secret=excluded.encrypted_signing_secret,
      encrypted_signing_secret_previous=excluded.encrypted_signing_secret_previous,
      auto_sync=excluded.auto_sync,
      notify_owner=excluded.notify_owner,
      updated_at=excluded.updated_at
  `);

  function getRow(userId) {
    return selectStmt.get(Number(userId || 0)) || null;
  }

  function credentialsStatus(userId) {
    const row = credentialsStmt.get(Number(userId || 0));
    return row ? { configured: true, enabled: Number(row.enabled || 0) === 1, clientId: String(row.client_id || '') } : { configured: false, enabled: false, clientId: '' };
  }

  function status(userId) {
    const row = getRow(userId);
    return {
      configured: !!row,
      enabled: Number(row?.enabled || 0) === 1,
      autoSync: row ? Number(row.auto_sync || 0) === 1 : true,
      notifyOwner: row ? Number(row.notify_owner || 0) === 1 : true,
      headerSecretConfigured: !!String(row?.encrypted_header_secret || ''),
      headerSecretPreviousConfigured: !!String(row?.encrypted_header_secret_previous || ''),
      signingSecretConfigured: !!String(row?.encrypted_signing_secret || ''),
      signingSecretPreviousConfigured: !!String(row?.encrypted_signing_secret_previous || ''),
      updatedAt: row?.updated_at || null
    };
  }

  function decryptField(value, userId) {
    return value ? decryptWebhookSecret(value, Number(userId), env) : '';
  }

  function privateConfig(userId) {
    const row = getRow(userId);
    if (!row) return null;
    return {
      userId: Number(row.user_id),
      enabled: Number(row.enabled || 0) === 1,
      headerSecret: decryptField(row.encrypted_header_secret, userId),
      headerSecretPrevious: decryptField(row.encrypted_header_secret_previous, userId),
      signingSecret: decryptField(row.encrypted_signing_secret, userId),
      signingSecretPrevious: decryptField(row.encrypted_signing_secret_previous, userId),
      autoSync: Number(row.auto_sync || 0) === 1,
      notifyOwner: Number(row.notify_owner || 0) === 1,
      updatedAt: row.updated_at || null
    };
  }

  function encryptField(value, userId) {
    const text = String(value || '').trim();
    return text ? encryptWebhookSecret(text, Number(userId), env) : null;
  }

  function saveConfig(userId, config = {}) {
    const id = Number(userId || 0);
    const now = ISO();
    const existing = getRow(id);
    upsertStmt.run(
      id,
      config.enabled ? 1 : 0,
      encryptField(config.headerSecret, id),
      encryptField(config.headerSecretPrevious, id),
      encryptField(config.signingSecret, id),
      encryptField(config.signingSecretPrevious, id),
      config.autoSync === false ? 0 : 1,
      config.notifyOwner === false ? 0 : 1,
      existing?.created_at || now,
      now
    );
    return status(id);
  }

  return { getRow, credentialsStatus, status, privateConfig, saveConfig };
}

module.exports = { createPluggyWebhookConfigRepository };
