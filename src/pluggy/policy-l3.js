'use strict';
const crypto=require('node:crypto');
const SCOPES=new Set(['current','all','next','new','custom']);
const MODES=new Set(['auto','review','manual']);
const MONTH=/^\d{4}-(0[1-9]|1[0-2])$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const iso=()=>new Date().toISOString();
function err(code) {const e=new Error(code);e.code=code;return e;}
function monthValue(raw,required=false) {
  const v=String(raw??'').trim();
  if (!v && !required)return null;
  if (!MONTH.test(v))throw err('L3_MONTH_INVALID');
  return v;
}
function plusMonths(month,n) {
  if (!MONTH.test(String(month||'')))throw err('L3_MONTH_INVALID');
  const [y,m]=month.split('-').map(Number);
  const d=new Date(Date.UTC(y,m-1+n,1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}`;
}
function localDateParts(now=new Date()) {
  const fields=new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const vals=Object.fromEntries(fields.filter(x=>x.type!=='literal').map(x=>[x.type,Number(x.value)]));
  return vals;
}
function currentCalendarMonth(now=new Date()) {
  const p=localDateParts(now);
  return `${p.year}-${String(p.month).padStart(2,'0')}`;
}
// A relative selection is resolved once, at first activation. Existing
// policies without a manually chosen reference retain their activation month
// as the permanent boundary, including across calendar-year changes.
function policyReferenceMonth(policy, now=new Date()) {
  if(MONTH.test(String(policy?.reference_month||'')))return policy.reference_month;
  if(policy?.activated_at){
    const activated=new Date(policy.activated_at);
    return Number.isFinite(activated.getTime())?currentCalendarMonth(activated):null;
  }
  return currentCalendarMonth(now); // Preview of a policy not yet activated.
}
// Kept as a compatibility alias for older internal callers/tests. Import scope
// semantics no longer advance according to the card closing day: "current"
// means the current calendar competence and "next" means the following one.
function currentStatementMonth(_closeDay,now=new Date()) {
  return currentCalendarMonth(now);
}
function validatePolicy(input){
  const scope=String(input.scope||'current');const mode=String(input.mode||'auto');
  if(!SCOPES.has(scope))throw err('L3_SCOPE_INVALID');
  if(!MODES.has(mode))throw err('L3_MODE_INVALID');
  const initialMonth=scope==='custom'?monthValue(input.initial_month,true):null;
  const referenceMonth=['current','next'].includes(scope)?monthValue(input.reference_month):null;
  return {scope,mode,initial_month:initialMonth,reference_month:referenceMonth};
}
const sourceDigest=row=>crypto.createHash('sha256').update(JSON.stringify([
  row.user_id,row.item_id,row.account_id,row.transaction_id,
  row.transaction_date,row.description,row.amount_cents,row.type,row.status,
  row.operation_type,row.card_last4,row.bill_id,row.forecast_month,
  row.installment_number,row.total_installments,
  row.purchase_date,row.transaction_datetime,row.bill_post_date
])).digest('hex');
function createPolicyService(db){
  function assertItem(userId,itemId){
    if(!UUID.test(itemId)||!db.prepare('SELECT 1 FROM pluggy_items WHERE user_id=? AND item_id=?').get(userId,itemId)){
      throw err('L3_ITEM_NOT_FOUND');
    }
    return db.prepare('SELECT * FROM pluggy_items WHERE user_id=? AND item_id=?').get(userId,itemId);
  }
  function getPolicy(userId,itemId){
    assertItem(userId,itemId);
    return db.prepare('SELECT * FROM pluggy_import_policies WHERE user_id=? AND item_id=?').get(userId,itemId)||null;
  }
  function savePolicy(userId,itemId,input){
    const i=assertItem(userId,itemId);
    const next=validatePolicy(input);
    if(!i.last_success_at)throw err('L3_SNAPSHOT_REQUIRED');
    const prev=getPolicy(userId,itemId);
    const scopeKeys=['scope','initial_month','reference_month'];
    const scopeChanged=!prev||scopeKeys.some(k=>(prev[k]||null)!==(next[k]||null));
    const modeChanged=!prev||prev.mode!==next.mode;
    if(prev&&!scopeChanged&&!modeChanged)return {...prev,changed:false,scopeChanged:false,modeChanged:false};
    const now=iso();
    return db.transaction(()=>{
      // Changing only how imports are handled is operational and takes effect
      // immediately after the first activation. It must not silently disable
      // an already-active policy or invalidate the selected data scope.
      if(prev&&!scopeChanged&&modeChanged){
        db.prepare(`UPDATE pluggy_import_policies SET mode=?,updated_at=? WHERE user_id=? AND item_id=?`)
          .run(next.mode,now,userId,itemId);
        return {...getPolicy(userId,itemId),changed:true,scopeChanged:false,modeChanged:true};
      }
      // Data-scope changes are different: they can alter which financial rows
      // are eligible, so the existing preview/activation must be confirmed again.
      // The new-only baseline is a set of remote IDs, not a timestamp compared
      // with transaction.date. Late bank postings must be treated as new.
      if(next.scope==='new' && prev?.scope!=='new'){
        db.prepare('DELETE FROM pluggy_import_baseline WHERE user_id=? AND item_id=?').run(userId,itemId);
        db.prepare(`INSERT INTO pluggy_import_baseline(user_id,item_id,account_id,transaction_id,recorded_at)
          SELECT user_id,item_id,account_id,transaction_id,?
          FROM pluggy_transactions WHERE user_id=? AND item_id=?`).run(now,userId,itemId);
      }
      const baselineAt=next.scope==='new'?(prev?.scope==='new'?prev.baseline_at:now):null;
      db.prepare(`INSERT INTO pluggy_import_policies
        (user_id,item_id,scope,mode,initial_month,reference_month,baseline_at,approved_at,approved_snapshot_at,approved_digest,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,NULL,NULL,NULL,?,?)
        ON CONFLICT(user_id,item_id) DO UPDATE SET
        scope=excluded.scope,mode=excluded.mode,initial_month=excluded.initial_month,
        reference_month=excluded.reference_month,baseline_at=excluded.baseline_at,
        approved_at=NULL,approved_snapshot_at=NULL,approved_digest=NULL,updated_at=excluded.updated_at`)
        .run(userId,itemId,next.scope,next.mode,next.initial_month,next.reference_month,baselineAt,prev?.created_at||now,now);
      const hasActivation=db.prepare("SELECT 1 FROM pragma_table_info('pluggy_import_policies') WHERE name='activated_at'").get();
      if(hasActivation)db.prepare('UPDATE pluggy_import_policies SET activated_at=NULL WHERE user_id=? AND item_id=?').run(userId,itemId);
      return {...getPolicy(userId,itemId),changed:true,scopeChanged:true,modeChanged};
    })();
  }
  function getDecision(userId,itemId,accountId,transactionId){
    return db.prepare('SELECT * FROM pluggy_review_decisions WHERE user_id=? AND item_id=? AND account_id=? AND transaction_id=?')
      .get(userId,itemId,accountId,transactionId)||null;
  }
  function saveDecision(userId,itemId,accountId,transactionId,decision,expectedDigest){
    assertItem(userId,itemId);
    if(!UUID.test(accountId)||!UUID.test(transactionId))throw err('L3_TXN_NOT_FOUND');
    if(!new Set(['include','ignore','later','reset']).has(decision))throw err('L3_DECISION_INVALID');
    const row=db.prepare(`SELECT * FROM pluggy_transactions
      WHERE user_id=? AND item_id=? AND account_id=? AND transaction_id=?`).get(userId,itemId,accountId,transactionId);
    if(!row)throw err('L3_TXN_NOT_FOUND');
    const digest=sourceDigest(row);
    if(!expectedDigest||expectedDigest!==digest)throw err('L3_PREVIEW_STALE');
    const policy=getPolicy(userId,itemId);
    if(!policy)throw err('L3_POLICY_REQUIRED');
    return db.transaction(()=>{
      if(decision==='reset')db.prepare('DELETE FROM pluggy_review_decisions WHERE user_id=? AND item_id=? AND account_id=? AND transaction_id=?')
        .run(userId,itemId,accountId,transactionId);
      else db.prepare(`INSERT INTO pluggy_review_decisions(user_id,item_id,account_id,transaction_id,decision,source_digest,updated_at)
        VALUES(?,?,?,?,?,?,?) ON CONFLICT(user_id,item_id,account_id,transaction_id)
        DO UPDATE SET decision=excluded.decision,source_digest=excluded.source_digest,updated_at=excluded.updated_at`)
        .run(userId,itemId,accountId,transactionId,decision,digest,iso());
      db.prepare('UPDATE pluggy_import_policies SET approved_at=NULL,approved_snapshot_at=NULL,approved_digest=NULL WHERE user_id=? AND item_id=?')
        .run(userId,itemId);
      return {decision,digest};
    })();
  }
  function approvePreview(userId,itemId,digest,buildPreview){
    const item=assertItem(userId,itemId),policy=getPolicy(userId,itemId);
    if(!policy)throw err('L3_POLICY_REQUIRED');
    const preview=buildPreview(userId,itemId,policy);
    if(!item.last_success_at||!digest||digest!==preview.digest)throw err('L3_PREVIEW_STALE');
    const now=iso();
    db.prepare(`UPDATE pluggy_import_policies SET approved_at=?,approved_snapshot_at=?,approved_digest=?,updated_at=?
      WHERE user_id=? AND item_id=?`).run(now,item.last_success_at,digest,now,userId,itemId);
    return {...preview,approvedAt:now};
  }
  return {getPolicy,savePolicy,getDecision,saveDecision,approvePreview,assertItem};
}
module.exports={createPolicyService,validatePolicy,currentCalendarMonth,currentStatementMonth,policyReferenceMonth,plusMonths,sourceDigest,err,MONTH};
