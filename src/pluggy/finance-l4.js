'use strict';
const {characterize}=require('./preview-l3');
const {sourceDigest}=require('./policy-l3');
const now=()=>new Date().toISOString();
const error=code=>Object.assign(new Error(code),{code});
const {formatBankDate,originalDate}=require('./dates-l4a');
const {createIdentityMigrationService}=require('./identity-migration-l734');
function createFinanceService(db,policies,previewer,{duplicateService=null,onDuplicateCases=null,installmentGroupService=null,resolvePurchaseCategoryId=null}={}){
  const transactionColumns=new Set(db.prepare("PRAGMA table_info(transactions)").all().map(row=>row.name));
  const statement=db.prepare(`SELECT t.*,l.card_id,c.name AS local_card_name,c.close_day,c.due_day,c.active AS card_active,
    e.classification,e.person_id,p.name AS person_name,b.due_date AS bill_due_date,b.closing_date AS bill_closing_date,
    d.decision,d.source_digest AS decision_digest,
    CASE WHEN base.transaction_id IS NULL THEN 0 ELSE 1 END AS in_baseline
    FROM pluggy_transactions t
    LEFT JOIN pluggy_account_links l ON l.user_id=t.user_id AND l.item_id=t.item_id AND l.account_id=t.account_id
    LEFT JOIN cards c ON c.user_id=t.user_id AND c.id=l.card_id AND COALESCE(c.active,1)=1
    LEFT JOIN pluggy_card_endings e ON e.user_id=t.user_id AND e.item_id=t.item_id AND e.account_id=t.account_id AND e.last4=t.card_last4
    LEFT JOIN people p ON p.user_id=t.user_id AND p.id=e.person_id AND COALESCE(p.active,1)=1 AND COALESCE(p.status,'active')<>'deleted'
    LEFT JOIN pluggy_bills b ON b.user_id=t.user_id AND b.item_id=t.item_id AND b.account_id=t.account_id AND b.bill_id=t.bill_id
    LEFT JOIN pluggy_review_decisions d ON d.user_id=t.user_id AND d.item_id=t.item_id AND d.account_id=t.account_id AND d.transaction_id=t.transaction_id
    LEFT JOIN pluggy_import_baseline base ON base.user_id=t.user_id AND base.item_id=t.item_id AND base.account_id=t.account_id AND base.transaction_id=t.transaction_id
    WHERE t.user_id=? AND t.item_id=? ORDER BY t.account_id,t.transaction_id`);
  const identityMigration=createIdentityMigrationService(db);
  const characterizeRow=(row,policy)=>previewer?.characterize?previewer.characterize(row,policy):characterize(row,policy);
  const getLink=db.prepare(`SELECT * FROM pluggy_financial_links
    WHERE user_id=? AND item_id=? AND account_id=? AND transaction_id=?`);
  const getLocal=db.prepare('SELECT id FROM transactions WHERE id=? AND user_id=?');
  const getMonthClosed=db.prepare('SELECT 1 FROM closed_months WHERE user_id=? AND month=? AND year=?');
  const hasPurchaseCategory=transactionColumns.has('purchase_category_id');
  const insertTxnColumns=['user_id','card_id','txn_date','description','amount_cents','card_number','raw_json','due_month','due_year'];
  if(hasPurchaseCategory)insertTxnColumns.push('purchase_category_id');
  insertTxnColumns.push('created_at');
  const insertTxn=db.prepare(`INSERT INTO transactions (${insertTxnColumns.join(',')}) VALUES(${insertTxnColumns.map(()=>'?').join(',')})`);
  const insertLink=db.prepare(`INSERT INTO pluggy_financial_links
    (user_id,item_id,account_id,transaction_id,local_txn_id,state,bank_status,kind,source_digest,imported_at,updated_at)
    VALUES(?,?,?,?,?,'active',?,?,?,?,?)`);
  const reviveLink=db.prepare(`UPDATE pluggy_financial_links SET local_txn_id=?,state='active',bank_status=?,kind=?,
     source_digest=?,updated_at=?,deleted_at=NULL WHERE user_id=? AND item_id=? AND account_id=? AND transaction_id=? AND state='user_deleted'`);
  const addAlloc=db.prepare('INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(?,?,?,?,?)');
  const hasLegacy=!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_item_replacement_legacy'").get();
  const legacySeen=hasLegacy?db.prepare(`SELECT last_seen_run_id FROM pluggy_item_replacement_legacy
    WHERE user_id=? AND local_item_id=? AND kind='credit' AND local_account_id=? AND local_record_id=?`):null;
  const latestRun=db.prepare('SELECT id FROM pluggy_sync_runs WHERE user_id=? AND item_id=? ORDER BY id DESC LIMIT 1');
  function candidates(userId,itemId,policy,{currentOnly=false}={}){
    const selected=[];
    const runId=currentOnly?Number(latestRun.get(userId,itemId)?.id||0):0;
    for(const raw of statement.iterate(userId,itemId)){
      if(currentOnly&&legacySeen){
        const legacy=legacySeen.get(userId,itemId,raw.account_id,raw.transaction_id);
        if(legacy&&Number(legacy.last_seen_run_id)!==runId)continue;
      }
      const row=characterizeRow(raw,policy);
      if(row.state==='selected'||(policy.mode==='auto'&&row.state==='ready'))selected.push(row);
    }
    return selected;
  }
  function eligible(row,userId,{restore=false}={}){
    if(!row.canInclude||!row.month||!row.card_id||!row.card_active) return 'blocked';
    if(row.kind==='payment')return 'payment';
    const [year,month]=row.month.split('-').map(Number);
    if(!year||!month||getMonthClosed.get(userId,month,year))return 'closed';
    if(!originalDate(row))return 'date';
    const known=getLink.get(userId,row.item_id,row.account_id,row.transaction_id);
    if(known){
      if(known.state==='active')return getLocal.get(known.local_txn_id,userId)?'already':'broken';
      if(restore&&known.state==='user_deleted')return null;
      return 'suppressed';
    }
    return restore?'missing':null;
  }
  function buildTxn(row,userId,restore=false){
    const problem=eligible(row,userId,{restore});
    if(problem)return {reason:problem};
    const identity=restore?{status:'none'}:identityMigration.probe(userId,row);
    if(!restore){
      if(identity.status==='migratable')return identityMigration.migrate(userId,row,identity);
      if(identity.status==='suppressed')return {reason:'suppressed'};
      if(identity.status==='review'&&!duplicateService)return {reason:'duplicate_review'};
    }
    if(!restore&&duplicateService){
      const dup=duplicateService.ownerCheck(userId,row,{notify:false});
      if(dup.blocked||identity.status==='review')return {reason:dup.decision==='keep_existing'?'duplicate_kept':'duplicate_review',duplicateCreated:!!dup.created,duplicateCaseId:dup.case?.id||null};
    }
    const [year,month]=row.month.split('-').map(Number);
    const stamp=now();
    const info={pluggy:true,status:row.status,kind:row.kind,
      itemId:row.item_id,accountId:row.account_id,transactionId:row.transaction_id,
      bankBillId:row.bill_id||null,installmentNumber:row.installment_number||null,
      totalInstallments:row.total_installments||null,
      originalPurchaseDate:originalDate(row),
      bankDate:row.transaction_date||null,
      bankPurchaseDate:row.purchase_date||null,
      bankTransactionDateTime:row.transaction_datetime||null,
      bankBillPostDate:row.bill_post_date||null,
      pluggyCategory:row.category_name||null,
      pluggyCategoryId:row.category_id||null,
      pluggyForecastMonth:row.forecast_month||null,
      resolvedCompetence:row.month||null,
      competenceSource:row.competenceSource||null,
      competenceConfidence:row.competenceConfidence||null};
    // Each bank-side installment is a *single* AcerttaPay transaction in its
    // own bank-provided competence; no future installment rows are generated.
    const part=row.installment_number&&row.total_installments?
      ` (${String(row.installment_number).padStart(2,'0')}/${String(row.total_installments).padStart(2,'0')})`:'';
    const desc=String(row.description||'Transação bancária').trim().slice(0,250)+part;
    const purchaseCategoryId = (row.category_name||row.category_id) && typeof resolvePurchaseCategoryId === 'function'
      ? (Number(resolvePurchaseCategoryId(userId,row.category_name,row.category_id,row)||0)||null)
      : null;
    const insertValues=[userId,row.card_id,originalDate(row),desc,row.amount_cents,
      row.card_last4||null,JSON.stringify(info),month,year];
    if(hasPurchaseCategory)insertValues.push(purchaseCategoryId);
    insertValues.push(stamp);
    const result=insertTxn.run(...insertValues);
    const localId=Number(result.lastInsertRowid);
    const originalDigest=sourceDigest(row);
    if(restore){
      if(reviveLink.run(localId,row.status,row.kind,originalDigest,stamp,userId,row.item_id,row.account_id,row.transaction_id).changes!==1){
        throw error('L4_RESTORE_FAILED');
      }
    }else{
      insertLink.run(userId,row.item_id,row.account_id,row.transaction_id,localId,row.status,row.kind,originalDigest,stamp,stamp);
    }
    if(row.person_id&&row.person_name){
      addAlloc.run(userId,localId,row.person_id,row.amount_cents,stamp);
    }
    if(installmentGroupService){
      installmentGroupService.applyRuleToLocalTxn(userId,row.item_id,row.account_id,row.transaction_id,localId,row.amount_cents,row.month||null);
    }
    if(duplicateService)duplicateService.attachPluggyLocal(userId,row.item_id,row.account_id,row.transaction_id,localId);
    return {localId};
  }
  function summary(userId,itemId){
    const policy=policies.getPolicy(userId,itemId);
    if(!policy)return null;
    const preview=previewer.preview(userId,itemId,policy);
    const byStatus={eligible:0,migratable:0,already:0,closed:0,suppressed:0,blocked:0,date:0,broken:0,duplicate_review:0,duplicate_kept:0,amountCents:0};
    for(const row of candidates(userId,itemId,policy)){
      const reason=eligible(row,userId);
      if(reason){byStatus[reason]=(byStatus[reason]||0)+1;continue;}
      const identity=identityMigration.probe(userId,row);
      if(identity.status==='suppressed'){byStatus.suppressed++;continue;}
      if(identity.status==='migratable'){byStatus.migratable++;byStatus.eligible++;continue;}
      if(duplicateService){
        const dup=duplicateService.ownerCheck(userId,row,{notify:false});
        if(dup.blocked){byStatus[dup.decision==='keep_existing'?'duplicate_kept':'duplicate_review']++;continue;}
      }else if(identity.status==='review'){byStatus.duplicate_review++;continue;}
      byStatus.eligible++;byStatus.amountCents+=row.amount_cents;
    }
    return {...byStatus,approved:preview.approvedCurrent,digest:preview.digest};
  }
  function apply(userId,itemId,submittedDigest){
    const policy=policies.getPolicy(userId,itemId);
    if(!policy)throw error('L3_POLICY_REQUIRED');
    const view=previewer.preview(userId,itemId,policy);
    // Manual/review modes already express intent through the selected rows and
    // this current digest. A second preview approval step adds no safety and
    // makes the workflow unnecessarily repetitive.
    if(!submittedDigest||submittedDigest!==view.digest)throw error('L3_PREVIEW_STALE');
    const rows=candidates(userId,itemId,policy);
    const outcome={created:0,already:0,closed:0,suppressed:0,blocked:0,date:0,broken:0,duplicate_review:0,duplicate_kept:0,duplicateNew:0,migrated:0,touchedTxnIds:[]};
    db.transaction(()=>{
      for(const row of rows){
        const outcomeOne=buildTxn(row,userId);
        if(outcomeOne.migrated)outcome.migrated++;
        else if(outcomeOne.localId)outcome.created++;
        if(outcomeOne.localId)outcome.touchedTxnIds.push(Number(outcomeOne.localId));
        else { outcome[outcomeOne.reason]=(outcome[outcomeOne.reason]||0)+1; if(outcomeOne.duplicateCreated)outcome.duplicateNew++; }
      }
    })();
    if(outcome.duplicateNew&&typeof onDuplicateCases==='function')onDuplicateCases({userId,newCount:outcome.duplicateNew,totalOpen:duplicateService?.countOpen(userId)||outcome.duplicateNew});
    return outcome;
  }
  function applyAutomatic(userId,itemId,{withinTransaction=false}={}){
    const policy=policies.getPolicy(userId,itemId);
    const outcome={created:0,already:0,closed:0,suppressed:0,blocked:0,date:0,broken:0,duplicate_review:0,duplicate_kept:0,duplicateNew:0,migrated:0,touchedTxnIds:[]};
    if(!policy||policy.mode!=='auto'||!policy.activated_at)return outcome;
    const rows=candidates(userId,itemId,policy,{currentOnly:true});
    const work=()=>{
      for(const row of rows){
        const one=buildTxn(row,userId);
        if(one.migrated)outcome.migrated++;
        else if(one.localId)outcome.created++;
        if(one.localId)outcome.touchedTxnIds.push(Number(one.localId));
        else { outcome[one.reason]=(outcome[one.reason]||0)+1; if(one.duplicateCreated)outcome.duplicateNew++; }
      }
      return outcome;
    };
    if(withinTransaction)return work();
    const result=db.transaction(work)();
    if(result.duplicateNew&&typeof onDuplicateCases==='function')onDuplicateCases({userId,newCount:result.duplicateNew,totalOpen:duplicateService?.countOpen(userId)||result.duplicateNew});
    return result;
  }
  function importRemote(userId,itemId,accountId,remoteId){
    const policy=policies.getPolicy(userId,itemId);
    if(!policy)throw error('L3_POLICY_REQUIRED');
    if(!policy.activated_at)throw error('L5_POLICY_NOT_ACTIVE');
    const candidate=[...statement.iterate(userId,itemId)].find(x=>x.account_id===accountId&&x.transaction_id===remoteId);
    if(!candidate)throw error('L4_SOURCE_NOT_FOUND');
    const row=characterizeRow(candidate,policy);
    if(!row.canInclude||row.kind==='payment')throw error('L4_SOURCE_BLOCKED');
    return db.transaction(()=>buildTxn(row,userId,false))();
  }
  const getByLocalIdStmt=db.prepare(`SELECT * FROM pluggy_financial_links
     WHERE user_id=? AND local_txn_id=? AND state='active'`);
  // Revisão humana: a compra manual continua com o mesmo ID, rateios,
  // pagamentos e categoria local; apenas a identidade/descrição bancária muda.
  function overwriteRemote(userId,itemId,accountId,remoteId,targetId,caseId){
    if(!duplicateService)throw error('DUPLICATE_OVERWRITE_UNAVAILABLE');
    const review=duplicateService.getCase(userId,caseId);
    if(!review||review.status!=='open'||review.context!=='owner'||
       review.item_id!==itemId||review.account_id!==accountId||review.transaction_id!==remoteId)
      throw error('DUPLICATE_CASE_NOT_OPEN');
    const allowed=(review.details?.matches||[]).some(x=>Number(x.id)===Number(targetId)&&x.origin==='MANUAL');
    if(!allowed)throw error('DUPLICATE_OVERWRITE_TARGET_INVALID');
    const policy=policies.getPolicy(userId,itemId);
    if(!policy||!policy.activated_at)throw error('L5_POLICY_NOT_ACTIVE');
    const candidate=[...statement.iterate(userId,itemId)].find(x=>x.account_id===accountId&&x.transaction_id===remoteId);
    if(!candidate)throw error('L4_SOURCE_NOT_FOUND');
    const row=characterizeRow(candidate,policy);
    if(!row.canInclude||row.kind==='payment'||eligible(row,userId))throw error('DUPLICATE_OVERWRITE_UNSAFE');
    const month=String(row.month||'').split('-').map(Number);
    const current=db.prepare(`SELECT * FROM transactions WHERE user_id=? AND id=?`).get(userId,targetId);
    if(!current||Number(current.card_id)!==Number(row.card_id)||current.txn_date!==originalDate(row)||
      Number(current.amount_cents)!==Number(row.amount_cents)||
      Number(current.due_year)!==month[0]||Number(current.due_month)!==month[1]||
      current.import_id!=null||current.parent_txn_id!=null||current.recurring_rule_id!=null)
      throw error('DUPLICATE_OVERWRITE_UNSAFE');
    if(db.prepare('SELECT 1 FROM transactions WHERE user_id=? AND parent_txn_id=? LIMIT 1').get(userId,targetId)||
      db.prepare("SELECT 1 FROM pluggy_financial_links WHERE user_id=? AND local_txn_id=? AND state='active'").get(userId,targetId)||
      db.prepare("SELECT 1 FROM pluggy_shared_financial_links WHERE recipient_user_id=? AND recipient_local_txn_id=? AND state='active'").get(userId,targetId)||
      db.prepare("SELECT 1 FROM local_card_share_entries WHERE recipient_txn_id=? AND state='active'").get(targetId)||
      getMonthClosed.get(userId,current.due_month,current.due_year))throw error('DUPLICATE_OVERWRITE_UNSAFE');
    const stamp=now();
    const raw={...(()=>{try{return JSON.parse(current.raw_json||'{}')||{};}catch(_){return {};}})(),
      pluggy:true,status:row.status,kind:row.kind,itemId,accountId,transactionId:remoteId,
      bankBillId:row.bill_id||null,installmentNumber:row.installment_number||null,totalInstallments:row.total_installments||null,
      originalPurchaseDate:originalDate(row),bankDate:row.transaction_date||null,
      bankPurchaseDate:row.purchase_date||null,bankTransactionDateTime:row.transaction_datetime||null,
      bankBillPostDate:row.bill_post_date||null,pluggyCategory:row.category_name||null,pluggyCategoryId:row.category_id||null,
      pluggyForecastMonth:row.forecast_month||null,resolvedCompetence:row.month||null,
      competenceSource:row.competenceSource||null,competenceConfidence:row.competenceConfidence||null};
    const part=row.installment_number&&row.total_installments?
      ` (${String(row.installment_number).padStart(2,'0')}/${String(row.total_installments).padStart(2,'0')})`:'';
    const desc=String(row.description||'Transação bancária').trim().slice(0,250)+part;
    const beforeAlloc=db.prepare('SELECT person_id,share_cents FROM allocations WHERE user_id=? AND transaction_id=? ORDER BY id').all(userId,targetId);
    return db.transaction(()=>{
      // Nova verificação no interior da transação evita dupla vinculação.
      if(getLink.get(userId,itemId,accountId,remoteId))throw error('DUPLICATE_OVERWRITE_UNSAFE');
      const before={...current,allocations:beforeAlloc};
      const cat=hasPurchaseCategory&&!current.purchase_category_id&&(row.category_name||row.category_id)&&typeof resolvePurchaseCategoryId==='function'
        ? Number(resolvePurchaseCategoryId(userId,row.category_name,row.category_id,row)||0)||null:null;
      const updated=db.prepare(`UPDATE transactions SET description=?,card_number=?,raw_json=?${hasPurchaseCategory?',purchase_category_id=COALESCE(purchase_category_id,?)':''}
        WHERE user_id=? AND id=?`).run(...(hasPurchaseCategory?[desc,row.card_last4||current.card_number||null,JSON.stringify(raw),cat,userId,targetId]:
          [desc,row.card_last4||current.card_number||null,JSON.stringify(raw),userId,targetId]));
      if(updated.changes!==1)throw error('DUPLICATE_OVERWRITE_UNSAFE');
      insertLink.run(userId,itemId,accountId,remoteId,targetId,row.status,row.kind,sourceDigest(row),stamp,stamp);
      // Não reescalar rateios existentes por regras de parcelas na sobrescrita.
      const after=db.prepare('SELECT * FROM transactions WHERE user_id=? AND id=?').get(userId,targetId);
      db.prepare(`INSERT INTO pluggy_overwrite_audit(user_id,case_id,local_txn_id,item_id,account_id,transaction_id,before_json,after_json,created_at)
        VALUES(?,?,?,?,?,?,?,?,?)`).run(userId,caseId,targetId,itemId,accountId,remoteId,JSON.stringify(before),JSON.stringify(after),stamp);
      duplicateService.resolve(userId,caseId,'import_anyway');
      return {localId:Number(targetId),overwritten:true};
    })();
  }
  function getByLocalId(userId,localId){return getByLocalIdStmt.get(userId,localId);}
  const deleted=db.prepare(`UPDATE pluggy_financial_links SET state='user_deleted',local_txn_id=NULL,deleted_at=?,updated_at=?
    WHERE user_id=? AND local_txn_id=? AND state='active'`);
  const delAlloc=db.prepare('DELETE FROM allocations WHERE user_id=? AND transaction_id=?');
  const delTxn=db.prepare('DELETE FROM transactions WHERE user_id=? AND id=?');
  function deleteIndividual(userId,localId){
    const link=getByLocalId(userId,localId);
    if(!link)throw error('L4_NOT_BANK_TRANSACTION');
    const tx=db.prepare('SELECT due_month,due_year FROM transactions WHERE user_id=? AND id=?').get(userId,localId);
    if(!tx)throw error('L4_NOT_BANK_TRANSACTION');
    if(getMonthClosed.get(userId,tx.due_month,tx.due_year))throw error('L4_CLOSED_MONTH');
    return db.transaction(()=>{
      const stamp=now();
      if(deleted.run(stamp,stamp,userId,localId).changes!==1)throw error('L4_DELETE_FAILED');
      delAlloc.run(userId,localId);
      if(delTxn.run(userId,localId).changes!==1)throw error('L4_DELETE_FAILED');
      return link;
    })();
  }
  const suppressed=db.prepare(`SELECT user_id,item_id,account_id,transaction_id,deleted_at
    FROM pluggy_financial_links WHERE user_id=? AND item_id=? AND state='user_deleted'
    ORDER BY deleted_at DESC LIMIT 30`);
  function excluded(userId,itemId){return suppressed.all(userId,itemId);}
  function restore(userId,itemId,accountId,remoteId){
    const link=getLink.get(userId,itemId,accountId,remoteId);
    if(!link||link.state!=='user_deleted')throw error('L4_RESTORE_FAILED');
    const policy=policies.getPolicy(userId,itemId);
    if(!policy)throw error('L3_POLICY_REQUIRED');
    const candidate=[...statement.iterate(userId,itemId)].find(x=>x.account_id===accountId&&x.transaction_id===remoteId);
    if(!candidate)throw error('L4_SOURCE_NOT_FOUND');
    const row=characterizeRow(candidate,policy);
    if(!row.canInclude||row.kind==='payment')throw error('L4_SOURCE_BLOCKED');
    return db.transaction(()=>buildTxn(row,userId,true))();
  }
  return {summary,apply,applyAutomatic,importRemote,overwriteRemote,getByLocalId,deleteIndividual,excluded,restore,candidates};
}
module.exports={createFinanceService,formatBankDate};
