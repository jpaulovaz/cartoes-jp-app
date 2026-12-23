'use strict';

// Person-bound image routes keep their recipient and list order across months.
function parseShareMonthPath(pathname) {
  const match = String(pathname || '').match(/^\/(share|whatsapp)\/(\d{4})\/(\d{1,2})\/([1-9]\d*)(?:\/)?$/);
  if (!match) return null;
  const year = Number(match[2]);
  const month = Number(match[3]);
  const personId = Number(match[4]);
  if (year < 2000 || year > 9999 || month < 1 || month > 12 || !Number.isSafeInteger(personId)) return null;
  return { routeKey: match[1], year, month, personId: match[4] };
}
function shareMonthHref(page, period, order) {
  const suffix = ['recent', 'oldest'].includes(String(order || '')) ? `?order=${encodeURIComponent(order)}` : '';
  return `/${page.routeKey}/${period.year}/${period.month}/${encodeURIComponent(page.personId)}${suffix}`;
}
module.exports = { parseShareMonthPath, shareMonthHref };
