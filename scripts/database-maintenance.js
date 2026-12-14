require('dotenv').config();

const { configureRuntimeConfig } = require('../src/bootstrap/runtimeConfig');
const { bootstrapDatabase } = require('../src/bootstrap/databaseBootstrap');

function formatBytes(bytes) {
  const value = Number(bytes || 0);
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function main() {
  configureRuntimeConfig();
  bootstrapDatabase();

  const db = require('../src/db');
  const { createDatabaseMaintenanceService } = require('../src/services/databaseMaintenance.service');
  const service = createDatabaseMaintenanceService({ db });
  const vacuum = process.argv.includes('--vacuum');
  const result = service.run({ vacuum });
  const state = result.state || service.getState();

  console.log(`[db-maintenance] optimize=ok vacuum=${vacuum ? 'yes' : 'no'}`);
  console.log(`[db-maintenance] database=${formatBytes(state.fileSizeBytes)} reusable=${formatBytes(state.reusableBytes)} free_pages=${state.freePages}`);
}

try {
  main();
} catch (error) {
  console.error('[db-maintenance] Falha:', error?.stack || error?.message || error);
  process.exitCode = 1;
}
