'use strict';

/**
 * L3: optional import policy and manual review only. Never writes to the
 * AcerttaPay financial tables. The L1 snapshot and L2 links remain intact.
 */
function migratePluggyL3(db) {
  for (const table of ['users','pluggy_items','pluggy_transactions','pluggy_accounts','pluggy_bills','pluggy_card_endings','pluggy_account_links']) {
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table)) {
      throw new Error('Pluggy L3 exige a tabela existente: ' + table);
    }
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS pluggy_import_policies (
      user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      scope TEXT NOT NULL CHECK (scope IN ('current','all','next','new','custom')),
      mode TEXT NOT NULL CHECK (mode IN ('auto','review','manual')),
      initial_month TEXT,
      reference_month TEXT,
      baseline_at TEXT,
      approved_at TEXT,
      approved_snapshot_at TEXT,
      approved_digest TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id,item_id)
    );
    CREATE TABLE IF NOT EXISTS pluggy_import_baseline (
      user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      transaction_id TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      PRIMARY KEY (user_id,item_id,account_id,transaction_id)
    );
    CREATE TABLE IF NOT EXISTS pluggy_review_decisions (
      user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      transaction_id TEXT NOT NULL,
      decision TEXT NOT NULL CHECK (decision IN ('include','ignore','later')),
      source_digest TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id,item_id,account_id,transaction_id)
    );
    CREATE INDEX IF NOT EXISTS idx_pluggy_l3_decision_user_item
      ON pluggy_review_decisions(user_id,item_id,decision);
    CREATE INDEX IF NOT EXISTS idx_pluggy_l3_baseline_user_item
      ON pluggy_import_baseline(user_id,item_id);
  `);
}
module.exports={migratePluggyL3};
