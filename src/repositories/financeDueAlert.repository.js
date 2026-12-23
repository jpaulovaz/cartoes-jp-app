'use strict';

function createFinanceDueAlertRepository(db) {
  if (!db) throw new Error('FINANCE_DUE_ALERT_DB_REQUIRED');
  const insert = db.prepare(`
    INSERT OR IGNORE INTO fin_v2_due_alert_logs
      (user_id, expense_kind, expense_id, due_date, stage, notification_id, created_at)
    VALUES (?, ?, ?, ?, ?, NULL, ?)
  `);
  const update = db.prepare(`
    UPDATE fin_v2_due_alert_logs SET notification_id=?
    WHERE user_id=? AND expense_kind=? AND expense_id=? AND due_date=? AND stage=?
  `);
  const remove = db.prepare(`
    DELETE FROM fin_v2_due_alert_logs
    WHERE user_id=? AND expense_kind=? AND expense_id=? AND due_date=? AND stage=?
  `);
  const activeUsers = db.prepare(`
    SELECT id FROM users
    WHERE COALESCE(status,'active')='active' AND deleted_at IS NULL
    ORDER BY id
  `);
  return {
    activeUsers: () => activeUsers.all().map(row => Number(row.id)).filter(Number.isSafeInteger),
    claimAndNotify({ userId, kind, expenseId, dueDate, stage, createNotification }) {
      // The log and in-app notification commit together. A second scheduler instance
      // cannot claim the same expense/due date/stage more than once.
      return db.transaction(() => {
        const key = [userId, kind, expenseId, dueDate, stage];
        if (!insert.run(...key, new Date().toISOString()).changes) return false;
        const notification = createNotification();
        if (!notification) {
          remove.run(...key);
          return false;
        }
        update.run(Number(notification.lastInsertRowid || notification.id || 0) || null, ...key);
        return true;
      })();
    }
  };
}

module.exports = { createFinanceDueAlertRepository };
