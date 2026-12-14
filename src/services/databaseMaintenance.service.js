const { createAutomationOperationsRepository } = require('../repositories/automationOperations.repository');

function normalizePositiveInteger(value, fallback, { min = 1, max = 87600 } = {}) {
  const parsed = Number.parseInt(String(value ?? '').trim(), 10);
  const resolved = Number.isFinite(parsed) ? parsed : fallback;
  return Math.max(min, Math.min(max, Number(resolved || fallback)));
}

function createDatabaseMaintenanceService(deps = {}) {
  const database = deps.db || require('../db');
  const automationRepository = deps.automationRepository || createAutomationOperationsRepository({ db: database });

  function getRetentionConfig() {
    return {
      logRetentionHours: normalizePositiveInteger(
        automationRepository.getAppSetting('AUTOMATION_LOG_RETENTION_HOURS', '24'),
        24
      ),
      errorRetentionHours: normalizePositiveInteger(
        automationRepository.getAppSetting('AUTOMATION_ERROR_RETENTION_HOURS', '168'),
        168
      )
    };
  }

  function recordRun(result = {}) {
    const removed = Number(result.requestLogs || 0) + Number(result.intentLogs || 0) + Number(result.errorEvents || 0);
    automationRepository.setAppSetting('AUTOMATION_LOG_LAST_PRUNE_AT', new Date().toISOString(), null);
    automationRepository.setAppSetting('AUTOMATION_LOG_LAST_PRUNE_REMOVED', String(removed), null);
  }

  function run({ vacuum = false, record = true } = {}) {
    const config = getRetentionConfig();
    const pruned = automationRepository.pruneAutomationLogs({
      requestHours: config.logRetentionHours,
      intentHours: config.logRetentionHours,
      errorHours: config.errorRetentionHours
    });

    let optimizeResult = [];
    try {
      optimizeResult = database.pragma('optimize');
    } catch (error) {
      optimizeResult = [{ error: error?.message || String(error) }];
    }

    if (vacuum) {
      database.exec('VACUUM');
    }

    const result = {
      ...pruned,
      ...config,
      vacuumed: !!vacuum,
      optimizeResult
    };

    if (record) recordRun(result);
    return result;
  }

  return {
    getRetentionConfig,
    run
  };
}

module.exports = {
  createDatabaseMaintenanceService
};
