'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { migratePurchaseCategoriesV712 } = require('../../src/purchase-categories/schema-v712');
const { createPurchaseCategoriesService } = require('../../src/services/purchaseCategories.service');

function makeDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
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
    INSERT INTO purchase_categories(user_id,name,normalized_name,kind,active,sort_order,created_at,updated_at)
    VALUES
      (1,'Mercado','mercado','default',1,1,'x','x'),
      (1,'Academia','academia','custom',1,2,'x','x');
  `);
  return db;
}

test('migration 7.12 e idempotente e preserva seed de categoria padrao ao renomear', () => {
  const db = makeDb();
  try {
    migratePurchaseCategoriesV712(db);
    migratePurchaseCategoriesV712(db);

    const mercado = db.prepare("SELECT id,seed_key FROM purchase_categories WHERE normalized_name='mercado'").get();
    assert.equal(mercado.seed_key, 'mercado');

    db.prepare("UPDATE purchase_categories SET name='Supermercado', normalized_name='supermercado' WHERE id=?").run(mercado.id);
    const renamed = db.prepare('SELECT name,normalized_name,seed_key FROM purchase_categories WHERE id=?').get(mercado.id);
    assert.equal(renamed.name, 'Supermercado');
    assert.equal(renamed.normalized_name, 'supermercado');
    assert.equal(renamed.seed_key, 'mercado');

    const indexes = db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='idx_purchase_categories_seed_key'").all();
    assert.equal(indexes.length, 1);
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  } finally {
    db.close();
  }
});

test('service de remocao comunica preservacao de compras e recorrencias', () => {
  const calls = [];
  const service = createPurchaseCategoriesService({
    removePurchaseCategory(userId, categoryId) {
      calls.push({ userId, categoryId });
      return {
        category: { id: Number(categoryId), name: 'Farmácia' },
        txnCount: 18,
        recurringCount: 2,
        mappingsRemoved: 1
      };
    }
  });

  const result = service.remove({ userId: 7, categoryId: 9 });
  assert.deepEqual(calls, [{ userId: 7, categoryId: 9 }]);
  assert.equal(result.flash.type, 'success');
  assert.match(result.flash.message, /removida dos novos lançamentos/i);
  assert.match(result.flash.message, /18 compra/);
  assert.match(result.flash.message, /2 recorrência/);
});
