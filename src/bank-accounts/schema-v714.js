'use strict';

function tableExists(db, name) {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=? LIMIT 1").get(name);
}

function migrateBankAccountsV714(db) {
  if (!db) throw new Error('DB_REQUIRED');
  db.exec(`
    CREATE TABLE IF NOT EXISTS pluggy_bank_item_state (
      user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      discovery_status TEXT NOT NULL DEFAULT 'unknown',
      bank_accounts_found INTEGER NOT NULL DEFAULT 0,
      last_checked_at TEXT,
      last_error TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY(user_id, item_id),
      FOREIGN KEY(user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS pluggy_bank_accounts (
      user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      institution_name TEXT,
      subtype TEXT,
      name TEXT,
      marketing_name TEXT,
      number_last4 TEXT,
      currency_code TEXT NOT NULL DEFAULT 'BRL',
      enabled INTEGER NOT NULL DEFAULT 0,
      remote_present INTEGER NOT NULL DEFAULT 1,
      balance_cents INTEGER,
      closing_balance_cents INTEGER,
      automatically_invested_balance_cents INTEGER,
      overdraft_contracted_limit_cents INTEGER,
      overdraft_used_limit_cents INTEGER,
      unarranged_overdraft_amount_cents INTEGER,
      first_discovered_at TEXT NOT NULL,
      last_discovered_at TEXT NOT NULL,
      enabled_at TEXT,
      disabled_at TEXT,
      last_synced_at TEXT,
      last_success_at TEXT,
      next_sync_at TEXT,
      last_error TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY(user_id, item_id, account_id),
      FOREIGN KEY(user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS pluggy_bank_transactions (
      user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      transaction_id TEXT NOT NULL,
      transaction_date TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      type TEXT,
      status TEXT,
      operation_type TEXT,
      operation_type_additional_info TEXT,
      category_name TEXT,
      category_id TEXT,
      description TEXT,
      description_raw TEXT,
      currency_code TEXT NOT NULL DEFAULT 'BRL',
      payment_method TEXT,
      payment_reason TEXT,
      counterparty_name TEXT,
      source_fingerprint TEXT,
      is_self_transfer INTEGER NOT NULL DEFAULT 0,
      self_transfer_source TEXT,
      is_credit_card_payment INTEGER NOT NULL DEFAULT 0,
      credit_card_payment_source TEXT,
      is_future_pending INTEGER NOT NULL DEFAULT 0,
      remote_present INTEGER NOT NULL DEFAULT 1,
      remote_created_at TEXT,
      remote_updated_at TEXT,
      first_seen_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY(user_id, item_id, account_id, transaction_id),
      FOREIGN KEY(user_id) REFERENCES users(id)
    );

    CREATE INDEX IF NOT EXISTS idx_pluggy_bank_accounts_user_enabled
      ON pluggy_bank_accounts(user_id, enabled, remote_present);
    CREATE INDEX IF NOT EXISTS idx_pluggy_bank_accounts_item
      ON pluggy_bank_accounts(user_id, item_id, remote_present);
    CREATE INDEX IF NOT EXISTS idx_pluggy_bank_accounts_due
      ON pluggy_bank_accounts(enabled, next_sync_at, user_id, item_id);
    CREATE INDEX IF NOT EXISTS idx_pluggy_bank_transactions_account_date
      ON pluggy_bank_transactions(user_id, item_id, account_id, transaction_date DESC);
    CREATE INDEX IF NOT EXISTS idx_pluggy_bank_transactions_user_date
      ON pluggy_bank_transactions(user_id, transaction_date DESC);
    CREATE INDEX IF NOT EXISTS idx_pluggy_bank_transactions_analytics
      ON pluggy_bank_transactions(user_id, status, is_self_transfer, is_credit_card_payment, transaction_date);
  `);
  return {
    version: '7.14.0',
    tables: ['pluggy_bank_item_state', 'pluggy_bank_accounts', 'pluggy_bank_transactions'].filter((name) => tableExists(db, name))
  };
}

module.exports = { migrateBankAccountsV714 };
