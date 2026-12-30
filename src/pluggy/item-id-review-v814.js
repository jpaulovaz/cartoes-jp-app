'use strict';
/** Explicit per-transaction review. No automated financial record is changed. */
const {validateUuid}=require('./client');
const err=code=>Object.assign(new Error(code),{code});
function createItemIdReviewService(db,repo){
  function validate(userId,itemId){
    const safe=validateUuid(itemId),item=repo.getItem(userId,safe);
    if(!item||!item.remote_item_id)throw err('ITEM_NOT_FOUND');
    return safe;
  }
  function listPending(userId,itemId,{offset=0,limit=20}={}){
    const safe=validate(userId,itemId),off=Math.max(0,Math.min(100000,Number(offset)||0)),lim=Math.max(1,Math.min(40,Number(limit)||20));
    const total=db.prepare(`SELECT COUNT(*) n FROM pluggy_item_replacement_holds
      WHERE user_id=? AND local_item_id=? AND reviewed_at IS NULL`).get(userId,safe).n;
    const rows=db.prepare(`SELECT remote_account_id,remote_transaction_id,kind,reason,transaction_date,
      amount_cents,description,status FROM pluggy_item_replacement_holds
      WHERE user_id=? AND local_item_id=? AND reviewed_at IS NULL
      ORDER BY transaction_date DESC,remote_account_id,remote_transaction_id LIMIT ? OFFSET ?`)
      .all(userId,safe,lim,off);
    return {total,offset:off,limit:lim,rows};
  }
  function decide(userId,itemId,accountId,transactionId,decision,phrase){
    const safe=validate(userId,itemId),account=validateUuid(accountId),transaction=validateUuid(transactionId);
    if(!['independent','ignored'].includes(decision))throw err('REVIEW_INVALID_DECISION');
    if(phrase!=='REVISADO')throw err('REVIEW_CONFIRM_REQUIRED');
    return db.transaction(()=>{
      const record=db.prepare(`SELECT * FROM pluggy_item_replacement_holds
        WHERE user_id=? AND local_item_id=? AND remote_account_id=? AND remote_transaction_id=? AND reviewed_at IS NULL`)
        .get(userId,safe,account,transaction);
      if(!record)throw err('REVIEW_NOT_PENDING');
      if(db.prepare(`SELECT 1 FROM pluggy_item_transaction_aliases
        WHERE user_id=? AND local_item_id=? AND remote_account_id=? AND remote_transaction_id=?`)
        .get(userId,safe,account,transaction))throw err('REVIEW_ALREADY_LINKED');
      const change=db.prepare(`UPDATE pluggy_item_replacement_holds SET reviewed_at=?,review_decision=?
        WHERE user_id=? AND local_item_id=? AND remote_account_id=? AND remote_transaction_id=? AND reviewed_at IS NULL`)
        .run(new Date().toISOString(),decision,userId,safe,account,transaction);
      if(change.changes!==1)throw err('REVIEW_NOT_PENDING');
      const left=db.prepare(`SELECT COUNT(*) n FROM pluggy_item_replacement_holds
        WHERE user_id=? AND local_item_id=? AND reviewed_at IS NULL`).get(userId,safe).n;
      // Historical omissions still stay protected, even after this review.
      db.prepare('UPDATE pluggy_items SET replacement_review_required=? WHERE user_id=? AND item_id=?')
        .run(left?1:0,userId,safe);
      return {decision,pending:left};
    })();
  }
  return {listPending,decide};
}
module.exports={createItemIdReviewService};
