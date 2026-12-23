'use strict';

// New reminder state is separate from the retired monthly_finance_alert_logs.
// Additive and safe to rerun; no historical data is deleted.
function migrateFinanceDueAlertV829(db) {
  if (!db || typeof db.exec !== 'function') throw new Error('DB_REQUIRED');
  db.exec(`
    CREATE TABLE IF NOT EXISTS fin_v2_due_alert_logs (
      user_id INTEGER NOT NULL,
      expense_kind TEXT NOT NULL CHECK (expense_kind IN ('fixed','variable')),
      expense_id INTEGER NOT NULL,
      due_date TEXT NOT NULL,
      stage TEXT NOT NULL CHECK (stage IN ('early','today')),
      notification_id INTEGER,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id,expense_kind,expense_id,due_date,stage),
      FOREIGN KEY(user_id) REFERENCES users(id)
    );
    CREATE INDEX IF NOT EXISTS idx_fin_v2_due_alert_logs_user_date
      ON fin_v2_due_alert_logs(user_id,due_date);
  `);
  const cols = db.prepare('PRAGMA table_info(user_notification_preferences)').all().map(row => row.name);
  if (!cols.includes('finance_due_reminders')) {
    db.exec('ALTER TABLE user_notification_preferences ADD COLUMN finance_due_reminders INTEGER NOT NULL DEFAULT 1;');
  }
}

module.exports = { migrateFinanceDueAlertV829 };
