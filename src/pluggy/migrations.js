'use strict';

/**
 * Trilha oficial consolidada do schema Pluggy.
 *
 * Todas as etapas são aditivas/idempotentes e devem permanecer nesta ordem.
 * Esta função é chamada por scripts/migrate.js tanto em instalação nova quanto
 * em upgrade de uma base anterior do AcerttaPay.
 */
function migratePluggyAll(db, { logger = null } = {}) {
  const steps = [
    ['L1', require('./schema').migratePluggyL1],
    ['L2', require('./schema-l2').migratePluggyL2],
    ['L3', require('./schema-l3').migratePluggyL3],
    ['L4', require('./schema-l4').migratePluggyL4],
    ['L4A', require('./schema-l4a').migratePluggyL4A],
    ['L5', require('./schema-l5').migratePluggyL5],
    ['L5.1', require('./schema-l5-1').migratePluggyL51],
    ['L5.2', require('./schema-l5-2').migratePluggyL52],
    ['L6.1', require('./schema-l6-1').migratePluggyL61],
    ['FIN-07B1', require('./schema-fin07b1').migratePluggyFin07B1],
    ['FIN-07C1', require('./schema-fin07c1').migratePluggyFin07C1],
    ['UI-07E', require('./schema-ui07e').migratePluggyUi07E],
    ['5.6', require('./schema-v56').migratePluggyV56],
    ['5.7', require('./schema-v57').migratePluggyV57],
    ['6.1', require('./schema-v61').migratePluggyV61],
    ['7.1', require('./schema-v71').migratePluggyV71],
    ['7.3.4', require('./schema-v734').migratePluggyV734],
    ['7.4.0', require('./schema-v74').migratePluggyV74],
    ['7.8.0', require('./schema-v780').migratePluggyV780],
    ['7.11.0', require('./schema-v711').migratePluggyV711],
    ['7.13.0', require('./schema-v713').migratePluggyV713],
    ['7.13.1', require('./schema-v7131').migratePluggyV7131],
    ['8.12.0', require('./schema-v812').migratePluggyV812],
    ['8.14.0', require('./schema-v814').migratePluggyV814],
    ['8.14.1', require('./schema-v8141').migratePluggyV8141],
    ['8.14.5', require('./schema-v8145').migratePluggyV8145],
    ['8.17.0', require('./schema-v817').migratePluggyV817],
    ['8.18.0', require('./schema-v818').migratePluggyV818]
  ];

  for (const [name, migrate] of steps) {
    migrate(db);
    if (typeof logger === 'function') logger(name);
  }

  return { steps: steps.map(([name]) => name) };
}

module.exports = { migratePluggyAll };
