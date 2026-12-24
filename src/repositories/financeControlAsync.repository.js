'use strict';

// E08-G - trilha opt-in MariaDB de Controle Financeiro. Nunca seleciona engine,
// abre pool ou altera os repositories SQLite usados em producao.
const { assertPersistenceContract } = require('../persistence/contracts');
const { requireAsyncTransactionSupport } = require('../persistence/transactionPolicy');

function monthNext(month) {
  const [year, m] = month.split('-').map(Number);
  const next = new Date(Date.UTC(year, m, 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2,'0')}-01`;
}
const now = () => new Date().toISOString();

function createFinanceControlAsyncRepository({ persistence } = {}) {
  const db = assertPersistenceContract(persistence);
  // Sem fallback para transacao sqlite async - apenas o caminho opt-in MariaDB.
  if (db.engine !== 'mariadb') throw new Error('FINANCE_ASYNC_MARIADB_ONLY');

  function scoped(conn) {
    const read = (sql, params = []) => conn.queryOne(sql, params);
    const all = (sql, params = []) => conn.queryAll(sql, params);
    const run = (sql, params = []) => conn.execute(sql, params);
    const changes = async (sql, params) => (await run(sql, params)).changes;
    const insert = async (sql, params) => {
      const result = await run(sql, params);
      if (Number(result.changes) !== 1 || result.lastInsertRowid == null) throw Error('FINANCE_INSERT_UNCONFIRMED');
      return result.lastInsertRowid;
    };
    return Object.freeze({
      closedMonths: async (userId) => (await all('SELECT year,month FROM closed_months WHERE user_id=?',[userId]))
        .map(row => `${row.year}-${String(row.month).padStart(2,'0')}`),
      categories: userId => all('SELECT id,name,active FROM purchase_categories WHERE user_id=? ORDER BY active DESC,sort_order,name',[userId]),
      category: (userId,id) => read('SELECT id,active FROM purchase_categories WHERE user_id=? AND id=?',[userId,id]),
      banks: userId => all(`SELECT item_id,account_id,
        COALESCE(NULLIF(marketing_name,''),NULLIF(name,''),institution_name,'Conta bancária') AS name,
        institution_name,number_last4 FROM pluggy_bank_accounts
        WHERE user_id=? AND enabled=1 AND remote_present=1 ORDER BY institution_name,name,account_id`,[userId]),
      bank: (userId,itemId,accountId) => read(`SELECT 1 AS found FROM pluggy_bank_accounts
        WHERE user_id=? AND item_id=? AND account_id=? AND enabled=1 AND remote_present=1`,[userId,itemId,accountId]),
      listOneoffs: (userId,month) => all(`SELECT * FROM fin_v2_oneoffs WHERE user_id=?
        AND event_date>=? AND event_date<? ORDER BY event_date,id`,[userId,`${month}-01`,monthNext(month)]),
      unpaidVariables: (userId,start,end) => all(`SELECT SUBSTR(event_date,1,7) AS month_key,CAST(SUM(amount_cents) AS CHAR) AS amount_cents
        FROM fin_v2_oneoffs WHERE user_id=? AND kind='variable' AND paid_at IS NULL
          AND event_date>=? AND event_date<? GROUP BY SUBSTR(event_date,1,7)`,[userId,`${start}-01`,`${end}-01`]),
      cashMovements: (userId,start,end) => all(`
        SELECT SUBSTR(event_date,1,7) AS month_key,'income' AS kind,CAST(SUM(amount_cents) AS CHAR) AS amount_cents
          FROM fin_v2_oneoffs WHERE user_id=? AND kind='receipt' AND event_date>=? AND event_date<? GROUP BY SUBSTR(event_date,1,7)
        UNION ALL
        SELECT SUBSTR(paid_at,1,7) AS month_key,'paid_variable' AS kind,CAST(SUM(amount_cents) AS CHAR) AS amount_cents
          FROM fin_v2_oneoffs WHERE user_id=? AND kind='variable' AND paid_at IS NOT NULL AND paid_at>=? AND paid_at<? GROUP BY SUBSTR(paid_at,1,7)
        UNION ALL
        SELECT SUBSTR(paid_at,1,7) AS month_key,'paid_fixed' AS kind,CAST(SUM(amount_cents) AS CHAR) AS amount_cents
          FROM fin_v2_fixed_payments WHERE user_id=? AND paid_at>=? AND paid_at<? GROUP BY SUBSTR(paid_at,1,7)`,
        [userId,`${start}-01`,`${end}-01`,userId,`${start}-01`,`${end}-01`,userId,`${start}-01`,`${end}-01`]),
      oneoff: (userId,id) => read('SELECT * FROM fin_v2_oneoffs WHERE user_id=? AND id=?',[userId,id]),
      createOneoff: (userId,data) => { const t=now(); return insert(`INSERT INTO fin_v2_oneoffs
        (user_id,kind,description,amount_cents,event_date,category_id,bank_item_id,bank_account_id,note,paid_at,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,[userId,data.kind,data.description,data.amount_cents,data.event_date,data.category_id,
          data.bank_item_id,data.bank_account_id,data.note,null,t,t]); },
      updateOneoff: (userId,id,data) => changes(`UPDATE fin_v2_oneoffs SET description=?,amount_cents=?,event_date=?,
        category_id=?,bank_item_id=?,bank_account_id=?,note=?,updated_at=? WHERE user_id=? AND id=?`,
        [data.description,data.amount_cents,data.event_date,data.category_id,data.bank_item_id,data.bank_account_id,data.note,now(),userId,id]),
      deleteOneoff: (userId,id) => changes('DELETE FROM fin_v2_oneoffs WHERE user_id=? AND id=?',[userId,id]),
      setOneoffPaid: (userId,id,paidAt) => changes(`UPDATE fin_v2_oneoffs SET paid_at=?,updated_at=?
        WHERE user_id=? AND id=? AND kind='variable'`,[paidAt,now(),userId,id]),
      plans: userId => all('SELECT * FROM fin_v2_fixed_plans WHERE user_id=? ORDER BY id',[userId]),
      plan: (userId,id) => read('SELECT * FROM fin_v2_fixed_plans WHERE user_id=? AND id=?',[userId,id]),
      versions: (userId,planId) => all(`SELECT * FROM fin_v2_fixed_versions WHERE user_id=? AND plan_id=? ORDER BY effective_month ASC`,[userId,planId]),
      overrides: (userId,planId) => all('SELECT * FROM fin_v2_fixed_overrides WHERE user_id=? AND plan_id=?',[userId,planId]),
      pauses: (userId,planId) => all(`SELECT * FROM fin_v2_fixed_pauses WHERE user_id=? AND plan_id=? ORDER BY start_month`,[userId,planId]),
      payments: (userId,planId) => all('SELECT * FROM fin_v2_fixed_payments WHERE user_id=? AND plan_id=?',[userId,planId]),
      createPlan: (userId,startMonth,durationMonths) => {const t=now();return insert(`INSERT INTO fin_v2_fixed_plans
        (user_id,start_month,duration_months,created_at,updated_at) VALUES(?,?,?,?,?)`,[userId,startMonth,durationMonths,t,t]);},
      // Não confiar somente na service: INSERTs dependentes exigem o plano
      // pertencente ao mesmo usuário diretamente na instrução SQL.
      upsertVersion: (userId,planId,month,data) => run(`INSERT INTO fin_v2_fixed_versions
        (plan_id,user_id,effective_month,description,amount_cents,day_of_month,category_id,note,created_at)
        SELECT ?,?,?,?,?,?,?,?,? FROM fin_v2_fixed_plans WHERE id=? AND user_id=?
        ON DUPLICATE KEY UPDATE description=VALUES(description),amount_cents=VALUES(amount_cents),
        day_of_month=VALUES(day_of_month),category_id=VALUES(category_id),note=VALUES(note)`,
        [planId,userId,month,data.description,data.amount_cents,data.day_of_month,data.category_id,data.note,now(),planId,userId]),
      upsertOverride: (userId,planId,month,amount) => run(`INSERT INTO fin_v2_fixed_overrides
        (plan_id,user_id,month_key,amount_cents,created_at)
        SELECT ?,?,?,?,? FROM fin_v2_fixed_plans WHERE id=? AND user_id=?
        ON DUPLICATE KEY UPDATE amount_cents=VALUES(amount_cents)`,
        [planId,userId,month,amount,now(),planId,userId]),
      setDuration: (userId,planId,durationMonths) => changes(`UPDATE fin_v2_fixed_plans SET duration_months=?,updated_at=? WHERE user_id=? AND id=?`,[durationMonths,now(),userId,planId]),
      setEnd: (userId,planId,month) => changes(`UPDATE fin_v2_fixed_plans SET ends_before=?,updated_at=? WHERE user_id=? AND id=?`,[month,now(),userId,planId]),
      pause: (userId,planId,month) => insert(`INSERT INTO fin_v2_fixed_pauses(plan_id,user_id,start_month,created_at)\n        SELECT ?,?,?,? FROM fin_v2_fixed_plans WHERE id=? AND user_id=?`,[planId,userId,month,now(),planId,userId]),
      resume: (userId,pauseId,month) => changes(`UPDATE fin_v2_fixed_pauses SET ends_before=? WHERE user_id=? AND id=?`,[month,userId,pauseId]),
      deletePause: (userId,pauseId) => changes('DELETE FROM fin_v2_fixed_pauses WHERE user_id=? AND id=?',[userId,pauseId]),
      payFixed: (userId,planId,month,paidAt,snapshot) => changes(`INSERT INTO fin_v2_fixed_payments
        (plan_id,user_id,month_key,paid_at,amount_cents,due_date,description,category_id,note,created_at)
        SELECT ?,?,?,?,?,?,?,?,?,? FROM fin_v2_fixed_plans WHERE id=? AND user_id=?`,[planId,userId,month,paidAt,snapshot.amount_cents,snapshot.due_date,
          snapshot.description,snapshot.category_id,snapshot.note,now(),planId,userId]),
      unpayFixed: (userId,planId,month) => changes('DELETE FROM fin_v2_fixed_payments WHERE user_id=? AND plan_id=? AND month_key=?',[userId,planId,month])
    });
  }

  const base = scoped(db);
  // Toda verificacao financeira de gravacao ocorre na mesma conexao com lock
  // de usuario. Não e um lock global dos processos legados SQLite/PM2.
  async function withMutation(userId, work) {
    requireAsyncTransactionSupport(db);
    if(typeof work !== 'function') throw new TypeError('FINANCE_CALLBACK_REQUIRED');
    return db.withTransaction(async tx => {
      const owner = await tx.queryOne('SELECT id FROM users WHERE id=? FOR UPDATE',[userId]);
      if (!owner) throw new Error('FINANCE_OWNER_NOT_FOUND');
      return work(scoped(tx));
    });
  }
  async function withSnapshot(work) {
    requireAsyncTransactionSupport(db);
    return db.withTransaction(tx => work(scoped(tx)));
  }
  return Object.freeze({...base,withMutation,withSnapshot});
}

module.exports={createFinanceControlAsyncRepository};
