const fs = require('fs');

const LAST_OPTIMIZE_KEY = 'DATABASE_LAST_OPTIMIZE_AT';
const LAST_VACUUM_KEY = 'DATABASE_LAST_VACUUM_AT';

function createDatabaseMaintenanceService(deps = {}) {
  const database = deps.db || require('../db');

  function settingValue(key) {
    try {
      return database.prepare('SELECT value FROM app_settings WHERE key = ? LIMIT 1').get(key)?.value || '';
    } catch (_) {
      return '';
    }
  }

  function setInternalSetting(key, value) {
    try {
      database.prepare(`
        INSERT INTO app_settings (key, value, updated_at, updated_by_user_id)
        VALUES (?, ?, ?, NULL)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
      `).run(key, String(value || ''), new Date().toISOString());
    } catch (_) {
      // Banco em bootstrap/migração pode ainda não ter app_settings disponível.
    }
  }

  function pragmaSimple(name, fallback = 0) {
    try {
      return Number(database.pragma(name, { simple: true }) || 0);
    } catch (_) {
      return fallback;
    }
  }

  function getState() {
    const pageSize = pragmaSimple('page_size');
    const pageCount = pragmaSimple('page_count');
    const freePages = pragmaSimple('freelist_count');
    const dbPath = String(database.name || '').trim();
    let fileSizeBytes = pageSize * pageCount;
    if (dbPath) {
      try {
        fileSizeBytes = Number(fs.statSync(dbPath).size || fileSizeBytes);
      } catch (_) {
        // Mantém cálculo por páginas quando o caminho não estiver acessível.
      }
    }
    return {
      fileSizeBytes,
      pageSize,
      pageCount,
      freePages,
      reusableBytes: freePages * pageSize,
      lastOptimizeAt: settingValue(LAST_OPTIMIZE_KEY) || null,
      lastVacuumAt: settingValue(LAST_VACUUM_KEY) || null
    };
  }

  function run({ vacuum = false, record = true } = {}) {
    let optimizeResult = [];
    try {
      optimizeResult = database.pragma('optimize');
    } catch (error) {
      optimizeResult = [{ error: error?.message || String(error) }];
    }

    const optimizedAt = new Date().toISOString();
    if (record) setInternalSetting(LAST_OPTIMIZE_KEY, optimizedAt);

    let vacuumedAt = null;
    if (vacuum) {
      database.exec('VACUUM');
      vacuumedAt = new Date().toISOString();
      if (record) setInternalSetting(LAST_VACUUM_KEY, vacuumedAt);
    }

    return {
      vacuumed: !!vacuum,
      optimizedAt,
      vacuumedAt,
      optimizeResult,
      state: getState()
    };
  }

  return {
    getState,
    run
  };
}

module.exports = {
  createDatabaseMaintenanceService,
  LAST_OPTIMIZE_KEY,
  LAST_VACUUM_KEY
};
