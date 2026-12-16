'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { makeClient } = require('../../src/pluggy/client');
const { migratePluggyV711 } = require('../../src/pluggy/schema-v711');
const {
  saveCatalog,
  refreshPluggyCategoryCatalog,
  resolvePluggyCategoryForUser
} = require('../../src/pluggy/categories-v711');

function normalize(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function makeDb() {
  const db = new DatabaseSync(':memory:');
  db.transaction = (fn) => (...args) => {
    db.exec('BEGIN');
    try { const out = fn(...args); db.exec('COMMIT'); return out; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  };
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE users(id INTEGER PRIMARY KEY, name TEXT);
    CREATE TABLE purchase_categories(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      normalized_name TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'custom',
      active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, normalized_name)
    );
    INSERT INTO users(id,name) VALUES(1,'Teste'),(2,'Outro');
    INSERT INTO purchase_categories(user_id,name,normalized_name,kind,active,sort_order,created_at,updated_at) VALUES
      (1,'Mercado','mercado','default',1,1,'x','x'),
      (1,'Farmácia','farmacia','default',1,2,'x','x'),
      (1,'Transporte','transporte','default',1,3,'x','x'),
      (1,'Restaurante','restaurante','default',1,4,'x','x'),
      (1,'Vestuário','vestuario','default',1,5,'x','x');
  `);
  migratePluggyV711(db);
  return db;
}

function localHelpers(db) {
  const createOrReusePurchaseCategory = (userId, rawName, { reactivateInactive = true } = {}) => {
    const name = String(rawName || '').trim();
    const normalized = normalize(name);
    let row = db.prepare('SELECT * FROM purchase_categories WHERE user_id=? AND normalized_name=?').get(userId, normalized);
    if (row) {
      if (!row.active) {
        if (!reactivateInactive) return null;
        db.prepare('UPDATE purchase_categories SET active=1 WHERE id=?').run(row.id);
      }
      return db.prepare('SELECT * FROM purchase_categories WHERE id=?').get(row.id);
    }
    const info = db.prepare(`INSERT INTO purchase_categories(user_id,name,normalized_name,kind,active,sort_order,created_at,updated_at)
      VALUES(?,?,?,'custom',1,99,'x','x')`).run(userId, name, normalized);
    return db.prepare('SELECT * FROM purchase_categories WHERE id=?').get(Number(info.lastInsertRowid));
  };
  const getPurchaseCategoryById = (userId, id) => db.prepare('SELECT * FROM purchase_categories WHERE user_id=? AND id=?').get(userId, id) || null;
  return { createOrReusePurchaseCategory, getPurchaseCategoryById };
}

function resolve(db, categoryName, categoryId, userId = 1) {
  return resolvePluggyCategoryForUser(db, {
    userId,
    rawCategoryName: categoryName,
    rawCategoryId: categoryId,
    ...localHelpers(db)
  });
}

test('7.11 usa categoryId + tradução oficial e reaproveita categorias padrão equivalentes', () => {
  const db = makeDb();
  try {
    saveCatalog(db, [
      { id: '18020000', description: 'Pharmacy', descriptionTranslated: 'Farmácia', parentId: '18000000', parentDescription: 'Healthcare' },
      { id: '19010000', description: 'Taxi and ride-hailing', descriptionTranslated: 'Táxi e transporte por aplicativo', parentId: '19000000', parentDescription: 'Transportation' },
      { id: '10000000', description: 'Groceries', descriptionTranslated: 'Supermercado' },
      { id: '08010000', description: 'Online shopping', descriptionTranslated: 'Compras online', parentId: '08000000', parentDescription: 'Shopping' }
    ]);

    const pharmacy = resolve(db, 'Pharmacy', '18020000');
    const taxi = resolve(db, 'Taxi and ride-hailing', '19010000');
    const groceries = resolve(db, 'Groceries', '10000000');
    const online = resolve(db, 'Online shopping', '08010000');

    assert.equal(db.prepare('SELECT name FROM purchase_categories WHERE id=?').get(pharmacy).name, 'Farmácia');
    assert.equal(db.prepare('SELECT name FROM purchase_categories WHERE id=?').get(taxi).name, 'Transporte');
    assert.equal(db.prepare('SELECT name FROM purchase_categories WHERE id=?').get(groceries).name, 'Mercado');
    assert.equal(db.prepare('SELECT name FROM purchase_categories WHERE id=?').get(online).name, 'Compras online');

    const mappings = db.prepare('SELECT category_id,mapping_source FROM pluggy_category_mappings WHERE user_id=1 ORDER BY category_id').all().map(row => ({ category_id: row.category_id, mapping_source: row.mapping_source }));
    assert.deepEqual(mappings, [
      { category_id: '08010000', mapping_source: 'pluggy_translation' },
      { category_id: '10000000', mapping_source: 'default_equivalence' },
      { category_id: '18020000', mapping_source: 'default_equivalence' },
      { category_id: '19010000', mapping_source: 'default_equivalence' }
    ]);
  } finally { db.close(); }
});

test('7.11 mapeamento é por usuário e permanece estável mesmo se a categoria local for renomeada', () => {
  const db = makeDb();
  try {
    saveCatalog(db, [{ id: '08010000', description: 'Online shopping', descriptionTranslated: 'Compras online' }]);
    const first = resolve(db, 'Online shopping', '08010000', 1);
    db.prepare("UPDATE purchase_categories SET name='Compras pela internet', normalized_name='compras pela internet' WHERE id=?").run(first);
    const again = resolve(db, 'Online shopping', '08010000', 1);
    assert.equal(again, first);
    assert.equal(db.prepare('SELECT name FROM purchase_categories WHERE id=?').get(again).name, 'Compras pela internet');

    const other = resolve(db, 'Online shopping', '08010000', 2);
    assert.notEqual(other, first);
    assert.equal(db.prepare('SELECT name FROM purchase_categories WHERE id=?').get(other).name, 'Compras online');
  } finally { db.close(); }
});

test('7.11 não cria categoria inglesa se categoryId ainda não estiver no catálogo', () => {
  const db = makeDb();
  try {
    const before = db.prepare('SELECT COUNT(*) AS n FROM purchase_categories WHERE user_id=1').get().n;
    assert.equal(resolve(db, 'Some brand new category', '99000000'), null);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM purchase_categories WHERE user_id=1').get().n, before);
  } finally { db.close(); }
});

test('7.11 catálogo oficial tem cache e atualização idempotente', async () => {
  const db = makeDb();
  try {
    let calls = 0;
    const api = { categories: async () => { calls += 1; return { pages: 1, results: [
      { id: '18020000', description: 'Pharmacy', descriptionTranslated: 'Farmácia' }
    ] }; } };
    const first = await refreshPluggyCategoryCatalog(db, api, { now: new Date('2026-12-16T12:00:00Z') });
    const second = await refreshPluggyCategoryCatalog(db, api, { now: new Date('2026-12-16T13:00:00Z') });
    assert.equal(first.refreshed, true);
    assert.equal(second.reason, 'fresh');
    assert.equal(calls, 1);
    assert.equal(db.prepare('SELECT description_translated FROM pluggy_category_catalog WHERE category_id=?').get('18020000').description_translated, 'Farmácia');
  } finally { db.close(); }
});

test('7.11 cliente Pluggy percorre páginas de GET /categories', async () => {
  const calls = [];
  const fetchImpl = async (url, opts = {}) => {
    calls.push(String(url));
    if (String(url).endsWith('/auth')) return { ok: true, json: async () => ({ apiKey: 'key' }) };
    if (String(url).includes('/categories?page=1')) return { ok: true, json: async () => ({ page: 1, totalPages: 2, results: [{ id: '10000000' }] }) };
    if (String(url).includes('/categories?page=2')) return { ok: true, json: async () => ({ page: 2, totalPages: 2, results: [{ id: '18020000' }] }) };
    return { ok: false, status: 404, json: async () => ({}) };
  };
  const api = makeClient('client', 'secret', { fetchImpl });
  await api.auth();
  const result = await api.categories();
  assert.deepEqual(result.results.map(x => x.id), ['10000000', '18020000']);
  assert.equal(result.pages, 2);
  assert.ok(calls.some(url => url.endsWith('/categories?page=2')));
});


test('7.12 Pluggy respeita categoria removida e nao a reativa automaticamente', () => {
  const db = makeDb();
  try {
    saveCatalog(db, [{ id: '18020000', description: 'Pharmacy', descriptionTranslated: 'Farmácia' }]);
    const first = resolve(db, 'Pharmacy', '18020000', 1);
    assert.ok(first);
    db.prepare('UPDATE purchase_categories SET active=0 WHERE id=?').run(first);
    db.prepare('DELETE FROM pluggy_category_mappings WHERE user_id=? AND purchase_category_id=?').run(1, first);

    const automatic = resolve(db, 'Pharmacy', '18020000', 1);
    assert.equal(automatic, null);
    assert.equal(db.prepare('SELECT active FROM purchase_categories WHERE id=?').get(first).active, 0);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM pluggy_category_mappings WHERE user_id=? AND category_id=?').get(1, '18020000').n, 0);
  } finally { db.close(); }
});
