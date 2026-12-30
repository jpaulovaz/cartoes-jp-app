'use strict';

/** V8.14.0: aliases refer to remote IDs, never renumber financial/local IDs. */
function migratePluggyV814(db) {
  const itemColumns=new Set(db.prepare('PRAGMA table_info(pluggy_items)').all().map(r=>r.name));
  if(!itemColumns.has('replacement_review_required'))db.exec('ALTER TABLE pluggy_items ADD COLUMN replacement_review_required INTEGER NOT NULL DEFAULT 0');
  db.exec(`
    CREATE TABLE IF NOT EXISTS pluggy_item_account_aliases (
      user_id INTEGER NOT NULL,local_item_id TEXT NOT NULL,remote_account_id TEXT NOT NULL,
      local_account_id TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('credit','bank')),
      change_history_id INTEGER NOT NULL,created_at TEXT NOT NULL,
      PRIMARY KEY(user_id,local_item_id,remote_account_id)
    );
    CREATE INDEX IF NOT EXISTS idx_pluggy_item_account_alias_local
      ON pluggy_item_account_aliases(user_id,local_item_id,local_account_id);
    CREATE TABLE IF NOT EXISTS pluggy_item_transaction_aliases (
      user_id INTEGER NOT NULL,local_item_id TEXT NOT NULL,remote_account_id TEXT NOT NULL,
      remote_transaction_id TEXT NOT NULL,local_account_id TEXT NOT NULL,
      local_transaction_id TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('credit','bank')),
      change_history_id INTEGER NOT NULL,created_at TEXT NOT NULL,
      PRIMARY KEY(user_id,local_item_id,remote_account_id,remote_transaction_id)
    );
    CREATE INDEX IF NOT EXISTS idx_pluggy_item_transaction_alias_local
      ON pluggy_item_transaction_aliases(user_id,local_item_id,local_account_id,local_transaction_id);
    CREATE TABLE IF NOT EXISTS pluggy_item_bill_aliases (
      user_id INTEGER NOT NULL,local_item_id TEXT NOT NULL,remote_account_id TEXT NOT NULL,
      remote_bill_id TEXT NOT NULL,local_account_id TEXT NOT NULL,
      local_bill_id TEXT NOT NULL,change_history_id INTEGER NOT NULL,created_at TEXT NOT NULL,
      PRIMARY KEY(user_id,local_item_id,remote_account_id,remote_bill_id)
    );
    CREATE TABLE IF NOT EXISTS pluggy_item_replacement_holds (
      user_id INTEGER NOT NULL,local_item_id TEXT NOT NULL,remote_account_id TEXT NOT NULL,
      remote_transaction_id TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('credit','bank')),
      reason TEXT NOT NULL,change_history_id INTEGER NOT NULL,created_at TEXT NOT NULL,
      transaction_date TEXT,amount_cents INTEGER,description TEXT,status TEXT,
      reviewed_at TEXT,review_decision TEXT,
      PRIMARY KEY(user_id,local_item_id,remote_account_id,remote_transaction_id)
    );
    CREATE INDEX IF NOT EXISTS idx_pluggy_item_replacement_holds_review
      ON pluggy_item_replacement_holds(user_id,local_item_id,reviewed_at);
    CREATE TABLE IF NOT EXISTS pluggy_item_replacement_legacy (
      user_id INTEGER NOT NULL,local_item_id TEXT NOT NULL,local_account_id TEXT NOT NULL,
      local_record_id TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('credit','bank','bill')),
      change_history_id INTEGER NOT NULL,created_at TEXT NOT NULL,last_seen_run_id INTEGER,
      PRIMARY KEY(user_id,local_item_id,kind,local_account_id,local_record_id)
    );
    CREATE INDEX IF NOT EXISTS idx_pluggy_item_replacement_legacy_run
      ON pluggy_item_replacement_legacy(user_id,local_item_id,kind,last_seen_run_id);
  `);
}
module.exports={migratePluggyV814};
