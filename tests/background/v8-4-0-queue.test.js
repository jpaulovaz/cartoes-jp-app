'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createBackgroundQueue } = require('../../src/background/queue');

let DatabaseSync;
try { ({DatabaseSync} = require('node:sqlite')); }
catch (_) { DatabaseSync = null; }

function withDb(run) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'acerttapay-jobs-'));
  const filename = path.join(folder, 'sample.sqlite3');
  const db = new DatabaseSync(filename);
  db.name = filename;
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users (id INTEGER PRIMARY KEY); INSERT INTO users(id) VALUES(1),(2);');
  db.transaction = fn => (...args) => {
    db.exec('BEGIN IMMEDIATE');
    try { const out = fn(...args); db.exec('COMMIT'); return out; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  };
  return Promise.resolve().then(() => run(db)).finally(() => {
    db.close(); fs.rmSync(folder,{recursive:true,force:true});
  });
}

test('queued jobs are encrypted, deduplicated, and scoped to their owner', {skip:!DatabaseSync}, async () => withDb(async db => {
  const queue = createBackgroundQueue(db,{ logger:{error(){}}, intervalMs:300 });
  let runs = 0;
  queue.register('monthly_email', async ({userId,payload}) => {
    runs++;
    assert.equal(userId,1);
    assert.equal(payload.secret,'private-data');
    return {message:'Enviado.'};
  });
  const a = queue.enqueue({userId:1,kind:'monthly_email',scopeKey:'monthly_email:1:2026:12',payload:{secret:'private-data'}});
  const b = queue.enqueue({userId:1,kind:'monthly_email',scopeKey:'monthly_email:1:2026:12',payload:{secret:'private-data'}});
  assert.equal(a.id,b.id);
  assert.equal(b.reused,true);
  assert.equal(queue.lookupForUser(a.id,2),null);
  const stored = db.prepare('SELECT payload_json FROM background_jobs WHERE id=?').get(a.id).payload_json;
  assert.ok(stored.startsWith('v1:'));
  assert.equal(stored.includes('private-data'),false);
  await queue.tick();
  assert.equal(runs,1);
  assert.equal(queue.lookupForUser(a.id,1).status,'done');
  const recent = queue.enqueue({userId:1,kind:'monthly_email',scopeKey:'monthly_email:1:2026:12',payload:{secret:'private-data'}});
  assert.equal(recent.id,a.id);assert.equal(recent.status,'done');
  assert.equal(db.prepare('SELECT payload_json FROM background_jobs WHERE id=?').get(a.id).payload_json,null);
  assert.equal(queue.recentForUser(2).length,0);
}));

test('failures are terminal; external sends are never auto-replayed', {skip:!DatabaseSync}, async () => withDb(async db => {
  const queue = createBackgroundQueue(db,{logger:{error(){}}});
  let runs = 0;
  queue.register('whatsapp_summary',async () => { runs++; throw new Error('network-error'); });
  const job = queue.enqueue({userId:1,kind:'whatsapp_summary',scopeKey:'whatsapp:1',payload:{body:{imageBase64:'a'}}});
  await queue.tick();
  await queue.tick();
  assert.equal(runs,1);
  assert.equal(queue.lookupForUser(job.id,1).status,'error');
  const next = queue.enqueue({userId:1,kind:'whatsapp_summary',scopeKey:'whatsapp:1',payload:{body:{imageBase64:'a'}}});
  assert.notEqual(next.id,job.id);
}));

test('interrupted running jobs are not resent after restart', {skip:!DatabaseSync}, async () => withDb(async db => {
  const a = createBackgroundQueue(db,{logger:{error(){}}});
  const row = a.enqueue({userId:1,kind:'manual_backup',scopeKey:'manual_backup:global',payload:{}});
  db.prepare("UPDATE background_jobs SET status='running' WHERE id=?").run(row.id);
  a.start();
  assert.equal(a.lookupForUser(row.id,1).status,'interrupted');
  a.stop();
  assert.equal(db.prepare('SELECT payload_json FROM background_jobs WHERE id=?').get(row.id).payload_json,null);
}));

test('limits oversized requests and isolates repeated scope for different users', {skip:!DatabaseSync}, async () => withDb(async db => {
  const queue = createBackgroundQueue(db,{logger:{error(){}}});
  const one = queue.enqueue({userId:1,kind:'pluggy_check',scopeKey:'pluggy:1:bank',payload:{itemId:'one'}});
  const two = queue.enqueue({userId:2,kind:'pluggy_check',scopeKey:'pluggy:2:bank',payload:{itemId:'two'}});
  assert.notEqual(one.id,two.id);
  assert.throws(() => queue.enqueue({userId:1,kind:'whatsapp_summary',scopeKey:'whatsapp:1',payload:{oversized:'x'.repeat(26*1024*1024)}}), e => e.statusCode === 413);
}));
