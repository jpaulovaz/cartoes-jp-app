'use strict';

const crypto=require('node:crypto');
const {validateUuid}=require('./client');
const {syncItem}=require('./collector');

const MAX_BATCH=250;
const ACTIVE=new Set(['queued','collecting','importing']);
const codeError=code=>Object.assign(new Error(code),{code});
const now=()=>new Date().toISOString();
const lower=v=>String(v||'').toLowerCase();
const pair=r=>`${lower(r.remote_account_id||r.account_id)}|${lower(r.remote_transaction_id||r.transaction_id)}`;
const parse=value=>{try{return JSON.parse(value||'null');}catch(_){return null;}};
const digest=data=>crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex');
const safeErrorCode=e=>{
  const raw=String(e?.code||e?.safeCode||e?.message||'IMPORT_FAILED');
  if(/^(SQLITE_[A-Z_]+|SYNC_ALREADY_RUNNING|ITEM_[A-Z_]+|L[345]_[A-Z_]+|HTTP_\d{3}|TIMEOUT|NETWORK_OR_PARSE_ERROR|REVIEW_[A-Z_]+|IMPORT_[A-Z_]+)$/.test(raw))return raw;
  return 'IMPORT_FAILED';
};

/**
 * Import explicitly approved remote credit transactions, without changing the
 * owner's general policy (e.g. auto/next) and without processing any other
 * review holds. The normal L4 importer remains the only writer of purchases.
 */
