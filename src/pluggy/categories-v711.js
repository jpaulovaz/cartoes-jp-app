'use strict';

const CATALOG_TTL_MS = 24 * 60 * 60 * 1000;

// Only equivalences that are intentionally broader but unambiguous in the
// AcerttaPay default taxonomy. Everything else uses Pluggy's official pt-BR
// description and becomes its own local category.
const DEFAULT_CATEGORY_EQUIVALENTS = Object.freeze({
  '07020003': 'Educação',
  '07030000': 'Saúde',
  '07030001': 'Saúde',
  '07040000': 'Lazer',
  '07040003': 'Lazer',
  '08030000': 'Pets',
  '08040000': 'Vestuário',
  '10000000': 'Mercado',
  '11010000': 'Restaurante',
  '11020000': 'Restaurante',
  '12000000': 'Viagem',
  '12020000': 'Viagem',
  '17000000': 'Casa',
  '17020000': 'Casa',
  '17030000': 'Casa',
  '18000000': 'Saúde',
  '18020000': 'Farmácia',
  '18030000': 'Saúde',
  '19000000': 'Transporte',
  '19010000': 'Transporte',
  '19020000': 'Transporte',
  '19050000': 'Transporte',
  '19050001': 'Combustível',
  '19050002': 'Transporte',
  '19050005': 'Transporte',
  '21000000': 'Lazer'
});

function normalizeCategoryId(value) {
  const id = String(value || '').trim();
  return /^\d{8}$/.test(id) ? id : '';
}

function cleanLabel(value, max = 120) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function tableExists(db, name) {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
}

function catalogReady(db) {
  return tableExists(db, 'pluggy_category_catalog') && tableExists(db, 'pluggy_category_mappings');
}

function catalogFresh(db, { now = new Date(), ttlMs = CATALOG_TTL_MS } = {}) {
  if (!catalogReady(db)) return false;
  const row = db.prepare('SELECT COUNT(*) AS total, MAX(fetched_at) AS fetched_at FROM pluggy_category_catalog').get();
  if (!Number(row?.total || 0) || !row?.fetched_at) return false;
  const stamp = Date.parse(row.fetched_at);
  return Number.isFinite(stamp) && (now.getTime() - stamp) < Math.max(60_000, Number(ttlMs) || CATALOG_TTL_MS);
}

function saveCatalog(db, rows, { now = new Date() } = {}) {
  if (!catalogReady(db)) return { saved: 0, skipped: true, reason: 'schema_missing' };
  const stamp = now.toISOString();
  const upsert = db.prepare(`
    INSERT INTO pluggy_category_catalog
      (category_id, description, description_translated, parent_id, parent_description, fetched_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(category_id) DO UPDATE SET
      description=excluded.description,
      description_translated=excluded.description_translated,
      parent_id=excluded.parent_id,
      parent_description=excluded.parent_description,
      fetched_at=excluded.fetched_at
  `);
  let saved = 0;
  const work = () => {
    for (const raw of rows || []) {
      const categoryId = normalizeCategoryId(raw?.id);
      if (!categoryId) continue;
      const description = cleanLabel(raw?.description);
      const translated = cleanLabel(raw?.descriptionTranslated);
      const parentId = normalizeCategoryId(raw?.parentId) || null;
      const parentDescription = cleanLabel(raw?.parentDescription) || null;
      upsert.run(categoryId, description, translated, parentId, parentDescription, stamp);
      saved += 1;
    }
  };
  if (typeof db.transaction === 'function') db.transaction(work)();
  else work();
  return { saved, skipped: false, fetchedAt: stamp };
}

async function refreshPluggyCategoryCatalog(db, api, { force = false, now = new Date(), ttlMs = CATALOG_TTL_MS } = {}) {
  if (!catalogReady(db)) return { refreshed: false, skipped: true, reason: 'schema_missing' };
  if (!force && catalogFresh(db, { now, ttlMs })) {
    return { refreshed: false, skipped: true, reason: 'fresh' };
  }
  if (!api || typeof api.categories !== 'function') {
    return { refreshed: false, skipped: true, reason: 'client_unsupported' };
  }
  const response = await api.categories();
  const result = saveCatalog(db, response?.results || [], { now });
  return { refreshed: !result.skipped, ...result, pages: Number(response?.pages || 0) || null };
}

