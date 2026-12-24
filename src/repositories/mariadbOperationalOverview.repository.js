'use strict';

const { assertPersistenceContract } = require('../persistence/contracts');
const { positiveId } = require('./mariadbOperationalAuth.repository');
function createMariaDbOperationalOverviewRepository({ persistence } = {}) {
  const db = assertPersistenceContract(persistence);
  if (db.engine !== 'mariadb') throw new Error('MARIADB_OVERVIEW_ENGINE_REQUIRED');
  return Object.freeze({
    recentPurchases(userId, limit = 60) {
      const uid = positiveId(userId);
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new Error('MARIADB_OVERVIEW_LIMIT_INVALID');
      return db.queryAll(`SELECT t.id,t.txn_date,t.description,CAST(t.amount_cents AS CHAR) AS amount_cents,
        t.due_month,t.due_year,t.card_id,c.name AS card_name
        FROM transactions t JOIN cards c ON c.id=t.card_id AND c.user_id=t.user_id
        WHERE t.user_id=? ORDER BY t.due_year DESC,t.due_month DESC,t.id DESC LIMIT ?`, [uid,limit]);
    },
    notifications(userId) {
      return db.queryAll('SELECT id,type,title,is_read,created_at FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 30', [positiveId(userId)]);
    },
    ping() { return db.queryOne('SELECT 1 AS ok'); }
  });
}
module.exports = { createMariaDbOperationalOverviewRepository };
