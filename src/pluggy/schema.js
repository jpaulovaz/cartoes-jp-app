'use strict';
function migratePluggyL1(db) {
  // Migration is additive: no changes to financial tables.
  const users = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'users'").get();
  if (!users) throw new Error('Tabela users inexistente: execute a migracao normal do AcerttaPay antes do Pluggy L1.');
  db.exec(`
    CREATE TABLE IF NOT EXISTS pluggy_credentials (
      user_id INTEGER PRIMARY KEY,
      client_id TEXT NOT NULL,
      encrypted_secret TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS pluggy_items (
      user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      label TEXT NOT NULL DEFAULT '',
      connector_name TEXT NOT NULL DEFAULT '',
      institution_name TEXT NOT NULL DEFAULT '',
      owner_name TEXT NOT NULL DEFAULT '',
      connector_image_url TEXT NOT NULL DEFAULT '',
      remote_status TEXT NOT NULL DEFAULT '',
      execution_status TEXT NOT NULL DEFAULT '',
      consent_expires_at TEXT,
      remote_updated_at TEXT,
      last_checked_at TEXT,
      last_success_at TEXT,
      last_error TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, item_id)
    );
    CREATE TABLE IF NOT EXISTS pluggy_accounts (
      user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      name TEXT NOT NULL DEFAULT '',
      last4 TEXT NOT NULL DEFAULT '',
      brand TEXT NOT NULL DEFAULT '',
      level TEXT NOT NULL DEFAULT '',
      account_status TEXT NOT NULL DEFAULT '',
      additional_cards_json TEXT NOT NULL DEFAULT '[]',
      PRIMARY KEY (user_id, item_id, account_id)
    );
    CREATE TABLE IF NOT EXISTS pluggy_bills (
      user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      bill_id TEXT NOT NULL,
      due_date TEXT,
      closing_date TEXT,
      total_cents INTEGER,
      PRIMARY KEY (user_id, item_id, account_id, bill_id)
    );
    CREATE TABLE IF NOT EXISTS pluggy_transactions (
      user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      transaction_id TEXT NOT NULL,
      transaction_date TEXT,
      description TEXT NOT NULL DEFAULT '',
      amount_cents INTEGER NOT NULL,
      type TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT '',
      operation_type TEXT NOT NULL DEFAULT '',
      card_last4 TEXT NOT NULL DEFAULT '',
      bill_id TEXT,
      forecast_month TEXT,
      installment_number INTEGER,
      total_installments INTEGER,
      category_name TEXT,
      category_id TEXT,
      PRIMARY KEY (user_id, item_id, account_id, transaction_id)
    );
    CREATE INDEX IF NOT EXISTS idx_pluggy_txn_filter
      ON pluggy_transactions(user_id, item_id, forecast_month, status, transaction_date);
    CREATE INDEX IF NOT EXISTS idx_pluggy_card_last4
      ON pluggy_transactions(user_id, item_id, account_id, card_last4);
    CREATE TABLE IF NOT EXISTS pluggy_sync_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      status TEXT NOT NULL,
      started_at TEXT NOT NULL,
      finished_at TEXT,
      accounts_count INTEGER NOT NULL DEFAULT 0,
      bills_count INTEGER NOT NULL DEFAULT 0,
      transactions_count INTEGER NOT NULL DEFAULT 0,
      pages_count INTEGER NOT NULL DEFAULT 0,
      error_code TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_pluggy_run_user_item
      ON pluggy_sync_runs(user_id, item_id, id DESC);
  `);
  require('./schema-l4a').migratePluggyL4A(db);
}
module.exports = { migratePluggyL1 };
