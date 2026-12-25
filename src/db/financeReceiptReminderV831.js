'use strict';

// 8.3.1: an additive marker for receipts booked in advance and an independent
// deduplication ledger. Existing receipts remain unmarked, without backfilling
// past or today's income as a future appointment.
function migrateFinanceReceiptReminderV831(db) {
  if (!db || typeof db.exec !== 'function') throw new Error('DB_REQUIRED');
  const columns=db.prepare('PRAGMA table_info(fin_v2_oneoffs)').all().map(row=>row.name);
  if (!columns.includes('remind_on_date')) {
    db.exec('ALTER TABLE fin_v2_oneoffs ADD COLUMN remind_on_date INTEGER NOT NULL DEFAULT 0 CHECK(remind_on_date IN (0,1));');
  }
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_fin_v2_receipts_reminder_due
      ON fin_v2_oneoffs(user_id,kind,remind_on_date,event_date);
    CREATE TABLE IF NOT EXISTS fin_v2_receipt_reminder_logs (
      user_id INTEGER NOT NULL,
      receipt_id INTEGER NOT NULL,
      due_date TEXT NOT NULL,
      notification_id INTEGER,
      created_at TEXT NOT NULL,
      PRIMARY KEY(user_id,receipt_id,due_date),
      FOREIGN KEY(user_id) REFERENCES users(id)
    );
    CREATE INDEX IF NOT EXISTS idx_fin_v2_receipt_reminder_logs_user_date
      ON fin_v2_receipt_reminder_logs(user_id,due_date);
  `);
}

module.exports = { migrateFinanceReceiptReminderV831 };
