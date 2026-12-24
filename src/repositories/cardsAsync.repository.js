'use strict';

// E08-F: SQL portable e opt-in para a carteira de cartoes. Nao utiliza
// PRAGMA, sqlite_master, statements sincronos ou pool automatico.
const { assertPersistenceContract } = require('../persistence/contracts');
const { normalizePluggyDisplayText, normalizeInstitutionDisplayText } = require('../pluggy/display');

const CARD_COLUMNS = `id,name,due_day,close_day,holiday_scope,brand,last4,
  COALESCE(active,1) AS active,visual_color`;
const CARD_LINK_SQL = `SELECT l.item_id,l.account_id,l.updated_at AS link_updated_at,
  a.name AS pluggy_account_name,a.last4 AS pluggy_last4,a.brand AS pluggy_brand,
  a.level AS pluggy_level,a.account_status AS pluggy_account_status,
  CAST(a.available_credit_limit_cents AS CHAR) AS available_credit_limit_cents,i.label AS pluggy_item_label,
  i.owner_name AS pluggy_owner_name,i.connector_name AS pluggy_connector_name,
  i.connector_image_url AS pluggy_connector_image_url,
  i.institution_name,i.institution_legal_name,i.institution_friendly_name,
  i.institution_custom_name,i.institution_logo_url,
  i.institution_manual_legal_name,i.institution_manual_friendly_name,
  i.institution_manual_logo_url
  FROM pluggy_account_links l
  JOIN pluggy_accounts a ON a.user_id=l.user_id AND a.item_id=l.item_id AND a.account_id=l.account_id
  JOIN pluggy_items i ON i.user_id=l.user_id AND i.item_id=l.item_id
  WHERE l.user_id=? AND l.card_id=?
  ORDER BY COALESCE(l.updated_at,'') DESC,l.item_id,l.account_id LIMIT 1`;
const SYNTHETIC_SQL = `SELECT s.owner_user_id,s.last4,u.name AS owner_name
  FROM purchase_share_synthetic_cards s
  JOIN users u ON u.id=s.owner_user_id
  WHERE s.recipient_user_id=? AND s.card_id=? LIMIT 1`;

function cleanLast4(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length === 4 ? digits : '';
}
function dayKey(value) {
  if (value instanceof Date) return value.toISOString().slice(0,10);
  const match = String(value || '').match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}
