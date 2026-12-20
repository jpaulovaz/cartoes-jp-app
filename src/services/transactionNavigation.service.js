// Read-only, user-scoped transaction navigation. Financial writes remain in their existing routes.
function buildMonthTransactionHref(transaction) {
  if (!transaction) return null;
  const id = Number(transaction.id);
  const month = Number(transaction.month);
  const year = Number(transaction.year);
  if (!Number.isSafeInteger(id) || id < 1 || !Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 1900 || year > 9999) return null;
  return `/month/${year}/${month}?focus_txn=${id}`;
}
function parseFocusedTransactionId(value) {
  if (typeof value !== 'string' || !/^[1-9]\d{0,15}$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
module.exports = {buildMonthTransactionHref, parseFocusedTransactionId};
