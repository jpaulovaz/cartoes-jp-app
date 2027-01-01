'use strict';
// Synthetic SQLite experiment only. It does not assert that AcerttaPay routes are conflict-safe.
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { DatabaseSync } = require('node:sqlite');

const WORKER_CODE = `
'use strict';
const {parentPort,workerData}=require('node:worker_threads');
const {DatabaseSync}=require('node:sqlite');
const db=new DatabaseSync(workerData.file);
db.exec('PRAGMA busy_timeout=3000');
parentPort.on('message', msg=>{
  if(msg!=='go')return;
  try {
    db.exec('BEGIN IMMEDIATE');
    const stmt=db.prepare('UPDATE purchases SET amount_cents=?,revision=revision+1 WHERE id=? AND revision=?');
    const result=stmt.run(workerData.amount,workerData.id,0);
    db.exec('COMMIT');
    parentPort.postMessage({changes:Number(result.changes)});
  }catch(e){
    try{db.exec('ROLLBACK')}catch(_){}
    parentPort.postMessage({error:String(e.code||e.message)});
  }finally{db.close()}
});`;

async function withTemporaryDb(run) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'acerttapay-perf-'));
  const file=path.join(dir,'synthetic.db');
  const db=new DatabaseSync(file);
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE purchases (id INTEGER PRIMARY KEY, amount_cents INTEGER NOT NULL, revision INTEGER NOT NULL DEFAULT 0); INSERT INTO purchases VALUES (1,10000,0),(2,20000,0)');
  try { await run({file,db}); }
  finally { db.close(); fs.rmSync(dir,{recursive:true,force:true}); }
}

async function runPair(file,ids,amounts) {
  const workers=ids.map((id,i)=>new Worker(WORKER_CODE,{eval:true,workerData:{file,id,amount:amounts[i]}}));
  try {
    const promises=workers.map(worker=>new Promise((resolve,reject)=>{
      worker.once('message',resolve);
      worker.once('error',reject);
      worker.once('exit',code=>{if(code)reject(new Error('worker exit='+code))});
    }));
    workers.forEach(worker=>worker.postMessage('go'));
    return await Promise.all(promises);
  } finally { await Promise.all(workers.map(worker=>worker.terminate())); }
}

test('synthetic WAL: independent writes can both commit with separate workers', async () => {
  await withTemporaryDb(async ({file,db})=>{
    const results=await runPair(file,[1,2],[11111,22222]);
    assert.deepEqual(results.map(x=>x.changes).sort(),[1,1],JSON.stringify(results));
    const rows=db.prepare('SELECT id,amount_cents,revision FROM purchases ORDER BY id').all();
    assert.deepEqual(rows.map(r=>[r.amount_cents,r.revision]),[[11111,1],[22222,1]]);
  });
});

test('synthetic WAL: optimistic revision prevents silent overwrite of same row', async () => {
  await withTemporaryDb(async ({file,db})=>{
    const results=await runPair(file,[1,1],[11111,22222]);
    assert.deepEqual(results.map(x=>x.changes).sort(),[0,1],JSON.stringify(results));
    const row=db.prepare('SELECT amount_cents,revision FROM purchases WHERE id=1').get();
    assert.equal(row.revision,1);
    assert.ok([11111,22222].includes(row.amount_cents));
  });
});
