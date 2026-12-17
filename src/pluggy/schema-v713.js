'use strict';

function migratePluggyV713(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS pluggy_webhook_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id TEXT NOT NULL UNIQUE,
      event_name TEXT NOT NULL,
      client_id TEXT NOT NULL,
      user_id INTEGER,
      item_id TEXT,
      account_id TEXT,
      triggered_by TEXT,
      payload_json TEXT NOT NULL,
      header_secret_verified INTEGER NOT NULL DEFAULT 0,
      signature_verified INTEGER NOT NULL DEFAULT 0,
      received_at TEXT NOT NULL,
      last_received_at TEXT NOT NULL,
      delivery_count INTEGER NOT NULL DEFAULT 1,
      processing_status TEXT NOT NULL DEFAULT 'pending',
      processing_started_at TEXT,
      attempt_count INTEGER NOT NULL DEFAULT 0,
      next_attempt_at TEXT,
      sync_requested INTEGER NOT NULL DEFAULT 0,
      sync_performed INTEGER NOT NULL DEFAULT 0,
      sync_run_id INTEGER,
      notification_sent_at TEXT,
      processed_at TEXT,
      last_error TEXT,
      result_json TEXT,
      log_path TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE INDEX IF NOT EXISTS idx_pluggy_webhook_events_pending
      ON pluggy_webhook_events(processing_status, next_attempt_at, received_at, id);

    CREATE INDEX IF NOT EXISTS idx_pluggy_webhook_events_item
      ON pluggy_webhook_events(user_id, item_id, received_at, id);

    CREATE INDEX IF NOT EXISTS idx_pluggy_webhook_events_name
      ON pluggy_webhook_events(event_name, received_at, id);
  `);

  return { table: 'pluggy_webhook_events' };
}

module.exports = { migratePluggyV713 };
