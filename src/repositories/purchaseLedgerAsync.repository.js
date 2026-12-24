'use strict';

// E08-H: nucleo de compras manuais e rateios LOCAIS, isolado do runtime SQLite.
// Nenhuma conexao e criada aqui; o chamador injeta uma persistencia MariaDB.
const { assertPersistenceContract } = require('../persistence/contracts');
const { requireAsyncTransactionSupport } = require('../persistence/transactionPolicy');

function createPurchaseLedgerAsyncRepository({ persistence } = {}) {
  const database = assertPersistenceContract(persistence);
  if (database.engine !== 'mariadb') throw new Error('PURCHASE_ASYNC_MARIADB_ONLY');
  requireAsyncTransactionSupport(database);

  function scoped(conn) {
    const one = (sql, args = []) => conn.queryOne(sql, args);
    const many = (sql, args = []) => conn.queryAll(sql, args);
    const exec = (sql, args = []) => conn.execute(sql, args);
    const insert = async (sql, args) => {
      const result = await exec(sql, args);
      if (Number(result.changes) !== 1 || result.lastInsertRowid == null) {
        throw new Error('PURCHASE_INSERT_UNCONFIRMED');
      }
      return result.lastInsertRowid;
    };
    const modified = async (sql, args) => Number((await exec(sql, args)).changes);
    return Object.freeze({
      user: userId => one('SELECT id FROM users WHERE id=?', [userId]),
      card: (userId, cardId) => one(`SELECT c.id,c.close_day,c.due_day,COALESCE(c.active,1) AS active
        FROM cards c WHERE c.user_id=? AND c.id=? AND NOT EXISTS
        (SELECT 1 FROM purchase_share_synthetic_cards s WHERE s.card_id=c.id)`, [userId, cardId]),
      // Cartoes compartilhados exigem propagacao de compras ao destinatario.
      sharedCard: (userId, cardId) => one(`SELECT id FROM local_card_shares
        WHERE owner_user_id=? AND local_card_id=? LIMIT 1`, [userId, cardId]),
      people: userId => many(`SELECT id,active,is_owner,profile_kind,status FROM people
        WHERE user_id=? ORDER BY id`, [userId]),
      category: (userId, categoryId) => one(`SELECT id,active FROM purchase_categories
        WHERE user_id=? AND id=?`, [userId, categoryId]),
      isClosed: (userId, month, year) => one('SELECT 1 AS locked FROM closed_months WHERE user_id=? AND month=? AND year=?', [userId, month, year]),
      txn: (userId, txnId) => one(`SELECT id,user_id,card_id,import_id,recurring_rule_id,parent_txn_id,
        description,txn_date,CAST(amount_cents AS CHAR) AS amount_cents,
        due_month,due_year,purchase_category_id FROM transactions
        WHERE user_id=? AND id=?`, [userId, txnId]),
      chain: (userId, rootId) => many(`SELECT id,user_id,card_id,import_id,recurring_rule_id,parent_txn_id,
        description,txn_date,CAST(amount_cents AS CHAR) AS amount_cents,
        due_month,due_year,purchase_category_id FROM transactions
        WHERE user_id=? AND (id=? OR parent_txn_id=?)
        ORDER BY due_year,due_month,id`, [userId,rootId,rootId]),
      allocations: (userId, txnId) => many(`SELECT a.id,a.person_id,CAST(a.share_cents AS CHAR) AS share_cents,
        p.status,p.active FROM allocations a
        JOIN people p ON p.id=a.person_id AND p.user_id=a.user_id
        WHERE a.user_id=? AND a.transaction_id=? ORDER BY a.id`, [userId,txnId]),
      personLink: (userId, personId) => one(`SELECT id FROM person_app_links
        WHERE owner_user_id=? AND person_id=? LIMIT 1`, [userId,personId]),
      // Sem vinculo formal ainda pode haver coincidencia de e-mail com outra conta.
      emailLinkedPerson: (userId, personId) => one(`SELECT u.id FROM people p
        JOIN users u ON LOWER(TRIM(u.email))=LOWER(TRIM(p.email))
        WHERE p.user_id=? AND p.id=? AND p.email IS NOT NULL AND TRIM(p.email)<>''
          AND u.id<>? AND COALESCE(u.status,'active')<>'deleted' LIMIT 1`,
        [userId,personId,userId]),
      financialLink: (userId, txnId) => one(`SELECT local_txn_id FROM pluggy_financial_links
        WHERE user_id=? AND local_txn_id=? LIMIT 1`, [userId,txnId]),
      financialGuard: (userId, txnId) => one(`SELECT local_txn_id FROM pluggy_financial_write_guards
        WHERE user_id=? AND local_txn_id=? LIMIT 1`, [userId,txnId]),
      projection: (userId,txnId) => one(`SELECT id FROM purchase_share_projections
        WHERE (owner_user_id=? AND owner_txn_id=?) OR (recipient_user_id=? AND recipient_txn_id=?)
        LIMIT 1`, [userId,txnId,userId,txnId]),
      localShareEntry: txnId => one(`SELECT id FROM local_card_share_entries
        WHERE owner_txn_id=? OR recipient_txn_id=? LIMIT 1`, [txnId,txnId]),
      createRule: (userId, cardId, description, amountCents, categoryId, date, dueMonth, dueYear, ts) =>
        insert(`INSERT INTO recurring_rules
        (user_id,card_id,description,amount_cents,purchase_category_id,start_txn_date,
          start_due_month,start_due_year,active_from_month,active_from_year,status,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,'active',?,?)`,
        [userId,cardId,description,amountCents,categoryId,date,dueMonth,dueYear,dueMonth,dueYear,ts,ts]),
      createTxn: (userId, cardId, date, description, amountCents, dueMonth, dueYear, parentId, recurringId, categoryId, ts) =>
        insert(`INSERT INTO transactions
        (user_id,card_id,txn_date,description,amount_cents,due_month,due_year,parent_txn_id,
         recurring_rule_id,purchase_category_id,created_at)
         SELECT ?,c.id,?,?,?,?,?,?,?,?,? FROM cards c
         WHERE c.id=? AND c.user_id=? AND COALESCE(c.active,1)=1
         AND NOT EXISTS (SELECT 1 FROM purchase_share_synthetic_cards s WHERE s.card_id=c.id)`,
        [userId,date,description,amountCents,dueMonth,dueYear,parentId,recurringId,categoryId,ts,cardId,userId]),
      createAlloc: (userId, txnId, personId, cents, ts) =>
        insert(`INSERT INTO allocations (user_id,transaction_id,person_id,share_cents,created_at)
        SELECT ?,t.id,p.id,?,? FROM transactions t JOIN people p
          ON p.id=? AND p.user_id=t.user_id
        WHERE t.id=? AND t.user_id=? AND COALESCE(p.active,1)=1
          AND COALESCE(p.status,'active') <> 'deleted'`,
        [userId,cents,ts,personId,txnId,userId]),
      deleteAllocs: (userId, txnId) => modified('DELETE FROM allocations WHERE user_id=? AND transaction_id=?',[userId,txnId]),
      moveTxn: (userId,txnId,month,year) => modified(`UPDATE transactions
        SET due_month=?,due_year=? WHERE user_id=? AND id=? AND import_id IS NULL`,
        [month,year,userId,txnId]),
      categorizeTxn: (userId,txnId,categoryId) => modified(`UPDATE transactions
        SET purchase_category_id=? WHERE user_id=? AND id=? AND import_id IS NULL`,
        [categoryId,userId,txnId])
    });
  }

  return Object.freeze({
    async withMutation(userId, work) {
      if (typeof work !== 'function') throw new TypeError('PURCHASE_WORK_REQUIRED');
      return database.withTransaction(async tx => {
        const owner = await tx.queryOne('SELECT id FROM users WHERE id=? FOR UPDATE',[userId]);
        if (!owner) throw new Error('PURCHASE_USER_NOT_FOUND');
        return work(scoped(tx));
      });
    },
    // Uma consulta usa snapshot transacional, sem permitir leitura de outro motor.
    async withSnapshot(work) {
      if(typeof work !== 'function') throw new TypeError('PURCHASE_WORK_REQUIRED');
      return database.withTransaction(tx => work(scoped(tx)));
    }
  });
}
module.exports = { createPurchaseLedgerAsyncRepository };
