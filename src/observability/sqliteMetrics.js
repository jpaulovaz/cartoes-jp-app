'use strict';

// Records aggregate durations only. Never logs the SQL string, parameters or results.
// Enabled only with ACERTTAPAY_PERF_ENABLED=1 and ACERTTAPAY_PERF_SQL=1.
function instrumentSqlite(db, monitor, logger = console) {
  if (!monitor?.sqlEnabled) return db;
  const originalPrepare = db.prepare;
  const originalExec = db.exec;
  const originalPragma = db.pragma;
  if (typeof originalPrepare !== 'function') return db;
  let warned = false;

  const observedPrepare = function observedPrepare(sql, ...args) {
    const statement = monitor.measureSql('PREPARE', () => originalPrepare.call(this, sql, ...args));
    const verb = monitor.sqlVerb(sql);
    // Keep the original native statement and its fluent methods; no Proxy/SQL rewrite.
    for (const name of ['get', 'all', 'run', 'iterate']) {
      const original = statement[name];
      if (typeof original !== 'function') continue;
      try {
        Object.defineProperty(statement, name, {
          configurable: true, writable: true,
          value: function observedStatementMethod(...params) {
            if (name !== 'iterate') return monitor.measureSql(verb, () => original.apply(this, params));
            const iterator = original.apply(this, params);
            if (!iterator || typeof iterator.next !== 'function') return iterator;
            return {
              next(...values) { return monitor.measureSql(verb, () => iterator.next(...values)); },
              return(...values) {
                return typeof iterator.return === 'function' ? iterator.return(...values) : { done: true };
              },
              throw(...values) {
                if (typeof iterator.throw === 'function') return iterator.throw(...values);
                throw values[0];
              },
              [Symbol.iterator]() { return this; }
            };
          }
        });
      } catch (_) {
        if (!warned) {
          warned = true;
          logger.warn?.('[ap-perf] SQL timing unavailable for some native statement methods');
        }
      }
    }
    return statement;
  };
  // A native addon may expose non-writable methods. Never prevent boot due to metrics.
  try { db.prepare = observedPrepare; }
  catch (_) { logger.warn?.('[ap-perf] SQL timing unavailable for this database instance'); return db; }
  if (typeof originalExec === 'function') {
    try {
      db.exec = function observedExec(...args) {
        return monitor.measureSql('EXEC', () => originalExec.apply(this, args));
      };
    } catch (_) { /* statement metrics remain available */ }
  }
  if (typeof originalPragma === 'function') {
    try {
      db.pragma = function observedPragma(...args) {
        return monitor.measureSql('PRAGMA', () => originalPragma.apply(this, args));
      };
    } catch (_) { /* statement metrics remain available */ }
  }
  return db;
}

module.exports = { instrumentSqlite };
