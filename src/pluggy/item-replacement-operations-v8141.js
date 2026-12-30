'use strict';

const crypto = require('node:crypto');
const path = require('node:path');
const { Worker } = require('node:worker_threads');

const ACTIVE = Object.freeze(['queued','validating','backing_up','committing']);
const ACTIVE_SQL = "'queued','validating','backing_up','committing'";
const FAIL = code => Object.assign(new Error(code),{code});
const stamp = () => new Date().toISOString();

function createItemReplacementOperations({db,launchWorker=null,autoRecover=true}={}) {
  if (!db) throw FAIL('DB_REQUIRED');
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_item_replacement_operations'").get()) {
    throw FAIL('MIGRATION_REQUIRED');
  }
  const select = db.prepare('SELECT * FROM pluggy_item_replacement_operations WHERE operation_id=?');
  const selectOwned = db.prepare(`SELECT * FROM pluggy_item_replacement_operations
    WHERE operation_id=? AND user_id=? AND local_item_id=?`);
  const latestOwned = db.prepare(`SELECT * FROM pluggy_item_replacement_operations
    WHERE user_id=? AND local_item_id=? ORDER BY created_at DESC, rowid DESC LIMIT 1`);
  const activeOwned = db.prepare(`SELECT * FROM pluggy_item_replacement_operations
    WHERE user_id=? AND local_item_id=? AND status IN (${ACTIVE_SQL}) LIMIT 1`);
  const isOwner = db.prepare('SELECT 1 FROM pluggy_items WHERE user_id=? AND item_id=?');

  function committed(row) {
    // A worker can be terminated between the financial COMMIT and the status
    // update. The item pointer AND change-history row must corroborate success.
    const item=db.prepare('SELECT COALESCE(remote_item_id,item_id) AS remote FROM pluggy_items WHERE user_id=? AND item_id=?')
      .get(row.user_id,row.local_item_id);
    if (!item || item.remote!==row.new_remote_item_id) return null;
    return db.prepare(`SELECT id,backup_filename FROM pluggy_item_id_change_history
      WHERE user_id=? AND local_item_id=? AND previous_remote_item_id=?
        AND new_remote_item_id=? AND committed_at>=?
      ORDER BY id DESC LIMIT 1`)
      .get(row.user_id,row.local_item_id,row.previous_remote_item_id,
        row.new_remote_item_id,row.created_at);
  }
  function recoverRow(row) {
    if (!row || !ACTIVE.includes(row.status)) return row;
    const history=committed(row), now=stamp();
    db.prepare(`UPDATE pluggy_item_replacement_operations SET
      status=?,error_code=?,change_history_id=COALESCE(?,change_history_id),
      backup_filename=COALESCE(?,backup_filename),updated_at=?,finished_at=?
      WHERE operation_id=? AND status IN (${ACTIVE_SQL})`)
      .run(history?'completed':'interrupted',history?null:'WORKER_INTERRUPTED',
        history?.id||null,history?.backup_filename||null,now,now,row.operation_id);
    return select.get(row.operation_id);
  }
  function recoverInterrupted() {
    const rows=db.prepare(`SELECT * FROM pluggy_item_replacement_operations WHERE status IN (${ACTIVE_SQL})`).all();
    for(const row of rows)recoverRow(row);
    return rows.length;
  }
  if (autoRecover) recoverInterrupted();

  function statusFor(row) {
    if (!row) return null;
    return {
      id:row.operation_id,
      status:row.status,
      createdAt:row.created_at,
      updatedAt:row.updated_at,
      finishedAt:row.finished_at,
      backupCreated:!!row.backup_filename,
      changeHistoryId:row.change_history_id||null,
      errorCode:row.error_code||null
    };
  }
  function get(userId,itemId,operationId) {
    if (!isOwner.get(userId,itemId)) throw FAIL('ITEM_NOT_FOUND');
    return statusFor(selectOwned.get(operationId,userId,itemId));
  }
  function latest(userId,itemId) {
    if (!isOwner.get(userId,itemId)) throw FAIL('ITEM_NOT_FOUND');
    return statusFor(latestOwned.get(userId,itemId));
  }
  function active(userId,itemId) {
    if (!isOwner.get(userId,itemId)) throw FAIL('ITEM_NOT_FOUND');
    return statusFor(activeOwned.get(userId,itemId));
  }
  function markInterrupted(operationId,code='WORKER_INTERRUPTED') {
    const row=select.get(operationId);
    if (!row || !ACTIVE.includes(row.status)) return;
    const history=committed(row),now=stamp();
    db.prepare(`UPDATE pluggy_item_replacement_operations SET
      status=?,error_code=?,updated_at=?,finished_at=?,
      change_history_id=COALESCE(?,change_history_id),
      backup_filename=COALESCE(?,backup_filename)
      WHERE operation_id=? AND status IN (${ACTIVE_SQL})`)
      .run(history?'completed':'interrupted',history?null:code,now,now,
        history?.id||null,history?.backup_filename||null,operationId);
  }
  function workerLauncher(operationId) {
    const worker=new Worker(path.join(__dirname,'item-replacement-worker-v8141.js'),{
      workerData:{operationId,dbPath:db.name}
    });
    const safeMark=()=>{
      try{markInterrupted(operationId);}
      catch(_){process.stderr.write('[pluggy-item-replacement] Failed to persist interruption state\n');}
    };
    worker.on('error',safeMark);
    worker.on('exit',safeMark);
  }
  const launch = launchWorker || workerLauncher;

  function start({userId,itemId,newRemoteItemId,oldRemoteItemId,localEvidenceSha,remoteEvidenceSha}) {
    if (!isOwner.get(userId,itemId)) throw FAIL('ITEM_NOT_FOUND');
    if (![newRemoteItemId,oldRemoteItemId].every(x=>typeof x==='string'&&x.length===36) ||
        ![localEvidenceSha,remoteEvidenceSha].every(x=>/^[a-f0-9]{64}$/i.test(x||''))) {
      throw FAIL('REVALIDATION_REQUIRED');
    }
    const prev=activeOwned.get(userId,itemId);
    if (prev) {
      if(prev.new_remote_item_id!==newRemoteItemId)throw FAIL('ACTIVE_OPERATION');
      return {...statusFor(prev),reused:true};
    }
    // Limit heavy reconciliation workers across different users / Items.
    const running=db.prepare(`SELECT COUNT(*) AS n FROM pluggy_item_replacement_operations
      WHERE status IN (${ACTIVE_SQL})`).get().n;
    if(running>=2)throw FAIL('ACTIVE_OPERATION');
    const operationId=crypto.randomUUID(),now=stamp();
    try {
      db.prepare(`INSERT INTO pluggy_item_replacement_operations
        (operation_id,user_id,local_item_id,previous_remote_item_id,new_remote_item_id,
         local_evidence_sha256,remote_evidence_sha256,status,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?,'queued',?,?)`)
        .run(operationId,userId,itemId,oldRemoteItemId,newRemoteItemId,
          localEvidenceSha,remoteEvidenceSha,now,now);
    } catch(e) {
      // A concurrent request may have won the unique active-operation index.
      const existing=activeOwned.get(userId,itemId);
      if(existing&&existing.new_remote_item_id===newRemoteItemId)
        return {...statusFor(existing),reused:true};
      if(existing)throw FAIL('ACTIVE_OPERATION');
      throw e;
    }
    // The HTTP request can respond immediately. An aborted browser connection
    // must never cancel a confirmed operation.
    setImmediate(()=>{
      try { launch(operationId); }
      catch (_) { markInterrupted(operationId,'WORKER_START_FAILED'); }
    });
    return {...statusFor(select.get(operationId)),reused:false};
  }
  return {start,get,latest,active,markInterrupted,recoverInterrupted};
}
module.exports={createItemReplacementOperations,ACTIVE};
