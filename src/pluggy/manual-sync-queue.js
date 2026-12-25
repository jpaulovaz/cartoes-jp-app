'use strict';

// Persistent queue for user-requested Pluggy reconciliations. Keep the existing
// L5 financial pipeline intact; this layer only decouples HTTP from execution.
const VALID_TRIGGERS = new Set(['manual', 'initial']);
const ACTIVE_STATUSES = new Set(['queued', 'running']);
const nowIso = () => new Date().toISOString();

function errorCode(error) {
  const raw = String(error?.safeCode || error?.code || '').trim().toUpperCase();
  return /^[A-Z][A-Z0-9_]{0,79}$/.test(raw) ? raw : 'SYNC_FAILED';
}

function createPluggyManualSyncQueue(db, { syncService, logger = console, intervalMs = 5000 } = {}) {
  if (!db || typeof db.prepare !== 'function' || typeof db.exec !== 'function') throw new TypeError('Database required');
  if (!syncService || typeof syncService.syncAndReconcile !== 'function') throw new TypeError('Sync service required');

  db.exec(`
    CREATE TABLE IF NOT EXISTS pluggy_manual_sync_jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      trigger_kind TEXT NOT NULL CHECK(trigger_kind IN ('manual', 'initial')),
      status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','running','success','error')),
      requested_at TEXT NOT NULL,
      available_at TEXT NOT NULL,
      started_at TEXT,
      finished_at TEXT,
      result_json TEXT,
      error_code TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_pluggy_manual_sync_one_active
      ON pluggy_manual_sync_jobs(user_id, item_id)
      WHERE status IN ('queued','running');
    CREATE INDEX IF NOT EXISTS idx_pluggy_manual_sync_next
      ON pluggy_manual_sync_jobs(status, available_at, id);
    CREATE INDEX IF NOT EXISTS idx_pluggy_manual_sync_history
      ON pluggy_manual_sync_jobs(user_id, item_id, id DESC);
  `);

  const activeJob = db.prepare(`SELECT id, user_id, item_id, trigger_kind, status, requested_at, started_at
    FROM pluggy_manual_sync_jobs
    WHERE user_id=? AND item_id=? AND status IN ('queued','running') ORDER BY id DESC LIMIT 1`);
  const insertJob = db.prepare(`INSERT INTO pluggy_manual_sync_jobs
    (user_id, item_id, trigger_kind, status, requested_at, available_at) VALUES (?, ?, ?, 'queued', ?, ?)`);
  const latestJob = db.prepare(`SELECT id, user_id, item_id, trigger_kind, status, requested_at,
    started_at, finished_at, result_json, error_code FROM pluggy_manual_sync_jobs
    WHERE user_id=? AND item_id=? ORDER BY id DESC LIMIT 1`);
  const nextJob = db.prepare(`SELECT id, user_id, item_id, trigger_kind
    FROM pluggy_manual_sync_jobs WHERE status='queued' AND available_at<=?
    ORDER BY id LIMIT 1`);
  const claimJob = db.prepare(`UPDATE pluggy_manual_sync_jobs
    SET status='running', started_at=?, finished_at=NULL, error_code=NULL
    WHERE id=? AND status='queued'`);
  const successJob = db.prepare(`UPDATE pluggy_manual_sync_jobs
    SET status='success', finished_at=?, result_json=?, error_code=NULL
    WHERE id=? AND status='running'`);
  const failedJob = db.prepare(`UPDATE pluggy_manual_sync_jobs
    SET status='error', finished_at=?, error_code=?
    WHERE id=? AND status='running'`);
  const delayedJob = db.prepare(`UPDATE pluggy_manual_sync_jobs
    SET status='queued', started_at=NULL, available_at=?, error_code=NULL
    WHERE id=? AND status='running'`);
  const restoreJobs = db.prepare(`UPDATE pluggy_manual_sync_jobs
    SET status='queued', started_at=NULL, available_at=?, error_code=NULL
    WHERE status='running'`);

  let started = false;
  let processing = false;
  let timer = null;
  let immediate = null;

  function latest(userId, itemId) {
    return latestJob.get(userId, itemId) || null;
  }

  function enqueue(userId, itemId, triggerKind = 'manual') {
    const id = Number(userId);
    const item = String(itemId || '').trim();
    if (!Number.isSafeInteger(id) || id <= 0 || !item || !VALID_TRIGGERS.has(triggerKind)) {
      throw new Error('INVALID_MANUAL_SYNC_JOB');
    }
    const existing = activeJob.get(id, item);
    if (existing) return { ...existing, alreadyQueued: true };
    const stamp = nowIso();
    try {
      const inserted = insertJob.run(id, item, triggerKind, stamp, stamp);
      kick();
      return { id: Number(inserted.lastInsertRowid), user_id: id, item_id: item, trigger_kind: triggerKind,
        status: 'queued', requested_at: stamp, alreadyQueued: false };
    } catch (error) {
      // A second process could have queued the same item between SELECT and INSERT.
      if (String(error?.code || '').startsWith('SQLITE_CONSTRAINT')) {
        const concurrent = activeJob.get(id, item);
        if (concurrent) return { ...concurrent, alreadyQueued: true };
      }
      throw error;
    }
  }

  async function processNext() {
    if (processing) return { skipped: 'already_running' };
    processing = true;
    try {
      const job = nextJob.get(nowIso());
      if (!job || claimJob.run(nowIso(), job.id).changes !== 1) return { skipped: 'empty' };
      try {
        const outcome = await syncService.syncAndReconcile(job.user_id, job.item_id, { triggerKind: job.trigger_kind });
        const summary = {};
        for (const key of ['runId','accounts','bills','transactions','imported','updated','confirmed','removed','review']) {
          const value = Number(outcome?.[key]);
          if (Number.isFinite(value)) summary[key] = value;
        }
        successJob.run(nowIso(), JSON.stringify(summary), job.id);
        return { id: job.id, status: 'success', summary };
      } catch (error) {
        if (errorCode(error) === 'SYNC_ALREADY_RUNNING') {
          // Scheduler/webhook owns the item. Queue the user request for later.
          delayedJob.run(new Date(Date.now() + 30000).toISOString(), job.id);
          return { id: job.id, status: 'queued', reason: 'sync_busy' };
        }
        const code = errorCode(error);
        failedJob.run(nowIso(), code, job.id);
        logger.error?.('[pluggy-manual-sync] Falha no job de consulta:', { jobId: job.id, code });
        return { id: job.id, status: 'error', errorCode: code };
      }
    } finally {
      processing = false;
    }
  }

  function kick() {
    if (!started || immediate || processing) return;
    immediate = setTimeout(() => {
      immediate = null;
      processNext().catch((error) => logger.error?.('[pluggy-manual-sync] Falha no processador:', error?.message || error))
        .finally(() => { if (started && nextJob.get(nowIso())) kick(); });
    }, 0);
    immediate.unref?.();
  }

  function start() {
    if (started) return;
    // start() is called by the single PM2 server after a restart. Do not reset
    // an in-flight job when the scheduler is restarted in the same process.
    if (!processing) {
      const stamp = nowIso();
      // Also release the abandoned L5 run for this recovered manual job.
      // Otherwise beginRun() would delay the job for its 25-minute stale lock.
      const hasRuns = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_sync_runs'").get();
      if (hasRuns) {
        db.prepare(`UPDATE pluggy_sync_runs SET status='ABANDONED', finished_at=?
          WHERE status='RUNNING' AND trigger_kind IN ('manual','initial')
            AND EXISTS (SELECT 1 FROM pluggy_manual_sync_jobs j
              WHERE j.user_id=pluggy_sync_runs.user_id AND j.item_id=pluggy_sync_runs.item_id
                AND j.status='running')`).run(stamp);
      }
      restoreJobs.run(stamp);
    }
    started = true;
    timer = setInterval(kick, Math.max(1000, Number(intervalMs) || 5000));
    timer.unref?.();
    kick();
  }

  function stop() {
    started = false;
    if (timer) clearInterval(timer);
    if (immediate) clearTimeout(immediate);
    timer = null;
    immediate = null;
  }

  return { enqueue, latest, processNext, kick, start, stop, isRunning: () => processing,
    isActive: (job) => !!job && ACTIVE_STATUSES.has(job.status) };
}

module.exports = { createPluggyManualSyncQueue };
