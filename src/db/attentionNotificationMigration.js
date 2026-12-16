'use strict';

function tableExists(db, tableName) {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=? LIMIT 1").get(tableName);
}

function columnExists(db, tableName, columnName) {
  if (!tableExists(db, tableName)) return false;
  return db.prepare(`PRAGMA table_info(${tableName})`).all().some((row) => row.name === columnName);
}

function migrateAttentionNotifications(db) {
  if (!db) throw new Error('migrateAttentionNotifications requer db.');
  if (!tableExists(db, 'user_notification_preferences')) {
    throw new Error('user_notification_preferences precisa existir antes da migration de atenção.');
  }

  const addedColumns = [];
  if (!columnExists(db, 'user_notification_preferences', 'pluggy_review_reminders')) {
    db.exec("ALTER TABLE user_notification_preferences ADD COLUMN pluggy_review_reminders INTEGER NOT NULL DEFAULT 1;");
    addedColumns.push('pluggy_review_reminders');
  }
  if (!columnExists(db, 'user_notification_preferences', 'unassigned_purchase_reminders')) {
    db.exec("ALTER TABLE user_notification_preferences ADD COLUMN unassigned_purchase_reminders INTEGER NOT NULL DEFAULT 1;");
    addedColumns.push('unassigned_purchase_reminders');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS attention_notification_state (
      user_id INTEGER NOT NULL,
      attention_type TEXT NOT NULL,
      source_key TEXT NOT NULL,
      first_seen_at TEXT NOT NULL,
      first_notified_at TEXT,
      last_seen_at TEXT NOT NULL,
      resolved_at TEXT,
      PRIMARY KEY (user_id, attention_type, source_key),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
    CREATE INDEX IF NOT EXISTS idx_attention_notification_state_open
      ON attention_notification_state(user_id, attention_type, resolved_at, last_seen_at);
  `);

  return { addedColumns, table: 'attention_notification_state' };
}

module.exports = { migrateAttentionNotifications };
