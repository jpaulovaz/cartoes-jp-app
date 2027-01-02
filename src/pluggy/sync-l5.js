'use strict';
const performanceMonitor = require('../observability/performance');
const crypto=require('node:crypto');
const {syncItem}=require('./collector');
const {createRepository}=require('./repository');
const {createPolicyService,sourceDigest}=require('./policy-l3');
const {createPreviewService,classify}=require('./preview-l3');
const {createFinanceService}=require('./finance-l4');
const {originalDate,chooseOriginalDate,isUtcMidnight}=require('./dates-l4a');
const {createDiscoveryService}=require('./discovery-l5-1');
const {createDuplicateService}=require('./duplicates-fin07b1');
const {createInstallmentGroupService}=require('./installments-v61');
const {refreshPluggyCategoryCatalog}=require('./categories-v711');
const {createBankAccountsService}=require('../services/bankAccounts.service');

const SIX_HOURS_MS=6*60*60*1000;
const RETRY_MS=30*60*1000;
const nowIso=()=>new Date().toISOString();
const asJson=value=>JSON.stringify(value??null);
function tableExists(db,name){return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);}
function safeParse(value){try{return JSON.parse(String(value||'{}'))||{};}catch(_){return {};}}
function monthKey(year,month){return `${String(year).padStart(4,'0')}-${String(month).padStart(2,'0')}`;}
function uniqueMonths(...items){return [...new Set(items.filter(Boolean))];}
// Data-only UTC midnight was interpreted as yesterday by releases through
// 8.16.0. Do not silently rewrite an already-linked historical transaction
// just because another field (e.g. PENDING -> POSTED) changed on a sync.
// Historical date corrections require a separately approved operation.
function isLegacyMidnightDate(link,remote,correctDay){
  if(!correctDay||!isUtcMidnight(chooseOriginalDate(remote)))return false;
  const instant=new Date(correctDay+'T00:00:00.000Z');
  if(!Number.isFinite(instant.valueOf()))return false;
  instant.setUTCDate(instant.getUTCDate()-1);
  return String(link?.txn_date||'')===instant.toISOString().slice(0,10);
}
function buildDescription(row){
  const part=row.installment_number&&row.total_installments?
    ` (${String(row.installment_number).padStart(2,'0')}/${String(row.total_installments).padStart(2,'0')})`:'';
  return String(row.description||'Transação bancária').trim().slice(0,250)+part;
}
function buildRawInfo(row,kind,competence=null){
  return {pluggy:true,status:row.status,kind,
    itemId:row.item_id,accountId:row.account_id,transactionId:row.transaction_id,
    bankBillId:row.bill_id||null,installmentNumber:row.installment_number||null,
    totalInstallments:row.total_installments||null,originalPurchaseDate:originalDate(row),
    bankDate:row.transaction_date||null,bankPurchaseDate:row.purchase_date||null,
    bankTransactionDateTime:row.transaction_datetime||null,bankBillPostDate:row.bill_post_date||null,
    pluggyCategory:row.category_name||null,pluggyCategoryId:row.category_id||null,
    pluggyForecastMonth:row.forecast_month||null,resolvedCompetence:competence?.month||null,
    competenceSource:competence?.source||null,competenceConfidence:competence?.confidence||null};
}
function createL5Service(db,{fetchImpl,directoryFetchImpl,env,intervalHours=6,onNewTransactions=null,onDuplicateCases=null,onTransactionChanges=null,duplicateService=null,shareService=null,resolvePurchaseCategoryId=null,bankAccountService=null}={}){
  const repo=createRepository(db);
  const policies=createPolicyService(db);
  const previewer=createPreviewService(db);
  const duplicates=tableExists(db,'pluggy_duplicate_cases')?(duplicateService||createDuplicateService(db,{onNewCases:onDuplicateCases})):null;
  const installmentGroups=tableExists(db,'pluggy_installment_groups')?createInstallmentGroupService(db):null;
  const finance=createFinanceService(db,policies,previewer,{duplicateService:duplicates,onDuplicateCases,installmentGroupService:installmentGroups,resolvePurchaseCategoryId});
  const discovery=tableExists(db,'pluggy_seen_transactions')?createDiscoveryService(db):null;
  const bankAccounts=bankAccountService||(tableExists(db,'pluggy_bank_accounts')?createBankAccountsService({db,...(fetchImpl?{fetchImpl}:{}),...(env?{env}:{})}):null);
  const intervalMs=Math.max(1,Number(intervalHours)||6)*60*60*1000;
  const syncShared=(userId,itemId,txnIds=null)=>shareService?.syncRecipientProjectionsForOwner?.(userId,itemId,{
    notifyDuplicates:true,source:'pluggy.sync',
    ...(Array.isArray(txnIds)?{txnIds}: {})
  })||null;
  const hasPayments=tableExists(db,'person_payments');
  const remoteById=db.prepare(`SELECT t.*,b.due_date AS bill_due_date,b.closing_date AS bill_closing_date,
      l.card_id,c.close_day,c.due_day
    FROM pluggy_transactions t
    LEFT JOIN pluggy_bills b ON b.user_id=t.user_id AND b.item_id=t.item_id AND b.account_id=t.account_id AND b.bill_id=t.bill_id
    LEFT JOIN pluggy_account_links l ON l.user_id=t.user_id AND l.item_id=t.item_id AND l.account_id=t.account_id
    LEFT JOIN cards c ON c.user_id=t.user_id AND c.id=l.card_id AND COALESCE(c.active,1)=1
    WHERE t.user_id=? AND t.item_id=? AND t.account_id=? AND t.transaction_id=?`);
  const activeLinks=db.prepare(`SELECT l.*,t.id AS found_local,t.txn_date,t.description AS local_description,t.amount_cents AS local_amount_cents,
      t.card_id AS local_card_id,t.card_number AS local_card_number,t.due_month AS local_due_month,t.due_year AS local_due_year,t.raw_json AS local_raw_json,
      c.name AS local_card_name
    FROM pluggy_financial_links l
    LEFT JOIN transactions t ON t.id=l.local_txn_id AND t.user_id=l.user_id
    LEFT JOIN cards c ON c.id=t.card_id AND c.user_id=t.user_id
    WHERE l.user_id=? AND l.item_id=? AND l.state='active' ORDER BY l.account_id,l.transaction_id`);
  const bankDeletedLinks=db.prepare(`SELECT l.* FROM pluggy_financial_links l
    JOIN pluggy_transactions t ON t.user_id=l.user_id AND t.item_id=l.item_id AND t.account_id=l.account_id AND t.transaction_id=l.transaction_id
    WHERE l.user_id=? AND l.item_id=? AND l.state='bank_deleted'`);
  const closed=db.prepare('SELECT 1 FROM closed_months WHERE user_id=? AND month=? AND year=?');
  const paid=hasPayments?db.prepare('SELECT 1 FROM person_payments WHERE user_id=? AND month=? AND year=? AND COALESCE(paid_cents,0)<>0 LIMIT 1'):null;
  const insertGuard=db.prepare(`INSERT INTO pluggy_financial_write_guards(user_id,local_txn_id,token,created_at) VALUES(?,?,?,?)`);
  const deleteGuard=db.prepare('DELETE FROM pluggy_financial_write_guards WHERE user_id=? AND local_txn_id=? AND token=?');
  const updateTxn=db.prepare(`UPDATE transactions SET txn_date=?,description=?,amount_cents=?,card_number=?,raw_json=?,due_month=?,due_year=?
    WHERE user_id=? AND id=?`);
  const updateLink=db.prepare(`UPDATE pluggy_financial_links SET bank_status=?,kind=?,source_digest=?,updated_at=?
    WHERE user_id=? AND item_id=? AND account_id=? AND transaction_id=? AND state='active'`);
  const markBankDeleted=db.prepare(`UPDATE pluggy_financial_links SET state='bank_deleted',local_txn_id=NULL,deleted_at=?,updated_at=?
    WHERE user_id=? AND item_id=? AND account_id=? AND transaction_id=? AND state='active'`);
  const delAlloc=db.prepare('DELETE FROM allocations WHERE user_id=? AND transaction_id=?');
  const delTxn=db.prepare('DELETE FROM transactions WHERE user_id=? AND id=?');
  const listAlloc=db.prepare('SELECT id,share_cents FROM allocations WHERE user_id=? AND transaction_id=? ORDER BY id');
  const updateAlloc=db.prepare('UPDATE allocations SET share_cents=? WHERE id=? AND user_id=? AND transaction_id=?');
  const absenceGet=db.prepare(`SELECT * FROM pluggy_remote_absences WHERE user_id=? AND item_id=? AND account_id=? AND transaction_id=?`);
  const absenceUpsert=db.prepare(`INSERT INTO pluggy_remote_absences(user_id,item_id,account_id,transaction_id,missing_streak,first_missing_at,last_missing_at)
    VALUES(?,?,?,?,1,?,?) ON CONFLICT(user_id,item_id,account_id,transaction_id) DO UPDATE SET
    missing_streak=pluggy_remote_absences.missing_streak+1,last_missing_at=excluded.last_missing_at`);
  const absenceDelete=db.prepare('DELETE FROM pluggy_remote_absences WHERE user_id=? AND item_id=? AND account_id=? AND transaction_id=?');
  const queueUpsert=db.prepare(`INSERT INTO pluggy_reconciliation_queue
    (user_id,item_id,account_id,transaction_id,local_txn_id,issue_type,status,source_digest,details_json,detected_at,updated_at,resolved_at)
    VALUES(?,?,?,?,?,?,'open',?,?,?, ?,NULL)
    ON CONFLICT(user_id,item_id,account_id,transaction_id,issue_type) DO UPDATE SET
      local_txn_id=excluded.local_txn_id,status='open',source_digest=excluded.source_digest,
      details_json=excluded.details_json,updated_at=excluded.updated_at,resolved_at=NULL`);
  const queueResolve=db.prepare(`UPDATE pluggy_reconciliation_queue SET status='resolved',updated_at=?,resolved_at=?
    WHERE user_id=? AND item_id=? AND account_id=? AND transaction_id=? AND issue_type=? AND status='open'`);
  const auditInsert=db.prepare(`INSERT INTO pluggy_audit_events
    (user_id,item_id,account_id,transaction_id,local_txn_id,event_type,before_json,after_json,created_at)
    VALUES(?,?,?,?,?,?,?,?,?)`);
  const itemSchedule=db.prepare(`UPDATE pluggy_items SET next_sync_at=?,last_reconciled_at=?,last_import_at=COALESCE(?,last_import_at)
    WHERE user_id=? AND item_id=?`);
  const runFinish=db.prepare(`UPDATE pluggy_sync_runs SET status=?,finished_at=?,imported_count=?,updated_count=?,confirmed_count=?,removed_count=?,review_count=?
    WHERE id=? AND user_id=? AND item_id=?`);
  const activatePolicy=db.prepare(`UPDATE pluggy_import_policies SET activated_at=COALESCE(activated_at,?),updated_at=? WHERE user_id=? AND item_id=?`);
  const toggleItem=db.prepare('UPDATE pluggy_items SET auto_sync_enabled=?,next_sync_at=? WHERE user_id=? AND item_id=?');
  const modeSchedule=db.prepare('UPDATE pluggy_items SET next_sync_at=?,last_import_at=COALESCE(?,last_import_at),updated_at=? WHERE user_id=? AND item_id=?');
  const priorFinancialLink=db.prepare('SELECT 1 FROM pluggy_financial_links WHERE user_id=? AND item_id=? LIMIT 1');
  const priorScheduledRun=db.prepare("SELECT 1 FROM pluggy_sync_runs WHERE user_id=? AND item_id=? AND trigger_kind='scheduled' LIMIT 1");
  // Replaced Items must never silently resume financial writes through a manual
  // check, policy edit, or scheduled job. The owner must review and then
  // explicitly resume the Item's auto-sync toggle.
  const isReplacedItem=item=>!!(item?.remote_item_id &&
    String(item.remote_item_id).toLowerCase()!==String(item.item_id).toLowerCase());
  const replacementPaused=item=>isReplacedItem(item)&&
    (!Number(item.auto_sync_enabled)||Number(item.replacement_review_required)===1);
  const requireReplacementReady=(userId,itemId)=>{
    const item=repo.getItem(userId,itemId);
    if(item&&isReplacedItem(item)&&Number(item.replacement_review_required)===1)
      throw Object.assign(new Error('ITEM_REPLACEMENT_REVIEW_REQUIRED'),{code:'ITEM_REPLACEMENT_REVIEW_REQUIRED'});
    return item;
  };

  const openIssuesStmt=db.prepare(`SELECT * FROM pluggy_reconciliation_queue WHERE user_id=? AND item_id=? AND status='open' ORDER BY updated_at DESC,id DESC LIMIT ?`);
  const auditsStmt=db.prepare(`SELECT * FROM pluggy_audit_events WHERE user_id=? AND item_id=? ORDER BY id DESC LIMIT ?`);

  function monthProtection(userId,year,month){
    if(!year||!month)return null;
    if(closed.get(userId,month,year))return 'closed';
    if(paid&&paid.get(userId,month,year))return 'paid';
    return null;
  }
  function queueIssue(link,type,digest,details){
    const stamp=nowIso();
    queueUpsert.run(link.user_id,link.item_id,link.account_id,link.transaction_id,link.local_txn_id||null,
      type,digest||null,asJson(details||{}),stamp,stamp);
  }
  function resolveIssue(link,type){
    const stamp=nowIso();queueResolve.run(stamp,stamp,link.user_id,link.item_id,link.account_id,link.transaction_id,type);
  }
  function audit(link,eventType,before,after,localId=link.local_txn_id){
    auditInsert.run(link.user_id,link.item_id,link.account_id,link.transaction_id,localId||null,eventType,
      before===undefined?null:asJson(before),after===undefined?null:asJson(after),nowIso());
  }
  function rebalanceAllocations(userId,localId,newAmount){
    const rows=listAlloc.all(userId,localId);if(!rows.length)return;
    if(rows.length===1){updateAlloc.run(newAmount,rows[0].id,userId,localId);return;}
    const target=Math.abs(Number(newAmount)||0),sign=Number(newAmount)<0?-1:1;
    const weights=rows.map(r=>Math.abs(Number(r.share_cents)||0));
    const total=weights.reduce((a,b)=>a+b,0);
    if(total===0){rows.forEach((r,i)=>updateAlloc.run(i===0?newAmount:0,r.id,userId,localId));return;}
    const bases=weights.map(w=>Math.floor(target*w/total));
    let remainder=target-bases.reduce((a,b)=>a+b,0);
    for(let i=0;i<bases.length&&remainder>0;i++,remainder--)bases[i]++;
    rows.forEach((r,i)=>updateAlloc.run(sign*bases[i],r.id,userId,localId));
  }
  function guardedUpdate(link,remote,kind,digest,desired,{confirmed=false}={}){
    const token=crypto.randomBytes(18).toString('hex'),stamp=nowIso();
    insertGuard.run(link.user_id,link.local_txn_id,token,stamp);
    try{
      const before={txn_date:link.txn_date,description:link.local_description,amount_cents:link.local_amount_cents,
        card_number:link.local_card_number,due_month:link.local_due_month,due_year:link.local_due_year,
        bank_status:link.bank_status,kind:link.kind,raw_json:safeParse(link.local_raw_json)};
      updateTxn.run(desired.txnDate,desired.description,desired.amountCents,desired.cardLast4,asJson(desired.raw),
        desired.month,desired.year,link.user_id,link.local_txn_id);
      if(Number(link.local_amount_cents)!==Number(desired.amountCents))rebalanceAllocations(link.user_id,link.local_txn_id,desired.amountCents);
      if(updateLink.run(remote.status,kind,digest,stamp,link.user_id,link.item_id,link.account_id,link.transaction_id).changes!==1){
        throw new Error('L5_LINK_UPDATE_FAILED');
      }
      const after={...desired,bank_status:remote.status,kind};
      audit(link,confirmed?'pending_confirmed':'bank_update',before,after);
      return {before,after};
    }finally{
      deleteGuard.run(link.user_id,link.local_txn_id,token);
    }
  }
  const legacySeen=tableExists(db,'pluggy_item_replacement_legacy')?db.prepare(`
    SELECT last_seen_run_id FROM pluggy_item_replacement_legacy
    WHERE user_id=? AND local_item_id=? AND kind='credit'
      AND local_account_id=? AND local_record_id=?`):null;
  function reconcileExisting(userId,itemId,runId){
    const result={updated:0,confirmed:0,removed:0,review:0,changes:[],protectedChanges:[],touchedTxnIds:[]};
    for(const link of activeLinks.all(userId,itemId)){
      if(!link.found_local){queueIssue(link,'broken_local_link',link.source_digest,{localTxnId:link.local_txn_id});result.review++;continue;}
      // A recreated Item may have a shorter remote history. Preserve every
      // previously-linked local purchase unless its precise remote alias was
      // actually observed in THIS run. Do not start remote-missing deletion.
      const legacy=legacySeen?.get(userId,itemId,link.account_id,link.transaction_id);
      if(legacy&&Number(legacy.last_seen_run_id)!==Number(runId))continue;
      const remote=remoteById.get(userId,itemId,link.account_id,link.transaction_id);
      if(!remote){
        const stamp=nowIso();absenceUpsert.run(userId,itemId,link.account_id,link.transaction_id,stamp,stamp);
        const miss=absenceGet.get(userId,itemId,link.account_id,link.transaction_id);
        if(Number(miss.missing_streak)<2){
          queueIssue(link,'remote_missing_unconfirmed',link.source_digest,{missingStreak:miss.missing_streak});result.review++;continue;
        }
        const protection=monthProtection(userId,link.local_due_year,link.local_due_month);
        if(protection){
          queueIssue(link,'remote_missing_protected',link.source_digest,{missingStreak:miss.missing_streak,protection,month:monthKey(link.local_due_year,link.local_due_month)});
          resolveIssue(link,'remote_missing_unconfirmed');result.review++;continue;
        }
        const before={localTxnId:link.local_txn_id,amountCents:link.local_amount_cents,month:monthKey(link.local_due_year,link.local_due_month),missingStreak:miss.missing_streak};
        const stamp2=nowIso();
        if(markBankDeleted.run(stamp2,stamp2,userId,itemId,link.account_id,link.transaction_id).changes!==1)throw new Error('L5_BANK_DELETE_LINK_FAILED');
        delAlloc.run(userId,link.local_txn_id);
        if(delTxn.run(userId,link.local_txn_id).changes!==1)throw new Error('L5_BANK_DELETE_TXN_FAILED');
        audit(link,'bank_deleted',before,{state:'bank_deleted'},null);
        absenceDelete.run(userId,itemId,link.account_id,link.transaction_id);
        resolveIssue(link,'remote_missing_unconfirmed');resolveIssue(link,'remote_missing_protected');
        result.removed++;result.touchedTxnIds.push(Number(link.local_txn_id));continue;
      }
      if(absenceDelete.run(userId,itemId,link.account_id,link.transaction_id).changes){
        resolveIssue(link,'remote_missing_unconfirmed');resolveIssue(link,'remote_missing_protected');
        audit(link,'remote_reappeared',null,{status:remote.status});
      }
      const digest=sourceDigest(remote);
      const kind=classify(remote);
      const comp=previewer.resolveCompetence(remote);
      const compParts=comp.month?comp.month.split('-').map(Number):[null,null];
      const resolvedMatchesLocal=!!comp.month&&!comp.ambiguous&&Number(link.local_due_year)===compParts[0]&&Number(link.local_due_month)===compParts[1];
      // A bank snapshot can keep the transaction bytes unchanged while a new
      // bill/closing cycle changes the resolved competence. Only short-circuit
      // when both the remote identity and the reconciled financial month match.
      if(digest===link.source_digest&&remote.status===link.bank_status&&kind===link.kind&&resolvedMatchesLocal)continue;
      if(link.bank_status==='POSTED'&&remote.status==='PENDING'){
        queueIssue(link,'status_regression',digest,{from:link.bank_status,to:remote.status});result.review++;continue;
      }
      if(kind!==link.kind){
        queueIssue(link,'classification_changed',digest,{from:link.kind,to:kind,status:remote.status});result.review++;continue;
      }
      const date=originalDate(remote);
      if(!comp.month||comp.conflict||!date||!['PENDING','POSTED'].includes(remote.status)){
        queueIssue(link,'source_incomplete',digest,{competence:comp.month,conflict:comp.conflict,originalDate:date,status:remote.status});result.review++;continue;
      }
      const [year,month]=comp.month.split('-').map(Number);
      const desired={txnDate:date,description:buildDescription(remote),amountCents:Number(remote.amount_cents),
        cardLast4:remote.card_last4||null,month,year,raw:buildRawInfo(remote,kind,comp)};
      // Protect dates imported under the former parser until the approved
      // historical-audit phase. All newly imported rows use the corrected date.
      if(isLegacyMidnightDate(link,remote,date)){
        desired.txnDate=link.txn_date;
        desired.raw.originalPurchaseDate=link.txn_date;
      }
      const sensitive=String(link.txn_date||'')!==String(desired.txnDate||'')||
        String(link.local_description||'')!==String(desired.description||'')||Number(link.local_amount_cents)!==Number(desired.amountCents)||
        String(link.local_card_number||'')!==String(desired.cardLast4||'')||Number(link.local_due_month)!==month||Number(link.local_due_year)!==year;
      if(sensitive){
        const protections=uniqueMonths(monthKey(link.local_due_year,link.local_due_month),monthKey(year,month))
          .map(key=>{const [y,m]=key.split('-').map(Number);return {key,reason:monthProtection(userId,y,m)};}).filter(x=>x.reason);
        if(protections.length){
          const before={date:link.txn_date,description:link.local_description,amountCents:link.local_amount_cents,cardLast4:link.local_card_number,month:monthKey(link.local_due_year,link.local_due_month)};
          queueIssue(link,'protected_financial_change',digest,{protections,before,after:desired});
          result.protectedChanges.push({transactionId:link.transaction_id,localTxnId:Number(link.local_txn_id||0)||null,kind,
            cardName:link.local_card_name||'Cartão',description:link.local_description||desired.description||'Transação',before,after:desired,protections});
          result.review++;continue;
        }
      }
      const confirmed=link.bank_status==='PENDING'&&remote.status==='POSTED';
      const applied=guardedUpdate(link,remote,kind,digest,desired,{confirmed});
      result.touchedTxnIds.push(Number(link.local_txn_id));
      resolveIssue(link,'protected_financial_change');resolveIssue(link,'source_incomplete');resolveIssue(link,'status_regression');resolveIssue(link,'classification_changed');
      if(confirmed)result.confirmed++;
      if(sensitive||!confirmed)result.updated++;
      if(sensitive)result.changes.push({transactionId:link.transaction_id,localTxnId:Number(link.local_txn_id||0)||null,kind,
        cardName:link.local_card_name||'Cartão',description:desired.description||link.local_description||'Transação',before:applied?.before||{},after:applied?.after||desired});
    }
    for(const link of bankDeletedLinks.all(userId,itemId)){
      queueIssue(link,'bank_deleted_reappeared',sourceDigest(remoteById.get(userId,itemId,link.account_id,link.transaction_id)),{message:'Mesmo ID remoto reapareceu depois de exclusão confirmada; restauração exige revisão humana.'});
      result.review++;
    }
    return result;
  }
  function activateAfterFinancialConfirmation(userId,itemId){
    const itemBefore=requireReplacementReady(userId,itemId);
    if(replacementPaused(itemBefore))throw Object.assign(new Error('ITEM_REPLACEMENT_PAUSED'),{code:'ITEM_REPLACEMENT_PAUSED'});
    const stamp=nowIso();
    if(activatePolicy.run(stamp,stamp,userId,itemId).changes!==1)throw new Error('L5_POLICY_ACTIVATION_FAILED');
    const item=repo.getItem(userId,itemId),policy=policies.getPolicy(userId,itemId);
    const next=policy.mode==='manual'?null:new Date(Date.now()+intervalMs).toISOString();
    toggleItem.run(1,next,userId,itemId);
    return policies.getPolicy(userId,itemId);
  }
  function activateConfiguredPolicy(userId,itemId){
    const itemBefore=requireReplacementReady(userId,itemId);
    if(replacementPaused(itemBefore))throw Object.assign(new Error('ITEM_REPLACEMENT_PAUSED'),{code:'ITEM_REPLACEMENT_PAUSED'});
    const stamp=nowIso();
    if(!repo.getItem(userId,itemId))throw new Error('L3_ITEM_NOT_FOUND');
    if(!policies.getPolicy(userId,itemId))throw new Error('L3_POLICY_REQUIRED');
    const empty={created:0,already:0,closed:0,suppressed:0,blocked:0,date:0,broken:0,duplicate_review:0,duplicate_kept:0,duplicateNew:0};
    const result=db.transaction(()=>{
      if(activatePolicy.run(stamp,stamp,userId,itemId).changes!==1)throw new Error('L5_POLICY_ACTIVATION_FAILED');
      const active=policies.getPolicy(userId,itemId);
      const imported=active.mode==='auto'?finance.applyAutomatic(userId,itemId,{withinTransaction:true}):empty;
      const next=active.mode==='manual'?null:new Date(Date.now()+intervalMs).toISOString();
      toggleItem.run(1,next,userId,itemId);
      modeSchedule.run(next,imported.created?stamp:null,stamp,userId,itemId);
      return {policy:policies.getPolicy(userId,itemId),imported:imported.created||0,importResult:imported,nextSyncAt:next};
    })();
    if(result.importResult?.duplicateNew&&duplicates)duplicates.emitNewCases(userId,result.importResult.duplicateNew);
    if(duplicates){
      const existingNew=duplicates.scanOwnerImported(userId,itemId,{notify:false});
      if(existingNew)duplicates.emitNewCases(userId,existingNew);
      duplicates.scanRecipientSharesForOwner(userId,itemId,{notify:true});
    }
    syncShared(userId,itemId); // Ativacao da politica pode modificar vinculos anteriores; manter fallback global.
    return result;
  }
  function hasPriorActivationEvidence(userId,itemId,policy,item){
    return !!(policy?.activated_at||item?.next_sync_at||item?.last_import_at||
      priorFinancialLink.get(userId,itemId)||priorScheduledRun.get(userId,itemId));
  }
  function applyModeChangeImmediately(userId,itemId){
    const itemBefore=requireReplacementReady(userId,itemId);
    if(replacementPaused(itemBefore))throw Object.assign(new Error('ITEM_REPLACEMENT_PAUSED'),{code:'ITEM_REPLACEMENT_PAUSED'});
    const policy=policies.getPolicy(userId,itemId);
    const item=repo.getItem(userId,itemId);
    if(!policy||!item)throw new Error('L3_POLICY_REQUIRED');
    if(!hasPriorActivationEvidence(userId,itemId,policy,item)){
      return {policy,activated:false,requiresInitialActivation:true,imported:0,nextSyncAt:null};
    }
    const stamp=nowIso();
    const result=db.transaction(()=>{
      activatePolicy.run(stamp,stamp,userId,itemId);
      const active=policies.getPolicy(userId,itemId);
      const imported=active.mode==='auto'?finance.applyAutomatic(userId,itemId,{withinTransaction:true}):
        {created:0,already:0,closed:0,suppressed:0,blocked:0,date:0,broken:0,duplicate_review:0,duplicate_kept:0,duplicateNew:0};
      const current=repo.getItem(userId,itemId);
      const next=active.mode==='manual'||!current?.auto_sync_enabled?null:new Date(Date.now()+intervalMs).toISOString();
      modeSchedule.run(next,imported.created?stamp:null,stamp,userId,itemId);
      return {policy:policies.getPolicy(userId,itemId),activated:true,requiresInitialActivation:false,
        imported:imported.created||0,importResult:imported,nextSyncAt:next};
    })();
    if(result.importResult?.duplicateNew&&duplicates)duplicates.emitNewCases(userId,result.importResult.duplicateNew);
    if(duplicates){
      const existingNew=duplicates.scanOwnerImported(userId,itemId,{notify:false});
      if(existingNew)duplicates.emitNewCases(userId,existingNew);
      duplicates.scanRecipientSharesForOwner(userId,itemId,{notify:true});
    }
    syncShared(userId,itemId); // Ativacao da politica pode modificar vinculos anteriores; manter fallback global.
    return result;
  }
  function nextSchedule(userId,itemId,{success=true}={}){
    let policy=null;try{policy=policies.getPolicy(userId,itemId);}catch(_){return null;}
    const item=repo.getItem(userId,itemId);
    if(!policy?.activated_at||policy.mode==='manual'||!item?.auto_sync_enabled)return null;
    return new Date(Date.now()+(success?intervalMs:RETRY_MS)).toISOString();
  }
  function syncAndReconcile(userId,itemId,{triggerKind='manual'}={}){
    const opts={...(fetchImpl?{fetchImpl}:{}),...(directoryFetchImpl!==undefined?{directoryFetchImpl}:{}),...(env?{env}:{}),refreshCategoryCatalog:(api)=>refreshPluggyCategoryCatalog(db,api)};
    const beforeItem=repo.getItem(userId,itemId);
    const hadSuccessfulSnapshot=!!beforeItem?.last_success_at;
    return performanceMonitor.measureAsync('pluggy.snapshot',()=>
      syncItem(repo,userId,itemId,{...opts,triggerKind,bankAccountService:bankAccounts,deferFinalStatus:true})).then(snapshot=>{
      const runId=snapshot.runId;
      try{
        if(replacementPaused(repo.getItem(userId,itemId))){
          // Snapshot collection remains available to populate the review queue.
          // Financial reconciliation, installments, imports, projections and
          // notifications stay frozen until explicit owner reactivation.
          const pending=db.prepare(`SELECT COUNT(*) AS n FROM pluggy_item_replacement_holds
            WHERE user_id=? AND local_item_id=? AND reviewed_at IS NULL`).get(userId,itemId)?.n||0;
          // Even while financial writes are paused, a permitted automatic
          // collection must advance its schedule. NULL made a resumed Item
          // eligible again at every five-minute scheduler sweep. Never
          // override an explicit manual/off toggle (nextSchedule returns NULL).
          const next=nextSchedule(userId,itemId,{success:true});
          db.transaction(()=>{
            itemSchedule.run(next,nowIso(),null,userId,itemId);
            runFinish.run('SUCCESS',nowIso(),0,0,0,0,pending,runId,userId,itemId);
          })();
          return {...snapshot,imported:0,updated:0,confirmed:0,removed:0,review:pending,
            duplicateNew:0,changes:[],protectedChanges:[],newTransactions:0,
            nextSyncAt:next,financialWritesPaused:true};
        }
        const installmentGrouping=performanceMonitor.measureSync('pluggy.installments',()=>
          installmentGroups?installmentGroups.reconcileItem(userId,itemId):{groupsCreated:0,membersLinked:0,ambiguous:0});
        const outcome=performanceMonitor.measureSync('pluggy.localReconcile',()=>db.transaction(()=>{
          const existing=reconcileExisting(userId,itemId,runId);
          const policy=policies.getPolicy(userId,itemId);
          const imported=policy?.mode==='auto'&&policy?.activated_at?finance.applyAutomatic(userId,itemId,{withinTransaction:true}):{created:0,already:0,closed:0,suppressed:0,blocked:0,date:0,broken:0,duplicate_review:0,duplicate_kept:0,duplicateNew:0};
          const review=existing.review+Number(imported.closed||0)+Number(imported.blocked||0)+Number(imported.date||0)+Number(imported.broken||0)+Number(imported.duplicate_review||0);
          const next=nextSchedule(userId,itemId,{success:true});
          return {...snapshot,imported:imported.created||0,updated:existing.updated||0,confirmed:existing.confirmed||0,removed:existing.removed||0,review,
            touchedTxnIds:[...(existing.touchedTxnIds||[]),...(imported.touchedTxnIds||[])],
            duplicateNew:Number(imported.duplicateNew||0),changes:existing.changes||[],protectedChanges:existing.protectedChanges||[],nextSyncAt:next,installmentGrouping};
        })());
        if(duplicates)performanceMonitor.measureSync('pluggy.duplicates',()=>{
          if(outcome.duplicateNew)duplicates.emitNewCases(userId,outcome.duplicateNew);
          const existingNew=duplicates.scanOwnerImported(userId,itemId,{notify:false});
          if(existingNew)duplicates.emitNewCases(userId,existingNew);
          duplicates.scanRecipientSharesForOwner(userId,itemId,{notify:true});
        });
        // O resultado comprometido define o escopo; IDs excluídos também são
        // enviados para a verificação das projeções órfãs e meses fechados.
        syncShared(userId,itemId,outcome.touchedTxnIds);
        if(typeof onTransactionChanges==='function'&&(outcome.changes?.length||outcome.protectedChanges?.length)){
          try{onTransactionChanges({userId,itemId,item:repo.getItem(userId,itemId),changes:outcome.changes||[],protectedChanges:outcome.protectedChanges||[],runId,triggerKind});}
          catch(notificationError){console.error('Falha ao registrar alerta de transacoes Pluggy atualizadas:',notificationError?.message||notificationError);}
        }
        const newlySeen=performanceMonitor.measureSync('pluggy.discovery',()=>
          discovery?discovery.capture(userId,itemId,runId):[]);
        if(hadSuccessfulSnapshot&&newlySeen.length&&typeof onNewTransactions==='function'){
          try{
            const policy=policies.getPolicy(userId,itemId);
            const item=repo.getItem(userId,itemId);
            onNewTransactions({userId,itemId,item,policy,rows:newlySeen,triggerKind,outcome,runId});
          }catch(notificationError){
            console.error('Falha ao registrar alerta de novas transações Pluggy:',notificationError?.message||notificationError);
          }
        }
        // Do not report a final financial reconciliation success before sharing,
        // duplicate checks and discovery have completed successfully.
        db.transaction(()=>{
          itemSchedule.run(outcome.nextSyncAt,nowIso(),outcome.imported?nowIso():null,userId,itemId);
          runFinish.run('SUCCESS',nowIso(),outcome.imported||0,outcome.updated||0,outcome.confirmed||0,outcome.removed||0,outcome.review||0,runId,userId,itemId);
        })();
        return {...outcome,newTransactions:newlySeen.length};
      }catch(error){
        // Foreign key failures are local data integrity problems, not Pluggy
        // outages. Stop automatic retries (including due bank jobs) until the
        // operator reviews the inconsistent data and resumes sync explicitly.
        const integrityFailure=error?.code==='SHARE_RECIPIENT_TXN_MISSING'
          || error?.code==='PROTECTED_FINANCIAL_TARGET'
          || /FOREIGN KEY constraint failed/i.test(String(error?.message||''));
        const errorCode=error?.code==='SHARE_RECIPIENT_TXN_MISSING'?'SHARE_RECIPIENT_TXN_MISSING'
          : integrityFailure?'LOCAL_INTEGRITY_CONSTRAINT':'RECONCILE_FAILED';
        const next=integrityFailure?null:nextSchedule(userId,itemId,{success:false});
        db.transaction(()=>{
          db.prepare('UPDATE pluggy_items SET next_sync_at=?,last_error=?,auto_sync_enabled=CASE WHEN ?=1 THEN 0 ELSE auto_sync_enabled END,updated_at=? WHERE user_id=? AND item_id=?')
            .run(next,errorCode,integrityFailure?1:0,nowIso(),userId,itemId);
          if(runId)db.prepare("UPDATE pluggy_sync_runs SET status='RECONCILE_FAILED',finished_at=?,error_code=? WHERE id=? AND user_id=? AND item_id=?")
            .run(nowIso(),errorCode,runId,userId,itemId);
        })();
        if(integrityFailure){
          console.error('[pluggy-l5] Conciliação local bloqueada por integridade; consultas automáticas pausadas.',errorCode);
        }
        throw error;
      }
    }).catch(error=>{
      const next=nextSchedule(userId,itemId,{success:false});
      if(next)db.prepare('UPDATE pluggy_items SET next_sync_at=? WHERE user_id=? AND item_id=?').run(next,userId,itemId);
      throw error;
    });
  }
  function setItemAutoSync(userId,itemId,enabled){
    if(!repo.getItem(userId,itemId))throw new Error('L3_ITEM_NOT_FOUND');
    const current=repo.getItem(userId,itemId);
    if(enabled&&isReplacedItem(current)&&Number(current.replacement_review_required)===1){
      const bridge=repo.getRemoteBridge(userId,itemId);
      if(!bridge?.active)throw Object.assign(new Error('ITEM_REPLACEMENT_REVIEW_REQUIRED'),{code:'ITEM_REPLACEMENT_REVIEW_REQUIRED'});
      // The owner's explicit reactivation moves old global holds to native
      // per-row review; no purchases or hold decisions are changed here.
      db.prepare('UPDATE pluggy_items SET replacement_review_required=0 WHERE user_id=? AND item_id=?').run(userId,itemId);
    }else if(enabled)requireReplacementReady(userId,itemId);
    const policy=policies.getPolicy(userId,itemId);
    const next=enabled&&policy?.activated_at&&policy.mode!=='manual'?new Date(Date.now()+intervalMs).toISOString():null;
    if(toggleItem.run(enabled?1:0,next,userId,itemId).changes!==1)throw new Error('L5_ITEM_SYNC_TOGGLE_FAILED');
    return repo.getItem(userId,itemId);
  }
  function dueItems(at=new Date()){
    const stamp=at.toISOString();
    if(!tableExists(db,'pluggy_bank_accounts')){
      return db.prepare(`SELECT i.user_id,i.item_id,i.next_sync_at,p.mode
        FROM pluggy_items i
        JOIN pluggy_import_policies p ON p.user_id=i.user_id AND p.item_id=i.item_id
        JOIN pluggy_credentials c ON c.user_id=i.user_id AND c.enabled=1
        WHERE i.auto_sync_enabled=1 AND p.activated_at IS NOT NULL AND p.mode IN ('auto','review')
          AND (i.next_sync_at IS NULL OR i.next_sync_at<=?)
        ORDER BY COALESCE(i.next_sync_at,''),i.user_id,i.item_id`).all(stamp);
    }
    return db.prepare(`
      SELECT user_id,item_id,MIN(next_sync_at) AS next_sync_at,MAX(mode) AS mode
      FROM (
        SELECT i.user_id,i.item_id,i.next_sync_at,p.mode
        FROM pluggy_items i
        JOIN pluggy_import_policies p ON p.user_id=i.user_id AND p.item_id=i.item_id
        JOIN pluggy_credentials c ON c.user_id=i.user_id AND c.enabled=1
        WHERE i.auto_sync_enabled=1 AND p.activated_at IS NOT NULL AND p.mode IN ('auto','review')
          AND (i.next_sync_at IS NULL OR i.next_sync_at<=?)
        UNION ALL
        SELECT b.user_id,b.item_id,b.next_sync_at,'bank' AS mode
        FROM pluggy_bank_accounts b
        JOIN pluggy_credentials c ON c.user_id=b.user_id AND c.enabled=1
        JOIN pluggy_items i ON i.user_id=b.user_id AND i.item_id=b.item_id
        WHERE b.enabled=1 AND b.remote_present=1 AND i.auto_sync_enabled=1
          AND (b.next_sync_at IS NULL OR b.next_sync_at<=?)
      ) due
      GROUP BY user_id,item_id
      ORDER BY COALESCE(MIN(next_sync_at),''),user_id,item_id
    `).all(stamp,stamp);
  }
  function openIssues(userId,itemId,limit=30){return openIssuesStmt.all(userId,itemId,Math.max(1,Math.min(100,limit)));}
  function audits(userId,itemId,limit=30){return auditsStmt.all(userId,itemId,Math.max(1,Math.min(100,limit)));}
  return {repo,policies,previewer,finance,duplicates,bankAccounts,syncAndReconcile,reconcileExisting,activateAfterFinancialConfirmation,
    activateConfiguredPolicy,applyModeChangeImmediately,setItemAutoSync,dueItems,openIssues,audits,monthProtection};
}
module.exports={createL5Service,buildDescription,buildRawInfo,SIX_HOURS_MS};
