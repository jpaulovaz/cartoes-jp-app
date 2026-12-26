"use strict";
const crypto = require("node:crypto");
const MONTH_LEDGER_PAGE_SIZE = 40;
function monthRowsSignature(rows) {
  // The signature is a consistency fingerprint, not an authorization token.
  const digest = crypto.createHash('sha256');
  for (const row of (Array.isArray(rows) ? rows : [])) {
    const txn = row?.txn || row || {};
    digest.update(JSON.stringify([
      row?.kind || '', row?.id || '', txn.id || '', txn.txn_date || '',
      txn.amount_cents || 0, txn.purchase_category_id || '', txn.alloc_count || 0,
      txn.card_id || '', txn.description || '', txn.selected_ids || [],
      txn.selected_shares || {}, txn.share_delivery_by_person || {},
      txn.share_can_send || false, txn.share_can_preview || false,
      txn.share_projection_state || '', txn.recurring_rule_id || ''
    ]));
    digest.update('\n');
  }
  return digest.digest('hex');
}
function parseOffset(value) {
  const text = String(value ?? '');
  if (!/^(0|[1-9][0-9]{0,6})$/.test(text)) return null;
  const offset = Number(text);
  return Number.isSafeInteger(offset) ? offset : null;
}
function monthPage(rows, offset = 0) {
  const safeRows = Array.isArray(rows) ? rows : [];
  const safeOffset = Math.max(0, Number(offset) || 0);
  const nextOffset = Math.min(safeRows.length, safeOffset + MONTH_LEDGER_PAGE_SIZE);
  return { rows: safeRows.slice(safeOffset, nextOffset), nextOffset, total: safeRows.length, hasMore: nextOffset < safeRows.length };
}
const monthLedgerRowHelpers = Object.freeze({
  getParticipantPhotoUrl(person) {
    if (!person) return '';
    if (person.photo_url) return String(person.photo_url);
    if (person.linked_user_photo_url) return String(person.linked_user_photo_url);
    return '';
  },
  getParticipantDisplayName(person) {
    if (!person) return '';
    return (String(person.profile_kind || '').toLowerCase() === 'self' || Number(person.is_owner || 0) !== 0 || !!person.is_self)
      ? 'Eu' : String(person.name || '').trim();
  },
  getParticipantInitials(person) {
    const label = String((person && person.name) || '').trim();
    return label.split(/\s+/).filter(Boolean).slice(0,2).map(part => part.charAt(0).toUpperCase()).join('') || 'AP';
  },
  getParticipantChipLabel(person,totalParticipants) {
    const label = monthLedgerRowHelpers.getParticipantDisplayName(person);
    if ((String(person?.profile_kind || '').toLowerCase() === 'self' || Number(person?.is_owner || 0) !== 0 || !!person?.is_self) && Number(totalParticipants || 0) === 1) return 'Só eu';
    if (!label) return '';
    return label.split(/\s+/).filter(Boolean)[0] || label;
  }
});
module.exports = { MONTH_LEDGER_PAGE_SIZE, monthRowsSignature, parseOffset, monthPage, monthLedgerRowHelpers };
