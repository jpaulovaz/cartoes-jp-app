'use strict';
function createFinanceControlRepository(db) {
  if (!db) throw new Error('DB_REQUIRED');
  const now = () => new Date().toISOString();
  const prepare = sql => db.prepare(sql);
  const exec = (sql,...args) => prepare(sql).run(...args);
  return {
    transaction: fn => db.transaction(fn)(),
    closedMonths(userId) {return prepare('SELECT year,month FROM closed_months WHERE user_id=?').all(userId).map(r=>`${r.year}-${String(r.month).padStart(2,'0')}`);},
    categories(userId) {return prepare('SELECT id,name,active FROM purchase_categories WHERE user_id=? ORDER BY active DESC,sort_order,name').all(userId);},
    category(userId,id) {return prepare('SELECT id,active FROM purchase_categories WHERE user_id=? AND id=?').get(userId,id);},
    banks(userId) {return prepare(`SELECT item_id,account_id,
      COALESCE(NULLIF(marketing_name,''),NULLIF(name,''),institution_name,'Conta bancária') AS name,
      institution_name,number_last4 FROM pluggy_bank_accounts
      WHERE user_id=? AND enabled=1 AND remote_present=1 ORDER BY institution_name,name,account_id`).all(userId);},
    bank(userId,itemId,accountId) {return prepare(`SELECT 1 AS found FROM pluggy_bank_accounts WHERE user_id=? AND item_id=? AND account_id=? AND enabled=1 AND remote_present=1`).get(userId,itemId,accountId);},
    listOneoffs(userId,month) {return prepare(`SELECT * FROM fin_v2_oneoffs WHERE user_id=? AND event_date>=? AND event_date<? ORDER BY event_date,id`).all(userId,`${month}-01`,monthNext(month));},
    unpaidVariables(userId,start,end){
      return prepare(`SELECT substr(event_date,1,7) AS month_key,SUM(amount_cents) AS amount_cents
        FROM fin_v2_oneoffs WHERE user_id=? AND kind='variable' AND paid_at IS NULL
          AND event_date>=? AND event_date<? GROUP BY substr(event_date,1,7)`)
        .all(userId,`${start}-01`,`${end}-01`);
    },
    cashMovements(userId,start,end){
      // Date of actual receipt or payment, never the planned due month.
      return prepare(`
        SELECT substr(event_date,1,7) AS month_key,'income' AS kind,SUM(amount_cents) AS amount_cents
          FROM fin_v2_oneoffs WHERE user_id=? AND kind='receipt' AND event_date>=? AND event_date<? GROUP BY substr(event_date,1,7)
        UNION ALL
        SELECT substr(paid_at,1,7) AS month_key,'paid_variable' AS kind,SUM(amount_cents) AS amount_cents
          FROM fin_v2_oneoffs WHERE user_id=? AND kind='variable' AND paid_at IS NOT NULL AND paid_at>=? AND paid_at<? GROUP BY substr(paid_at,1,7)
        UNION ALL
        SELECT substr(paid_at,1,7) AS month_key,'paid_fixed' AS kind,SUM(amount_cents) AS amount_cents
          FROM fin_v2_fixed_payments WHERE user_id=? AND paid_at>=? AND paid_at<? GROUP BY substr(paid_at,1,7)
      `).all(userId,`${start}-01`,`${end}-01`,userId,`${start}-01`,`${end}-01`,userId,`${start}-01`,`${end}-01`);
    },
    oneoff(userId,id) {return prepare('SELECT * FROM fin_v2_oneoffs WHERE user_id=? AND id=?').get(userId,id);},
    createOneoff(userId,data) {const t=now();return exec(`INSERT INTO fin_v2_oneoffs(user_id,kind,description,amount_cents,event_date,category_id,bank_item_id,bank_account_id,note,paid_at,remind_on_date,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,userId,data.kind,data.description,data.amount_cents,data.event_date,data.category_id,data.bank_item_id,data.bank_account_id,data.note,null,data.remind_on_date,t,t).lastInsertRowid;},
    updateOneoff(userId,id,data) {return exec(`UPDATE fin_v2_oneoffs SET description=?,amount_cents=?,event_date=?,category_id=?,bank_item_id=?,bank_account_id=?,note=?,remind_on_date=?,updated_at=? WHERE user_id=? AND id=?`,data.description,data.amount_cents,data.event_date,data.category_id,data.bank_item_id,data.bank_account_id,data.note,data.remind_on_date,now(),userId,id).changes;},
    deleteOneoff(userId,id) {return exec('DELETE FROM fin_v2_oneoffs WHERE user_id=? AND id=?',userId,id).changes;},
    setOneoffPaid(userId,id,paidAt) {return exec('UPDATE fin_v2_oneoffs SET paid_at=?,updated_at=? WHERE user_id=? AND id=? AND kind=?',paidAt,now(),userId,id,'variable').changes;},
    plans(userId) {return prepare('SELECT * FROM fin_v2_fixed_plans WHERE user_id=? ORDER BY id').all(userId);},
    plan(userId,id) {return prepare('SELECT * FROM fin_v2_fixed_plans WHERE user_id=? AND id=?').get(userId,id);},
    versions(userId,planId) {return prepare('SELECT * FROM fin_v2_fixed_versions WHERE user_id=? AND plan_id=? ORDER BY effective_month ASC').all(userId,planId);},
    overrides(userId,planId) {return prepare('SELECT * FROM fin_v2_fixed_overrides WHERE user_id=? AND plan_id=?').all(userId,planId);},
    pauses(userId,planId) {return prepare('SELECT * FROM fin_v2_fixed_pauses WHERE user_id=? AND plan_id=? ORDER BY start_month').all(userId,planId);},
    payments(userId,planId) {return prepare('SELECT * FROM fin_v2_fixed_payments WHERE user_id=? AND plan_id=?').all(userId,planId);},
    createPlan(userId,startMonth,durationMonths) {const t=now();return exec('INSERT INTO fin_v2_fixed_plans(user_id,start_month,duration_months,created_at,updated_at) VALUES(?,?,?,?,?)',userId,startMonth,durationMonths,t,t).lastInsertRowid;},
    upsertVersion(userId,planId,month,data) {return exec(`INSERT INTO fin_v2_fixed_versions(plan_id,user_id,effective_month,description,amount_cents,day_of_month,category_id,note,created_at) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(plan_id,effective_month) DO UPDATE SET description=excluded.description,amount_cents=excluded.amount_cents,day_of_month=excluded.day_of_month,category_id=excluded.category_id,note=excluded.note`,planId,userId,month,data.description,data.amount_cents,data.day_of_month,data.category_id,data.note,now());},
    upsertOverride(userId,planId,month,amount) {return exec(`INSERT INTO fin_v2_fixed_overrides(plan_id,user_id,month_key,amount_cents,created_at) VALUES(?,?,?,?,?) ON CONFLICT(plan_id,month_key) DO UPDATE SET amount_cents=excluded.amount_cents`,planId,userId,month,amount,now());},
    setDuration(userId,planId,durationMonths) {return exec('UPDATE fin_v2_fixed_plans SET duration_months=?,updated_at=? WHERE user_id=? AND id=?',durationMonths,now(),userId,planId).changes;},
    setEnd(userId,planId,month) {return exec('UPDATE fin_v2_fixed_plans SET ends_before=?,updated_at=? WHERE user_id=? AND id=?',month,now(),userId,planId).changes;},
    pause(userId,planId,month) {return exec('INSERT INTO fin_v2_fixed_pauses(plan_id,user_id,start_month,created_at) VALUES(?,?,?,?)',planId,userId,month,now()).lastInsertRowid;},
    resume(userId,pauseId,month) {return exec('UPDATE fin_v2_fixed_pauses SET ends_before=? WHERE user_id=? AND id=?',month,userId,pauseId).changes;},
    deletePause(userId,pauseId) {return exec('DELETE FROM fin_v2_fixed_pauses WHERE user_id=? AND id=?',userId,pauseId).changes;},
    payFixed(userId,planId,month,paidAt,snapshot) {return exec(`INSERT INTO fin_v2_fixed_payments(plan_id,user_id,month_key,paid_at,amount_cents,due_date,description,category_id,note,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)`,planId,userId,month,paidAt,snapshot.amount_cents,snapshot.due_date,snapshot.description,snapshot.category_id,snapshot.note,now()).changes;},
    unpayFixed(userId,planId,month) {return exec('DELETE FROM fin_v2_fixed_payments WHERE user_id=? AND plan_id=? AND month_key=?',userId,planId,month).changes;}
  };
}
function monthNext(m){const [y,mon]=m.split('-').map(Number);return `${y+Math.floor(mon/12)}-${String(mon%12+1).padStart(2,'0')}-01`;}
module.exports={createFinanceControlRepository};
