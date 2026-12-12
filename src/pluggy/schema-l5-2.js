'use strict';
function tableExists(db,name){return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);}
function migratePluggyL52(db){
  for(const name of ['users','people','friendships','person_app_links','pluggy_items','pluggy_accounts','pluggy_account_links','pluggy_financial_links','transactions','allocations']){
    if(!tableExists(db,name))throw new Error('Pluggy L5.2 exige a tabela existente: '+name);
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS pluggy_card_shares (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_user_id INTEGER NOT NULL,
      recipient_user_id INTEGER NOT NULL,
      owner_person_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      local_card_id INTEGER NOT NULL,
      card_label TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','rejected','revoked')),
      scope TEXT CHECK(scope IS NULL OR scope IN ('current','all','next','new','custom')),
      start_month TEXT,
      baseline_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      responded_at TEXT,
      revoked_at TEXT,
      UNIQUE(owner_user_id,item_id,account_id,recipient_user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_pluggy_shares_recipient
      ON pluggy_card_shares(recipient_user_id,status,updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_pluggy_shares_owner
      ON pluggy_card_shares(owner_user_id,item_id,account_id,status);

    CREATE TABLE IF NOT EXISTS pluggy_share_baseline (
      share_id INTEGER NOT NULL,
      transaction_id TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      PRIMARY KEY(share_id,transaction_id)
    );
    CREATE INDEX IF NOT EXISTS idx_pluggy_share_baseline_share ON pluggy_share_baseline(share_id);
  `);
}
module.exports={migratePluggyL52};
