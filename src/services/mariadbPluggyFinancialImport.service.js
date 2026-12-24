'use strict';
// M2-F: explicit, isolated import of a SINGLE unshared, non-installment card
// charge. No HTTP route, auto-import, scheduler hook, SQLite or full-user sweep.
// Ambiguous source/sign/category/card/competence/duplicates are review-only.
// The real operational cutover must separately handle installments, reimburse-
// ments, historical identities, disputes, remote deletions and closed months.
const crypto=require('node:crypto');
const {assertPersistenceContract}=require('../persistence/contracts');
const {requireAsyncTransactionSupport}=require('../persistence/transactionPolicy');
const {positiveId}=require('../repositories/mariadbOperationalAuth.repository');
const {pluggyItemId}=require('../repositories/mariadbOperationalPluggy.repository');
const {normalizeCategory}=require('./purchaseSharingAsync.service');
const {firstDue,dateOnly}=require('./purchaseLedgerAsync.service');
const MAX_CENTS=BigInt(Number.MAX_SAFE_INTEGER);
function exact(value) {
  const s=String(value??'');
  if(!/^-?(?:0|[1-9]\d{0,18})$/.test(s))throw Error('M2F_CENTS_INVALID');
  const n=BigInt(s);
  if(n>MAX_CENTS||n<-MAX_CENTS)throw Error('M2F_CENTS_OUT_OF_RANGE');
  return n;
}
function remoteId(value,label){
  if(typeof value!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,119}$/.test(value))
    throw Error('M2F_'+label+'_INVALID');
  return value;
}
function fingerprint(row) {
  const keys=['user_id','item_id','account_id','transaction_id','transaction_date',
    'description','amount_cents','type','status','operation_type','card_last4',
    'bill_id','forecast_month','installment_number','total_installments','category_name'];
  return crypto.createHash('sha256').update(JSON.stringify(keys.map(k=>row[k]==null?null:String(row[k])))).digest('hex');
}
function ready(row) {
  if(!row||Number(row.card_active)!==1||row.card_id==null||row.synthetic_card_id!=null||
    row.shared_card_id!=null)return {eligible:false,reason:'CARD_REVIEW_REQUIRED'};
  if(!row.ending_classification||row.ending_classification!=='card'||
    row.ending_person_id==null||String(row.ending_person_id)!==String(row.self_person_id))
    return {eligible:false,reason:'CARD_ENDING_REVIEW_REQUIRED'};
  if(row.link_state!=null)return {eligible:false,reason:'EXISTING_LINK_REVIEW_REQUIRED'};
  if(row.status!=='POSTED'||row.type!=='DEBIT')
    return {eligible:false,reason:'SOURCE_STATUS_REVIEW_REQUIRED'};
  if(row.operation_type && !['PURCHASE','COMPRA'].includes(String(row.operation_type).toUpperCase()))
    return {eligible:false,reason:'SOURCE_OPERATION_REVIEW_REQUIRED'};
  if(row.installment_number!=null||row.total_installments!=null)
    return {eligible:false,reason:'INSTALLMENT_REVIEW_REQUIRED'};
  if(typeof row.description!=='string'||!row.description.trim()||row.description.length>250)
    return {eligible:false,reason:'DESCRIPTION_REVIEW_REQUIRED'};
  const cents=exact(row.amount_cents);
  // Legacy Pluggy purchase classifier requires DEBIT + positive amount. Other
  // connector conventions cannot silently flip a refund into a purchase.
  if(cents<=0n)return {eligible:false,reason:'SIGN_REVIEW_REQUIRED'};
  let due;
  try{due=firstDue({date:dateOnly(row.transaction_date),close_day:row.close_day,
    due_day:row.due_day});}catch{return {eligible:false,reason:'COMPETENCE_REVIEW_REQUIRED'};}
  const competence=`${due.year}-${String(due.month).padStart(2,'0')}`;
  if((row.forecast_month&&String(row.forecast_month)!==competence)||
     (row.bill_id&&(!row.bill_due_date||String(row.bill_due_date).slice(0,7)!==competence)))
    return {eligible:false,reason:'BANK_CYCLE_REVIEW_REQUIRED'};
  if(Number(row.possible_duplicate)===1)
    return {eligible:false,reason:'POSSIBLE_DUPLICATE_REVIEW_REQUIRED'};
  return {eligible:true,due,amount:cents,category:normalizeCategory(row.category_name||''),digest:fingerprint(row)};
}
const ROW_SQL=`SELECT t.*,c.id AS card_id,c.close_day,c.due_day,c.active AS card_active,
  sc.card_id AS synthetic_card_id,ls.id AS shared_card_id,
  e.classification AS ending_classification,e.person_id AS ending_person_id,
  p.id AS self_person_id,fl.state AS link_state,
  b.due_date AS bill_due_date,
  CASE WHEN EXISTS (SELECT 1 FROM transactions existing WHERE existing.user_id=t.user_id
    AND existing.txn_date=t.transaction_date AND existing.amount_cents=t.amount_cents
    AND LOWER(TRIM(existing.description))=LOWER(TRIM(t.description))) THEN 1 ELSE 0 END AS possible_duplicate
  FROM pluggy_transactions t
  LEFT JOIN pluggy_account_links l ON l.user_id=t.user_id AND l.item_id=t.item_id AND l.account_id=t.account_id
  LEFT JOIN cards c ON c.id=l.card_id AND c.user_id=t.user_id
  LEFT JOIN purchase_share_synthetic_cards sc ON sc.card_id=c.id
  LEFT JOIN local_card_shares ls ON ls.owner_user_id=t.user_id AND ls.local_card_id=c.id AND ls.status IN ('pending','accepted')
  LEFT JOIN pluggy_card_endings e ON e.user_id=t.user_id AND e.item_id=t.item_id
    AND e.account_id=t.account_id AND e.last4=t.card_last4
  LEFT JOIN people p ON p.user_id=t.user_id AND p.is_owner=1 AND COALESCE(p.active,1)=1
    AND COALESCE(p.status,'active')<>'deleted'
  LEFT JOIN pluggy_financial_links fl ON fl.user_id=t.user_id AND fl.item_id=t.item_id
    AND fl.account_id=t.account_id AND fl.transaction_id=t.transaction_id
  LEFT JOIN pluggy_bills b ON b.user_id=t.user_id AND b.item_id=t.item_id
    AND b.account_id=t.account_id AND b.bill_id=t.bill_id
  WHERE t.user_id=? AND t.item_id=? AND t.account_id=? AND t.transaction_id=?`;
