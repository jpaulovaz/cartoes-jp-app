'use strict';

/**
 * Resolve Pluggy's current remote IDs to stable local IDs. No side effects.
 * Historical backfills arriving after the cutover are also held out for review.
 */
const {originalDate}=require('./dates-l4a');
const key=(a,b)=>String(a||'').toLowerCase()+'|'+String(b||'').toLowerCase();
const lower=value=>String(value||'').toLowerCase();
const norm=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
const signature=(a,transaction)=>{
  const date=String(transaction.transaction_date||transaction.date||'').slice(0,10);
  const cents=Number.isInteger(transaction.amount_cents)?transaction.amount_cents:Math.round(Number(transaction.amount)*100);
  return `${lower(a)}|${date}|${cents}|${norm(transaction.description)}`;
};
function tableExists(db,name){return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);}
function identityBridge(){return {active:false,localAccount:id=>lower(id),localTransaction:(_account,id)=>lower(id),localBill:(_account,id)=>lower(id),held:()=>false,holdReason:()=>null};}
function createRemoteIdBridge(db,userId,itemId){
  if(!db||!tableExists(db,'pluggy_item_account_aliases'))return identityBridge();
  const item=db.prepare('SELECT remote_item_id FROM pluggy_items WHERE user_id=? AND item_id=?').get(userId,itemId);
  if(!item?.remote_item_id||lower(item.remote_item_id)===lower(itemId))return identityBridge();
  const aliases=db.prepare(`SELECT remote_account_id,local_account_id FROM pluggy_item_account_aliases
    WHERE user_id=? AND local_item_id=?`).all(userId,itemId);
  const transactions=db.prepare(`SELECT remote_account_id,remote_transaction_id,local_transaction_id
    FROM pluggy_item_transaction_aliases WHERE user_id=? AND local_item_id=?`).all(userId,itemId);
  const bills=db.prepare(`SELECT remote_account_id,remote_bill_id,local_bill_id
    FROM pluggy_item_bill_aliases WHERE user_id=? AND local_item_id=?`).all(userId,itemId);
  const holds=db.prepare(`SELECT remote_account_id,remote_transaction_id,review_decision,reviewed_at
    FROM pluggy_item_replacement_holds WHERE user_id=? AND local_item_id=?`).all(userId,itemId);
  const accountMap=new Map(aliases.map(r=>[lower(r.remote_account_id),lower(r.local_account_id)]));
  const txMap=new Map(transactions.map(r=>[key(r.remote_account_id,r.remote_transaction_id),lower(r.local_transaction_id)]));
  const billMap=new Map(bills.map(r=>[key(r.remote_account_id,r.remote_bill_id),lower(r.local_bill_id)]));
  const heldTx=new Set(holds.filter(r=>!r.reviewed_at||r.review_decision==='ignored')
    .map(r=>key(r.remote_account_id,r.remote_transaction_id)));
  // An explicit, owner-confirmed decision is authoritative for this remote ID.
  // Historical heuristics must not silently quarantine it again. The financial
  // import still checks duplicates, card, competence and closed months.
  const independent=new Set(holds.filter(r=>r.reviewed_at&&r.review_decision==='independent')
    .map(r=>key(r.remote_account_id,r.remote_transaction_id)));
  const knownNew=new Set(),oldSignatures=new Set();
  const historical=[
    ['credit','pluggy_transactions'],['bank','pluggy_bank_transactions']
  ];
  for(const [kind,table] of historical){
    if(!tableExists(db,table))continue;
    const hasDescription=db.prepare(`PRAGMA table_info("${table}")`).all().some(c=>c.name==='description');
    const rows=db.prepare(`SELECT t.account_id,t.transaction_id,t.transaction_date,t.amount_cents,
      ${hasDescription?'t.description':"'' AS description"},
      CASE WHEN l.local_record_id IS NOT NULL THEN 1 ELSE 0 END was_legacy
      FROM ${table} t LEFT JOIN pluggy_item_replacement_legacy l
        ON l.user_id=t.user_id AND l.local_item_id=t.item_id AND l.kind=?
        AND l.local_account_id=t.account_id AND l.local_record_id=t.transaction_id
      WHERE t.user_id=? AND t.item_id=?`).all(kind,userId,itemId);
    for(const row of rows){
      if(row.was_legacy)oldSignatures.add(signature(row.account_id,row));
      else knownNew.add(key(row.account_id,row.transaction_id));
    }
  }
  const last=db.prepare(`SELECT committed_at FROM pluggy_item_id_change_history
    WHERE user_id=? AND local_item_id=? AND new_remote_item_id=? ORDER BY id DESC LIMIT 1`)
    .get(userId,itemId,item.remote_item_id);
  const cutover=String(last?.committed_at||'').slice(0,10);
  const ignored=new Set(holds.filter(r=>r.reviewed_at&&r.review_decision==='ignored')
    .map(r=>key(r.remote_account_id,r.remote_transaction_id)));
  function holdReason(remoteAccountId,tx){
    const idKey=key(remoteAccountId,tx?.id);
    if(heldTx.has(idKey))return 'PREEXISTING_HOLD';
    if(independent.has(idKey))return null;
    if(txMap.has(idKey))return null;
    const localAcc=accountMap.get(lower(remoteAccountId))||lower(remoteAccountId);
    if(knownNew.has(key(localAcc,tx?.id)))return null;
    if(oldSignatures.has(signature(localAcc,tx)))return 'LATE_HISTORICAL_MATCH';
    // A future bank entry may refer to an installment purchased BEFORE the
    // connection changed. Use the purchase timestamp, not only Pluggy date.
    const card=tx?.creditCardMetadata||{};
    const date=originalDate({
      transaction_date:tx?.date,purchase_date:card.purchaseDate,
      transaction_datetime:card.transactionDateTime,
      installment_number:card.installmentNumber,total_installments:card.totalInstallments
    });
    if(cutover&&(!date||date<=cutover))return 'LATE_HISTORICAL_BACKFILL';
    return null;
  }
  return {active:true,
    localAccount:id=>accountMap.get(lower(id))||lower(id),
    localTransaction:(account,id)=>txMap.get(key(account,id))||lower(id),
    localBill:(account,id)=>billMap.get(key(account,id))||lower(id),
    held:(account,id)=>heldTx.has(key(account,id)),
    isIgnored:(account,id)=>ignored.has(key(account,id)),holdReason
  };
}
module.exports={createRemoteIdBridge,identityBridge};
