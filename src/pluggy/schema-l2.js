'use strict';

/**
 * Pluggy L2: associations owned by the AcerttaPay user, not bank-side changes.
 * A bank account is the billing unit; an ending identifies the instrument/user.
 * Additive migration: never changes cards, people, transactions or L1 snapshots.
 */
function migratePluggyL2(db) {
  const required = ['pluggy_items', 'pluggy_accounts', 'pluggy_transactions', 'cards', 'people'];
  for (const name of required) {
    if (!db.prepare('SELECT 1 FROM sqlite_master WHERE type=? AND name=?').get('table', name)) {
      throw new Error(`Pluggy L2 requer tabela existente: ${name}`);
    }
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS pluggy_account_links (
      user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      card_id INTEGER,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, item_id, account_id),
      CHECK (card_id IS NULL OR card_id > 0)
    );
    CREATE INDEX IF NOT EXISTS idx_pluggy_account_local_card
      ON pluggy_account_links (user_id, card_id);
    CREATE TABLE IF NOT EXISTS pluggy_card_endings (
      user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      last4 TEXT NOT NULL CHECK (length(last4)=4 AND last4 NOT GLOB '*[^0-9]*'),
      classification TEXT NOT NULL DEFAULT 'review'
        CHECK (classification IN ('review','card','administrative','ignored')),
      person_id INTEGER,
      manually_added INTEGER NOT NULL DEFAULT 0 CHECK (manually_added IN (0,1)),
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, item_id, account_id, last4),
      CHECK (classification='card' OR person_id IS NULL)
    );
    CREATE INDEX IF NOT EXISTS idx_pluggy_ending_person
      ON pluggy_card_endings (user_id, person_id);
  `);
}
module.exports = { migratePluggyL2 };
