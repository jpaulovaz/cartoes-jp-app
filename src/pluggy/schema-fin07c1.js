'use strict';

function tableExists(db,name){return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);}
function columnExists(db,table,column){return db.prepare(`PRAGMA table_info(${table})`).all().some(row=>row.name===column);}

function migratePluggyFin07C1(db){
  for(const name of ['pluggy_card_ending_shares','transactions','allocations','cards','pluggy_financial_links']){
    if(!tableExists(db,name))throw new Error('FIN-07C1 exige a tabela existente: '+name);
  }
  if(!columnExists(db,'pluggy_card_ending_shares','recipient_card_id')){
    db.exec('ALTER TABLE pluggy_card_ending_shares ADD COLUMN recipient_card_id INTEGER');
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS pluggy_shared_financial_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      share_id INTEGER NOT NULL,
      recipient_user_id INTEGER NOT NULL,
      owner_user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      transaction_id TEXT NOT NULL,
      owner_local_txn_id INTEGER NOT NULL,
      recipient_local_txn_id INTEGER,
      recipient_card_id INTEGER NOT NULL,
      bank_status TEXT,
      source_amount_cents INTEGER NOT NULL DEFAULT 0,
      state TEXT NOT NULL DEFAULT 'active' CHECK(state IN ('active','removed')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      removed_at TEXT,
      UNIQUE(recipient_user_id,share_id,transaction_id)
    );
    CREATE INDEX IF NOT EXISTS idx_pluggy_shared_financial_local
      ON pluggy_shared_financial_links(recipient_user_id,recipient_local_txn_id,state);
    CREATE INDEX IF NOT EXISTS idx_pluggy_shared_financial_share
      ON pluggy_shared_financial_links(share_id,state,updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_pluggy_shared_financial_owner
      ON pluggy_shared_financial_links(owner_user_id,item_id,state);
  `);
}

module.exports={migratePluggyFin07C1};