// Closed-month and paid-statement checks below use LOCAL due competence,
// never the bank's transaction month. Existing pending/accepted card shares block.
function createMariaDbPluggyFinancialImportService({persistence,clock=()=>new Date()}={}) {
  const db=assertPersistenceContract(persistence);
  if(db.engine!=='mariadb')throw Error('M2F_MARIADB_REQUIRED');
  requireAsyncTransactionSupport(db);
  function now(){const d=clock();if(!(d instanceof Date)||!Number.isFinite(d.getTime()))throw Error('M2F_CLOCK_INVALID');return d.toISOString();}
  async function inspect(userId,itemId,accountId,transactionId) {
    const uid=positiveId(userId),iid=pluggyItemId(itemId),aid=remoteId(accountId,'ACCOUNT'),tid=remoteId(transactionId,'TRANSACTION');
    return db.withTransaction(async tx=>{
      const row=await tx.queryOne(ROW_SQL,[uid,iid,aid,tid]);
      if(!row)return {eligible:false,reason:'SOURCE_NOT_FOUND'};
      const eligibility=ready(row);
      if(!eligibility.eligible)return {eligible:false,reason:eligibility.reason};
      const month=eligibility.due;
      if(await tx.queryOne('SELECT 1 FROM closed_months WHERE user_id=? AND month=? AND year=?',[uid,month.month,month.year]))
        return {eligible:false,reason:'PROTECTED_MONTH'};
      const paid=await tx.queryOne(`SELECT id FROM card_statements
        WHERE user_id=? AND card_id=? AND month=? AND year=? AND paid_cents<>0 LIMIT 1`,
        [uid,row.card_id,month.month,month.year]);
      return paid?{eligible:false,reason:'PROTECTED_MONTH'}:
        {eligible:true,digest:eligibility.digest,competence:`${month.year}-${String(month.month).padStart(2,'0')}`};
    });
  }
  async function importOne({userId,itemId,accountId,transactionId,expectedDigest,confirmation}={}) {
    if(confirmation!=='IMPORTAR_COMPRA_UNICA'||!/^[a-f0-9]{64}$/.test(expectedDigest||''))
      throw Error('M2F_EXPLICIT_CONFIRMATION_REQUIRED');
    const uid=positiveId(userId),iid=pluggyItemId(itemId),aid=remoteId(accountId,'ACCOUNT'),tid=remoteId(transactionId,'TRANSACTION');
    return db.withTransaction(async tx=>{
      if(!await tx.queryOne('SELECT id FROM users WHERE id=? FOR UPDATE',[uid]))throw Error('M2F_USER_NOT_FOUND');
      const item=await tx.queryOne('SELECT last_success_at FROM pluggy_items WHERE user_id=? AND item_id=? FOR UPDATE',[uid,iid]);
      const policy=await tx.queryOne(`SELECT scope,mode,activated_at,approved_at,approved_snapshot_at,approved_digest
        FROM pluggy_import_policies WHERE user_id=? AND item_id=? FOR UPDATE`,[uid,iid]);
      if(!item||!policy||!['auto','review','manual'].includes(policy.mode)||!policy.activated_at||
        !policy.approved_at||!policy.approved_digest||!item.last_success_at||
        String(policy.approved_snapshot_at)!==String(item.last_success_at))
        throw Error('M2F_IMPORT_POLICY_APPROVAL_REQUIRED');
      const row=await tx.queryOne(ROW_SQL+' FOR UPDATE',[uid,iid,aid,tid]);
      const e=ready(row);
      if(!e.eligible)throw Error('M2F_'+e.reason);
      if(e.digest!==expectedDigest)throw Error('M2F_PREVIEW_STALE');
      const {year,month}=e.due;
      if(await tx.queryOne('SELECT 1 FROM closed_months WHERE user_id=? AND month=? AND year=?',[uid,month,year]))
        throw Error('M2F_PROTECTED_MONTH');
      if(await tx.queryOne(`SELECT id FROM card_statements WHERE user_id=? AND card_id=?
        AND month=? AND year=? AND paid_cents<>0 LIMIT 1`,[uid,row.card_id,month,year]))
        throw Error('M2F_PROTECTED_PAID_STATEMENT');
      const date=dateOnly(row.transaction_date),ts=now();
      let categoryId=null;
      if(e.category.name) {
        const existing=await tx.queryOne(`SELECT id FROM purchase_categories WHERE user_id=? AND normalized_name=? LIMIT 1`,
          [uid,e.category.key]);
        if(existing)categoryId=positiveId(existing.id);
        else {
          const sort=await tx.queryOne('SELECT COALESCE(MAX(sort_order),0)+1 AS n FROM purchase_categories WHERE user_id=?',[uid]);
          const created=await tx.execute(`INSERT INTO purchase_categories
            (user_id,name,normalized_name,kind,active,sort_order,created_at,updated_at)
            VALUES (?,?,?,'custom',1,?,?,?)`,[uid,e.category.name,e.category.key,Number(sort.n),ts,ts]);
          if(Number(created.changes)!==1)throw Error('M2F_CATEGORY_WRITE_UNCONFIRMED');
          categoryId=positiveId(created.lastInsertRowid);
        }
      }
      const raw=JSON.stringify({pluggy:true,itemId:iid,accountId:aid,transactionId:tid,
        remoteStatus:row.status,financialImport:'M2F',bankDate:date});
      const inserted=await tx.execute(`INSERT INTO transactions
        (user_id,card_id,txn_date,description,amount_cents,card_number,raw_json,
        due_month,due_year,purchase_category_id,created_at)
        SELECT ?,c.id,?,?,?,?,?,?,?,?,? FROM cards c
        WHERE c.user_id=? AND c.id=? AND c.active=1`,[uid,date,row.description.trim(),e.amount.toString(),
        row.card_last4||null,raw,month,year,categoryId,ts,uid,row.card_id]);
      if(Number(inserted.changes)!==1)throw Error('M2F_PURCHASE_WRITE_UNCONFIRMED');
      const local=positiveId(inserted.lastInsertRowid);
      const alloc=await tx.execute(`INSERT INTO allocations
        (user_id,transaction_id,person_id,share_cents,created_at) VALUES (?,?,?,?,?)`,
        [uid,local,positiveId(row.self_person_id),e.amount.toString(),ts]);
      if(Number(alloc.changes)!==1)throw Error('M2F_ALLOCATION_WRITE_UNCONFIRMED');
      const linked=await tx.execute(`INSERT INTO pluggy_financial_links
        (user_id,item_id,account_id,transaction_id,local_txn_id,state,bank_status,kind,
        source_digest,imported_at,updated_at)
        VALUES (?,?,?,?,?,'active',?,'purchase',?,?,?)`,
        [uid,iid,aid,tid,local,row.status,e.digest,ts,ts]);
      if(Number(linked.changes)!==1)throw Error('M2F_LINK_WRITE_UNCONFIRMED');
      return {imported:true,localId:String(local),competence:`${year}-${String(month).padStart(2,'0')}`};
    });
  }
  return Object.freeze({inspect,importOne});
}
module.exports={createMariaDbPluggyFinancialImportService,ready,fingerprint,exact};
