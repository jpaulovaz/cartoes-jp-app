'use strict';
const {originalDate}=require('./dates-l4a');
const {parseDescriptionInstallment}=require('./installments-v61');

const nowIso=()=>new Date().toISOString();
function safeJson(value){try{return JSON.stringify(value??{});}catch(_){return '{}';}}
function safeParse(value){try{return JSON.parse(String(value||'{}'))||{};}catch(_){return {};}}
function monthParts(row){
  const raw=String(row?.month||'');
  if(/^\d{4}-\d{2}$/.test(raw))return {year:Number(raw.slice(0,4)),month:Number(raw.slice(5,7))};
  return {year:Number(row?.due_year||0),month:Number(row?.due_month||0)};
}
function tableExists(db,name){return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);}
function createDuplicateService(db,{onNewCases=null}={}){
  const getCaseByKey=db.prepare(`SELECT * FROM pluggy_duplicate_cases
    WHERE viewer_user_id=? AND owner_user_id=? AND item_id=? AND account_id=? AND transaction_id=? AND context=? AND share_id=?`);
  const insertCase=db.prepare(`INSERT INTO pluggy_duplicate_cases
    (viewer_user_id,owner_user_id,item_id,account_id,transaction_id,context,share_id,card_last4,local_candidate_txn_id,pluggy_local_txn_id,status,decision,details_json,detected_at,updated_at,resolved_at,notified_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,'open',NULL,?,?,?,NULL,NULL)`);
  const refreshOpen=db.prepare(`UPDATE pluggy_duplicate_cases
    SET local_candidate_txn_id=?,pluggy_local_txn_id=COALESCE(?,pluggy_local_txn_id),card_last4=?,details_json=?,updated_at=?
    WHERE id=? AND status='open'`);
  const resolveNoMatch=db.prepare(`UPDATE pluggy_duplicate_cases SET status='resolved',decision='no_longer_match',updated_at=?,resolved_at=? WHERE id=? AND status='open'`);
  const resolveCaseStmt=db.prepare(`UPDATE pluggy_duplicate_cases SET status='resolved',decision=?,updated_at=?,resolved_at=? WHERE id=? AND viewer_user_id=? AND status='open'`);
  const reopenStmt=db.prepare(`UPDATE pluggy_duplicate_cases SET status='open',decision=NULL,updated_at=?,resolved_at=NULL WHERE id=?`);
  const setPluggyLocal=db.prepare('UPDATE pluggy_duplicate_cases SET pluggy_local_txn_id=?,updated_at=? WHERE id=?');
  const getCaseById=db.prepare('SELECT * FROM pluggy_duplicate_cases WHERE id=? AND viewer_user_id=?');
  const hasInstallmentGroups=tableExists(db,'pluggy_installment_members');
  const installmentSelect=hasInstallmentGroups
    ? `,pim.installment_number AS inferred_installment_number,pim.total_installments AS inferred_total_installments,pim.number_source AS inferred_number_source`
    : `,NULL AS inferred_installment_number,NULL AS inferred_total_installments,'' AS inferred_number_source`;
  const installmentJoin=hasInstallmentGroups
    ? `LEFT JOIN pluggy_installment_members pim ON pim.user_id=q.owner_user_id AND pim.item_id=q.item_id AND pim.account_id=q.account_id AND pim.transaction_id=q.transaction_id`
    : '';
  const listOpenStmt=db.prepare(`SELECT q.*,t.description AS local_description,t.txn_date AS local_date,t.amount_cents AS local_amount_cents,
      t.parent_txn_id AS local_parent_txn_id,t.raw_json AS local_raw_json,t.id AS local_txn_id,
      COALESCE(t.due_month,i.month) AS local_due_month,COALESCE(t.due_year,i.year) AS local_due_year,
      CASE WHEN EXISTS(SELECT 1 FROM pluggy_financial_links pfl2 WHERE pfl2.user_id=t.user_id AND pfl2.local_txn_id=t.id AND pfl2.state='active') THEN 'Pluggy (outra conexao)' WHEN t.import_id IS NULL THEN 'Manual' ELSE 'PDF/CSV' END AS local_origin,
      pt.description AS pluggy_description,pt.amount_cents AS pluggy_amount_cents,pt.card_last4 AS pluggy_card_last4,
      pt.purchase_date,pt.transaction_datetime,pt.forecast_month,pt.status AS pluggy_status,
      pt.installment_number AS reported_installment_number,pt.total_installments AS reported_total_installments,
      u.name AS owner_name ${installmentSelect}
    FROM pluggy_duplicate_cases q
    LEFT JOIN transactions t ON t.user_id=q.viewer_user_id AND t.id=q.local_candidate_txn_id
    LEFT JOIN imports i ON i.id=t.import_id AND i.user_id=t.user_id
    LEFT JOIN pluggy_transactions pt ON pt.user_id=q.owner_user_id AND pt.item_id=q.item_id AND pt.account_id=q.account_id AND pt.transaction_id=q.transaction_id
    ${installmentJoin}
    LEFT JOIN users u ON u.id=q.owner_user_id
    WHERE q.viewer_user_id=? AND q.status='open'
    ORDER BY COALESCE(pt.purchase_date,pt.transaction_datetime,t.txn_date) DESC,q.id DESC`);
  const manualChainStmt=db.prepare(`SELECT t.id,COALESCE(t.due_year,i.year) AS year,COALESCE(t.due_month,i.month) AS month
    FROM transactions t LEFT JOIN imports i ON i.id=t.import_id AND i.user_id=t.user_id
    WHERE t.user_id=? AND (t.id=? OR t.parent_txn_id=?)
    ORDER BY COALESCE(t.due_year,i.year),COALESCE(t.due_month,i.month),t.id`);
  const countOpenStmt=db.prepare("SELECT COUNT(*) AS n FROM pluggy_duplicate_cases WHERE viewer_user_id=? AND status='open'");

  const ownerMatchesStmt=db.prepare(`SELECT t.id,t.txn_date,t.description,t.amount_cents,t.card_id,t.import_id,
      COALESCE(t.due_month,i.month) AS due_month,COALESCE(t.due_year,i.year) AS due_year,
      c.name AS card_name
    FROM transactions t
    LEFT JOIN imports i ON i.id=t.import_id AND i.user_id=t.user_id
    LEFT JOIN cards c ON c.id=t.card_id AND c.user_id=t.user_id
    WHERE t.user_id=? AND t.card_id=? AND t.txn_date=? AND t.amount_cents=?
      AND COALESCE(t.due_month,i.month)=? AND COALESCE(t.due_year,i.year)=?
      AND NOT EXISTS(
        SELECT 1 FROM pluggy_financial_links pfl
        WHERE pfl.user_id=t.user_id AND pfl.local_txn_id=t.id AND pfl.state='active'
      )
    ORDER BY CASE WHEN t.import_id IS NULL THEN 0 ELSE 1 END,t.id ASC`);

  const hasNativeLegacy=tableExists(db,'pluggy_item_replacement_legacy');
  const localLegacyMatchesStmt=hasNativeLegacy?db.prepare(`SELECT t.id,t.txn_date,t.description,t.amount_cents,t.card_id,t.import_id,
    t.due_month,t.due_year,c.name AS card_name,old.local_item_id AS previous_item_id
    FROM pluggy_item_replacement_legacy old
    JOIN pluggy_financial_links l ON l.user_id=old.user_id AND l.item_id=old.local_item_id
      AND l.account_id=old.local_account_id AND l.transaction_id=old.local_record_id
      AND l.state='active'
    JOIN transactions t ON t.user_id=l.user_id AND t.id=l.local_txn_id
    LEFT JOIN cards c ON c.user_id=t.user_id AND c.id=t.card_id
    WHERE old.user_id=? AND old.local_item_id=? AND old.kind='credit'
      AND t.card_id=? AND t.txn_date=? AND t.amount_cents=?
      AND t.due_month=? AND t.due_year=? AND l.transaction_id<>?
    ORDER BY t.id LIMIT 101`):null;
  const bankIdentityMatchesStmt=db.prepare(`SELECT t.id,t.txn_date,t.description,t.amount_cents,t.card_id,t.import_id,
      t.due_month,t.due_year,c.name AS card_name,l.item_id AS previous_item_id
    FROM pluggy_financial_links l
    JOIN transactions t ON t.id=l.local_txn_id AND t.user_id=l.user_id
    LEFT JOIN cards c ON c.id=t.card_id AND c.user_id=t.user_id
    WHERE l.user_id=? AND l.account_id=? AND l.transaction_id=? AND l.item_id<>? AND l.state='active'
    ORDER BY t.id`);
  const crossItemFinancialMatchesStmt=db.prepare(`SELECT t.id,t.txn_date,t.description,t.amount_cents,t.card_id,t.import_id,
      t.due_month,t.due_year,c.name AS card_name,l.item_id AS previous_item_id
    FROM transactions t
    JOIN pluggy_financial_links l ON l.user_id=t.user_id AND l.local_txn_id=t.id AND l.state='active'
    LEFT JOIN cards c ON c.id=t.card_id AND c.user_id=t.user_id
    WHERE t.user_id=? AND t.card_id=? AND t.txn_date=? AND t.amount_cents=?
      AND t.due_month=? AND t.due_year=? AND l.item_id<>? ORDER BY t.id`);
  const hasSharedFinancialLinks=tableExists(db,'pluggy_shared_financial_links');
  const sharedProjectionExclusion=hasSharedFinancialLinks?`AND NOT EXISTS(
        SELECT 1 FROM pluggy_shared_financial_links psfl
        WHERE psfl.recipient_user_id=t.user_id AND psfl.recipient_local_txn_id=t.id AND psfl.state='active'
      )`:'';
  const sharedMatchesStmt=db.prepare(`SELECT t.id,t.txn_date,t.description,t.amount_cents,t.card_id,t.import_id,
      COALESCE(t.due_month,i.month) AS due_month,COALESCE(t.due_year,i.year) AS due_year,
      c.name AS card_name
    FROM transactions t
    LEFT JOIN imports i ON i.id=t.import_id AND i.user_id=t.user_id
    LEFT JOIN cards c ON c.id=t.card_id AND c.user_id=t.user_id
    WHERE t.user_id=? AND t.card_id=? AND t.txn_date=? AND t.amount_cents=?
      AND COALESCE(t.due_month,i.month)=? AND COALESCE(t.due_year,i.year)=?
      AND NOT EXISTS(
        SELECT 1 FROM pluggy_financial_links pfl
        WHERE pfl.user_id=t.user_id AND pfl.local_txn_id=t.id AND pfl.state='active'
      )
      ${sharedProjectionExclusion}
    ORDER BY CASE WHEN t.import_id IS NULL THEN 0 ELSE 1 END,t.id ASC`);

  function emitNewCases(userId,count,cases=[]){
    if(!count||typeof onNewCases!=='function')return;
    try{onNewCases({userId,newCount:count,totalOpen:countOpen(userId),cases:Array.isArray(cases)?cases.filter(Boolean):[]});}catch(error){console.error('Falha ao notificar possivel duplicidade Pluggy:',error?.message||error);}
  }
  function details(matches,extra={}){
    return safeJson({...extra,candidateIds:matches.map(x=>Number(x.id)),matches:matches.map(x=>({
      id:Number(x.id),date:x.txn_date,description:x.description,amountCents:Number(x.amount_cents||0),cardId:Number(x.card_id||0),cardName:x.card_name||null,
      dueMonth:Number(x.due_month||0),dueYear:Number(x.due_year||0),origin:x.previous_item_id?'PLUGGY':(x.import_id?'PDF/CSV':'MANUAL')
    }))});
  }
  function ensureCase({viewerUserId,ownerUserId,itemId,accountId,transactionId,context,shareId=0,cardLast4=null,matches=[],pluggyLocalTxnId=null,extra={}}){
    const existing=getCaseByKey.get(viewerUserId,ownerUserId,itemId,accountId,transactionId,context,Number(shareId||0));
    if(!matches.length){
      if(existing?.status==='open'){
        const stamp=nowIso();resolveNoMatch.run(stamp,stamp,existing.id);
      }
      return {case:existing||null,created:false,decision:existing?.decision||null,hasMatch:false};
    }
    if(existing){
      if(existing.status==='resolved'&&existing.decision!=='no_longer_match')return {case:existing,created:false,decision:existing.decision,hasMatch:true};
      const stamp=nowIso();
      const reopened=existing.status==='resolved'&&existing.decision==='no_longer_match';
      if(reopened)reopenStmt.run(stamp,existing.id);
      refreshOpen.run(Number(matches[0].id),pluggyLocalTxnId||null,cardLast4||null,details(matches,extra),stamp,existing.id);
      return {case:getCaseById.get(existing.id,viewerUserId),created:reopened,decision:null,hasMatch:true};
    }
    const stamp=nowIso();
    const info=insertCase.run(viewerUserId,ownerUserId,itemId,accountId,transactionId,context,Number(shareId||0),cardLast4||null,
      Number(matches[0].id),pluggyLocalTxnId||null,details(matches,extra),stamp,stamp);
    return {case:getCaseById.get(Number(info.lastInsertRowid),viewerUserId),created:true,decision:null,hasMatch:true};
  }
  function ownerCheck(userId,row,{pluggyLocalTxnId=null,notify=false}={}){
    const date=originalDate(row);const {year,month}=monthParts(row);
    if(!date||!year||!month||!row?.card_id)return {blocked:false,created:false,decision:null,case:null};
    const existing=getCaseByKey.get(userId,userId,row.item_id,row.account_id,row.transaction_id,'owner',0);
    const bankMatches=bankIdentityMatchesStmt.all(userId,row.account_id,row.transaction_id,row.item_id);
    if(bankMatches.length){
      // Same bank account and remote transaction under a different Item is never
      // safe to import twice, even if an old manual-review decision said otherwise.
      if(existing?.status==='resolved')reopenStmt.run(nowIso(),existing.id);
      const result=ensureCase({viewerUserId:userId,ownerUserId:userId,itemId:row.item_id,accountId:row.account_id,transactionId:row.transaction_id,
        context:'owner',shareId:0,cardLast4:row.card_last4,matches:bankMatches,pluggyLocalTxnId,
        extra:{bankIdentityMatch:true,priorItemIds:bankMatches.map(x=>x.previous_item_id),date,month,year,cardId:Number(row.card_id||0)}});
      if(result.created&&notify)emitNewCases(userId,1,[result.case]);
      return {blocked:true,created:result.created,decision:null,case:result.case};
    }
    const otherItemMatches=crossItemFinancialMatchesStmt.all(userId,row.card_id,date,Number(row.amount_cents||0),month,year,row.item_id);
    const legacyMatches=localLegacyMatchesStmt?localLegacyMatchesStmt.all(userId,row.item_id,
      row.card_id,date,Number(row.amount_cents||0),month,year,row.transaction_id):[];
    const matches=[...legacyMatches,...otherItemMatches,...ownerMatchesStmt.all(userId,row.card_id,date,Number(row.amount_cents||0),month,year)];
    // A prior keep-existing decision is no longer valid after its manual
    // candidate was deleted. Re-evaluate live matches on every import.
    if(existing?.status==='resolved'&&existing.decision==='keep_existing'&&!matches.length){
      db.prepare(`UPDATE pluggy_duplicate_cases SET decision='no_longer_match',
        resolved_at=?,updated_at=? WHERE id=? AND viewer_user_id=? AND decision='keep_existing'`)
        .run(nowIso(),nowIso(),existing.id,userId);
    }
    if(existing?.status==='resolved'&&existing.decision==='import_anyway'&&!legacyMatches.length)
      return {blocked:false,created:false,decision:'import_anyway',case:existing};
    if(existing?.status==='resolved'&&existing.decision==='keep_existing'&&matches.length)
      return {blocked:true,created:false,decision:'keep_existing',case:existing};
    const result=ensureCase({viewerUserId:userId,ownerUserId:userId,itemId:row.item_id,accountId:row.account_id,transactionId:row.transaction_id,
      context:'owner',shareId:0,cardLast4:row.card_last4,matches,pluggyLocalTxnId,extra:{date,month,year,cardId:Number(row.card_id||0),crossItemFinancialMatch:otherItemMatches.length>0,legacySameItemMatch:legacyMatches.length>0}});
    if(result.created&&notify)emitNewCases(userId,1,[result.case]);
    return {blocked:result.hasMatch&&!['import_anyway','no_longer_match'].includes(result.decision),created:result.created,decision:result.decision,case:result.case};
  }
  function sharedCheck(recipientUserId,share,row,{notify=false}={}){
    const date=String(row.txn_date||'').slice(0,10);const month=Number(row.due_month||0),year=Number(row.due_year||0);
    const recipientCardId=Number(share?.recipient_card_id||0);
    if(!date||!month||!year||!recipientCardId)return {blocked:false,created:false,decision:null,case:null};
    const existing=getCaseByKey.get(recipientUserId,share.owner_user_id,share.item_id,share.account_id,row.remote_transaction_id,'shared',Number(share.id||0));
    if(existing?.status==='resolved'&&existing.decision==='show_both')return {blocked:false,created:false,decision:'show_both',case:existing};
    if(existing?.status==='resolved'&&existing.decision==='keep_existing')return {blocked:true,created:false,decision:'keep_existing',case:existing};
    // FIN-07C1 compares against the recipient card chosen at acceptance.
    // Description is intentionally not required; any collision remains a human-review suspicion.
    const matches=sharedMatchesStmt.all(recipientUserId,recipientCardId,date,Number(row.share_cents||0),month,year);
    const result=ensureCase({viewerUserId:recipientUserId,ownerUserId:share.owner_user_id,itemId:share.item_id,accountId:share.account_id,
      transactionId:row.remote_transaction_id,context:'shared',shareId:Number(share.id||0),cardLast4:row.card_last4||share.card_last4,
      matches,pluggyLocalTxnId:Number(row.local_txn_id||0)||null,extra:{date,month,year,recipientCardId,sharedCardLabel:share.card_label||null,sharedAmountCents:Number(row.share_cents||0)}});
    if(result.created&&notify)emitNewCases(recipientUserId,1,[result.case]);
    return {blocked:result.hasMatch&&result.decision!=='show_both',created:result.created,decision:result.decision,case:result.case};
  }
  function installmentFromRaw(raw){
    const parsed=safeParse(raw);
    const meta=parsed?.creditCardMetadata||parsed?.credit_card_metadata||parsed||{};
    const number=Number(meta.installmentNumber||meta.installment_number||0);
    const total=Number(meta.totalInstallments||meta.total_installments||0);
    return number>0&&total>1&&number<=total?{number,total,source:'metadata'}:null;
  }
  function localInstallmentMeta(userId,row){
    const raw=installmentFromRaw(row.local_raw_json);
    if(raw)return raw;
    const text=parseDescriptionInstallment(row.local_description);
    if(text)return {number:text.position,total:text.total,source:'description'};
    const rootId=Number(row.local_parent_txn_id||row.local_txn_id||0);
    if(!rootId)return null;
    const chain=manualChainStmt.all(userId,rootId,rootId);
    if(chain.length<=1)return null;
    const idx=chain.findIndex(item=>Number(item.id)===Number(row.local_txn_id));
    return idx>=0?{number:idx+1,total:chain.length,source:'manual_chain'}:null;
  }
  function pluggyInstallmentMeta(row){
    const reportedNumber=Number(row.reported_installment_number||0);
    const reportedTotal=Number(row.reported_total_installments||0);
    if(reportedNumber>0&&reportedTotal>1&&reportedNumber<=reportedTotal){
      return {number:reportedNumber,total:reportedTotal,source:'reported',probable:false};
    }
    const text=parseDescriptionInstallment(row.pluggy_description);
    if(text)return {number:text.position,total:text.total,source:'description',probable:false};
    const inferredNumber=Number(row.inferred_installment_number||0);
    const inferredTotal=Number(row.inferred_total_installments||0);
    if(inferredNumber>0&&inferredTotal>1&&inferredNumber<=inferredTotal){
      const source=String(row.inferred_number_source||'inferred');
      return {number:inferredNumber,total:inferredTotal,source,probable:source==='inferred'};
    }
    return null;
  }
  function listOpen(userId){return listOpenStmt.all(userId).map(row=>{
    const local=localInstallmentMeta(userId,row);
    const remote=pluggyInstallmentMeta(row);
    return {...row,details:safeParse(row.details_json),
      local_installment_number:local?.number||null,local_total_installments:local?.total||null,local_installment_source:local?.source||'',
      pluggy_installment_number:remote?.number||null,pluggy_total_installments:remote?.total||null,pluggy_installment_source:remote?.source||'',pluggy_installment_probable:!!remote?.probable};
  });}

  function countOpen(userId){return Number(countOpenStmt.get(userId)?.n||0);}
  function getCase(userId,id){const row=getCaseById.get(Number(id||0),userId);return row?{...row,details:safeParse(row.details_json)}:null;}
  function resolve(userId,id,decision){
    const row=getCase(userId,id);if(!row)throw new Error('DUPLICATE_CASE_NOT_FOUND');
    const allowed=row.context==='owner'?new Set(['keep_existing','import_anyway']):new Set(['keep_existing','show_both']);
    if(!allowed.has(decision))throw new Error('DUPLICATE_DECISION_INVALID');
    const stamp=nowIso();
    if(resolveCaseStmt.run(decision,stamp,stamp,row.id,userId).changes!==1)throw new Error('DUPLICATE_CASE_NOT_OPEN');
    return getCase(userId,row.id);
  }
  function reopen(userId,id){const row=getCase(userId,id);if(!row)throw new Error('DUPLICATE_CASE_NOT_FOUND');reopenStmt.run(nowIso(),row.id);return getCase(userId,row.id);}
  function attachPluggyLocal(userId,itemId,accountId,transactionId,localTxnId){
    const row=getCaseByKey.get(userId,userId,itemId,accountId,transactionId,'owner',0);
    if(row)setPluggyLocal.run(localTxnId,nowIso(),row.id);
  }
  function scanOwnerImported(userId,itemId=null,{notify=true}={}){
    const sql=`SELECT pt.*,l.card_id,c.active AS card_active,pfl.local_txn_id,
      COALESCE(printf('%04d-%02d',t.due_year,t.due_month),pt.forecast_month) AS month
      FROM pluggy_financial_links pfl
      JOIN pluggy_transactions pt ON pt.user_id=pfl.user_id AND pt.item_id=pfl.item_id AND pt.account_id=pfl.account_id AND pt.transaction_id=pfl.transaction_id
      JOIN transactions t ON t.user_id=pfl.user_id AND t.id=pfl.local_txn_id
      LEFT JOIN pluggy_account_links l ON l.user_id=pt.user_id AND l.item_id=pt.item_id AND l.account_id=pt.account_id
      LEFT JOIN cards c ON c.user_id=l.user_id AND c.id=l.card_id
      WHERE pfl.user_id=? AND pfl.state='active' ${itemId?'AND pfl.item_id=?':''}`;
    const rows=itemId?db.prepare(sql).all(userId,itemId):db.prepare(sql).all(userId);
    let created=0;const newCases=[];for(const row of rows){const r=ownerCheck(userId,row,{pluggyLocalTxnId:row.local_txn_id,notify:false});if(r.created){created++;if(r.case)newCases.push(r.case);}}
    if(created&&notify)emitNewCases(userId,created,newCases);return created;
  }
  function scanShare(shareId,{notify=true}={}){
    const share=db.prepare(`SELECT * FROM pluggy_card_ending_shares WHERE id=? AND status='accepted'`).get(Number(shareId||0));
    if(!share)return {created:0,userId:null};
    const rows=db.prepare(`SELECT t.id AS local_txn_id,t.txn_date,t.description,t.amount_cents,t.card_number,t.due_month,t.due_year,
        a.share_cents,pfl.transaction_id AS remote_transaction_id,pt.card_last4
      FROM pluggy_financial_links pfl
      JOIN pluggy_transactions pt ON pt.user_id=pfl.user_id AND pt.item_id=pfl.item_id AND pt.account_id=pfl.account_id AND pt.transaction_id=pfl.transaction_id
      JOIN transactions t ON t.user_id=pfl.user_id AND t.id=pfl.local_txn_id
      JOIN allocations a ON a.user_id=t.user_id AND a.transaction_id=t.id AND a.person_id=?
      WHERE pfl.user_id=? AND pfl.item_id=? AND pfl.account_id=? AND pfl.state='active' AND pt.card_last4=?`).all(
        share.owner_person_id,share.owner_user_id,share.item_id,share.account_id,share.card_last4);
    let created=0;const newCases=[];for(const row of rows){const r=sharedCheck(share.recipient_user_id,share,row,{notify:false});if(r.created){created++;if(r.case)newCases.push(r.case);}}
    if(created&&notify)emitNewCases(share.recipient_user_id,created,newCases);return {created,userId:share.recipient_user_id,cases:newCases};
  }
  function scanRecipientSharesForOwner(ownerUserId,itemId=null,{notify=true}={}){
    const sql=`SELECT id FROM pluggy_card_ending_shares WHERE owner_user_id=? AND status='accepted' ${itemId?'AND item_id=?':''}`;
    const shares=itemId?db.prepare(sql).all(ownerUserId,itemId):db.prepare(sql).all(ownerUserId);
    const totals=new Map();const casesByUser=new Map();
    for(const s of shares){const out=scanShare(s.id,{notify:false});if(out.created){totals.set(out.userId,(totals.get(out.userId)||0)+out.created);casesByUser.set(out.userId,[...(casesByUser.get(out.userId)||[]),...(out.cases||[])]);}}
    if(notify)for(const [userId,count] of totals)emitNewCases(userId,count,casesByUser.get(userId)||[]);
    return totals;
  }
  function openCountsByContext(userId){
    const rows=db.prepare(`SELECT context,COUNT(*) AS n FROM pluggy_duplicate_cases WHERE viewer_user_id=? AND status='open' GROUP BY context`).all(userId);
    return Object.fromEntries(rows.map(r=>[r.context,Number(r.n||0)]));
  }
  function resolveByShare(shareId){
    const stamp=nowIso();
    return db.prepare(`UPDATE pluggy_duplicate_cases SET status='resolved',decision='no_longer_match',updated_at=?,resolved_at=?
      WHERE share_id=? AND context='shared' AND status='open'`).run(stamp,stamp,Number(shareId||0)).changes;
  }
  function resolveByItem(ownerUserId,itemId){
    const stamp=nowIso();
    return db.prepare(`UPDATE pluggy_duplicate_cases SET status='resolved',decision='no_longer_match',updated_at=?,resolved_at=?
      WHERE owner_user_id=? AND item_id=? AND status='open'`).run(stamp,stamp,ownerUserId,itemId).changes;
  }
  return {ownerCheck,sharedCheck,listOpen,countOpen,getCase,resolve,reopen,attachPluggyLocal,scanOwnerImported,scanShare,scanRecipientSharesForOwner,openCountsByContext,resolveByShare,resolveByItem,emitNewCases};
}
module.exports={createDuplicateService};
