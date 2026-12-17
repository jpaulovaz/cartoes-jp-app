'use strict';

function migratePluggyV7131(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS pluggy_webhook_configs (
      user_id INTEGER PRIMARY KEY,
      enabled INTEGER NOT NULL DEFAULT 0,
      encrypted_header_secret TEXT,
      encrypted_header_secret_previous TEXT,
      encrypted_signing_secret TEXT,
      encrypted_signing_secret_previous TEXT,
      auto_sync INTEGER NOT NULL DEFAULT 1,
      notify_owner INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE INDEX IF NOT EXISTS idx_pluggy_webhook_configs_enabled
      ON pluggy_webhook_configs(enabled, user_id);
  `);
  return { table: 'pluggy_webhook_configs' };
}

module.exports = { migratePluggyV7131 };
