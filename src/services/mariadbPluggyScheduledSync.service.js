'use strict';
// M2-F: bounded, explicitly invoked scheduling tick. Not a timer, hook or
// public endpoint. Existing MariaDB row locks serialize concurrent instances;
// a successful snapshot commit must never be implicitly replayed.
const {assertPersistenceContract}=require('../persistence/contracts');
const {requireAsyncTransactionSupport}=require('../persistence/transactionPolicy');
const {positiveId}=require('../repositories/mariadbOperationalAuth.repository');
const {pluggyItemId}=require('../repositories/mariadbOperationalPluggy.repository');
const {createMariaDbPluggyJobLeaseService}=require('./mariadbPluggyJobLease.service');
const {createMariaDbPluggySnapshotService}=require('./mariadbPluggySnapshot.service');
function iso(clock) {const d=clock();if(!(d instanceof Date)||!Number.isFinite(d.getTime()))throw Error('M2F_CLOCK_INVALID');return d.toISOString();}
function createMariaDbPluggyScheduledSyncService({persistence,collector,jobService,snapshotService,
  clock=()=>new Date(),intervalMs=30*60*1000}={}) {
  const db=assertPersistenceContract(persistence);
  if(db.engine!=='mariadb')throw Error('M2F_MARIADB_REQUIRED');
  requireAsyncTransactionSupport(db);
  if(!collector||typeof collector.collect!=='function')throw Error('M2F_COLLECTOR_REQUIRED');
  if(!Number.isSafeInteger(intervalMs)||intervalMs<5*60*1000||intervalMs>24*60*60*1000)
    throw Error('M2F_INTERVAL_INVALID');
  const job=jobService||createMariaDbPluggyJobLeaseService({persistence:db,clock:()=>iso(clock)});
  const writer=snapshotService||createMariaDbPluggySnapshotService({persistence:db,clock:()=>iso(clock)});
  if(typeof job.claim!=='function'||typeof job.abandon!=='function'||typeof writer.commit!=='function')
    throw Error('M2F_COMPONENTS_INVALID');
  async function processOne(userId,itemId) {
    const uid=positiveId(userId),iid=pluggyItemId(itemId);
    // `processOne` is also exported. It must enforce the same opt-in and due
    // window as the bounded sweep, even if invoked directly by a later caller.
    const current=await db.queryOne(`SELECT i.item_id FROM pluggy_items i
      JOIN pluggy_credentials c ON c.user_id=i.user_id AND c.enabled=1
      JOIN pluggy_import_policies p ON p.user_id=i.user_id AND p.item_id=i.item_id
        AND p.activated_at IS NOT NULL AND p.mode IN ('auto','review')
      WHERE i.user_id=? AND i.item_id=? AND i.auto_sync_enabled=1
        AND i.next_sync_at IS NOT NULL AND i.next_sync_at<=?
        AND COALESCE(i.remote_status,'UPDATED')<>'DELETED'`,[uid,iid,iso(clock)]);
    if(!current)return {processed:false,reason:'not_due_or_not_authorized'};
    const claim=await job.claim(uid,iid,{triggerKind:'scheduled'});
    if(!claim?.claimed)return {processed:false,reason:claim?.reason||'claim_denied'};
    let phase='collect';
    try {
      const snapshot=await collector.collect({userId:uid,itemId:iid});
      phase='commit';
      const outcome=await writer.commit(uid,iid,claim.runId,snapshot);
      if(!outcome?.applied)throw Error('M2F_COMMIT_UNCONFIRMED');
      phase='after_commit';
      const nextAt=new Date(clock().getTime()+intervalMs).toISOString();
      const now=iso(clock);
      await db.withTransaction(async tx=>{
        const current=await tx.queryOne(`SELECT auto_sync_enabled,next_sync_at FROM pluggy_items
          WHERE user_id=? AND item_id=? FOR UPDATE`,[uid,iid]);
        if(!current)throw Error('M2F_ITEM_MISSING_AFTER_COMMIT');
        if(Number(current.auto_sync_enabled)===1 && current.next_sync_at &&
          String(current.next_sync_at)<=now) {
          const updated=await tx.execute(`UPDATE pluggy_items SET next_sync_at=?,updated_at=?
            WHERE user_id=? AND item_id=? AND auto_sync_enabled=1 AND next_sync_at<=?`,
          [nextAt,now,uid,iid,now]);
          if(Number(updated.changes)!==1)throw Error('M2F_NEXT_SYNC_UNCONFIRMED');
        }
      });
      return {processed:true,runId:String(claim.runId),accounts:outcome.counts?.accounts??0};
    }catch(error) {
      // The writer can have committed even if a network/driver error obscured
      // the acknowledgement. Never automatically retry this Item.
      if(phase!=='collect')
        throw Error('M2F_POST_COMMIT_RECONCILIATION_REQUIRED',{cause:error});
      try {await job.abandon(uid,iid,claim.runId);}
      catch(abandonError){throw Error('M2F_RUN_MANUAL_RECOVERY_REQUIRED',{cause:abandonError});}
      throw Error('M2F_SCHEDULED_ITEM_FAILED',{cause:error});
    }
  }
  async function sweepOnce({limit=3}={}) {
    if(!Number.isSafeInteger(limit)||limit<1||limit>5)throw Error('M2F_LIMIT_INVALID');
    const now=iso(clock);
    const due=await db.queryAll(`SELECT i.user_id,i.item_id FROM pluggy_items i
      JOIN pluggy_credentials c ON c.user_id=i.user_id AND c.enabled=1
      JOIN pluggy_import_policies p ON p.user_id=i.user_id AND p.item_id=i.item_id
       AND p.activated_at IS NOT NULL AND p.mode IN ('auto','review')
      WHERE i.auto_sync_enabled=1 AND i.next_sync_at IS NOT NULL AND i.next_sync_at<=?
        AND COALESCE(i.remote_status,'UPDATED')<>'DELETED'
      ORDER BY i.next_sync_at,i.user_id,i.item_id LIMIT ?`,[now,limit]);
    if(!Array.isArray(due)||due.length>limit)throw Error('M2F_DUE_ROWS_INVALID');
    const results=[];
    for(const row of due) {
      try {
        const result=await processOne(row.user_id,row.item_id);
        results.push({processed:!!result.processed,reason:result.reason||null});
      }catch{results.push({processed:false,reason:'manual_review_required'});}
    }
    return {selected:due.length,processed:results.filter(x=>x.processed).length,
      review:results.filter(x=>x.reason==='manual_review_required').length,
      results};
  }
  return Object.freeze({processOne,sweepOnce});
}
module.exports={createMariaDbPluggyScheduledSyncService};
