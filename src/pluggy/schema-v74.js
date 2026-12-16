'use strict';

// FIN-7.4: a autorização pertence ao cartão local, não a um Item/final bancário.
// A identidade da projeção é (share_id, owner_txn_id), independente da origem.
function migratePluggyV74(db){
  for(const table of ['users','people','cards','transactions','allocations','friendships','person_app_links']){
    if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table))
      throw new Error('FIN-7.4 exige '+table);
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS local_card_shares (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_user_id INTEGER NOT NULL,
      recipient_user_id INTEGER NOT NULL,
      owner_person_id INTEGER NOT NULL,
      local_card_id INTEGER NOT NULL,
      recipient_card_id INTEGER,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','rejected','revoked')),
      accepted_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(owner_user_id,local_card_id,recipient_user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_local_share_source_alloc ON allocations(user_id,person_id,transaction_id);
    CREATE INDEX IF NOT EXISTS idx_local_share_txns_card ON transactions(user_id,card_id,txn_date);
    CREATE INDEX IF NOT EXISTS idx_local_card_shares_owner ON local_card_shares(owner_user_id,status,local_card_id);
    CREATE INDEX IF NOT EXISTS idx_local_card_shares_recipient ON local_card_shares(recipient_user_id,status);
    CREATE TABLE IF NOT EXISTS local_card_share_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      share_id INTEGER NOT NULL REFERENCES local_card_shares(id),
      owner_txn_id INTEGER NOT NULL,
      recipient_txn_id INTEGER,
      state TEXT NOT NULL CHECK(state IN ('history_pending','duplicate_pending','active','kept','removed')),
      decision TEXT CHECK(decision IS NULL OR decision IN ('keep_existing','show_both','overwrite_existing')),
      recipient_created INTEGER NOT NULL DEFAULT 0,
      source_amount_cents INTEGER NOT NULL DEFAULT 0,
      source_snapshot_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      decided_at TEXT,
      UNIQUE(share_id,owner_txn_id)
    );
    CREATE INDEX IF NOT EXISTS idx_local_share_entries_pending ON local_card_share_entries(share_id,state);
    CREATE INDEX IF NOT EXISTS idx_local_share_entries_recipient ON local_card_share_entries(recipient_txn_id,state);
    CREATE TRIGGER IF NOT EXISTS trg_local_card_share_protect_card
    BEFORE DELETE ON cards
    WHEN EXISTS(SELECT 1 FROM local_card_shares s WHERE s.status IN ('pending','accepted')
      AND ((s.owner_user_id=OLD.user_id AND s.local_card_id=OLD.id)
        OR (s.recipient_user_id=OLD.user_id AND s.recipient_card_id=OLD.id)))
    BEGIN SELECT RAISE(ABORT,'LOCAL_CARD_SHARE_CARD_IN_USE'); END;
    CREATE TABLE IF NOT EXISTS pluggy_overwrite_audit (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      case_id INTEGER NOT NULL,
      local_txn_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      transaction_id TEXT NOT NULL,
      before_json TEXT NOT NULL,
      after_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(user_id,case_id)
    );
  `);
  // Atualiza o CHECK legado sem reconstruir tabela de compras nem perder decisões.
  // Novas decisões de sobrescrita usam a tabela de auditoria e o estado da compra.
  // Em vez de alterar a CHECK da tabela antiga, a decisão persistida permanece
  // `import_anyway` + registro de auditoria específico para `overwrite_existing`.
}
module.exports={migratePluggyV74};
