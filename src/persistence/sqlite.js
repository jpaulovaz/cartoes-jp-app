'use strict';

const { assertPersistenceContract, validateSql, bindArguments } = require('./contracts');
const { SQLITE_ENGINE } = require('./engine');

/**
 * Adaptador de consulta E02-A: NAO cria conexao nem modifica schema.
 * Recebe uma conexao melhor-sqlite3 ja existente (ou um double compatível).
 * Metodos async fornecem uma interface uniforme para novos consumidores,
 * mas cada prepare/get/all/run continua SINCRONO e bloqueia o event loop.
 * Nao utilizar este adaptador para transacoes async/await.
 */
function createSqlitePersistence({ connection } = {}) {
  if (!connection || typeof connection.prepare !== 'function') {
    throw new TypeError('O adaptador SQLite requer uma conexao com prepare().');
  }

  const persistence = {
    engine: SQLITE_ENGINE,
    capabilities: Object.freeze({
      asyncInterface: true,
      nonBlockingIO: false,
      asyncTransactions: false
    }),

    async queryOne(sql, parameters) {
      const statement = connection.prepare(validateSql(sql));
      const row = statement.get(...bindArguments(parameters));
      return row === undefined ? null : row;
    },

    async queryAll(sql, parameters) {
      const statement = connection.prepare(validateSql(sql));
      return statement.all(...bindArguments(parameters));
    },

    async execute(sql, parameters) {
      const statement = connection.prepare(validateSql(sql));
      const result = statement.run(...bindArguments(parameters));
      return {
        changes: result.changes,
        lastInsertRowid: result.lastInsertRowid === undefined ? null : result.lastInsertRowid
      };
    }
  };

  return Object.freeze(assertPersistenceContract(persistence));
}

module.exports = { createSqlitePersistence };
