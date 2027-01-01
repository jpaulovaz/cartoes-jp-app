'use strict';

// Opt-in instrumentation. No user IDs, SQL text, payloads, query strings, or raw paths are logged.
const { AsyncLocalStorage, AsyncResource } = require('node:async_hooks');
const { performance, monitorEventLoopDelay, PerformanceObserver } = require('node:perf_hooks');

const ROUTE_GROUPS = new Set([
  'month', 'txn', 'import', 'cards', 'cards-overview', 'detalhamento',
  'summary', 'geral', 'analytics', 'bank-account', 'pluggy', 'sharing',
  'settings', 'people', 'admin', 'login', 'lock', 'acertta', 'api',
  'notifications', 'health', 'background', 'finance'
]);
const SQL_VERBS = new Set(['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'REPLACE', 'WITH', 'PRAGMA', 'CREATE', 'ALTER', 'DROP']);
const KNOWN_JOB_KINDS = new Set(['whatsapp_summary', 'monthly_email', 'manual_backup', 'pluggy_check']);
const STAGES = new Set([
  'sharing.postResponse', 'sharing.postResponse.targeted', 'sharing.postResponse.global',
  'sharing.reconcile.targeted', 'sharing.reconcile.global',
  'attention.unassignedDiscovery', 'background.claim', 'background.handler', 'background.complete',
  'pluggy.scheduledItem', 'pluggy.snapshot', 'pluggy.cardSharing', 'pluggy.installments', 'pluggy.localReconcile', 'pluggy.duplicates',
  'pluggy.discovery', 'recurrence.sweep', 'db.maintenance', 'attention.sweep',
  'pdf.pdftotext', 'pin.scrypt'
]);
// Fixed, public diagnostic categories only; never accept raw item/user/transaction IDs.
const SHARING_ORIGINS = new Set([
  'http.fallback', 'http.targeted', 'pluggy.sync', 'pluggy.route',
  'recurrence.sweep', 'finance.import', 'sharing.allocations', 'sharing.manual'
]);
const count = (value) => Number.isFinite(Number(value)) ? Math.min(1000000000, Math.max(0, Math.trunc(Number(value)))) : 0;

const n = (value, fallback, min, max) => {
  const candidate = Number(value);
  return Number.isFinite(candidate) ? Math.min(max, Math.max(min, candidate)) : fallback;
};
const ms = (value) => Math.round(Math.max(0, Number(value) || 0) * 100) / 100;
const routeGroup = (rawPath) => {
  const match = /^\/([a-z][a-z0-9-]*)(?:\/|$)/i.exec(String(rawPath || ''));
  if (!match) return 'root';
  const group = match[1].toLowerCase();
  if (group === 'month') {
    // Safe constant route labels; year/month and transaction IDs are never logged.
    if (/^\/month\/\d{4}\/\d{1,2}\/refresh(?:[/?]|$)/.test(String(rawPath))) return 'month.refresh';
    if (/^\/month\/\d{4}\/\d{1,2}\/rows(?:[/?]|$)/.test(String(rawPath))) return 'month.rows';
  }
  return ROUTE_GROUPS.has(group) ? group : 'other';
};
const sqlVerb = (sql) => {
  // Do not retain or log SQL, even in debug mode.
  const first = /^\s*([a-z]+)/i.exec(String(sql || ''));
  const verb = (first?.[1] || '').toUpperCase();
  return SQL_VERBS.has(verb) ? verb : 'OTHER';
};

function createPerformanceMonitor(options = {}) {
  const enabled = options.enabled === undefined
    ? process.env.ACERTTAPAY_PERF_ENABLED === '1'
    : options.enabled === true;
  const sqlEnabled = enabled && (options.sqlEnabled === undefined
    ? process.env.ACERTTAPAY_PERF_SQL === '1'
    : options.sqlEnabled === true);
  const logger = options.logger || console;
  const now = options.now || (() => performance.now());
  const requestMinMs = n(options.requestMinMs ?? process.env.ACERTTAPAY_PERF_REQUEST_MIN_MS ?? 100, 100, 0, 60000);
  const workMinMs = n(options.workMinMs ?? process.env.ACERTTAPAY_PERF_WORK_MIN_MS ?? 20, 20, 0, 60000);
  const reportIntervalMs = n(options.reportIntervalMs ?? process.env.ACERTTAPAY_PERF_INTERVAL_MS ?? 30000, 30000, 1000, 600000);
  const store = new AsyncLocalStorage();
  const workStore = new AsyncLocalStorage();
  let timer = null;
  let histogram = null;
  let utilization = null;
  let lastCpu = null;
  let gcObserver = null;
  let gcCount = 0;
  let gcTotalMs = 0;
  let gcMaxMs = 0;
  let backgroundSqlCount = 0;
  let backgroundSqlMs = 0;
  let backgroundSqlBusyCount = 0;

  function emit(event, payload) {
    if (!enabled) return;
    try {
      const record = { event, at: new Date().toISOString(), ...payload };
      const log = logger.info || logger.log;
      if (typeof log === 'function') log.call(logger, `[ap-perf] ${JSON.stringify(record)}`);
    } catch (_) { /* Observability must not change application behavior. */ }
  }

  function middleware(req, res, next) {
    if (!enabled) return next();
    const ctx = {
      requestId: /^[a-f0-9]{12,64}$/i.test(String(req.requestId || '')) ? String(req.requestId) : 'none',
      method: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(String(req.method || '').toUpperCase())
        ? String(req.method).toUpperCase() : 'OTHER',
      route: routeGroup(req.path),
      started: now(), finished: null, httpMs: null,
      sqlCount: 0, sqlMs: 0, postSqlCount: 0, postSqlMs: 0,
      sqlByVerb: Object.create(null), sqliteBusyCount: 0,
      work: Object.create(null)
    };
    const onFinish = AsyncResource.bind(() => {
      ctx.finished = now();
      ctx.httpMs = ctx.finished - ctx.started;
      // Runs after every synchronous res.finish listener, including post-response sharing.
      setImmediate(() => {
        const postFinishTurnMs = now() - ctx.finished;
        const measuredWorkMs = Object.values(ctx.work).reduce((sum, value) => sum + value, 0);
        if (ctx.httpMs < requestMinMs && measuredWorkMs < workMinMs && ctx.postSqlCount === 0) return;
        emit('http', {
          requestId: ctx.requestId, method: ctx.method, route: ctx.route,
          status: Number(res.statusCode) || 0,
          httpMs: ms(ctx.httpMs), postFinishTurnMs: ms(postFinishTurnMs),
          measuredWorkMs: ms(measuredWorkMs),
          work: Object.fromEntries(Object.entries(ctx.work).map(([key, value]) => [key, ms(value)])),
          sqlCount: ctx.sqlCount, sqlMs: ms(ctx.sqlMs),
          sqlByVerb: ctx.sqlByVerb, sqliteBusyCount: ctx.sqliteBusyCount,
          postSqlCount: ctx.postSqlCount, postSqlMs: ms(ctx.postSqlMs)
        });
      });
    });
    res.once('finish', onFinish);
    res.once('close', AsyncResource.bind(() => {
      if (ctx.finished !== null) return; // close after finish is normal.
      ctx.finished = now();
      emit('http_abort', {
        requestId: ctx.requestId, method: ctx.method, route: ctx.route,
        elapsedMs: ms(ctx.finished - ctx.started), sqlCount: ctx.sqlCount
      });
    }));
    return store.run(ctx, next);
  }

  function newWorkSpan() {
    return { parent: workStore.getStore() || null, active: true, sqlCount: 0, sqlMs: 0, sqliteBusyCount: 0 };
  }

  function recordSpan(stage, elapsed, success, span, cpu = null) {
    if (!enabled) return;
    const name = STAGES.has(stage) ? stage : 'other';
    const ctx = store.getStore();
    // Nested spans are inclusive; count only outer spans in the HTTP total.
    if (ctx && !span?.parent) ctx.work[name] = (ctx.work[name] || 0) + elapsed;
    if (elapsed >= workMinMs) {
      emit('work', {
        requestId: ctx?.requestId || null,
        stage: name, afterHttpFinish: !!ctx?.finished,
        durationMs: ms(elapsed), success: !!success,
        sqlInstrumented: sqlEnabled,
        sqlCount: span?.sqlCount || 0, sqlMs: ms(span?.sqlMs || 0),
        sqliteBusyCount: span?.sqliteBusyCount || 0,
        ...(cpu ? { cpuUserMs: ms(cpu.user / 1000), cpuSystemMs: ms(cpu.system / 1000) } : {})
      });
    }
  }

  // EventEmitter listeners may execute in a different async resource from registration.
  function bind(callback) { return enabled ? AsyncResource.bind(callback) : callback; }

  function measureSync(stage, callback) {
    if (!enabled) return callback();
    const span = newWorkSpan();
    return workStore.run(span, () => {
      const start = now(), startCpu = process.cpuUsage();
      let success = false;
      try { const result = callback(); success = true; return result; }
      finally { recordSpan(stage, now() - start, success, span, process.cpuUsage(startCpu)); span.active = false; }
    });
  }

  async function measureAsync(stage, callback) {
    if (!enabled) return callback();
    const span = newWorkSpan();
    return workStore.run(span, async () => {
      const start = now();
      let success = false;
      try { const result = await callback(); success = true; return result; }
      finally { recordSpan(stage, now() - start, success, span); span.active = false; }
    });
  }

  function measureSharing(mode, origin, callback, scopedIds = 0) {
    if (!enabled) return callback();
    const label = mode === 'targeted' ? 'targeted' : 'global';
    const span = newWorkSpan();
    return workStore.run(span, () => {
      const start = now(), startCpu = process.cpuUsage();
      const ctx = store.getStore();
      const safeOrigin = SHARING_ORIGINS.has(origin) ? origin
        : ctx ? `http.${ctx.route}` : 'background.unknown';
      let success = false, result;
      try { result = callback(); success = true; return result; }
      finally {
        const elapsed = now() - start;
        const cpu = process.cpuUsage(startCpu);
        recordSpan(`sharing.reconcile.${label}`, elapsed, success, span, cpu);
        // Emit even for fast reconciliations, so every global scan is attributable.
        emit('sharing', {
          requestId: ctx?.requestId || null, mode: label, origin: safeOrigin,
          afterHttpFinish: !!ctx?.finished, durationMs: ms(elapsed), success,
          sqlInstrumented: sqlEnabled, sqlCount: span.sqlCount,
          sqlMs: ms(span.sqlMs), sqliteBusyCount: span.sqliteBusyCount,
          cpuUserMs: ms(cpu.user / 1000), cpuSystemMs: ms(cpu.system / 1000),
          scopedIds: count(scopedIds), sourceTransactions: count(result?.sources),
          projectionsExamined: count(result?.projectionsExamined),
          created: count(result?.created), updated: count(result?.updated),
          removed: count(result?.removed), pending: count(result?.pending),
          duplicate: count(result?.duplicate), skipped: count(result?.skipped)
        });
        span.active = false;
      }
    });
  }

  function measureSql(verb, callback) {
    if (!sqlEnabled) return callback();
    const start = now();
    let busy = false;
    try { return callback(); }
    catch (error) {
      busy = error?.code === 'SQLITE_BUSY' || error?.code === 'SQLITE_BUSY_SNAPSHOT';
      throw error; // Never change database failure handling.
    }
    finally {
      const elapsed = now() - start;
      const label = SQL_VERBS.has(verb) ? verb : (verb === 'PREPARE' || verb === 'EXEC' ? verb : 'OTHER');
      // Inclusive attribution through parent spans (Pluggy > Sharing, Recurrence > Sharing).
      let span = workStore.getStore();
      while (span) {
        if (span.active) {
          span.sqlCount += 1;
          span.sqlMs += elapsed;
          if (busy) span.sqliteBusyCount += 1;
        }
        span = span.parent;
      }
      const ctx = store.getStore();
      if (ctx) {
        ctx.sqlCount += 1;
        ctx.sqlMs += elapsed;
        ctx.sqlByVerb[label] = (ctx.sqlByVerb[label] || 0) + 1;
        if (busy) ctx.sqliteBusyCount += 1;
        if (ctx.finished !== null) { ctx.postSqlCount += 1; ctx.postSqlMs += elapsed; }
      } else {
        backgroundSqlCount++; backgroundSqlMs += elapsed;
        if (busy) backgroundSqlBusyCount += 1;
      }
    }
  }

  function jobFinished({ kind, status, waitMs, handlerMs }) {
    if (!enabled) return;
    emit('job', {
      kind: KNOWN_JOB_KINDS.has(kind) ? kind : 'other',
      status: status === 'done' ? 'done' : 'error',
      waitMs: ms(waitMs), handlerMs: ms(handlerMs)
    });
  }

  function reportEventLoop() {
    if (!enabled || !histogram) return;
    const current = performance.eventLoopUtilization();
    const delta = performance.eventLoopUtilization(current, utilization);
    utilization = current;
    const p95 = histogram.count ? histogram.percentile(95) / 1e6 : 0;
    const p99 = histogram.count ? histogram.percentile(99) / 1e6 : 0;
    const max = histogram.count ? histogram.max / 1e6 : 0;
    const currentCpu = process.cpuUsage();
    const cpuUserMs = lastCpu ? ms((currentCpu.user - lastCpu.user) / 1000) : 0;
    const cpuSystemMs = lastCpu ? ms((currentCpu.system - lastCpu.system) / 1000) : 0;
    lastCpu = currentCpu;
    emit('eventloop', {
      p95Ms: ms(p95), p99Ms: ms(p99), maxMs: ms(max),
      utilizationPct: ms(delta.utilization * 100),
      cpuUserMs, cpuSystemMs,
      gcCount, gcTotalMs: ms(gcTotalMs), gcMaxMs: ms(gcMaxMs),
      rssMiB: ms(process.memoryUsage().rss / 1048576),
      backgroundSqlCount, backgroundSqlMs: ms(backgroundSqlMs), backgroundSqlBusyCount
    });
    histogram.reset();
    gcCount = 0; gcTotalMs = 0; gcMaxMs = 0;
    backgroundSqlCount = 0;
    backgroundSqlMs = 0;
    backgroundSqlBusyCount = 0;
  }

  function start() {
    if (!enabled || timer || options.monitorEventLoop === false) return;
    histogram = monitorEventLoopDelay({ resolution: 20 });
    histogram.enable();
    utilization = performance.eventLoopUtilization();
    lastCpu = process.cpuUsage();
    try {
      gcObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          gcCount += 1;
          gcTotalMs += Number(entry.duration) || 0;
          gcMaxMs = Math.max(gcMaxMs, Number(entry.duration) || 0);
        }
      });
      gcObserver.observe({ entryTypes: ['gc'] });
    } catch (_) { gcObserver = null; /* Never interrupt startup for diagnostics. */ }
    timer = setInterval(reportEventLoop, reportIntervalMs);
    timer.unref?.();
  }

  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
    histogram?.disable();
    histogram = null;
    gcObserver?.disconnect();
    gcObserver = null;
    lastCpu = null;
  }

  start();
  return { enabled, sqlEnabled, middleware, bind, routeGroup, sqlVerb, measureSync, measureAsync,
    measureSharing, measureSql, jobFinished, reportEventLoop, stop, start };
}

const singleton = createPerformanceMonitor();
module.exports = singleton;
module.exports.createPerformanceMonitor = createPerformanceMonitor;
module.exports.routeGroup = routeGroup;
module.exports.sqlVerb = sqlVerb;
