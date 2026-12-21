'use strict';

// Somente os nove controles da lista de Compras e a ordenacao acompanham
// a navegacao de competencias. Outros parametros (ex.: focus_txn) nao sao copiados.
const MONTH_FILTER_QUERY_KEYS = Object.freeze([
  'f_date', 'f_desc', 'f_card', 'f_number', 'f_amount',
  'f_category', 'f_allocated', 'f_person', 'order', 'sort', 'dir'
]);

function buildMonthFilterQuerySuffix(query = {}) {
  const params = new URLSearchParams();
  for (const key of MONTH_FILTER_QUERY_KEYS) {
    const raw = query && query[key];
    if (raw === undefined || raw === null || Array.isArray(raw)) continue;
    const value = String(raw).trim();
    if (value) params.set(key, value);
  }
  const queryString = params.toString();
  return queryString ? `?${queryString}` : '';
}

module.exports = { MONTH_FILTER_QUERY_KEYS, buildMonthFilterQuerySuffix };
