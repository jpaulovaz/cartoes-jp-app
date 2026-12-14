'use strict';

// Stores the original statement identity when an imported purchase is edited.
// This metadata belongs to the existing transaction raw_json: no new table is needed.
const ORIGINAL_KEY = '__acerttapay_import_original_v1';

function parseRaw(raw) {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return { ...raw };
  try {
    const parsed = JSON.parse(String(raw || '{}'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (_) {
    return {};
  }
}

function cleanString(value) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
}

function canonicalDescription(value) {
  return cleanString(value).toLowerCase()
    .replace(/\s*\(\s*(\d{1,2})\s*\/\s*(\d{1,2})\s*\)\s*$/, (_, a, b) => ` ${Number(a)}/${Number(b)}`)
    .replace(/\s+(\d{1,2})\s*\/\s*(\d{1,2})\s*$/, (_, a, b) => ` ${Number(a)}/${Number(b)}`);
}

function identityKey({ cardId, month, year, txnDate, description, amountCents, cardNumber } = {}) {
  return [
    Number(cardId || 0), Number(year || 0), Number(month || 0),
    cleanString(txnDate), canonicalDescription(description),
    Number(amountCents || 0), cleanString(cardNumber)
  ].join('::');
}

function originalForTransaction(row) {
  if (!row) return null;
  const raw = parseRaw(row.raw_json);
  const saved = raw[ORIGINAL_KEY];
  if (saved && typeof saved === 'object' && !Array.isArray(saved)
      && Number(saved.cardId || 0) > 0 && Number(saved.month || 0) > 0 && Number(saved.year || 0) > 0) {
    return saved;
  }
  return null;
}

function preserveOriginalImportedTransaction(row, updatedAt) {
  if (!row || Number(row.import_id || 0) <= 0) return null;
  const raw = parseRaw(row.raw_json);
  if (!originalForTransaction(row)) {
    raw[ORIGINAL_KEY] = {
      cardId: Number(row.card_id || 0),
      month: Number(row.month || 0),
      year: Number(row.year || 0),
      txnDate: cleanString(row.txn_date),
      description: cleanString(row.description),
      // CSV usually retains the original statement description in the source payload.
      statementDescription: cleanString(raw.descricao || raw.description || ''),
      amountCents: Number(row.amount_cents || 0),
      cardNumber: cleanString(row.card_number)
    };
  }
  raw.__acerttapay_import_last_edited_at = String(updatedAt || '');
  return JSON.stringify(raw);
}

function originalIdentityKeys(original) {
  if (!original) return [];
  const keys = [identityKey(original)];
  if (original.statementDescription) {
    keys.push(identityKey({ ...original, description: original.statementDescription }));
  }
  return Array.from(new Set(keys));
}

function previewItemIdentity(item, cardId, month, year) {
  return identityKey({
    cardId, month, year,
    txnDate: item?.isoDate,
    description: item?.description,
    amountCents: item?.amountCents,
    cardNumber: item?.cardNumber
  });
}

module.exports = {
  ORIGINAL_KEY,
  parseRaw,
  identityKey,
  originalForTransaction,
  preserveOriginalImportedTransaction,
  originalIdentityKeys,
  previewItemIdentity
};