function createReconnectionImportService({db,repo,finance,fetchOptions={},collect=syncItem,
  onImported=null,launch=null,recover=true}={}){
  if(!db||!repo||!finance)throw codeError('IMPORT_DEPENDENCIES_REQUIRED');
  if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_reconnection_import_jobs'").get())
    throw codeError('MIGRATION_REQUIRED');
  const owned=db.prepare('SELECT * FROM pluggy_items WHERE user_id=? AND item_id=?');
  const holds=db.prepare(`SELECT h.remote_account_id,h.remote_transaction_id,h.kind,h.reason,h.transaction_date,
      h.amount_cents,h.description,h.status,h.reviewed_at,h.review_decision,
      a.local_account_id,
      l.state AS link_state,l.local_txn_id,
      c.id AS card_id,c.name AS card_name,c.active AS card_active
    FROM pluggy_item_replacement_holds h
    LEFT JOIN pluggy_item_account_aliases a ON a.user_id=h.user_id
      AND a.local_item_id=h.local_item_id AND a.remote_account_id=h.remote_account_id
    LEFT JOIN pluggy_account_links al ON al.user_id=h.user_id AND al.item_id=h.local_item_id
      AND al.account_id=a.local_account_id
    LEFT JOIN cards c ON c.user_id=h.user_id AND c.id=al.card_id
    LEFT JOIN pluggy_financial_links l ON l.user_id=h.user_id AND l.item_id=h.local_item_id
      AND l.account_id=a.local_account_id AND l.transaction_id=h.remote_transaction_id
    WHERE h.user_id=? AND h.local_item_id=? AND h.review_decision='independent'
      AND h.reviewed_at IS NOT NULL ORDER BY h.transaction_date DESC,h.remote_account_id,h.remote_transaction_id`);
  const findJob=db.prepare('SELECT * FROM pluggy_reconnection_import_jobs WHERE job_id=? AND user_id=? AND local_item_id=?');
  const findJobInternal=db.prepare('SELECT * FROM pluggy_reconnection_import_jobs WHERE job_id=?');
  const latestJob=db.prepare('SELECT * FROM pluggy_reconnection_import_jobs WHERE user_id=? AND local_item_id=? ORDER BY created_at DESC,rowid DESC LIMIT 1');
  const activeJob=db.prepare("SELECT * FROM pluggy_reconnection_import_jobs WHERE user_id=? AND local_item_id=? AND status IN ('queued','collecting','importing') LIMIT 1");
  const activeReplace=db.prepare("SELECT 1 FROM pluggy_item_replacement_operations WHERE user_id=? AND local_item_id=? AND status IN ('queued','validating','backing_up','committing') LIMIT 1");
  const snapshot=db.prepare('SELECT * FROM pluggy_transactions WHERE user_id=? AND item_id=? AND account_id=? AND transaction_id=?');
  const link=db.prepare('SELECT l.state,l.local_txn_id,t.id AS purchase_id FROM pluggy_financial_links l LEFT JOIN transactions t ON t.user_id=l.user_id AND t.id=l.local_txn_id WHERE l.user_id=? AND l.item_id=? AND l.account_id=? AND l.transaction_id=?');
  const updateJob=db.prepare(`UPDATE pluggy_reconnection_import_jobs SET status=?,result_json=?,error_code=?,updated_at=?,finished_at=? WHERE job_id=?`);
  const accountSync=db.prepare("SELECT 1 FROM pluggy_sync_runs WHERE user_id=? AND item_id=? AND status='RUNNING' LIMIT 1");
  const policy=db.prepare('SELECT mode,scope,activated_at FROM pluggy_import_policies WHERE user_id=? AND item_id=?');

  function assertItem(userId,itemId){
    const id=validateUuid(itemId),item=owned.get(userId,id);
    if(!item)throw codeError('ITEM_NOT_FOUND');
    if(!item.remote_item_id||lower(item.remote_item_id)===id)throw codeError('IMPORT_REPLACEMENT_REQUIRED');
    if(String(item.remote_status||'').toUpperCase()==='DELETED')throw codeError('IMPORT_ITEM_DELETED');
    return item;
  }
  function rows(userId,id){return holds.all(userId,id);}
  function visible(row){
    return {account_id:row.remote_account_id,transaction_id:row.remote_transaction_id,
      kind:row.kind,date:row.transaction_date,amount_cents:row.amount_cents,
      description:row.description,status:row.status,card_name:row.card_name||null,
      state:row.link_state==='active'&&row.local_txn_id?'already':
        row.link_state?'blocked':!row.local_account_id?'unmapped':
        (!row.card_id||!Number(row.card_active))&&row.kind==='credit'?'unmapped':'ready'};
  }
  function list(userId,itemId){
    const item=assertItem(userId,itemId),all=rows(userId,item.item_id).map(visible);
    const credit=all.filter(r=>r.kind==='credit'),bank=all.filter(r=>r.kind==='bank');
    const actionable=credit.filter(r=>r.state!=='already');
    actionable.sort((a,b)=>Number(b.state==='ready')-Number(a.state==='ready'));
    return {item_id:item.item_id,remote_item_id:item.remote_item_id,summary:{
      approved_credit:credit.length,ready:credit.filter(x=>x.state==='ready').length,
      already:credit.filter(x=>x.state==='already').length,
      blocked:credit.filter(x=>!['ready','already'].includes(x.state)).length,
      approved_bank:bank.length},credit:actionable.slice(0,MAX_BATCH),
      capped:actionable.length>MAX_BATCH,digest:digest([item.remote_item_id,...all.map(r=>[pair(r),r.kind,r.state,r.date,r.amount_cents,r.description])])};
  }
  function jobView(job){
    if(!job)return null;
    return {id:job.job_id,status:job.status,createdAt:job.created_at,updatedAt:job.updated_at,
      finishedAt:job.finished_at,errorCode:job.error_code||null,report:parse(job.result_json)};
  }
  function get(userId,itemId,jobId){assertItem(userId,itemId);return jobView(findJob.get(validateUuid(jobId),userId,itemId));}
  function latest(userId,itemId){assertItem(userId,itemId);return jobView(latestJob.get(userId,itemId));}
  function recoverInterrupted(){
    db.prepare("UPDATE pluggy_reconnection_import_jobs SET status='interrupted',error_code='IMPORT_INTERRUPTED',updated_at=?,finished_at=? WHERE status IN ('queued','collecting','importing')").run(now(),now());
  }
  if(recover)recoverInterrupted();

  function start(userId,itemId,{entries,confirm,expectedDigest}={}){
    if(confirm!=='yes')throw codeError('IMPORT_CONFIRM_REQUIRED');
    if(!Array.isArray(entries)||!entries.length||entries.length>MAX_BATCH)throw codeError('IMPORT_SELECTION_INVALID');
    const selected=new Set();
    for(const e of entries){
      const ref={remote_account_id:validateUuid(e?.account_id),remote_transaction_id:validateUuid(e?.transaction_id)};
      const k=pair(ref);
      if(selected.has(k))throw codeError('IMPORT_SELECTION_INVALID');
      selected.add(k);
    }
    const request=[...selected].sort();
    let next;
    db.transaction(()=>{
      const item=assertItem(userId,itemId);
      if(activeReplace.get(userId,itemId)||accountSync.get(userId,itemId))throw codeError('ACTIVE_OPERATION');
      const active=activeJob.get(userId,itemId);
      if(active)throw codeError('IMPORT_ALREADY_RUNNING');
      const view=list(userId,itemId);
      if(!expectedDigest||view.digest!==expectedDigest)throw codeError('IMPORT_STALE');
      const available=new Map(rows(userId,itemId).filter(r=>r.kind==='credit').map(r=>[pair(r),r]));
      for(const k of request){
        const r=available.get(k);
        if(!r)throw codeError('IMPORT_NOT_APPROVED');
        if(!r.local_account_id||!r.card_id||!Number(r.card_active))throw codeError('IMPORT_CARD_UNLINKED');
        if(r.link_state&&r.link_state!=='active')throw codeError('IMPORT_ALREADY_SUPPRESSED');
      }
      if(!policy.get(userId,itemId)?.activated_at)throw codeError('L5_POLICY_NOT_ACTIVE');
      const id=crypto.randomUUID(),stamp=now();
      db.prepare(`INSERT INTO pluggy_reconnection_import_jobs
        (job_id,user_id,local_item_id,remote_item_id,status,requested_json,created_at,updated_at)
        VALUES (?,?,?,?,'queued',?,?,?)`)
        .run(id,userId,itemId,item.remote_item_id,JSON.stringify(request),stamp,stamp);
      next=id;
    }).immediate();
    setImmediate(()=>{
      Promise.resolve().then(()=>launch?launch(next):execute(next)).catch(error=>{
        const current=findJobInternal.get(next);
        if(current&&ACTIVE.has(current.status))finish(next,'failed',parse(current.result_json),safeErrorCode(error));
      });
    });
    return jobView(findJob.get(next,userId,itemId));
  }
  function finish(jobId,status,report,errorCode=null){
    const stamp=now();
    updateJob.run(status,report?JSON.stringify(report):null,errorCode,stamp,stamp,jobId);
  }
  function advance(jobId,status,report){
    updateJob.run(status,report?JSON.stringify(report):null,null,now(),null,jobId);
  }
  async function execute(jobId){
    const job=findJobInternal.get(jobId);
    if(!job||job.status!=='queued')return null;
    const userId=job.user_id,itemId=job.local_item_id,requested=parse(job.requested_json);
    const requestedSet=new Set(requested||[]);
    const report={requested:requestedSet.size,created:0,already:0,duplicate_review:0,duplicate_new:0,
      blocked:0,not_available:0,failed:0,results:[],bank_not_included:true};
    let runId=null;
    try{
      const item=assertItem(userId,itemId);
      if(item.remote_item_id!==job.remote_item_id||activeReplace.get(userId,itemId))throw codeError('IMPORT_STALE');
      advance(jobId,'collecting',report);
      // This refreshes only remote snapshots: it deliberately does NOT run L5's
      // automatic import, account bank sync, sharing changes or deletion logic.
      const collected=await collect(repo,userId,itemId,{...fetchOptions,
        triggerKind:'reconnect_import',deferFinalStatus:true});
      runId=Number(collected.runId);
      if(assertItem(userId,itemId).remote_item_id!==job.remote_item_id)throw codeError('IMPORT_STALE');
      advance(jobId,'importing',report);
      // Synchronous loop: no additional HTTP request can change our selection
      // between the rechecks below and individual L4 transactions.
      const authorised=new Map(rows(userId,itemId).filter(r=>r.kind==='credit').map(r=>[pair(r),r]));
      for(const id of requested){
        const h=authorised.get(id);
        const result={account_id:id.split('|')[0],transaction_id:id.split('|')[1],
          date:h?.transaction_date||null,amount_cents:h?.amount_cents??null,
          description:h?.description||null};
        if(!h||!h.local_account_id||!h.card_id||!Number(h.card_active)){
          result.status='blocked';result.reason='IMPORT_STALE';report.blocked++;
        }else{
          const current=link.get(userId,itemId,h.local_account_id,h.remote_transaction_id);
          const remote=snapshot.get(userId,itemId,h.local_account_id,h.remote_transaction_id);
          if(current?.state==='active'&&current.purchase_id){
            result.status='already';report.already++;
          }else if(!remote){
            result.status='not_available';result.reason='IMPORT_SOURCE_NOT_FOUND';report.not_available++;
          }else if(current){
            result.status='blocked';result.reason='IMPORT_ALREADY_SUPPRESSED';report.blocked++;
          }else if(String(remote.transaction_date||'').slice(0,10)!==String(h.transaction_date||'').slice(0,10)||
            Number(remote.amount_cents)!==Number(h.amount_cents)||
            String(remote.description||'').trim()!==String(h.description||'').trim()){
            result.status='blocked';result.reason='IMPORT_SOURCE_CHANGED';report.blocked++;
          }else{
            try{
              // L4 validates month (bank's real closing/due cycle), card, ending,
              // PENDING/POSTED, existing links, manual/PDF duplicates and shares.
              // Its explicit import path does not widen the auto/next policy.
              const applied=finance.importRemote(userId,itemId,h.local_account_id,h.remote_transaction_id);
              if(applied?.localId){result.status='created';result.purchase_id=applied.localId;report.created++;}
              else if(applied?.reason==='already'){result.status='already';report.already++;}
              else if(applied?.reason==='duplicate_review'||applied?.reason==='duplicate_kept'){
                result.status='duplicate_review';result.reason=applied.reason;report.duplicate_review++;if(applied.duplicateCreated)report.duplicate_new++;
              }else{
                result.status='blocked';result.reason=applied?.reason||'IMPORT_NOT_ELIGIBLE';report.blocked++;
              }
            }catch(e){
              if(/^SQLITE_/.test(String(e?.code||'')))throw e;
              result.status='blocked';result.reason=safeErrorCode(e);report.blocked++;
            }
          }
        }
        report.results.push(result);
        // Durable progress after each *committed* purchase. Retrying an
        // interrupted batch is safe because L4 checks the financial link.
        advance(jobId,'importing',report);
      }
      if(runId){
        db.prepare(`UPDATE pluggy_sync_runs SET status='SUCCESS',finished_at=?,imported_count=?,review_count=?
          WHERE id=? AND user_id=? AND item_id=? AND status='RUNNING'`)
          .run(now(),report.created,report.blocked+report.duplicate_review+report.not_available,runId,userId,itemId);
      }
      if(report.created){
        db.prepare('UPDATE pluggy_items SET last_import_at=? WHERE user_id=? AND item_id=?').run(now(),userId,itemId);
      }
      // A notification failure never rolls back already committed purchases.
      if(typeof onImported==='function'){
        try{onImported({userId,itemId,report});}
        catch(e){console.error('[pluggy-reconnect-import] Post-import notification unavailable:',safeErrorCode(e));}
      }
      finish(jobId,'completed',report);
      return report;
    }catch(error){
      const reason=safeErrorCode(error);
      if(runId){
        try{repo.failRun(userId,itemId,runId,reason);}catch(_){}
      }
      finish(jobId,'failed',report,reason);
      return report;
    }
  }
  return {list,start,execute,get,latest,recoverInterrupted};
}
module.exports={createReconnectionImportService,MAX_BATCH};
