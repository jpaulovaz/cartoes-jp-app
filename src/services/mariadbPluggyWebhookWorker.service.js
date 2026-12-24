'use strict';
// M2-E: opt-in, single-event MariaDB inbox consumer. There is NO timer,
// public route, credential loading, remote fetch, import or startup hook here.
// A trusted caller must inject a COMPLETE collector and explicitly invoke
// processOne(). Crash recovery is deliberately conservative: RUNNING jobs are
// never automatically replayed, and successful commits are not re-fetched.
const {assertPersistenceContract}=require('../persistence/contracts');
const {requireAsyncTransactionSupport}=require('../persistence/transactionPolicy');
const {positiveId}=require('../repositories/mariadbOperationalAuth.repository');
const {pluggyItemId}=require('../repositories/mariadbOperationalPluggy.repository');
const {runId,createMariaDbPluggyJobLeaseService}=require('./mariadbPluggyJobLease.service');
const {createMariaDbPluggySnapshotService}=require('./mariadbPluggySnapshot.service');
const SYNC_EVENTS=new Set(['item/updated','transactions/created','transactions/updated','transactions/deleted']);
const LIFECYCLE_EVENTS=new Set(['item/created','item/deleted']);
const VALID_ERROR_REASONS=new Set(['COLLECTOR_FAILED','CLAIM_FAILED','ALREADY_RUNNING','COMMIT_FAILED']);
function iso(value) {
  if (!(value instanceof Date) || !Number.isFinite(value.getTime())) throw Error('M2E_CLOCK_INVALID');
  return value.toISOString();
}
function affectedOne(result) {
  if (Number(result?.changes)!==1)throw Error('M2E_SQL_RESULT_UNCONFIRMED');
}
function safeResult(result) {
  if (!result || result.applied!==true || !result.counts ||
    !Object.values(result.counts).every(x=>Number.isSafeInteger(x)&&x>=0))
    throw Error('M2E_SNAPSHOT_RESULT_UNCONFIRMED');
  return result.counts;
}
function createMariaDbPluggyWebhookWorker({persistence,collector,clock=()=>new Date(),
  jobService,snapshotService,maxAttempts=3,retryDelayMs=300000}={}) {
  const db=assertPersistenceContract(persistence);
  if(db.engine!=='mariadb')throw Error('M2E_MARIADB_REQUIRED');
  requireAsyncTransactionSupport(db);
  if(!collector||typeof collector.collect!=='function')throw Error('M2E_TRUSTED_COLLECTOR_REQUIRED');
  if(!Number.isInteger(maxAttempts)||maxAttempts<1||maxAttempts>5)throw Error('M2E_ATTEMPTS_INVALID');
  if(!Number.isSafeInteger(retryDelayMs)||retryDelayMs<60000||retryDelayMs>3600000)
    throw Error('M2E_RETRY_DELAY_INVALID');
  const job=jobService||createMariaDbPluggyJobLeaseService({persistence:db,clock:()=>iso(clock())});
  const writer=snapshotService||createMariaDbPluggySnapshotService({persistence:db,clock:()=>iso(clock())});
  if(typeof job.claim!=='function'||typeof job.abandon!=='function'||typeof writer.commit!=='function')
    throw Error('M2E_DEPENDENCY_INVALID');
  const timestamp=()=>iso(clock());
  async function takeOne() {
    const stamp=timestamp();
    return db.withTransaction(async tx=>{
      // SKIP LOCKED prevents a second worker/host from claiming this event.
      const event=await tx.queryOne(`SELECT id,user_id,item_id,event_name,attempt_count,
          header_secret_verified,signature_verified FROM pluggy_webhook_events
        WHERE processing_status='pending' AND (next_attempt_at IS NULL OR next_attempt_at<=?)
          AND received_at<=?
        ORDER BY received_at,id LIMIT 1 FOR UPDATE SKIP LOCKED`,[stamp,stamp]);
      if(!event)return null;
      const eid=runId(event.id);
      const attempts=Number(event.attempt_count);
      if(!Number.isSafeInteger(attempts)||attempts<0)throw Error('M2E_ATTEMPTS_CORRUPT');
      affectedOne(await tx.execute(`UPDATE pluggy_webhook_events SET processing_status='processing',
          processing_started_at=?,attempt_count=attempt_count+1,next_attempt_at=NULL
        WHERE id=? AND processing_status='pending'`,[stamp,eid]));
      return {id:eid,userId:event.user_id,itemId:event.item_id,
        eventName:String(event.event_name||''),attempt:attempts+1,
        authenticated:Number(event.header_secret_verified)===1&&Number(event.signature_verified)===1};
    });
  }
  async function finish(event,status,{requested=false,performed=false,run=null,reason=null,counts=null}={}) {
    if(!['processed','ignored'].includes(status))throw Error('M2E_STATUS_INVALID');
    const at=timestamp();
    const sanitized=JSON.stringify({reason:reason||null,
      ...(counts?{accounts:counts.accounts,bills:counts.bills,transactions:counts.transactions,pages:counts.pages}:{})});
    return db.withTransaction(async tx=>{
      affectedOne(await tx.execute(`UPDATE pluggy_webhook_events SET processing_status=?,
          processing_started_at=NULL,next_attempt_at=NULL,sync_requested=?,sync_performed=?,
          sync_run_id=?,processed_at=?,last_error=NULL,result_json=?
        WHERE id=? AND processing_status='processing'`,[status,requested?1:0,performed?1:0,
        run==null?null:runId(run),at,sanitized,event.id]));
      return {processed:true,status,reason:reason||null,runId:run==null?null:String(run)};
    });
  }
  async function retry(event,reason,{requested=false}={}) {
    if(!VALID_ERROR_REASONS.has(reason))throw Error('M2E_RETRY_REASON_INVALID');
    const at=clock();iso(at);
    const exhausted=event.attempt>=maxAttempts;
    const next=exhausted?null:new Date(at.getTime()+retryDelayMs*event.attempt).toISOString();
    return db.withTransaction(async tx=>{
      affectedOne(await tx.execute(`UPDATE pluggy_webhook_events SET processing_status=?,
          processing_started_at=NULL,next_attempt_at=?,sync_requested=?,sync_performed=0,
          processed_at=?,last_error=?,result_json=NULL
        WHERE id=? AND processing_status='processing'`,[
        exhausted?'failed':'pending',next,requested?1:0,exhausted?at.toISOString():null,reason,event.id]));
      return {processed:true,status:exhausted?'failed':'pending',reason};
    });
  }
  async function processOne() {
    const event=await takeOne();
    if(!event)return {processed:false,reason:'empty'};
    if(!event.authenticated)return finish(event,'ignored',{reason:'SIGNATURE_NOT_VERIFIED'});
    // Never auto-create or delete Items from webhook. Lifecycle needs its
    // dedicated authenticated, auditable administrative flow.
    if(LIFECYCLE_EVENTS.has(event.eventName))
      return finish(event,'ignored',{reason:'LIFECYCLE_REQUIRES_REVIEW'});
    if(!SYNC_EVENTS.has(event.eventName))
      return finish(event,'ignored',{reason:'UNSUPPORTED_EVENT'});
    let uid,iid;
    try{uid=positiveId(event.userId);iid=pluggyItemId(event.itemId);}
    catch{return finish(event,'ignored',{reason:'INVALID_OWNER'});}
    const eligibility=await db.queryOne(`SELECT i.auto_sync_enabled,
        c.enabled AS credential_enabled FROM pluggy_items i
      LEFT JOIN pluggy_credentials c ON c.user_id=i.user_id
      WHERE i.user_id=? AND i.item_id=?`,[uid,iid]);
    if(!eligibility||Number(eligibility.auto_sync_enabled)!==1||
      Number(eligibility.credential_enabled)!==1)
      return finish(event,'ignored',{reason:'AUTO_SYNC_NOT_ENABLED'});
    let rid=null,committed=false,phase='claim';
    try {
      const claim=await job.claim(uid,iid,{triggerKind:'webhook'});
      if(!claim.claimed)return retry(event,claim.reason==='already_running'?'ALREADY_RUNNING':'CLAIM_FAILED',
        {requested:true});
      rid=runId(claim.runId);
      await db.withTransaction(async tx=>{
        affectedOne(await tx.execute(`UPDATE pluggy_webhook_events SET sync_requested=1,sync_run_id=?
          WHERE id=? AND processing_status='processing'`,[rid,event.id]));
      });
      // A trusted server-only injected collector must return a complete,
      // validated snapshot; this service never fetches external URLs itself.
      phase='collect';
      const collected=await collector.collect({userId:uid,itemId:iid,event:event.eventName});
      phase='commit';
      const result=await writer.commit(uid,iid,rid,collected);
      const counts=safeResult(result);
      committed=true;
      return await finish(event,'processed',{requested:true,performed:true,run:rid,counts});
    }catch(error) {
      // If snapshot.commit already committed, NEVER retry the collection on
      // ambiguous finalization; leave processing for explicit reconciliation.
      if(committed)throw Error('M2E_POST_COMMIT_RECONCILIATION_REQUIRED',{cause:error});
      if(rid!=null) {
        try{await job.abandon(uid,iid,rid);}catch(abandonFailure){
          throw Error('M2E_RUN_REQUIRES_MANUAL_RECOVERY',{cause:abandonFailure});
        }
      }
      return retry(event,phase==='claim'?'CLAIM_FAILED':
        phase==='commit'?'COMMIT_FAILED':'COLLECTOR_FAILED',
        {requested:true});
    }
  }
  async function inspectUnfinished({limit=20}={}) {
    if(!Number.isInteger(limit)||limit<1||limit>100)throw Error('M2E_LIMIT_INVALID');
    // Aggregate diagnostic: no user IDs, item IDs, payload, credentials or SQL.
    const rows=await db.queryAll(`SELECT processing_status,COUNT(*) AS count
      FROM pluggy_webhook_events WHERE processing_status IN ('pending','processing','failed')
      GROUP BY processing_status`,[]);
    return {unfinished:rows.map(row=>({status:row.processing_status,count:Number(row.count)})),
      limit};
  }
  return Object.freeze({processOne,inspectUnfinished});
}
module.exports={createMariaDbPluggyWebhookWorker,SYNC_EVENTS,LIFECYCLE_EVENTS};
