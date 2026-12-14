'use strict';
function tableExists(db,name){return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);}

function migratePluggyL61(db){
  for(const name of ['pluggy_card_shares','pluggy_share_baseline','pluggy_card_endings','pluggy_transactions']){
    if(!tableExists(db,name))throw new Error('Pluggy L6.1 exige a tabela existente: '+name);
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS pluggy_card_ending_shares (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_user_id INTEGER NOT NULL,
      recipient_user_id INTEGER NOT NULL,
      owner_person_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      card_last4 TEXT NOT NULL CHECK(length(card_last4)=4 AND card_last4 NOT GLOB '*[^0-9]*'),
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
      UNIQUE(owner_user_id,item_id,account_id,card_last4,recipient_user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_pluggy_ending_shares_recipient
      ON pluggy_card_ending_shares(recipient_user_id,status,updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_pluggy_ending_shares_owner
      ON pluggy_card_ending_shares(owner_user_id,item_id,account_id,card_last4,status);
    CREATE TABLE IF NOT EXISTS pluggy_ending_share_baseline (
      share_id INTEGER NOT NULL,
      transaction_id TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      PRIMARY KEY(share_id,transaction_id)
    );
    CREATE INDEX IF NOT EXISTS idx_pluggy_ending_share_baseline_share
      ON pluggy_ending_share_baseline(share_id);
  `);

  const oldShares=db.prepare('SELECT * FROM pluggy_card_shares ORDER BY id').all();
  const endings=db.prepare(`SELECT last4 FROM pluggy_card_endings
    WHERE user_id=? AND item_id=? AND account_id=? AND classification='card' AND person_id=? ORDER BY last4`);
  const insert=db.prepare(`INSERT OR IGNORE INTO pluggy_card_ending_shares
    (id,owner_user_id,recipient_user_id,owner_person_id,item_id,account_id,card_last4,local_card_id,card_label,status,scope,start_month,baseline_at,created_at,updated_at,responded_at,revoked_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const copyBaseline=db.prepare(`INSERT OR IGNORE INTO pluggy_ending_share_baseline(share_id,transaction_id,recorded_at)
    SELECT ?,b.transaction_id,b.recorded_at
    FROM pluggy_share_baseline b
    JOIN pluggy_transactions t ON t.transaction_id=b.transaction_id
      AND t.user_id=? AND t.item_id=? AND t.account_id=? AND t.card_last4=?
    WHERE b.share_id=?`);
  const stamp=new Date().toISOString();

  db.transaction(()=>{
    for(const s of oldShares){
      const matches=endings.all(s.owner_user_id,s.item_id,s.account_id,s.owner_person_id);
      if(matches.length!==1)continue; // nunca adivinhar entre dois finais.
      const last4=matches[0].last4;
      const baseLabel=String(s.card_label||'Cartão').replace(/\s+•\s+final\s+\d{4}$/i,'');
      insert.run(s.id,s.owner_user_id,s.recipient_user_id,s.owner_person_id,s.item_id,s.account_id,last4,
        s.local_card_id,`${baseLabel} • final ${last4}`,s.status,s.scope,s.start_month,s.baseline_at,
        s.created_at,s.updated_at,s.responded_at,s.revoked_at);
      copyBaseline.run(s.id,s.owner_user_id,s.item_id,s.account_id,last4,s.id);
    }
    // A tabela antiga fica apenas como trilha histórica. Em rollback de código,
    // nenhum compartilhamento amplo volta a ficar ativo silenciosamente.
    db.prepare(`UPDATE pluggy_card_shares SET status='revoked',updated_at=?,revoked_at=COALESCE(revoked_at,?)
      WHERE status IN ('pending','accepted')`).run(stamp,stamp);
  })();
}
module.exports={migratePluggyL61};
