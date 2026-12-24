'use strict';
// M2-C: purely opt-in scheduling primitive for future async Pluggy worker.
// No timer, no API call and no startup integration. The only real exercise
// is on TEMPORARY scratch tables. This is NOT a synchronization worker.
const {assertPersistenceContract}=require('../persistence/contracts');
const {requireAsyncTransactionSupport}=require('../persistence/transactionPolicy');
const {positiveId}=require('../repositories/mariadbOperationalAuth.repository');
const {pluggyItemId}=require('../repositories/mariadbOperationalPluggy.repository');

const TYPES=new Set(['manual','scheduled','webhook']);
function runId(value){
  const text=String(value??'');
  if(!/^[1-9]\d*$/.test(text)||BigInt(text)>9223372036854775807n)
    throw Error('M2C_JOB_RUN_ID_INVALID');
  return BigInt(text);
}
const ts=value=>{
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value))
    throw Error('M2C_JOB_TIMESTAMP_INVALID');
  return value;
};
function createMariaDbPluggyJobLeaseService({persistence,clock=()=>new Date().toISOString()}={}) {
  const runIdSafe=runId;
  const db=assertPersistenceContract(persistence);
  if(db.engine!=='mariadb')throw Error('M2C_JOB_MARIADB_REQUIRED');
  requireAsyncTransactionSupport(db);
  return Object.freeze({
    async claim(userId,itemId,{triggerKind='manual'}={}) {
      const uid=positiveId(userId),iid=pluggyItemId(itemId);
      if(!TYPES.has(triggerKind))throw Error('M2C_JOB_TRIGGER_INVALID');
      const now=ts(clock());
      return db.withTransaction(async tx=>{
        // An InnoDB record lock serializes claims across different app hosts.
        // Locks live only for this transaction; a RUNNING record remains the
        // durable decision after commit, stopping duplicate work.
        const item=await tx.queryOne(`SELECT i.item_id,i.auto_sync_enabled,i.next_sync_at,
            c.enabled AS credential_enabled
          FROM pluggy_items i
          LEFT JOIN pluggy_credentials c ON c.user_id=i.user_id
          WHERE i.user_id=? AND i.item_id=? FOR UPDATE`,[uid,iid]);
        if(!item)return {claimed:false,reason:'item_not_found'};
        if(triggerKind==='scheduled' &&
          (!Number(item.auto_sync_enabled)||!Number(item.credential_enabled)||
           !item.next_sync_at||String(item.next_sync_at)>now))
          return {claimed:false,reason:'not_due'};
        const active=await tx.queryOne(`SELECT id FROM pluggy_sync_runs
          WHERE user_id=? AND item_id=? AND status='RUNNING'
          ORDER BY id DESC LIMIT 1 FOR UPDATE`,[uid,iid]);
        if(active)return {claimed:false,reason:'already_running'};
        const inserted=await tx.execute(`INSERT INTO pluggy_sync_runs
          (user_id,item_id,status,started_at,trigger_kind) VALUES (?,?,'RUNNING',?,?)`,
          [uid,iid,now,triggerKind]);
        if(Number(inserted.changes)!==1 || !/^[1-9]\d*$/.test(String(inserted.lastInsertRowid??'')))
          throw Error('M2C_JOB_CLAIM_UNCONFIRMED');
        // Keep BigInt IDs as decimal strings: never truncate large values.
        return {claimed:true,runId:String(inserted.lastInsertRowid)};
      });
    },
    async abandon(userId,itemId,runId) {
      const uid=positiveId(userId),iid=pluggyItemId(itemId),rid=runIdSafe(runId);
      const now=ts(clock());
      return db.withTransaction(async tx=>{
        const row=await tx.queryOne(`SELECT id,status FROM pluggy_sync_runs
          WHERE id=? AND user_id=? AND item_id=? FOR UPDATE`,[rid,uid,iid]);
        if(!row||row.status!=='RUNNING')return false;
        const updated=await tx.execute(`UPDATE pluggy_sync_runs SET status='ABANDONED',finished_at=?
          WHERE id=? AND user_id=? AND item_id=? AND status='RUNNING'`,[now,rid,uid,iid]);
        if(Number(updated.changes)!==1)throw Error('M2C_JOB_ABANDON_UNCONFIRMED');
        return true;
      });
    }
  });
}
module.exports={createMariaDbPluggyJobLeaseService,runId};
