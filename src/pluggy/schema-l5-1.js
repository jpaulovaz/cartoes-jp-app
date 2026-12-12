'use strict';
function tableExists(db,name){return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);}
function migratePluggyL51(db){
  for(const name of ['pluggy_items','pluggy_transactions','pluggy_sync_runs']){
    if(!tableExists(db,name))throw new Error('Pluggy L5.1 exige a tabela existente: '+name);
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS pluggy_seen_transactions (
      user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      transaction_id TEXT NOT NULL,
      first_seen_at TEXT NOT NULL,
      first_seen_run_id INTEGER,
      PRIMARY KEY(user_id,item_id,account_id,transaction_id)
    );
    CREATE INDEX IF NOT EXISTS idx_pluggy_seen_user_item
      ON pluggy_seen_transactions(user_id,item_id,first_seen_at);
  `);
  const stamp=new Date().toISOString();
  db.prepare(`INSERT OR IGNORE INTO pluggy_seen_transactions
    (user_id,item_id,account_id,transaction_id,first_seen_at,first_seen_run_id)
    SELECT user_id,item_id,account_id,transaction_id,?,NULL FROM pluggy_transactions`).run(stamp);
}
module.exports={migratePluggyL51};
