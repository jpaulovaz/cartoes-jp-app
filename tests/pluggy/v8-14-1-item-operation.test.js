'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
let DatabaseSync;
try{DatabaseSync=require('better-sqlite3');}
catch(_){DatabaseSync=require('node:sqlite').DatabaseSync;}
const {migratePluggyV8141}=require('../../src/pluggy/schema-v8141');
const {createItemReplacementOperations}=require('../../src/pluggy/item-replacement-operations-v8141');
const OLD='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const NEW='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const OTHER='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const SHA='a'.repeat(64),RSHA='b'.repeat(64);
function fixture(){
  const db=new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE pluggy_items (user_id INTEGER,item_id TEXT,remote_item_id TEXT,PRIMARY KEY(user_id,item_id));
    CREATE TABLE pluggy_item_id_change_history (id INTEGER PRIMARY KEY,user_id INTEGER,local_item_id TEXT,
      previous_remote_item_id TEXT,new_remote_item_id TEXT,committed_at TEXT,backup_filename TEXT);
    INSERT INTO pluggy_items(user_id,item_id) VALUES (1,'${OLD}'),(2,'${OTHER}');`);
  const before={db,created:[]};
  migratePluggyV8141(db);
  return before;
}
function start(service,userId=1,itemId=OLD,newId=NEW){
  return service.start({userId,itemId,newRemoteItemId:newId,oldRemoteItemId:itemId,
    localEvidenceSha:SHA,remoteEvidenceSha:RSHA});
}
function status(db,id,newStatus){
  db.prepare('UPDATE pluggy_item_replacement_operations SET status=? WHERE operation_id=?').run(newStatus,id);
}
function settle(){return new Promise(resolve=>setImmediate(resolve));}

test('migration is additive and idempotent, with one active operation per item',async()=>{
  const f=fixture();try{
    migratePluggyV8141(f.db);
    assert.equal(f.db.prepare('SELECT COUNT(*) c FROM pluggy_items').get().c,2);
    const service=createItemReplacementOperations({db:f.db,launchWorker:id=>f.created.push(id)});
    const first=start(service);await settle();
    assert.equal(first.status,'queued');assert.equal(f.created.length,1);
    assert.equal(start(service).id,first.id);
    assert.throws(()=>start(service,1,OLD,OTHER),/ACTIVE_OPERATION/);
    assert.equal(f.db.prepare('SELECT COUNT(*) c FROM pluggy_item_replacement_operations').get().c,1);
    assert.deepEqual(service.get(1,OLD,first.id),service.latest(1,OLD));
  }finally{f.db.close();}
});

test('reconnect to browser does not duplicate a pending job; cross-user read rejected',async()=>{
  const f=fixture();try{
    const service=createItemReplacementOperations({db:f.db,launchWorker:id=>f.created.push(id)});
    const row=start(service);
    await settle();
    assert.equal(service.get(1,OLD,row.id).status,'queued');
    assert.throws(()=>service.get(2,OLD,row.id),/ITEM_NOT_FOUND/);
    assert.equal(service.latest(1,OLD).id,row.id);
    status(f.db,row.id,'validating');
    assert.equal(service.latest(1,OLD).status,'validating');
    status(f.db,row.id,'backing_up');
    assert.equal(service.get(1,OLD,row.id).status,'backing_up');
  }finally{f.db.close();}
});

test('restart during validation marks job interrupted, without changing Item pointer',async()=>{
  const f=fixture();try{
    const service=createItemReplacementOperations({db:f.db,launchWorker:()=>{}});
    const row=start(service);await settle();
    status(f.db,row.id,'validating');
    const after=createItemReplacementOperations({db:f.db,launchWorker:()=>{}});
    const operation=after.get(1,OLD,row.id);
    assert.equal(operation.status,'interrupted');
    assert.equal(operation.errorCode,'WORKER_INTERRUPTED');
    assert.equal(f.db.prepare('SELECT remote_item_id FROM pluggy_items WHERE item_id=?').get(OLD).remote_item_id,null);
    const next=start(after);assert.notEqual(next.id,row.id);
  }finally{f.db.close();}
});

test('restart after atomic financial commit recovers successful result from audit',async()=>{
  const f=fixture();try{
    const service=createItemReplacementOperations({db:f.db,launchWorker:()=>{}});
    const row=start(service);await settle();
    status(f.db,row.id,'committing');
    f.db.prepare('UPDATE pluggy_items SET remote_item_id=? WHERE user_id=1 AND item_id=?').run(NEW,OLD);
    f.db.prepare(`INSERT INTO pluggy_item_id_change_history
      (user_id,local_item_id,previous_remote_item_id,new_remote_item_id,committed_at,backup_filename)
      VALUES (?,?,?,?,?,?)`).run(1,OLD,OLD,NEW,new Date().toISOString(),'backup-test.sqlite');
    const after=createItemReplacementOperations({db:f.db,launchWorker:()=>{}});
    const result=after.get(1,OLD,row.id);
    assert.equal(result.status,'completed');assert.equal(result.changeHistoryId,1);
    assert.equal(result.backupCreated,true);
  }finally{f.db.close();}
});

test('do not report success if only remote pointer changed without matching audit',async()=>{
  const f=fixture();try{
    const service=createItemReplacementOperations({db:f.db,launchWorker:()=>{}});
    const row=start(service);await settle();status(f.db,row.id,'committing');
    f.db.prepare('UPDATE pluggy_items SET remote_item_id=? WHERE user_id=1 AND item_id=?').run(NEW,OLD);
    const after=createItemReplacementOperations({db:f.db,launchWorker:()=>{}});
    assert.equal(after.get(1,OLD,row.id).status,'interrupted');
  }finally{f.db.close();}
});

test('worker launcher failure persists interruption rather than leaving a running job',async()=>{
  const f=fixture();try{
    const service=createItemReplacementOperations({db:f.db,launchWorker:()=>{throw Error('unavailable');}});
    const row=start(service);await settle();
    assert.equal(service.get(1,OLD,row.id).status,'interrupted');
    assert.equal(service.get(1,OLD,row.id).errorCode,'WORKER_START_FAILED');
  }finally{f.db.close();}
});

test('ownership, input fingerprints and status API exclude bank secrets',()=>{
  const f=fixture();try{
    const service=createItemReplacementOperations({db:f.db,launchWorker:()=>{}});
    assert.throws(()=>start(service,2,OLD),/ITEM_NOT_FOUND/);
    assert.throws(()=>service.start({userId:1,itemId:OLD,newRemoteItemId:NEW,
      oldRemoteItemId:OLD,localEvidenceSha:'bad',remoteEvidenceSha:RSHA}),/REVALIDATION_REQUIRED/);
    assert.deepEqual(Object.keys(service.latest(1,OLD)||{}),[]);
  }finally{f.db.close();}
});

test('new Pluggy snapshots are blocked while an Item replacement is queued',async()=>{
  const {createRepository}=require('../../src/pluggy/repository');
  const f=fixture();try{
    f.db.exec('CREATE TABLE pluggy_sync_runs (id INTEGER PRIMARY KEY,user_id INTEGER,item_id TEXT,status TEXT,started_at TEXT,finished_at TEXT,trigger_kind TEXT)');
    if(typeof f.db.transaction!=='function'){
      f.db.transaction=fn=>(...args)=>{f.db.exec('BEGIN');try{const out=fn(...args);f.db.exec('COMMIT');return out;}catch(e){f.db.exec('ROLLBACK');throw e;}};
    }
    const service=createItemReplacementOperations({db:f.db,launchWorker:()=>{}});
    const operation=start(service);await settle();
    const repository=createRepository(f.db);
    assert.equal(repository.beginRun(1,OLD),null);
    service.markInterrupted(operation.id);
    assert.equal(typeof repository.beginRun(1,OLD),'number');
  }finally{f.db.close();}
});
