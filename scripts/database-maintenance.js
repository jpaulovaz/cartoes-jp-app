require('dotenv').config();

const { configureRuntimeConfig } = require('../src/bootstrap/runtimeConfig');
const { bootstrapDatabase } = require('../src/bootstrap/databaseBootstrap');

function main() {
  configureRuntimeConfig();
  bootstrapDatabase();

  const db = require('../src/db');
  const { createDatabaseMaintenanceService } = require('../src/services/databaseMaintenance.service');
  const service = createDatabaseMaintenanceService({ db });
  const vacuum = process.argv.includes('--vacuum');
  const result = service.run({ vacuum });
  const removed = Number(result.requestLogs || 0) + Number(result.intentLogs || 0) + Number(result.errorEvents || 0);

  console.log(`[db-maintenance] logs=${result.logRetentionHours}h errors=${result.errorRetentionHours}h removed=${removed} vacuum=${vacuum ? 'yes' : 'no'}`);
  console.log(`[db-maintenance] request_logs=${result.requestLogs} intent_logs=${result.intentLogs} error_events=${result.errorEvents}`);
}

try {
  main();
} catch (error) {
  console.error('[db-maintenance] Falha:', error?.stack || error?.message || error);
  process.exitCode = 1;
}
