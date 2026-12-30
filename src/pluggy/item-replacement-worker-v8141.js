'use strict';

// Runs after the HTTP response, on a dedicated thread and SQLite connection.
// The browser never owns the lifetime of a confirmed replacement.
const {workerData,parentPort,isMainThread}=require('node:worker_threads');
const path=require('node:path');
const Database=require('better-sqlite3');
const db=require('../db');
// Dedicated worker connection: wait briefly for other WAL writers before
// BEGIN IMMEDIATE, but never bypass evidence validation or duplicate a commit.
db.pragma('busy_timeout = 15000');
if(!workerData?.dbPath||!db.name||path.resolve(db.name)!==path.resolve(workerData.dbPath)) {
  throw new Error('WORKER_DB_PATH_MISMATCH');
}
const {createRepository}=require('./repository');
const {createItemIdReplacementService}=require('./item-id-replacement');
const stamp=()=>new Date().toISOString();
const get=db.prepare('SELECT * FROM pluggy_item_replacement_operations WHERE operation_id=?');
const update=db.prepare(`UPDATE pluggy_item_replacement_operations SET status=?,updated_at=?,
  error_code=NULL WHERE operation_id=? AND status=?`);
function transition(operationId,from,to) {
  if(update.run(to,stamp(),operationId,from).changes!==1) throw new Error('OPERATION_STALE');
  process.stdout.write('[pluggy-item-replacement] id='+operationId.slice(0,8)+' stage='+to+'\n');
}
function safeCode(e) {
  const code=String(e?.code||e?.message||'WORKER_FAILED');
  const allowed=/^[A-Z][A-Z0-9_]{1,60}$/;
  return allowed.test(code)?code:'WORKER_FAILED';
}
async function run(operationId) {
  const row=get.get(operationId);
  if(!row||row.status!=='queued')return;
  transition(operationId,'queued','validating');
  try {
    const repo=createRepository(db);
    const changer=createItemIdReplacementService({db,repo});
    const expected={
      oldRemoteItemId:row.previous_remote_item_id,
      newRemoteItemId:row.new_remote_item_id,
      localEvidenceSha:row.local_evidence_sha256,
      remoteEvidenceSha:row.remote_evidence_sha256
    };
    const fresh=await changer.preview(row.user_id,row.local_item_id,row.new_remote_item_id);
    if(!fresh.ok||fresh.blockers?.length||
       fresh.localEvidenceSha!==expected.localEvidenceSha||
       fresh.remoteEvidenceSha!==expected.remoteEvidenceSha)throw new Error('PREVIEW_STALE');
    transition(operationId,'validating','backing_up');
    const backup=await changer.backup(row.user_id,row.local_item_id);
    // Independent integrity check of the WAL-consistent backup before writing.
    let verified;
    try {
      verified=new Database(backup.path,{readonly:true,fileMustExist:true});
      if(verified.pragma('quick_check(1)',{simple:true})!=='ok')throw new Error('BACKUP_INTEGRITY_FAILED');
    } finally { verified?.close(); }
    db.prepare(`UPDATE pluggy_item_replacement_operations SET backup_filename=?,updated_at=?
      WHERE operation_id=? AND status='backing_up'`).run(path.basename(backup.path),stamp(),operationId);
    transition(operationId,'backing_up','committing');
    const result=changer.commit(row.user_id,row.local_item_id,fresh,expected,backup.path);
    db.prepare(`UPDATE pluggy_item_replacement_operations SET status='completed',updated_at=?,finished_at=?,
      change_history_id=?,error_code=NULL WHERE operation_id=? AND status='committing'`)
      .run(stamp(),stamp(),result.historyId,operationId);
    process.stdout.write('[pluggy-item-replacement] id='+operationId.slice(0,8)+' stage=completed\n');
    return result;
  } catch(error) {
    const newId=db.prepare('SELECT COALESCE(remote_item_id,item_id) AS remote FROM pluggy_items WHERE user_id=? AND item_id=?')
      .get(row.user_id,row.local_item_id)?.remote;
    const history=newId===row.new_remote_item_id?db.prepare(`SELECT id,backup_filename FROM pluggy_item_id_change_history
      WHERE user_id=? AND local_item_id=? AND previous_remote_item_id=? AND new_remote_item_id=? AND committed_at>=?
      ORDER BY id DESC LIMIT 1`).get(row.user_id,row.local_item_id,
        row.previous_remote_item_id,row.new_remote_item_id,row.created_at):null;
    db.prepare(`UPDATE pluggy_item_replacement_operations SET status=?,updated_at=?,finished_at=?,
      error_code=?,change_history_id=COALESCE(?,change_history_id),
      backup_filename=COALESCE(?,backup_filename)
      WHERE operation_id=? AND status IN ('queued','validating','backing_up','committing')`)
      .run(history?'completed':'failed',stamp(),stamp(),history?null:safeCode(error),
        history?.id||null,history?.backup_filename||null,operationId);
    if(!history)process.stderr.write('[pluggy-item-replacement] Operation failed: '+safeCode(error)+'\n');
  } finally {
    db.close();
  }
}
if(!isMainThread){
  run(workerData.operationId).then(()=>parentPort?.postMessage({finished:true}),e=>{
    process.stderr.write('[pluggy-item-replacement] Unexpected worker error: '+safeCode(e)+'\n');
    process.exitCode=1;
  });
}
module.exports={run};
