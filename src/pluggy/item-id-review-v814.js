'use strict';
/**
 * Review a recreated Pluggy Item without writing purchases, allocations or bank rows.
 * Reuses the owner-duplicate identity scope (user + linked local card + date + cents),
 * but errs on the side of REVIEW where an old transaction may already exist.
 */
const crypto=require('node:crypto');
const {validateUuid}=require('./client');
const err=code=>Object.assign(new Error(code),{code});
const MAX_REVIEW=500; // One intentional, bounded batch; no invisible partial commits.
const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
  .replace(/\(\s*\d{1,2}\s*\/\s*\d{1,2}\s*\)/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').replace(/\s+/g,' ').trim();
const key=r=>`${r.remote_account_id}|${r.remote_transaction_id}`;
const sha=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');

function createItemIdReviewService(db,repo){
  const ownItem=db.prepare('SELECT item_id,remote_item_id,replacement_review_required FROM pluggy_items WHERE user_id=? AND item_id=?');
  const pendingAll=db.prepare(`SELECT remote_account_id,remote_transaction_id,kind,reason,transaction_date,
    amount_cents,description,status FROM pluggy_item_replacement_holds
    WHERE user_id=? AND local_item_id=? AND reviewed_at IS NULL
    ORDER BY transaction_date DESC,remote_account_id,remote_transaction_id LIMIT ?`);
  const pendingOne=db.prepare(`SELECT * FROM pluggy_item_replacement_holds WHERE user_id=? AND local_item_id=?
    AND remote_account_id=? AND remote_transaction_id=? AND reviewed_at IS NULL`);
  const cardMap=db.prepare(`SELECT DISTINCT l.card_id,c.name AS card_name,c.active
    FROM pluggy_item_account_aliases a
    JOIN pluggy_account_links l ON l.user_id=a.user_id AND l.item_id=a.local_item_id AND l.account_id=a.local_account_id
    LEFT JOIN cards c ON c.user_id=l.user_id AND c.id=l.card_id
    WHERE a.user_id=? AND a.local_item_id=? AND a.remote_account_id=? AND a.kind='credit'`);
  // Owner-side duplicate review uses card/date/cents/competence; held remote rows
  // have no trusted invoice competence. Broaden the suspicion window rather than
  // assume that no manual purchase exists. A hint is NOT an identity mapping.
  const localCandidates=db.prepare(`SELECT t.id,t.txn_date,t.description,t.amount_cents,t.due_month,t.due_year,
    t.import_id,t.parent_txn_id,c.name AS card_name,
    CASE WHEN EXISTS(SELECT 1 FROM pluggy_financial_links f
      WHERE f.user_id=t.user_id AND f.local_txn_id=t.id AND f.state='active') THEN 'pluggy'
      WHEN t.import_id IS NULL THEN 'manual' ELSE 'imported' END AS origin
    FROM transactions t JOIN cards c ON c.user_id=t.user_id AND c.id=t.card_id
    WHERE t.user_id=? AND t.card_id=? AND t.amount_cents=?
      AND ABS(julianday(substr(t.txn_date,1,10))-julianday(?))<=45
    ORDER BY ABS(julianday(substr(t.txn_date,1,10))-julianday(?)),t.id LIMIT 101`);
  const aliasExists=db.prepare(`SELECT 1 FROM pluggy_item_transaction_aliases WHERE user_id=?
    AND local_item_id=? AND remote_account_id=? AND remote_transaction_id=?`);
  const updateHold=db.prepare(`UPDATE pluggy_item_replacement_holds SET reviewed_at=?,review_decision=?
    WHERE user_id=? AND local_item_id=? AND remote_account_id=? AND remote_transaction_id=? AND reviewed_at IS NULL`);
  const countPending=db.prepare(`SELECT COUNT(*) AS n FROM pluggy_item_replacement_holds
    WHERE user_id=? AND local_item_id=? AND reviewed_at IS NULL`);
  const setPendingFlag=db.prepare('UPDATE pluggy_items SET replacement_review_required=? WHERE user_id=? AND item_id=?');
  const hasOperations=!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_item_replacement_operations'").get();
  const activeOperation=hasOperations?db.prepare(`SELECT 1 FROM pluggy_item_replacement_operations
    WHERE user_id=? AND local_item_id=? AND status IN ('queued','validating','backing_up','committing') LIMIT 1`):null;

  function validate(userId,itemId){
    const safe=validateUuid(itemId),item=ownItem.get(userId,safe);
    if(!item?.remote_item_id)throw err('ITEM_NOT_FOUND');
    return safe;
  }
  function probableMatches(userId,cardId,row){
    const date=String(row.transaction_date||'').slice(0,10);
    const amount=Number(row.amount_cents);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isSafeInteger(amount))return {candidates:[],uncertain:true};
    const desc=norm(row.description);
    const matches=localCandidates.all(userId,cardId,amount,date,date);
    // Description normalization is checked again in JS (DB collation is not accent-aware).
    const alt=matches.filter(x=>Math.abs((Date.parse(String(x.txn_date).slice(0,10))||0)-Date.parse(date))/86400000<=7 ||
      (desc&&norm(x.description)===desc));
    return {candidates:alt.slice(0,10).map(x=>({id:x.id,date:x.txn_date,description:x.description,
      amount_cents:x.amount_cents,card_name:x.card_name,competence:x.due_year&&x.due_month?
        `${String(x.due_month).padStart(2,'0')}/${x.due_year}`:null,
      origin:x.origin,has_installments:!!x.parent_txn_id})),uncertain:matches.length>=101||alt.length>10};
  }
  function classify(userId,itemId,row){
    const base={...row,candidates:[],group:'clear',can_confirm_new:true,card_name:null};
    if(row.reason==='AMBIGUOUS_HISTORY'){
      base.group='ambiguous';base.can_confirm_new=false;
    }
    if(row.kind!=='credit')return base;
    const linked=cardMap.all(userId,itemId,row.remote_account_id);
    if(linked.length!==1||!Number(linked[0].card_id)||!Number(linked[0].active)){
      base.group='ambiguous';base.can_confirm_new=false;base.match_note='Cartão local não identificado ou inativo';return base;
    }
    base.card_name=linked[0].card_name||null;
    const found=probableMatches(userId,linked[0].card_id,row);
    base.candidates=found.candidates;
    if(found.candidates.length){if(base.group!=='ambiguous')base.group='existing';base.can_confirm_new=false;}
    if(found.uncertain){base.group='ambiguous';base.can_confirm_new=false;base.match_note='Identificação incompleta; exige revisão';}
    return base;
  }
  function scan(userId,itemId){
    const total=Number(countPending.get(userId,itemId)?.n||0);
    const capped=total>MAX_REVIEW;
    const rows=pendingAll.all(userId,itemId,MAX_REVIEW).map(row=>classify(userId,itemId,row));
    const summary={total,clear:0,existing:0,ambiguous:0,capped};
    for(const r of rows)summary[r.group]++;
    const digest=sha({itemId,total,rows:rows.map(r=>[key(r),r.kind,r.reason,r.transaction_date,r.amount_cents,r.description,
      r.group,r.can_confirm_new,r.card_name,r.candidates.map(c=>[c.id,c.date,c.amount_cents,c.description,c.origin])])});
    return {rows,summary,digest};
  }
  function listPending(userId,itemId,{offset=0,limit=20,group='all'}={}){
    const safe=validate(userId,itemId),data=scan(userId,safe);
    const off=Math.max(0,Math.min(MAX_REVIEW,Number(offset)||0)),lim=Math.max(1,Math.min(40,Number(limit)||20));
    const filter=['all','clear','existing','ambiguous'].includes(group)?group:'all';
    const scoped=data.rows.filter(r=>filter==='all'||r.group===filter);
    return {total:data.summary.total,matching:filter==='all'?data.summary.total:scoped.length,
      offset:off,limit:lim,group:filter,summary:data.summary,digest:data.digest,rows:scoped.slice(off,off+lim)};
  }
  function doBatch(userId,itemId,{decision,scope='selected',entries=[],confirm,expectedDigest}={}){
    const safe=validate(userId,itemId);
    if(!['ignored','independent'].includes(decision))throw err('REVIEW_INVALID_DECISION');
    if(confirm!=='yes')throw err('REVIEW_CONFIRM_REQUIRED');
    if(!['selected','all','existing','clear'].includes(scope))throw err('REVIEW_INVALID_SCOPE');
    if(scope==='all'&&decision!=='ignored')throw err('REVIEW_UNSAFE_BATCH');
    if(scope==='existing'&&decision!=='ignored')throw err('REVIEW_UNSAFE_BATCH');
    if(scope==='clear'&&decision!=='independent')throw err('REVIEW_UNSAFE_BATCH');
    if(!Array.isArray(entries)||entries.length>MAX_REVIEW)throw err('REVIEW_TOO_MANY');
    if(!/^[a-f0-9]{64}$/.test(String(expectedDigest||'')))throw err('REVIEW_STALE');
    const transaction=()=>{
      if(activeOperation?.get(userId,safe))throw err('ACTIVE_OPERATION');
      const data=scan(userId,safe);
      if(data.summary.capped&&scope!=='selected')throw err('REVIEW_TOO_MANY');
      if(data.digest!==expectedDigest)throw err('REVIEW_STALE');
      const all=new Map(data.rows.map(r=>[key(r),r]));
      let selected;
      if(scope==='selected'){
        const ids=new Set();
        for(const entry of entries){
          const account=validateUuid(entry?.account_id),tx=validateUuid(entry?.transaction_id);
          const k=`${account}|${tx}`;
          if(ids.has(k))throw err('REVIEW_INVALID_SELECTION');
          ids.add(k);
        }
        if(!ids.size)throw err('REVIEW_EMPTY_SELECTION');
        selected=[...ids].map(k=>all.get(k));
        if(selected.some(r=>!r))throw err('REVIEW_NOT_PENDING');
      }else if(scope==='all')selected=data.rows;
      else if(scope==='clear')selected=data.rows.filter(r=>r.group==='clear');
      else selected=data.rows.filter(r=>r.group==='existing');
      if(!selected.length)throw err('REVIEW_EMPTY_SELECTION');
      if(decision==='independent'&&selected.some(r=>!r.can_confirm_new))throw err('REVIEW_DUPLICATE_SUSPECTED');
      const stamp=new Date().toISOString();
      for(const r of selected){
        if(aliasExists.get(userId,safe,r.remote_account_id,r.remote_transaction_id))throw err('REVIEW_ALREADY_LINKED');
        if(updateHold.run(stamp,decision,userId,safe,r.remote_account_id,r.remote_transaction_id).changes!==1)
          throw err('REVIEW_NOT_PENDING');
      }
      const left=Number(countPending.get(userId,safe).n);
      setPendingFlag.run(left?1:0,userId,safe);
      return {decision,processed:selected.length,pending:left,summary:{...data.summary}};
    };
    return db.transaction(transaction).immediate();
  }
  function decide(userId,itemId,accountId,transactionId,decision,phrase){
    if(phrase!=='REVISADO')throw err('REVIEW_CONFIRM_REQUIRED');
    const info=listPending(userId,itemId,{limit:1});
    // Legacy route compatibility: one selection, but still enforce all live
    // duplicate checks and atomic state validation.
    const result=doBatch(userId,itemId,{decision,scope:'selected',
      entries:[{account_id:accountId,transaction_id:transactionId}],confirm:'yes',expectedDigest:info.digest});
    return {decision,pending:result.pending};
  }
  return {listPending,decide,decideBatch:doBatch};
}
module.exports={createItemIdReviewService};
