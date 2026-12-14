'use strict';

function tableExists(db, name) {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
}
function columns(db, table) {
  return new Set(db.prepare(`PRAGMA table_info("${String(table).replaceAll('"','""')}")`).all().map(row => row.name));
}
function addColumn(db, table, name, definition) {
  if (!columns(db, table).has(name)) db.exec(`ALTER TABLE "${table}" ADD COLUMN ${name} ${definition}`);
}

function migratePluggyV61(db) {
  for (const table of ['pluggy_transactions', 'pluggy_financial_links', 'transactions', 'allocations']) {
    if (!tableExists(db, table)) throw new Error(`Pluggy 6.1 exige a tabela ${table}.`);
  }

  // Merchant metadata is useful evidence for installment-family correlation.
  // It is descriptive only and never changes the bank transaction itself.
  addColumn(db, 'pluggy_transactions', 'merchant_cnpj', "TEXT NOT NULL DEFAULT ''");
  addColumn(db, 'pluggy_transactions', 'merchant_name', "TEXT NOT NULL DEFAULT ''");
  addColumn(db, 'pluggy_transactions', 'merchant_business_name', "TEXT NOT NULL DEFAULT ''");

  db.exec(`
    CREATE TABLE IF NOT EXISTS pluggy_installment_groups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      total_installments INTEGER NOT NULL,
      purchase_date TEXT,
      merchant_cnpj TEXT NOT NULL DEFAULT '',
      merchant_name TEXT NOT NULL DEFAULT '',
      description_norm TEXT NOT NULL DEFAULT '',
      anchor_amount_cents INTEGER,
      anchor_competence_month TEXT,
      confidence REAL NOT NULL DEFAULT 0,
      match_source TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_pluggy_installment_groups_owner
      ON pluggy_installment_groups(user_id, item_id, account_id, total_installments);

    CREATE TABLE IF NOT EXISTS pluggy_installment_members (
      group_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      transaction_id TEXT NOT NULL,
      installment_number INTEGER,
      total_installments INTEGER NOT NULL,
      number_source TEXT NOT NULL DEFAULT '',
      competence_month TEXT,
      purchase_date TEXT,
      bank_date TEXT,
      amount_cents INTEGER,
      confidence REAL NOT NULL DEFAULT 0,
      match_source TEXT NOT NULL DEFAULT '',
      first_seen_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      PRIMARY KEY (user_id, item_id, account_id, transaction_id),
      FOREIGN KEY (group_id) REFERENCES pluggy_installment_groups(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_pluggy_installment_members_group
      ON pluggy_installment_members(group_id, installment_number, competence_month);

    CREATE TABLE IF NOT EXISTS pluggy_installment_rules (
      group_id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL,
      from_installment INTEGER,
      from_competence_month TEXT,
      split_mode TEXT NOT NULL CHECK(split_mode IN ('equal','ratio')),
      people_json TEXT NOT NULL,
      source_local_txn_id INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (group_id) REFERENCES pluggy_installment_groups(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_pluggy_installment_rules_user
      ON pluggy_installment_rules(user_id, group_id);
  `);
}

module.exports = { migratePluggyV61 };
