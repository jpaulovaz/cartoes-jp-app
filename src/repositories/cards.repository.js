const { normalizePluggyDisplayText, normalizeInstitutionDisplayText } = require('../pluggy/display');

function createCardsRepository(deps = {}) {
  const { db, normalizeDayNumber, normalizeCardBrand, findCardByNameForUser } = deps;

  const hasVisualColor = (() => {
    try { return db.prepare('PRAGMA table_info(cards)').all().some((column) => column.name === 'visual_color'); }
    catch (_) { return false; }
  })();
  const visualColumn = hasVisualColor ? 'visual_color' : 'NULL AS visual_color';

  function cleanLast4(value) {
    const digits = String(value || '').replace(/\D/g, '');
    return digits.length === 4 ? digits : '';
  }

  function dayKey(value) {
    const match = String(value || '').match(/^(\d{4}-\d{2}-\d{2})/);
    return match ? match[1] : '';
  }

  function pickDisplayBill(rows = [], today = new Date().toISOString().slice(0, 10)) {
    const prepared = rows.map(row => ({
      ...row,
      _key: dayKey(row.due_date) || dayKey(row.closing_date)
    })).filter(row => row._key);
    if (!prepared.length) return null;
    const future = prepared.filter(row => row._key >= today).sort((a, b) => a._key.localeCompare(b._key));
    if (future.length) return future[0];
    return prepared.sort((a, b) => b._key.localeCompare(a._key))[0];
  }

  const hasCreditLimit = db.prepare("PRAGMA table_info(pluggy_accounts)").all().some(row => row.name === 'credit_limit_cents');

  const pluggyLinkStmt = db.prepare(`
    SELECT
      l.item_id,
      l.account_id,
      l.updated_at AS link_updated_at,
      a.name AS pluggy_account_name,
      a.last4 AS pluggy_last4,
      a.brand AS pluggy_brand,
      a.level AS pluggy_level,
      a.account_status AS pluggy_account_status,
      a.available_credit_limit_cents,
      ${hasCreditLimit ? 'a.credit_limit_cents' : 'NULL AS credit_limit_cents'},
      i.label AS pluggy_item_label,
      i.owner_name AS pluggy_owner_name,
      i.connector_name AS pluggy_connector_name,
      i.connector_image_url AS pluggy_connector_image_url,
      i.institution_name,
      i.institution_legal_name,
      i.institution_friendly_name,
      i.institution_custom_name,
      i.institution_logo_url,
      i.institution_manual_legal_name,
      i.institution_manual_friendly_name,
      i.institution_manual_logo_url
    FROM pluggy_account_links l
    JOIN pluggy_accounts a
      ON a.user_id=l.user_id AND a.item_id=l.item_id AND a.account_id=l.account_id
    JOIN pluggy_items i
      ON i.user_id=l.user_id AND i.item_id=l.item_id
    WHERE l.user_id=? AND l.card_id=?
    ORDER BY COALESCE(l.updated_at,'') DESC, l.item_id, l.account_id
    LIMIT 1
  `);

  const billsStmt = db.prepare(`
    SELECT bill_id,due_date,closing_date,total_cents
    FROM pluggy_bills
    WHERE user_id=? AND item_id=? AND account_id=?
  `);

  const hasSyntheticCards = !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='purchase_share_synthetic_cards'").get();
  const syntheticStmt = hasSyntheticCards ? db.prepare(`SELECT s.owner_user_id,s.last4,u.name AS owner_name
    FROM purchase_share_synthetic_cards s JOIN users u ON u.id=s.owner_user_id
    WHERE s.recipient_user_id=? AND s.card_id=? LIMIT 1`) : null;

  function decorateCard(card, userId) {
    const synthetic = syntheticStmt ? syntheticStmt.get(userId, card.id) : null;
    if (synthetic) {
      return {
        ...card,
        name: synthetic.owner_name || card.name,
        synthetic_card: true,
        synthetic_owner_user_id: Number(synthetic.owner_user_id || 0) || null,
        pluggy_linked: false,
        effective_last4: cleanLast4(synthetic.last4) || cleanLast4(card.last4),
        effective_brand: 'acerttapay',
        palette_seed: Number(card.id || 0)
      };
    }
    const link = pluggyLinkStmt.get(userId, card.id);
    if (!link) {
      return {
        ...card,
        synthetic_card: false,
        pluggy_linked: false,
        effective_last4: cleanLast4(card.last4),
        effective_brand: normalizeCardBrand(card.brand) || '',
        palette_seed: Number(card.id || 0)
      };
    }

    const bill = pickDisplayBill(billsStmt.all(userId, link.item_id, link.account_id));
    const officialName = normalizeInstitutionDisplayText(
      link.institution_custom_name ||
      link.institution_manual_friendly_name ||
      link.institution_manual_legal_name ||
      link.institution_name ||
      link.institution_friendly_name ||
      link.institution_legal_name ||
      link.pluggy_item_label || ''
    );

    return {
      ...card,
      pluggy_linked: true,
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
      available_credit_limit_cents: link.available_credit_limit_cents !== null && link.available_credit_limit_cents !== undefined && Number.isSafeInteger(Number(link.available_credit_limit_cents))
        ? Number(link.available_credit_limit_cents)
        : null,
      credit_limit_cents: link.credit_limit_cents !== null && link.credit_limit_cents !== undefined && Number.isSafeInteger(Number(link.credit_limit_cents))
        ? Number(link.credit_limit_cents)
        : null,
      pluggy_due_date: bill?.due_date || null,
      pluggy_closing_date: bill?.closing_date || null,
      pluggy_bill_id: bill?.bill_id || null,
      pluggy_bill_total_cents: bill?.total_cents !== null && bill?.total_cents !== undefined && Number.isFinite(Number(bill.total_cents)) ? Number(bill.total_cents) : null,
      effective_last4: cleanLast4(link.pluggy_last4) || cleanLast4(card.last4),
      effective_brand: normalizeCardBrand(link.pluggy_brand) || normalizeCardBrand(card.brand) || '',
      palette_seed: Number(card.id || 0)
    };
  }

  function getCardsForPage(userId) {
    const cards = db.prepare(`
      SELECT id,name,due_day,close_day,holiday_scope,brand,last4,COALESCE(active,1) AS active,${visualColumn}
      FROM cards
      WHERE user_id=?
      ORDER BY COALESCE(active,1) DESC,name,id
    `).all(userId);
    const rows = cards.map(card => decorateCard(card, userId));
    // Only real Pluggy Account links count as linked. Synthetic shared cards
    // retain their independent category and never gain Pluggy priority.
    const category = row => row.pluggy_linked ? 0 : (row.synthetic_card ? 2 : 1);
    return rows.sort((a, b) => category(a) - category(b)
      || Number(!!b.active) - Number(!!a.active)
      || String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR', { sensitivity: 'base' })
      || Number(a.id) - Number(b.id));
  }

  function findCardById(userId, cardId) {
    return db.prepare(`SELECT id,name,due_day,close_day,holiday_scope,brand,last4,COALESCE(active,1) AS active,${visualColumn}
      FROM cards WHERE id=? AND user_id=?`).get(cardId, userId);
  }

  function findCardForEdit(userId, cardId) {
    const card = findCardById(userId, cardId);
    return card ? decorateCard(card, userId) : null;
  }

  function updateCard(userId, cardId, { name, dueDay, closeDay, brand, last4, visualColor }) {
    // Supports the isolated legacy schema used by older regression fixtures.
    if (!hasVisualColor) {
      return db.prepare('UPDATE cards SET name=?,due_day=?,close_day=?,brand=?,last4=? WHERE id=? AND user_id=?')
        .run(name, dueDay, closeDay, brand, last4 || null, cardId, userId);
    }
    return db.prepare('UPDATE cards SET name=?,due_day=?,close_day=?,brand=?,last4=?,visual_color=? WHERE id=? AND user_id=?')
      .run(name, dueDay, closeDay, brand, last4 || null, visualColor || null, cardId, userId);
  }

  function createCard(userId, { name, dueDay, closeDay, brand, last4 }) {
    return db.prepare('INSERT INTO cards(user_id,name,due_day,close_day,holiday_scope,brand,last4) VALUES (?,?,?,?,?,?,?)')
      .run(userId, name, dueDay, closeDay, 'BR', brand, last4 || null);
  }

  function findCardToggleState(userId, cardId) {
    return db.prepare('SELECT id,name,COALESCE(active,1) AS active FROM cards WHERE id=? AND user_id=?').get(cardId, userId);
  }

  function toggleCard(userId, cardId) {
    return db.prepare(`
      UPDATE cards
      SET active=CASE COALESCE(active,1) WHEN 1 THEN 0 ELSE 1 END
      WHERE id=? AND user_id=?
    `).run(cardId, userId);
  }

  function getCardUsage(userId, cardId) {
    return db.prepare(`
      SELECT
        EXISTS(SELECT 1 FROM transactions WHERE user_id=? AND card_id=?) AS has_transactions,
        EXISTS(SELECT 1 FROM card_statements WHERE user_id=? AND card_id=?) AS has_statements
    `).get(userId, cardId, userId, cardId);
  }

  function deleteCard(userId, cardId) {
    return db.transaction(() => {
      db.prepare('DELETE FROM imports WHERE user_id=? AND card_id=?').run(userId, cardId);
      db.prepare('DELETE FROM cards WHERE id=? AND user_id=?').run(cardId, userId);
    })();
  }

  function isSyntheticCard(userId, cardId) {
    return !!(syntheticStmt && syntheticStmt.get(userId, cardId));
  }

  return {
    db,
    normalizeDayNumber,
    normalizeCardBrand,
    findCardByNameForUser,
    getCardsForPage,
    findCardById,
    findCardForEdit,
    updateCard,
    createCard,
    findCardToggleState,
    toggleCard,
    getCardUsage,
    deleteCard,
    isSyntheticCard,
    cleanLast4,
    pickDisplayBill
  };
}

module.exports = {
  createCardsRepository
};
