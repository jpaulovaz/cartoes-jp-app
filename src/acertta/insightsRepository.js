'use strict';

// Consultas parametrizadas somente leitura, sempre escopadas ao proprietario autenticado.
function createInsightsRepository(db) {
  if (!db || typeof db.prepare !== 'function') throw new TypeError('SQLite required');
  const dailyRows=db.prepare(`
    SELECT t.id,t.txn_date,t.description,t.amount_cents,c.name AS card_name,
      COALESCE(SUM(CASE WHEN p.id IS NOT NULL AND COALESCE(p.status,'active')<>'deleted'
        AND (LOWER(COALESCE(p.profile_kind,''))='self' OR (LOWER(COALESCE(p.profile_kind,''))<>'contact' AND p.is_owner=1))
        THEN a.share_cents ELSE 0 END),0) AS self_cents,
      COUNT(a.id) AS allocations_count
    FROM transactions t
    JOIN cards c ON c.id=t.card_id AND c.user_id=t.user_id
    LEFT JOIN allocations a ON a.transaction_id=t.id AND a.user_id=t.user_id
    LEFT JOIN people p ON p.id=a.person_id AND p.user_id=a.user_id
    WHERE t.user_id=? AND substr(t.txn_date,1,10)=?
    GROUP BY t.id
    ORDER BY t.id DESC
  `);
  const dailyMonth=db.prepare(`
    SELECT day AS date,COUNT(*) AS count,SUM(amount_cents) AS total_cents,SUM(self_cents) AS self_cents
    FROM (
      SELECT substr(t.txn_date,1,10) AS day,t.id,t.amount_cents,
        COALESCE(SUM(CASE WHEN p.id IS NOT NULL AND COALESCE(p.status,'active')<>'deleted'
          AND (LOWER(COALESCE(p.profile_kind,''))='self' OR (LOWER(COALESCE(p.profile_kind,''))<>'contact' AND p.is_owner=1))
          THEN a.share_cents ELSE 0 END),0) AS self_cents
      FROM transactions t
      LEFT JOIN allocations a ON a.transaction_id=t.id AND a.user_id=t.user_id
      LEFT JOIN people p ON p.id=a.person_id AND p.user_id=a.user_id
      WHERE t.user_id=? AND t.txn_date>=? AND t.txn_date<?
      GROUP BY t.id
    ) GROUP BY day ORDER BY day
  `);
  const installments=db.prepare(`
    SELECT t.id,t.parent_txn_id,t.description,t.amount_cents,c.name AS card_name,
      COALESCE(t.due_month,i.month) AS month,COALESCE(t.due_year,i.year) AS year
    FROM transactions t
    JOIN cards c ON c.id=t.card_id AND c.user_id=t.user_id
    LEFT JOIN imports i ON i.id=t.import_id AND i.user_id=t.user_id
    WHERE t.user_id=? AND (t.parent_txn_id IS NOT NULL OR EXISTS (
      SELECT 1 FROM transactions child WHERE child.user_id=t.user_id AND child.parent_txn_id=t.id
    ))
    ORDER BY COALESCE(t.due_year,i.year) DESC,COALESCE(t.due_month,i.month) DESC,t.id DESC
    LIMIT 10000
  `);
  const history=db.prepare(`
    SELECT t.description,t.amount_cents,t.txn_date,c.name AS card_name,
      COALESCE(t.due_month,i.month) AS month,COALESCE(t.due_year,i.year) AS year
    FROM transactions t
    JOIN cards c ON c.id=t.card_id AND c.user_id=t.user_id
    LEFT JOIN imports i ON i.id=t.import_id AND i.user_id=t.user_id
    WHERE t.user_id=? AND (COALESCE(t.due_year,i.year)*12+COALESCE(t.due_month,i.month)) BETWEEN ? AND ?
       AND (?='' OR LOWER(t.description) LIKE ? ESCAPE '\\')
    ORDER BY COALESCE(t.due_year,i.year) DESC,COALESCE(t.due_month,i.month) DESC,t.id DESC
    LIMIT 5000
  `);
  return {
    byDay(userId,date) {return dailyRows.all(userId,date);},
    byDaysInMonth(userId,month,year) {
      const prefix=`${year}-${String(month).padStart(2,'0')}`;
      const next=new Date(Date.UTC(year,month,1));
      return dailyMonth.all(userId,`${prefix}-01`,`${next.getUTCFullYear()}-${String(next.getUTCMonth()+1).padStart(2,'0')}-01`);
    },
    installments(userId) {return installments.all(userId);},
    history(userId,start,end,description='') {
      const str=String(description||'').trim().slice(0,70).toLocaleLowerCase('pt-BR');
      const escaped=str.replace(/[\\%_]/g,'\\$&');
      return history.all(userId,start.ano*12+start.mes,end.ano*12+end.mes,str,`%${escaped}%`);
    }
  };
}
module.exports={createInsightsRepository};
