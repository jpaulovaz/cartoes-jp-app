'use strict';

// Somente leitura. Reproduz a competencia efetiva do Resumo, inclusive
// os lancamentos importados cujo mes/ano ainda vem da tabela imports.
const PERIOD_SQL = 'COALESCE(t.due_month,i.month)=? AND COALESCE(t.due_year,i.year)=?';

function createMonthOverviewRepository(db) {
  if (!db || typeof db.prepare !== 'function') throw new TypeError('Database is required');
  const totalStmt = db.prepare(`
    SELECT COALESCE(SUM(t.amount_cents),0) AS total_cents
    FROM transactions t
    LEFT JOIN imports i ON i.id=t.import_id AND i.user_id=t.user_id
    WHERE t.user_id=? AND ${PERIOD_SQL}
  `);
  const allocationsStmt = db.prepare(`
    SELECT a.person_id, SUM(a.share_cents) AS total_cents,
           p.profile_kind, p.is_owner,
           COALESCE(p.status,CASE WHEN COALESCE(p.active,1)=0 THEN 'inactive' ELSE 'active' END) AS person_status
    FROM allocations a
    JOIN transactions t ON t.id=a.transaction_id AND t.user_id=a.user_id
    LEFT JOIN imports i ON i.id=t.import_id AND i.user_id=t.user_id
    JOIN people p ON p.id=a.person_id AND p.user_id=a.user_id
    WHERE a.user_id=? AND ${PERIOD_SQL}
    GROUP BY a.person_id
  `);
  const paymentsStmt = db.prepare(`
    SELECT person_id, paid_cents FROM person_payments
    WHERE user_id=? AND month=? AND year=?
  `);

  function getKpiReview(userId, month, year) {
    const uid = Number(userId), m = Number(month), y = Number(year);
    const total = Number(totalStmt.get(uid, m, y)?.total_cents || 0);
    const payments = new Map(paymentsStmt.all(uid,m,y)
      .map((row) => [Number(row.person_id), Math.max(0, Number(row.paid_cents || 0))]));
    const allocations = allocationsStmt.all(uid,m,y);
    const people = allocations.map(row => {
      const profileKind = String(row.profile_kind || '').trim().toLowerCase();
      const isDeleted = row.person_status === 'deleted';
      const isSelf = !isDeleted && (profileKind === 'self' || (profileKind !== 'contact' && Number(row.is_owner || 0) !== 0));
      return { id: Number(row.person_id), is_self: isSelf, is_owner: isSelf ? 1 : 0, profile_kind: isSelf ? 'self' : 'contact' };
    });
    const personPanel = allocations.map(row => ({
      person_id: Number(row.person_id), total_cents: Number(row.total_cents || 0),
      paid_cents: payments.get(Number(row.person_id)) || 0
    }));
    // A KPI usa somente a soma de cardsPanel, nao o detalhamento por cartao.
    return { people, personPanel, cardsPanel: [{ total_cents: total }] };
  }

  return { getKpiReview };
}

module.exports = { createMonthOverviewRepository, PERIOD_SQL };
