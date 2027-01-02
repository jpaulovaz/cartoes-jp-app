'use strict';

// Bank-declared card identity is descriptive only. It never chooses the
// purchaser, local card, recipient, allocations or financial competence.
const VALID_LAST4 = /^[0-9]{4}$/;
function ending(value) {
  const digits = String(value ?? '').replace(/\D/g, '');
  return digits.length >= 4 ? digits.slice(-4) : '';
}
function holderType(value) {
  const type = String(value ?? '').trim().toUpperCase();
  return type === 'MAIN' || type === 'ADDITIONAL' ? type : null;
}
function holderLabel(value) {
  const type = holderType(value);
  return type === 'MAIN' ? 'Principal' : (type === 'ADDITIONAL' ? 'Adicional' : '');
}
function additionalEndings(raw) {
  let rows = raw;
  if (typeof rows === 'string') {
    try { rows = JSON.parse(rows); } catch (_) { return []; }
  }
  if (!Array.isArray(rows)) return [];
  const found = new Set();
  for (const row of rows) {
    const last4 = ending(row && typeof row === 'object' ? (row.number ?? row.last4) : row);
    if (VALID_LAST4.test(last4)) found.add(last4);
  }
  return [...found];
}
function endingRole({ cardLast4, accountLast4, bankHolderType, additionalCards } = {}) {
  const target = ending(cardLast4);
  const account = ending(accountLast4);
  if (!VALID_LAST4.test(target)) return '';
  // The bank's own account ending wins if it is also repeated in the additional list.
  if (target === account) {
    return holderType(bankHolderType) === 'ADDITIONAL' ? 'additional'
      : (holderType(bankHolderType) === 'MAIN' ? 'main' : '');
  }
  return additionalEndings(additionalCards).includes(target) ? 'additional' : '';
}
function linkedPurchaseRole({ hasFinancialLink, receivedShare, bankCardLast4, localCardNumber,
  accountLast4, bankHolderType, additionalCards } = {}) {
  if (!hasFinancialLink || receivedShare) return '';
  const remote = ending(bankCardLast4);
  const local = ending(localCardNumber);
  // Never infer from a local/manual number or from the account alone.
  if (!VALID_LAST4.test(remote) || local !== remote) return '';
  return endingRole({ cardLast4: remote, accountLast4, bankHolderType, additionalCards });
}
module.exports = { holderType, holderLabel, additionalEndings, endingRole, linkedPurchaseRole };
