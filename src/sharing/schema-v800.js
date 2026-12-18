'use strict';

function tableExists(db, name) {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
}

function migratePurchaseSharingV800(db) {
  for (const table of ['users','people','cards','transactions','allocations','friendships','person_app_links','app_settings','closed_months','card_statements']) {
    if (!tableExists(db, table)) throw new Error(`AcerttaPay 8.0.0 exige ${table}`);
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS purchase_share_projections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_user_id INTEGER NOT NULL,
      owner_txn_id INTEGER NOT NULL,
      recipient_user_id INTEGER NOT NULL,
      owner_person_id INTEGER NOT NULL,
      owner_card_id INTEGER NOT NULL,
      recipient_txn_id INTEGER,
      recipient_card_id INTEGER,
      synthetic_card_id INTEGER,
      shared_amount_cents INTEGER NOT NULL DEFAULT 0,
      state TEXT NOT NULL DEFAULT 'eligible',
      duplicate_decision TEXT,
      duplicate_candidates_json TEXT,
      recipient_created INTEGER NOT NULL DEFAULT 0,
      manual_snapshot_json TEXT,
      recipient_snapshot_json TEXT,
      pending_json TEXT,
      category_local_override INTEGER NOT NULL DEFAULT 0,
      contest_group_id TEXT,
      contest_scope TEXT,
      resend_status TEXT,
      effective_at TEXT NOT NULL,
      detached_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(owner_user_id, owner_txn_id, recipient_user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_purchase_share_owner
      ON purchase_share_projections(owner_user_id, owner_txn_id, state);
    CREATE INDEX IF NOT EXISTS idx_purchase_share_recipient
      ON purchase_share_projections(recipient_user_id, recipient_txn_id, state);
    CREATE INDEX IF NOT EXISTS idx_purchase_share_contest
      ON purchase_share_projections(contest_group_id, state);

    CREATE TABLE IF NOT EXISTS purchase_share_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      projection_id INTEGER,
      owner_user_id INTEGER NOT NULL,
      owner_txn_id INTEGER NOT NULL,
      recipient_user_id INTEGER NOT NULL,
      event_type TEXT NOT NULL,
      before_json TEXT,
      after_json TEXT,
      actor_user_id INTEGER,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_purchase_share_events_projection
      ON purchase_share_events(projection_id, id DESC);
    CREATE INDEX IF NOT EXISTS idx_purchase_share_events_owner
      ON purchase_share_events(owner_user_id, owner_txn_id, id DESC);

    CREATE TABLE IF NOT EXISTS purchase_share_synthetic_cards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      recipient_user_id INTEGER NOT NULL,
      owner_user_id INTEGER NOT NULL,
      card_id INTEGER NOT NULL,
      last4 TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(recipient_user_id, owner_user_id),
      UNIQUE(card_id)
    );
    CREATE INDEX IF NOT EXISTS idx_purchase_share_synthetic_recipient
      ON purchase_share_synthetic_cards(recipient_user_id, active);

    CREATE TABLE IF NOT EXISTS purchase_share_card_mappings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      recipient_user_id INTEGER NOT NULL,
      owner_user_id INTEGER NOT NULL,
      owner_card_id INTEGER NOT NULL,
      recipient_card_id INTEGER,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(recipient_user_id, owner_user_id, owner_card_id)
    );
    CREATE INDEX IF NOT EXISTS idx_purchase_share_card_mapping_recipient
      ON purchase_share_card_mappings(recipient_user_id, owner_user_id, active);

    CREATE TABLE IF NOT EXISTS purchase_share_pluggy_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      last4 TEXT NOT NULL,
      owner_person_id INTEGER NOT NULL,
      recipient_user_id INTEGER NOT NULL,
      effective_from TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(owner_user_id, item_id, account_id, last4)
    );
    CREATE INDEX IF NOT EXISTS idx_purchase_share_pluggy_rules_owner
      ON purchase_share_pluggy_rules(owner_user_id, status, item_id, account_id);

    CREATE TABLE IF NOT EXISTS purchase_share_future_blocks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_user_id INTEGER NOT NULL,
      recipient_user_id INTEGER NOT NULL,
      family_kind TEXT NOT NULL,
      family_key TEXT NOT NULL,
      from_year INTEGER,
      from_month INTEGER,
      state TEXT NOT NULL DEFAULT 'contested',
      contest_group_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(owner_user_id, recipient_user_id, family_kind, family_key, from_year, from_month)
    );
    CREATE INDEX IF NOT EXISTS idx_purchase_share_future_blocks_lookup
      ON purchase_share_future_blocks(owner_user_id, recipient_user_id, family_kind, family_key, state);
  `);

  const effective = db.prepare("SELECT value FROM app_settings WHERE key='purchase_sharing_effective_from'").get();
  if (!effective) {
    const stamp = new Date().toISOString();
    db.prepare(`INSERT INTO app_settings(key,value,updated_at,updated_by_user_id) VALUES('purchase_sharing_effective_from',?,?,NULL)`)
      .run(stamp, stamp);
  }

  return {
    tables: [
      'purchase_share_projections',
      'purchase_share_events',
      'purchase_share_synthetic_cards',
      'purchase_share_card_mappings',
      'purchase_share_pluggy_rules',
      'purchase_share_future_blocks'
    ]
  };
}

module.exports = { migratePurchaseSharingV800 };
