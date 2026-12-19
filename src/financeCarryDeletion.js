'use strict';
const crypto = require('node:crypto');

function computeFinanceDeletionPreview(db, isMonthClosed, userId, row) {
  const carryKey = String(row?.carry_key || '').trim();
  const month = Number(row.month);
  const year = Number(row.year);
  const affected = db.prepare(`
    SELECT f.id, f.month, f.year, f.type, f.amount_mode, f.amount_cents,
           f.formula, f.is_paid, f.paid_at,
           (SELECT COUNT(*) FROM monthly_finance_items i WHERE i.finance_id = f.id AND i.user_id = f.user_id) AS items_count,
           (SELECT GROUP_CONCAT(item_fingerprint, '|') FROM (
              SELECT CAST(i.id AS TEXT) || ':' || COALESCE(i.item_date,'') || ':' ||
                COALESCE(i.item_source,'') || ':' || COALESCE(i.amount_cents,0) || ':' ||
                COALESCE(i.is_paid,0) || ':' || COALESCE(i.paid_at,'') AS item_fingerprint
              FROM monthly_finance_items i WHERE i.finance_id = f.id AND i.user_id = f.user_id ORDER BY i.id
           )) AS items_fingerprint
    FROM monthly_finances f
    WHERE f.user_id = ? AND (f.id = ? OR (
      ? <> '' AND f.carry_key = ? AND (f.year > ? OR (f.year = ? AND f.month > ?))
    ))
    ORDER BY f.year, f.month, f.id
  `).all(userId, row.id, carryKey, carryKey, year, year, month);
  const current = affected.find((item) => Number(item.id) === Number(row.id));
  if (!current) return null;
  const future = affected.filter((item) => Number(item.id) !== Number(row.id));
  const blockedMonths = [...new Set(affected.filter((item) => isMonthClosed(userId, Number(item.month), Number(item.year)))
    .map((item) => `${String(item.month).padStart(2, '0')}/${item.year}`))];
  const populated = future.filter((item) => Number(item.amount_cents || 0) !== 0 || Number(item.is_paid || 0) !== 0
    || String(item.formula || '').trim() || item.paid_at || Number(item.items_count || 0) > 0);
  const signature = crypto.createHash('sha256').update(JSON.stringify({ affected, blockedMonths })).digest('hex');
  return {
    signature,
    future_count: future.length,
    populated_count: populated.length,
    blocked_months: blockedMonths,
    period: `${String(month).padStart(2, '0')}/${year}`,
    scope: carryKey ? 'current_and_future' : 'current_only',
    future_periods: future.map((item) => `${String(item.month).padStart(2, '0')}/${item.year}`)
  };
}

module.exports = { computeFinanceDeletionPreview };