function pickDisplayBill(rows = [], today = new Date().toISOString().slice(0,10)) {
  const prepared = rows.map(row => ({ ...row, _key: dayKey(row.due_date) || dayKey(row.closing_date) }))
    .filter(row => row._key);
  if (!prepared.length) return null;
  const future = prepared.filter(row => row._key >= today).sort((a,b) => a._key.localeCompare(b._key));
  return future[0] || prepared.sort((a,b) => b._key.localeCompare(a._key))[0];
}
function validCents(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number') return Number.isSafeInteger(value) ? value : null;
  if (typeof value === 'string' && /^-?\d+$/.test(value)) return BigInt(value);
  return null;
}
function normalizeSafeId(raw) {
  if (typeof raw === 'number') return Number.isSafeInteger(raw) && raw > 0 ? raw : null;
  if (typeof raw === 'bigint') return raw > 0n && raw <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(raw) : null;
  const text = String(raw == null ? '' : raw).trim();
  if (!/^[1-9][0-9]*$/.test(text)) return null;
  const id = Number(text);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function createCardsAsyncRepository({ persistence, normalizeDayNumber, normalizeCardBrand } = {}) {
  const database = assertPersistenceContract(persistence);
  if (typeof normalizeDayNumber !== 'function' || typeof normalizeCardBrand !== 'function') {
    throw new TypeError('Cards async requires day/brand normalizers.');
  }

  async function isSyntheticCard(userId, cardId) {
    return !!(await database.queryOne(SYNTHETIC_SQL, [userId, cardId]));
  }
  async function decorateCard(card, userId) {
    const synthetic = await database.queryOne(SYNTHETIC_SQL, [userId, card.id]);
    if (synthetic) return {
      ...card,
      name: synthetic.owner_name || card.name,
      synthetic_card: true,
      synthetic_owner_user_id: synthetic.owner_user_id,
      pluggy_linked: false,
      effective_last4: cleanLast4(synthetic.last4) || cleanLast4(card.last4),
      effective_brand: 'acerttapay',
      palette_seed: card.id
    };

    const link = await database.queryOne(CARD_LINK_SQL, [userId, card.id]);
    if (!link) return {
      ...card, synthetic_card: false, pluggy_linked: false,
      effective_last4: cleanLast4(card.last4),
      effective_brand: normalizeCardBrand(card.brand) || '',
      palette_seed: card.id
    };

    const bills = await database.queryAll(`SELECT bill_id,due_date,closing_date,CAST(total_cents AS CHAR) AS total_cents
      FROM pluggy_bills WHERE user_id=? AND item_id=? AND account_id=?`,
      [userId, link.item_id, link.account_id]);
    const bill = pickDisplayBill(bills);
    const officialName = normalizeInstitutionDisplayText(
      link.institution_custom_name || link.institution_manual_friendly_name ||
      link.institution_manual_legal_name || link.institution_name ||
      link.institution_friendly_name || link.institution_legal_name ||
      link.pluggy_item_label || ''
    );
    return {
      ...card, synthetic_card: false, pluggy_linked: true,
      pluggy_item_id: link.item_id,
      pluggy_account_id: link.account_id,
      pluggy_account_name: normalizePluggyDisplayText(link.pluggy_account_name || ''),
      pluggy_level: normalizePluggyDisplayText(link.pluggy_level || ''),
      pluggy_account_status: String(link.pluggy_account_status || '').trim(),
      pluggy_owner_name: normalizePluggyDisplayText(link.pluggy_owner_name || ''),
      pluggy_institution_name: officialName || 'Instituição não identificada',
      pluggy_logo_path: `/pluggy/items/${encodeURIComponent(link.item_id)}/logo`,
      pluggy_last4: cleanLast4(link.pluggy_last4),
      pluggy_brand: normalizeCardBrand(link.pluggy_brand) || '',
      available_credit_limit_cents: validCents(link.available_credit_limit_cents),
      pluggy_due_date: bill ? dayKey(bill.due_date) : null,
      pluggy_closing_date: bill ? dayKey(bill.closing_date) : null,
      pluggy_bill_id: bill?.bill_id || null,
      pluggy_bill_total_cents: validCents(bill?.total_cents),
      effective_last4: cleanLast4(link.pluggy_last4) || cleanLast4(card.last4),
      effective_brand: normalizeCardBrand(link.pluggy_brand) || normalizeCardBrand(card.brand) || '',
      palette_seed: card.id
    };
  }
  async function getCardsForPage(userId) {
    const rows = await database.queryAll(`SELECT ${CARD_COLUMNS} FROM cards
      WHERE user_id=? ORDER BY COALESCE(active,1) DESC,name,id`, [userId]);
    return Promise.all(rows.map(row => decorateCard(row,userId)));
  }
  async function findCardById(userId, cardId) {
    return database.queryOne(`SELECT ${CARD_COLUMNS} FROM cards WHERE id=? AND user_id=?`, [cardId,userId]);
  }
  async function findCardForEdit(userId, cardId) {
    const card = await findCardById(userId,cardId);
    return card ? decorateCard(card,userId) : null;
  }
  async function findCardByNameForUser(userId,name,excludeId) {
    const safe = String(name || '').trim();
    if (!safe) return null;
    if (excludeId) return database.queryOne(`SELECT id,name FROM cards
      WHERE user_id=? AND LOWER(name)=LOWER(?) AND id<>? LIMIT 1`, [userId,safe,excludeId]);
    return database.queryOne(`SELECT id,name FROM cards
      WHERE user_id=? AND LOWER(name)=LOWER(?) LIMIT 1`, [userId,safe]);
  }
  async function createCard(userId, data) {
    return database.execute(`INSERT INTO cards(user_id,name,due_day,close_day,holiday_scope,brand,last4)
      VALUES(?,?,?,?,?,?,?)`, [userId,data.name,data.dueDay,data.closeDay,'BR',data.brand,data.last4 || null]);
  }
  async function updateCard(userId,cardId,data) {
    return database.execute(`UPDATE cards SET name=?,due_day=?,close_day=?,brand=?,last4=?,visual_color=?
      WHERE id=? AND user_id=?`, [data.name,data.dueDay,data.closeDay,data.brand,data.last4 || null,
        data.visualColor || null,cardId,userId]);
  }
  async function findCardToggleState(userId,cardId) {
    return database.queryOne(`SELECT id,name,COALESCE(active,1) AS active
      FROM cards WHERE id=? AND user_id=?`, [cardId,userId]);
  }
  async function toggleCard(userId,cardId) {
    return database.execute(`UPDATE cards
      SET active=CASE COALESCE(active,1) WHEN 1 THEN 0 ELSE 1 END WHERE id=? AND user_id=?`,[cardId,userId]);
  }
  async function getCardUsage(userId,cardId,db = database) {
    return db.queryOne(`SELECT
      EXISTS(SELECT 1 FROM transactions WHERE user_id=? AND card_id=?) AS has_transactions,
      EXISTS(SELECT 1 FROM card_statements WHERE user_id=? AND card_id=?) AS has_statements`,
    [userId,cardId,userId,cardId]);
  }
  // MariaDB somente: com transacao real, controle de propriedade e impedimento
  // de excluir cartao usado. SQLite segue com db.transaction() sincrono legado.
  async function deleteCardTransactional(userId,cardId) {
    if (database.engine !== 'mariadb' || !database.capabilities?.asyncTransactions ||
        typeof database.withTransaction !== 'function') {
      throw new Error('CARDS_ASYNC_DELETE_REQUIRES_MARIADB_TRANSACTION');
    }
    return database.withTransaction(async tx => {
      const card = await tx.queryOne(`SELECT id FROM cards WHERE id=? AND user_id=? FOR UPDATE`,[cardId,userId]);
      if (!card) return {status:'not_found'};
      const synthetic = await tx.queryOne(SYNTHETIC_SQL,[userId,cardId]);
      if (synthetic) return {status:'synthetic'};
      const usage = await getCardUsage(userId,cardId,tx);
      if (usage.has_transactions || usage.has_statements) return {status:'has_history'};
      await tx.execute('DELETE FROM imports WHERE user_id=? AND card_id=?',[userId,cardId]);
      const deleted = await tx.execute('DELETE FROM cards WHERE id=? AND user_id=?',[cardId,userId]);
      if (Number(deleted.changes) !== 1) throw new Error('CARDS_ASYNC_DELETE_CONCURRENT_CHANGE');
      return {status:'deleted'};
    });
  }
  return {
    normalizeDayNumber,normalizeCardBrand,getCardsForPage,findCardById,findCardForEdit,
    findCardByNameForUser,isSyntheticCard,createCard,updateCard,
    findCardToggleState,toggleCard,getCardUsage,deleteCardTransactional
  };
}
module.exports={createCardsAsyncRepository,cleanLast4,pickDisplayBill,normalizeSafeId};
