'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { createPluggyManualSyncQueue } = require('../../src/pluggy/manual-sync-queue');

const ITEM_A = '00000000-0000-0000-0000-000000000001';
const ITEM_B = '00000000-0000-0000-0000-000000000002';

function fixture(syncAndReconcile) {
  const db = new DatabaseSync(':memory:');
  const messages = [];
  const queue = createPluggyManualSyncQueue(db, {
    syncService: { syncAndReconcile },
    intervalMs: 1000,
    logger: { error: (...args) => messages.push(args) }
  });
  return { db, queue, messages };
}

function record(db, id) {
  return db.prepare('SELECT * FROM pluggy_manual_sync_jobs WHERE id=?').get(id);
}

test('enqueues without syncing on HTTP path; de-duplicates an active user/item', async () => {
  let calls = 0;
  const { db, queue } = fixture(async (userId, itemId, opts) => {
    calls += 1;
    assert.equal(userId, 1);
    assert.equal(itemId, ITEM_A);
    assert.deepEqual(opts, { triggerKind: 'manual' });
    return { runId: 42, accounts: 1, transactions: 9, imported: 3, changes: [{ secret: 'not stored' }] };
  });
  const first = queue.enqueue(1, ITEM_A);
  const same = queue.enqueue(1, ITEM_A);
  assert.equal(first.alreadyQueued, false);
  assert.equal(same.alreadyQueued, true);
  assert.equal(same.id, first.id);
  assert.equal(calls, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM pluggy_manual_sync_jobs').get().n, 1);
  const result = await queue.processNext();
  assert.equal(result.status, 'success');
  assert.equal(calls, 1);
  const finished = record(db, first.id);
  assert.equal(finished.status, 'success');
  assert.equal(finished.error_code, null);
  assert.equal(JSON.parse(finished.result_json).imported, 3);
  assert.equal(finished.result_json.includes('secret'), false);
  assert.equal(queue.latest(1, ITEM_A).status, 'success');
  assert.equal(queue.latest(2, ITEM_A), null);
  assert.equal(queue.enqueue(1, ITEM_A).alreadyQueued, false);
  db.close();
});

test('stores the failure without reporting success or retrying financial changes automatically', async () => {
  const { db, queue } = fixture(async () => { const error = new Error('confidential detail'); error.code = 'LOCAL_INTEGRITY_CONSTRAINT'; throw error; });
  const job = queue.enqueue(6, ITEM_B);
  const outcome = await queue.processNext();
  assert.equal(outcome.status, 'error');
  assert.equal(record(db, job.id).error_code, 'LOCAL_INTEGRITY_CONSTRAINT');
  assert.equal(record(db, job.id).result_json, null);
  assert.equal((await queue.processNext()).skipped, 'empty');
  assert.notEqual(queue.enqueue(6, ITEM_B).id, job.id);
  db.close();
});

test('defers a manual job if a scheduled or webhook sync already owns the item', async () => {
  let busy = true;
  const { db, queue } = fixture(async () => {
    if (busy) { const error = new Error('already in progress'); error.code = 'SYNC_ALREADY_RUNNING'; throw error; }
    return { runId: 6, bills: 2 };
  });
  const job = queue.enqueue(1, ITEM_A);
  assert.equal((await queue.processNext()).reason, 'sync_busy');
  assert.equal(record(db, job.id).status, 'queued');
  assert.equal((await queue.processNext()).skipped, 'empty');
  busy = false;
  db.prepare('UPDATE pluggy_manual_sync_jobs SET available_at=? WHERE id=?').run(new Date(0).toISOString(), job.id);
  assert.equal((await queue.processNext()).status, 'success');
  db.close();
});

test('real PluggyApiError safeCode defers a busy sync rather than recording a false failure', async () => {
  const { PluggyApiError } = require('../../src/pluggy/client');
  const { db, queue, messages } = fixture(async () => { throw new PluggyApiError('SYNC_ALREADY_RUNNING', 409); });
  const job = queue.enqueue(1, ITEM_A);
  const outcome = await queue.processNext();
  assert.equal(outcome.status, 'queued');
  assert.equal(outcome.reason, 'sync_busy');
  const entry = record(db, job.id);
  assert.equal(entry.status, 'queued');
  assert.equal(entry.error_code, null);
  assert.equal(messages.length, 0);
  db.close();
});

test('requeues an interrupted job on single-process restart and resumes processing', async () => {
  let resolve = null;
  const { db, queue } = fixture(async () => new Promise((res) => { resolve = res; }));
  const job = queue.enqueue(1, ITEM_A, 'initial');
  db.exec(`CREATE TABLE pluggy_sync_runs (id INTEGER PRIMARY KEY, user_id INTEGER, item_id TEXT,
    status TEXT, trigger_kind TEXT, finished_at TEXT)`);
  db.prepare('INSERT INTO pluggy_sync_runs(user_id,item_id,status,trigger_kind) VALUES(?,?,?,?)')
    .run(1,ITEM_A,'RUNNING','initial');
  db.prepare("UPDATE pluggy_manual_sync_jobs SET status='running' WHERE id=?").run(job.id);
  queue.start();
  await new Promise((res) => setTimeout(res, 20));
  assert.equal(record(db, job.id).status, 'running');
  assert.equal(db.prepare('SELECT status FROM pluggy_sync_runs').get().status, 'ABANDONED');
  assert.equal(typeof resolve, 'function');
  resolve({ accounts: 1, bills: 1, transactions: 2 });
  await new Promise((res) => setTimeout(res, 20));
  assert.equal(record(db, job.id).status, 'success');
  assert.equal(record(db, job.id).trigger_kind, 'initial');
  queue.stop();
  db.close();
});

test('rejects invalid job ownership and trigger input', () => {
  const { db, queue } = fixture(async () => ({}));
  assert.throws(() => queue.enqueue(0, ITEM_A), /INVALID_MANUAL_SYNC_JOB/);
  assert.throws(() => queue.enqueue(3, '', 'manual'), /INVALID_MANUAL_SYNC_JOB/);
  assert.throws(() => queue.enqueue(3, ITEM_A, 'webhook'), /INVALID_MANUAL_SYNC_JOB/);
  db.close();
});
