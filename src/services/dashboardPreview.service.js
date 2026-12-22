'use strict';

// Select only the dashboard preview; do not change the due-date order
// consumed by statement, alert and card-health calculations.
function selectDashboardCardPreview(cards, limit = 5) {
  const safeCards = Array.isArray(cards) ? cards : [];
  const safeLimit = Number.isInteger(limit) && limit >= 0 ? limit : 5;
  const dueKey = (card) => {
    const date = String(card?.due_date || '');
    return /^\d{4}-\d{2}-\d{2}/.test(date) ? date.slice(0, 10) : '9999-12-31';
  };
  return [...safeCards].sort((a, b) => {
    const aOpen = Number(a?.remaining_cents || 0) > 0;
    const bOpen = Number(b?.remaining_cents || 0) > 0;
    if (aOpen !== bOpen) return aOpen ? -1 : 1;
    const dueDiff = dueKey(a).localeCompare(dueKey(b));
    if (dueDiff) return dueDiff;
    const nameDiff = String(a?.card_name || '').localeCompare(String(b?.card_name || ''), 'pt-BR', { sensitivity: 'base' });
    if (nameDiff) return nameDiff;
    return Number(a?.card_id || 0) - Number(b?.card_id || 0);
  }).slice(0, safeLimit);
}

module.exports = { selectDashboardCardPreview };
