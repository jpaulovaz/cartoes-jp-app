'use strict';

// Only expose user-owned, unambiguous context to editable notification templates.
// Do not treat the bank account, local card, issuer and card ending as synonyms.
function clean(value) { return String(value == null ? '' : value).trim(); }
function last4(value) {
  const match = clean(value).replace(/\D/g, '');
  return match.length >= 4 ? match.slice(-4) : '';
}
function distinct(values) { return [...new Set(values.map(clean).filter(Boolean))]; }
function datePtBr(value) {
  const match = clean(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
}
function updateDatePtBr(value = new Date()) {
  const dt = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' }).format(dt);
}
function itemNames(item) {
  const official = clean(item?.institution_official_display_name)
    || clean(item?.institution_manual_friendly_name)
    || clean(item?.institution_manual_legal_name)
    || clean(item?.institution_name)
    || clean(item?.institution_legal_name)
    || clean(item?.connector_name)
    || clean(item?.label);
  const custom = clean(item?.institution_custom_name);
  return {
    instituicao: custom || clean(item?.institution_display_name) || official || 'sua instituição',
    instituicao_original: official || 'sua instituição',
    banco: official || 'sua instituição'
  };
}
function optionalQuery(db, sql, args = []) {
  try { return db.prepare(sql).all(...args); } catch (_error) { return []; }
}
function resolveAccountContext(db, userId, itemId, rows) {
  if (!db || !Number.isSafeInteger(Number(userId)) || !clean(itemId)) return [];
  const accountIds = distinct(rows.map(row => row?.account_id));
  if (!accountIds.length) return [];
  const placeholders = accountIds.map(() => '?').join(',');
  return optionalQuery(db, `SELECT a.account_id,
      COALESCE(a.name,'') AS account_name,
      COALESCE(l.card_id,0) AS card_id,
      COALESCE(c.name,'') AS card_name,
      COALESCE(c.last4,'') AS card_last4
    FROM pluggy_accounts a
    LEFT JOIN pluggy_account_links l ON l.user_id=a.user_id AND l.item_id=a.item_id AND l.account_id=a.account_id
    LEFT JOIN cards c ON c.user_id=a.user_id AND c.id=l.card_id
    WHERE a.user_id=? AND a.item_id=? AND a.account_id IN (${placeholders})`, [userId, itemId, ...accountIds]);
}
function buildPluggyNotificationContext({ db = null, userId, itemId, item = null, rows = [], now = new Date() } = {}) {
  const safeRows = Array.isArray(rows) ? rows.filter(Boolean) : [];
  const accounts = resolveAccountContext(db, userId, itemId, safeRows);
  const byAccount = new Map(accounts.map(a => [clean(a.account_id), a]));
  const everyAccountMapped = safeRows.length > 0 && safeRows.every(row => byAccount.has(clean(row.account_id)));
  const cardNames = distinct(safeRows.map(row => byAccount.get(clean(row.account_id))?.card_name));
  const everyCardMapped = everyAccountMapped && safeRows.every(row => clean(byAccount.get(clean(row.account_id))?.card_name));
  const accountNames = distinct(safeRows.map(row => byAccount.get(clean(row.account_id))?.account_name));
  const endings = distinct(safeRows.map(row => last4(row.card_last4) || last4(byAccount.get(clean(row.account_id))?.card_last4)));
  const dates = distinct(safeRows.map(row => datePtBr(row.transaction_date)));
  const card = everyCardMapped && cardNames.length === 1 ? cardNames[0] : '';
  const cardList = everyCardMapped ? cardNames.join(', ') : '';
  return {
    ...itemNames(item),
    cartao: card,
    cartoes: cardList,
    final_cartao: endings.length === 1 && safeRows.every(row => last4(row.card_last4) || last4(byAccount.get(clean(row.account_id))?.card_last4)) ? endings[0] : '',
    conta: everyAccountMapped && accountNames.length === 1 ? accountNames[0] : '',
    n_cartoes: everyCardMapped ? String(cardNames.length) : '',
    data_atualizacao: updateDatePtBr(now),
    data_transacao: dates.length === 1 && safeRows.every(row => datePtBr(row.transaction_date)) ? dates[0] : '',
    quantidade: String(safeRows.length),
    tipo_origem: everyCardMapped ? 'cartão' : (everyAccountMapped && accountNames.length === 1 ? 'conta' : 'instituição')
  };
}
module.exports = { buildPluggyNotificationContext, itemNames, datePtBr, updateDatePtBr };
