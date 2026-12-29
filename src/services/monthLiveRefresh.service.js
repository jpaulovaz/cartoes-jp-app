'use strict';
const { MONTH_LEDGER_PAGE_SIZE } = require('./monthLedgerPaging.service');
const MAX_LIVE_ROWS = 2000;
function parseLiveVisibleCount(value) {
  if (value === undefined || value === null || value === '') return MONTH_LEDGER_PAGE_SIZE;
  if (Array.isArray(value) || !/^[1-9][0-9]{0,4}$/.test(String(value))) return null;
  const count = Number(value);
  if (!Number.isSafeInteger(count) || count > MAX_LIVE_ROWS) return null;
  return Math.max(MONTH_LEDGER_PAGE_SIZE, count);
}
function liveMonthSlice(rows, count) {
  const safe = Array.isArray(rows) ? rows : [];
  if (!Number.isInteger(count) || count < MONTH_LEDGER_PAGE_SIZE || count > MAX_LIVE_ROWS) throw new RangeError('LIVE_ROWS_INVALID');
  const nextOffset = Math.min(safe.length, count);
  return { rows: safe.slice(0, nextOffset), nextOffset, total: safe.length, hasMore: nextOffset < safe.length };
}
module.exports = { parseLiveVisibleCount, liveMonthSlice, MAX_LIVE_ROWS };
