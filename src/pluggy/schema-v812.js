'use strict';

// One operational Pluggy item can change remote identity without changing its
// stable local item_id, which is referenced by financial and sharing records.
function migratePluggyV812(db) {
  const cols = new Set(db.prepare('PRAGMA table_info(pluggy_items)').all().map(row => row.name));
  if (!cols.has('remote_item_id')) db.exec('ALTER TABLE pluggy_items ADD COLUMN remote_item_id TEXT');
  if (!cols.has('remote_item_changed_at')) db.exec('ALTER TABLE pluggy_items ADD COLUMN remote_item_changed_at TEXT');
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS uq_pluggy_active_remote_item
      ON pluggy_items(remote_item_id) WHERE remote_item_id IS NOT NULL;
    CREATE TABLE IF NOT EXISTS pluggy_item_id_change_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      local_item_id TEXT NOT NULL,
      previous_remote_item_id TEXT NOT NULL,
      new_remote_item_id TEXT NOT NULL,
      verified_at TEXT NOT NULL,
      committed_at TEXT NOT NULL,
      local_evidence_sha256 TEXT NOT NULL,
      remote_evidence_sha256 TEXT NOT NULL,
      accounts_verified INTEGER NOT NULL,
      bills_verified INTEGER NOT NULL,
      transactions_verified INTEGER NOT NULL,
      backup_filename TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'committed' CHECK(status IN ('committed')),
      FOREIGN KEY(user_id) REFERENCES users(id)
    );
    CREATE INDEX IF NOT EXISTS idx_pluggy_item_id_change_history_user_item
      ON pluggy_item_id_change_history(user_id, local_item_id, id DESC);
  `);
}
module.exports = { migratePluggyV812 };
