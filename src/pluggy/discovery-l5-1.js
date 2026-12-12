'use strict';
function createDiscoveryService(db){
  const unseen=db.prepare(`SELECT t.* FROM pluggy_transactions t
    LEFT JOIN pluggy_seen_transactions s
      ON s.user_id=t.user_id AND s.item_id=t.item_id AND s.account_id=t.account_id AND s.transaction_id=t.transaction_id
    WHERE t.user_id=? AND t.item_id=? AND s.transaction_id IS NULL
    ORDER BY t.account_id,t.transaction_id`);
  const insert=db.prepare(`INSERT OR IGNORE INTO pluggy_seen_transactions
    (user_id,item_id,account_id,transaction_id,first_seen_at,first_seen_run_id) VALUES(?,?,?,?,?,?)`);
  function capture(userId,itemId,runId=null){
    const rows=unseen.all(userId,itemId);
    if(!rows.length)return [];
    const stamp=new Date().toISOString();
    db.transaction(()=>{
      for(const row of rows)insert.run(userId,itemId,row.account_id,row.transaction_id,stamp,runId||null);
    })();
    return rows;
  }
  return {capture};
}
module.exports={createDiscoveryService};
