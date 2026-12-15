'use strict';

// Reconhece a mesma transacao bancaria quando a Pluggy muda somente o Item ID.
// Nunca deduz identidade por descricao/valor: exige account_id + transaction_id.
const {randomUUID}=require('node:crypto');
const {originalDate}=require('./dates-l4a');
const {sourceDigest}=require('./policy-l3');

function tableExists(db,name){return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);}
function createIdentityMigrationService(db){
  const matches=db.prepare(`SELECT l.*,t.id AS found_local,t.user_id AS found_user,
      t.card_id,t.txn_date,t.amount_cents,t.due_month,t.due_year,t.raw_json,
      CASE WHEN i.item_id IS NULL THEN 0 ELSE 1 END AS old_item_registered
    FROM pluggy_financial_links l
    LEFT JOIN transactions t ON t.id=l.local_txn_id AND t.user_id=l.user_id
    LEFT JOIN pluggy_items i ON i.user_id=l.user_id AND i.item_id=l.item_id
    WHERE l.user_id=? AND l.account_id=? AND l.transaction_id=? AND l.item_id<>?
    ORDER BY l.imported_at,l.item_id`);
  const shared=tableExists(db,'pluggy_shared_financial_links')
    ?db.prepare(`SELECT 1 FROM pluggy_shared_financial_links
        WHERE owner_user_id=? AND owner_local_txn_id=? AND state='active' LIMIT 1`):null;
  const activeShares=tableExists(db,'pluggy_card_ending_shares')
    ?db.prepare(`SELECT 1 FROM pluggy_card_ending_shares
        WHERE owner_user_id=? AND item_id=? AND account_id=? AND status IN ('pending','accepted') LIMIT 1`):null;
  const installments=tableExists(db,'pluggy_installment_members')
    ?db.prepare(`SELECT 1 FROM pluggy_installment_members
        WHERE user_id=? AND item_id=? AND account_id=? AND transaction_id=? LIMIT 1`):null;
  const hasGuards=tableExists(db,'pluggy_financial_write_guards');
  const hasAudit=tableExists(db,'pluggy_audit_events');
  const unlink=db.prepare(`UPDATE pluggy_financial_links
    SET state='user_deleted',local_txn_id=NULL,deleted_at=?,updated_at=?
    WHERE user_id=? AND item_id=? AND account_id=? AND transaction_id=? AND state='active' AND local_txn_id=?`);
  const insert=db.prepare(`INSERT INTO pluggy_financial_links
    (user_id,item_id,account_id,transaction_id,local_txn_id,state,bank_status,kind,source_digest,imported_at,updated_at)
    VALUES(?,?,?,?,?,'active',?,?,?,?,?)`);
  const putGuard=hasGuards?db.prepare('INSERT INTO pluggy_financial_write_guards(user_id,local_txn_id,token,created_at) VALUES(?,?,?,?)'):null;
  const delGuard=hasGuards?db.prepare('DELETE FROM pluggy_financial_write_guards WHERE user_id=? AND local_txn_id=? AND token=?'):null;
  const updateRaw=db.prepare('UPDATE transactions SET raw_json=? WHERE user_id=? AND id=?');
  const insertAudit=hasAudit?db.prepare(`INSERT INTO pluggy_audit_events
    (user_id,item_id,account_id,transaction_id,local_txn_id,event_type,before_json,after_json,created_at)
    VALUES(?,?,?,?,?,?,?,?,?)`):null;

  function probe(userId,row){
    const found=matches.all(userId,row.account_id,row.transaction_id,row.item_id);
    if(!found.length)return {status:'none',found};
    const active=found.filter(x=>x.state==='active');
    // Old tombstones from earlier migrations are not competing active purchases.
    if(!active.length){
      // An explicit user deletion must not be silently resurrected by a new Item.
      if(found.some(x=>x.state==='user_deleted'))return {status:'suppressed',found};
      return {status:'none',found};
    }
    if(active.length!==1)return {status:'review',reason:'multiple_bank_identities',found};
    const old=active[0];
    if(!old.found_local)return {status:'review',reason:'old_link_broken',found};
    if(old.old_item_registered)return {status:'review',reason:'old_item_still_registered',found};
    if(!hasGuards||!hasAudit)return {status:'review',reason:'migration_guard_unavailable',found};
    let raw;
    try{raw=JSON.parse(old.raw_json||'');}catch(_){return {status:'review',reason:'invalid_local_provenance',found};}
    if(raw?.pluggy!==true||raw.itemId!==old.item_id||raw.accountId!==old.account_id||raw.transactionId!==old.transaction_id){
      return {status:'review',reason:'local_provenance_mismatch',found};
    }
    const month=String(row.month||'').match(/^(\d{4})-(\d{2})$/);
    if(!month||Number(old.card_id)!==Number(row.card_id)||old.txn_date!==originalDate(row)||
       Number(old.amount_cents)!==Number(row.amount_cents)||
       Number(old.due_year)!==Number(month[1])||Number(old.due_month)!==Number(month[2])){
      return {status:'review',reason:'financial_fields_changed',found};
    }
    if(shared?.get(userId,old.local_txn_id)||activeShares?.get(userId,old.item_id,old.account_id)||
       installments?.get(userId,old.item_id,old.account_id,old.transaction_id)){
      return {status:'review',reason:'dependent_shared_or_installment_data',found};
    }
    return {status:'migratable',found,old,raw};
  }

  function migrate(userId,row,plan){
    if(plan?.status!=='migratable'||!plan.old)throw new Error('PLUGGY_ITEM_MIGRATION_NOT_SAFE');
    const fresh=probe(userId,row);
    if(fresh.status!=='migratable'||fresh.old.local_txn_id!==plan.old.local_txn_id)throw new Error('PLUGGY_ITEM_MIGRATION_STALE');
    const old=fresh.old,localId=Number(old.local_txn_id),stamp=new Date().toISOString();
    const token=randomUUID();
    const nextRaw={...fresh.raw,itemId:row.item_id,accountId:row.account_id,transactionId:row.transaction_id,
      status:row.status,kind:row.kind,bankBillId:row.bill_id||null,
      bankDate:row.transaction_date||null,bankPurchaseDate:row.purchase_date||null,
      bankTransactionDateTime:row.transaction_datetime||null,bankBillPostDate:row.bill_post_date||null};
    // Savepoint also works when the caller already owns an import transaction.
    db.exec('SAVEPOINT pluggy_item_migration');
    try{
      if(unlink.run(stamp,stamp,userId,old.item_id,old.account_id,old.transaction_id,localId).changes!==1)
        throw new Error('PLUGGY_ITEM_MIGRATION_UNLINK_FAILED');
      insert.run(userId,row.item_id,row.account_id,row.transaction_id,localId,row.status,row.kind,sourceDigest(row),stamp,stamp);
      putGuard.run(userId,localId,token,stamp);
      if(updateRaw.run(JSON.stringify(nextRaw),userId,localId).changes!==1)throw new Error('PLUGGY_ITEM_MIGRATION_RAW_FAILED');
      delGuard.run(userId,localId,token);
      insertAudit.run(userId,row.item_id,row.account_id,row.transaction_id,localId,'item_migrated',
        JSON.stringify({itemId:old.item_id,accountId:old.account_id,transactionId:old.transaction_id,linkState:old.state}),
        JSON.stringify({itemId:row.item_id,accountId:row.account_id,transactionId:row.transaction_id}),stamp);
      db.exec('RELEASE SAVEPOINT pluggy_item_migration');
      return {localId,migrated:true,fromItemId:old.item_id};
    }catch(error){
      db.exec('ROLLBACK TO SAVEPOINT pluggy_item_migration');
      db.exec('RELEASE SAVEPOINT pluggy_item_migration');
      throw error;
    }
  }
  return {probe,migrate};
}
module.exports={createIdentityMigrationService};
