'use strict';

function tableExists(db,name){
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
}

function migratePluggyFin07B1(db){
  for(const name of ['users','transactions','cards','pluggy_financial_links','pluggy_transactions']){
    if(!tableExists(db,name))throw new Error('FIN-07B1 exige a tabela existente: '+name);
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS pluggy_duplicate_cases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      viewer_user_id INTEGER NOT NULL,
      owner_user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      transaction_id TEXT NOT NULL,
      context TEXT NOT NULL CHECK(context IN ('owner','shared')),
      share_id INTEGER NOT NULL DEFAULT 0,
      card_last4 TEXT,
      local_candidate_txn_id INTEGER,
      pluggy_local_txn_id INTEGER,
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved')),
      decision TEXT CHECK(decision IS NULL OR decision IN ('keep_existing','import_anyway','show_both','no_longer_match')),
      details_json TEXT NOT NULL DEFAULT '{}',
      detected_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      resolved_at TEXT,
      notified_at TEXT,
      UNIQUE(viewer_user_id,owner_user_id,item_id,account_id,transaction_id,context,share_id)
    );
    CREATE INDEX IF NOT EXISTS idx_pluggy_duplicate_cases_open
      ON pluggy_duplicate_cases(viewer_user_id,status,updated_at DESC,id DESC);
    CREATE INDEX IF NOT EXISTS idx_pluggy_duplicate_cases_remote
      ON pluggy_duplicate_cases(owner_user_id,item_id,account_id,transaction_id,context,share_id);
  `);
}

module.exports={migratePluggyFin07B1};
