'use strict';

const { resolveEngine, SQLITE_ENGINE } = require('./engine');
const { createSqlitePersistence } = require('./sqlite');
const { assertPersistenceContract } = require('./contracts');
const { requireAsyncTransactionSupport } = require('./transactionPolicy');
const { createMariaDbPersistence } = require('./mariadb/adapter');

/**
 * Ponto de entrada opt-in. Nao e utilizado pelos repositories legados.
 * Exige conexao injetada; importar este modulo nao abre bancos.
 */
function createPersistence({ engine, connection } = {}) {
  const selected = resolveEngine(engine);
  if (selected === SQLITE_ENGINE) {
    return createSqlitePersistence({ connection });
  }
  // Nao alcancavel enquanto resolveEngine somente permitir SQLite.
  throw new Error('Motor de banco nao implementado.');
}

module.exports = { createPersistence, createMariaDbPersistence, resolveEngine, assertPersistenceContract, requireAsyncTransactionSupport };