function mappingRow(db, userId, categoryId) {
  if (!catalogReady(db)) return null;
  return db.prepare(`
    SELECT m.purchase_category_id, m.mapping_source, pc.name, pc.active
    FROM pluggy_category_mappings m
    JOIN purchase_categories pc ON pc.id=m.purchase_category_id AND pc.user_id=m.user_id
    WHERE m.user_id=? AND m.category_id=?
    LIMIT 1
  `).get(Number(userId || 0), categoryId) || null;
}

function catalogRow(db, categoryId) {
  if (!catalogReady(db)) return null;
  return db.prepare(`
    SELECT category_id, description, description_translated, parent_id, parent_description, fetched_at
    FROM pluggy_category_catalog WHERE category_id=? LIMIT 1
  `).get(categoryId) || null;
}

function saveMapping(db, userId, categoryId, purchaseCategoryId, source, { now = new Date() } = {}) {
  const stamp = now.toISOString();
  db.prepare(`
    INSERT INTO pluggy_category_mappings
      (user_id, category_id, purchase_category_id, mapping_source, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, category_id) DO UPDATE SET
      purchase_category_id=excluded.purchase_category_id,
      mapping_source=excluded.mapping_source,
      updated_at=excluded.updated_at
  `).run(Number(userId || 0), categoryId, Number(purchaseCategoryId || 0), cleanLabel(source, 40) || 'pluggy_translation', stamp, stamp);
}

function resolvePluggyCategoryForUser(db, {
  userId,
  rawCategoryName,
  rawCategoryId,
  createOrReusePurchaseCategory,
  getPurchaseCategoryById
} = {}) {
  const safeUserId = Number(userId || 0);
  if (!safeUserId || typeof createOrReusePurchaseCategory !== 'function') return null;

  const categoryId = normalizeCategoryId(rawCategoryId);
  if (!categoryId) {
    // Legacy safety: a provider/category without a stable Pluggy id keeps the
    // previous behavior. Normal Pluggy categorization supplies categoryId.
    const legacyLabel = cleanLabel(rawCategoryName, 60);
    return legacyLabel ? (Number(createOrReusePurchaseCategory(safeUserId, legacyLabel)?.id || 0) || null) : null;
  }

  if (!catalogReady(db)) return null;

  const mapped = mappingRow(db, safeUserId, categoryId);
  if (mapped?.purchase_category_id) {
    if (Number(mapped.active || 0) === 0 && mapped.name) {
      // Preserve the pre-7.11 behavior: an automatically needed archived
      // category is reactivated by the canonical local category helper.
      const reactivated = createOrReusePurchaseCategory(safeUserId, mapped.name);
      return Number(reactivated?.id || mapped.purchase_category_id) || null;
    }
    if (typeof getPurchaseCategoryById !== 'function' || getPurchaseCategoryById(safeUserId, mapped.purchase_category_id, { includeInactive: true })) {
      return Number(mapped.purchase_category_id) || null;
    }
  }

  const remote = catalogRow(db, categoryId);
  const preferred = DEFAULT_CATEGORY_EQUIVALENTS[categoryId] || '';
  const translated = cleanLabel(remote?.description_translated, 60);
  const label = preferred || translated;

  // Never create a new English category just because the catalog was not yet
  // available. A later successful sync can fill uncategorized local purchases.
  if (!label) return null;

  const local = createOrReusePurchaseCategory(safeUserId, label);
  const localId = Number(local?.id || 0) || null;
  if (!localId) return null;
  saveMapping(db, safeUserId, categoryId, localId, preferred ? 'default_equivalence' : 'pluggy_translation');
  return localId;
}

module.exports = {
  CATALOG_TTL_MS,
  DEFAULT_CATEGORY_EQUIVALENTS,
  normalizeCategoryId,
  catalogFresh,
  saveCatalog,
  refreshPluggyCategoryCatalog,
  resolvePluggyCategoryForUser
};
