'use strict';

function migrateBackgroundJobs(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS background_jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      kind TEXT NOT NULL CHECK(kind IN ('whatsapp_summary','monthly_email','manual_backup','pluggy_check')),
      scope_key TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'queued'
        CHECK(status IN ('queued','running','done','error','interrupted')),
      payload_json TEXT,
      result_json TEXT,
      public_message TEXT,
      attempts INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      started_at TEXT,
      finished_at TEXT,
      updated_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_bg_jobs_active_scope
      ON background_jobs(scope_key) WHERE status IN ('queued','running');
    CREATE INDEX IF NOT EXISTS idx_bg_jobs_user_recent
      ON background_jobs(user_id,id DESC);
    CREATE INDEX IF NOT EXISTS idx_bg_jobs_pending
      ON background_jobs(status,id);
  `);
}

module.exports = { migrateBackgroundJobs };
