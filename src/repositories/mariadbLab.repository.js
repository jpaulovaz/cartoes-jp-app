'use strict';

// Apenas selects de saúde e notificações em um schema TEMPORARY validado.
const { assertPersistenceContract } = require('../persistence/contracts');
const { requireAsyncTransactionSupport } = require('../persistence/transactionPolicy');

function createMariaDbLabRepository({ persistence } = {}) {
  const db = assertPersistenceContract(persistence);
  if (db.engine !== 'mariadb') throw new Error('LAB_MARIADB_ONLY');
  requireAsyncTransactionSupport(db);
  return Object.freeze({
    ping: async () => Number((await db.queryOne('SELECT 1 AS ok'))?.ok) === 1,
    notifications: userId => db.queryAll(`SELECT id,type,title,is_read,created_at FROM notifications
      WHERE user_id=? ORDER BY id DESC LIMIT 50`, [userId])
  });
}
module.exports = { createMariaDbLabRepository };
