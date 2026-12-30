'use strict';

// 8.14.1: durable state for an Item replacement. No changes to financial data.
function migratePluggyV8141(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS pluggy_item_replacement_operations (
      operation_id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      local_item_id TEXT NOT NULL,
      previous_remote_item_id TEXT NOT NULL,
      new_remote_item_id TEXT NOT NULL,
      local_evidence_sha256 TEXT NOT NULL,
      remote_evidence_sha256 TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN
        ('queued','validating','backing_up','committing','completed','failed','interrupted')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      finished_at TEXT,
      backup_filename TEXT,
      change_history_id INTEGER,
      error_code TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS ux_pluggy_replacement_one_active
      ON pluggy_item_replacement_operations(user_id,local_item_id)
      WHERE status IN ('queued','validating','backing_up','committing');
    CREATE INDEX IF NOT EXISTS ix_pluggy_replacement_latest
      ON pluggy_item_replacement_operations(user_id,local_item_id,created_at DESC);
  `);
}
module.exports = { migratePluggyV8141 };
