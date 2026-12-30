'use strict';

/** 8.14.5: durable, owner-scoped batches for specifically approved reconnection purchases.
 * No change to financial or Pluggy remote identity tables. */
function migratePluggyV8145(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS pluggy_reconnection_import_jobs (
      job_id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      local_item_id TEXT NOT NULL,
      remote_item_id TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('queued','collecting','importing','completed','failed','interrupted')),
      requested_json TEXT NOT NULL,
      result_json TEXT,
      error_code TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      finished_at TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS ux_pluggy_reconnection_import_active
      ON pluggy_reconnection_import_jobs(user_id,local_item_id)
      WHERE status IN ('queued','collecting','importing');
    CREATE INDEX IF NOT EXISTS ix_pluggy_reconnection_import_latest
      ON pluggy_reconnection_import_jobs(user_id,local_item_id,created_at DESC);
  `);
}
module.exports={migratePluggyV8145};
