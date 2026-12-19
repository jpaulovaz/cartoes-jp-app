'use strict';

// The first request obtains month identities only. Card aggregates are read
// exclusively for periods that will actually be rendered (5 per section).
function createGeralRadarRepository(db) {
  const effectiveYear = 'COALESCE(t.due_year, i.year)';
  const effectiveMonth = 'COALESCE(t.due_month, i.month)';

  function validatedPeriods(periods) {
    if (!Array.isArray(periods)) return [];
    return periods.filter(row => Number.isInteger(row.year) && row.year >= 1900 && row.year <= 9999
      && Number.isInteger(row.month) && row.month >= 1 && row.month <= 12);
  }

  function periodWhere(periods, yearExpr, monthExpr) {
    const selected = validatedPeriods(periods);
    return {
      clause: selected.map(() => `(${yearExpr} = ? AND ${monthExpr} = ?)`).join(' OR '),
      params: selected.flatMap(row => [row.year, row.month])
    };
  }

  return {
    listPeriods(userId) {
      return db.prepare(`
        SELECT DISTINCT ${effectiveYear} AS year, ${effectiveMonth} AS month
        FROM transactions t
        JOIN cards c ON c.id = t.card_id AND c.user_id = t.user_id
        LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
        WHERE t.user_id = ?
          AND ${effectiveYear} BETWEEN 1900 AND 9999
          AND ${effectiveMonth} BETWEEN 1 AND 12
        ORDER BY year ASC, month ASC
      `).all(userId).map(row => ({ year: Number(row.year), month: Number(row.month) }));
    },

    listCardTotals(userId, periods) {
      const filter = periodWhere(periods, effectiveYear, effectiveMonth);
      if (!filter.clause) return [];
      return db.prepare(`
        SELECT ${effectiveMonth} AS month, ${effectiveYear} AS year,
          c.name AS card_name, c.id AS card_id, c.brand AS card_brand,
          COUNT(*) AS txn_count, COALESCE(SUM(t.amount_cents), 0) AS import_total
        FROM transactions t
        JOIN cards c ON c.id = t.card_id AND c.user_id = t.user_id
        LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
        WHERE t.user_id = ? AND (${filter.clause})
        GROUP BY ${effectiveYear}, ${effectiveMonth}, c.id, c.name, c.brand
        ORDER BY year DESC, month DESC, c.name ASC
      `).all(userId, ...filter.params);
    },

    listPayments(userId, periods) {
      const filter = periodWhere(periods, 'year', 'month');
      if (!filter.clause) return [];
      return db.prepare(`
        SELECT card_id, month, year, paid_cents
        FROM card_statements
        WHERE user_id = ? AND (${filter.clause})
      `).all(userId, ...filter.params);
    },

    // /summary includes historical allocations for deleted people too.
    // Read only the selected competencies, without showing deleted people in new-rateio picklists.
    listPersonShares(userId, periods) {
      const filter = periodWhere(periods, effectiveYear, effectiveMonth);
      if (!filter.clause) return [];
      return db.prepare(`
        SELECT ${effectiveYear} AS year, ${effectiveMonth} AS month,
          a.person_id, COALESCE(SUM(a.share_cents), 0) AS total_cents
        FROM allocations a
        JOIN transactions t ON t.id = a.transaction_id AND t.user_id = a.user_id
        JOIN people p ON p.id = a.person_id AND p.user_id = a.user_id
        LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
        WHERE a.user_id = ? AND (${filter.clause})
        GROUP BY ${effectiveYear}, ${effectiveMonth}, a.person_id
      `).all(userId, ...filter.params);
    },

    // Payments are per person/competency; do not conflate with card payments.
    listPersonPayments(userId, periods) {
      const filter = periodWhere(periods, 'pp.year', 'pp.month');
      if (!filter.clause) return [];
      return db.prepare(`
        SELECT pp.person_id, pp.year, pp.month, pp.paid_cents
        FROM person_payments pp
        JOIN people p ON p.id = pp.person_id AND p.user_id = pp.user_id
        WHERE pp.user_id = ? AND (${filter.clause})
      `).all(userId, ...filter.params);
    }
  };
}

module.exports = { createGeralRadarRepository };
