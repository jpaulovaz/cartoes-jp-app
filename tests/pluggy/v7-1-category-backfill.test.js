'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { runBackfill } = require('../../scripts/backfill-pluggy-categories');

function makeDb() {
  const db = new DatabaseSync(':memory:');
  db.transaction = (fn) => (...args) => {
    db.exec('BEGIN');
    try {
      const out = fn(...args);
      db.exec('COMMIT');
      return out;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  };

  db.exec(`
    CREATE TABLE transactions (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL,
      purchase_category_id INTEGER
    );
    CREATE TABLE purchase_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      normalized_name TEXT NOT NULL,
      kind TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, normalized_name)
    );
    CREATE TABLE pluggy_transactions (
      user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      transaction_id TEXT NOT NULL,
      category_name TEXT,
      category_id TEXT,
      PRIMARY KEY(user_id,item_id,account_id,transaction_id)
    );
    CREATE TABLE pluggy_financial_links (
      user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      transaction_id TEXT NOT NULL,
      local_txn_id INTEGER,
      state TEXT NOT NULL
    );
    CREATE TABLE pluggy_shared_financial_links (
      recipient_user_id INTEGER NOT NULL,
      recipient_local_txn_id INTEGER,
      owner_user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      transaction_id TEXT NOT NULL,
      state TEXT NOT NULL
    );

    INSERT INTO purchase_categories(id,user_id,name,normalized_name,kind,active,sort_order,created_at,updated_at)
      VALUES(10,1,'Eating out','eating out','custom',1,1,'x','x');

    INSERT INTO transactions(id,user_id,purchase_category_id) VALUES
      (100,1,NULL),
      (101,1,99),
      (200,2,NULL);

    INSERT INTO pluggy_transactions(user_id,item_id,account_id,transaction_id,category_name,category_id) VALUES
      (1,'item-a','acc-a','tx-a','Eating out','11010000'),
      (1,'item-a','acc-a','tx-b','Groceries','10000000'),
      (1,'item-a','acc-a','tx-c','Taxi and ride-hailing','19010000');

    INSERT INTO pluggy_financial_links(user_id,item_id,account_id,transaction_id,local_txn_id,state) VALUES
      (1,'item-a','acc-a','tx-a',100,'active'),
      (1,'item-a','acc-a','tx-b',101,'active');

    INSERT INTO pluggy_shared_financial_links(recipient_user_id,recipient_local_txn_id,owner_user_id,item_id,account_id,transaction_id,state) VALUES
      (2,200,1,'item-a','acc-a','tx-c','active');
  `);
  return db;
}

test('7.1 category backfill is dry-run by default, fills direct/shared gaps and preserves manual categories', () => {
  const db = makeDb();
  try {
    const dry = runBackfill(db, { apply: false });
    assert.equal(dry.mode, 'dry-run');
    assert.equal(dry.candidates, 2);
    assert.equal(dry.direct, 1);
    assert.equal(dry.shared, 1);
    assert.equal(dry.updated, 2);
    assert.equal(dry.categoriesToCreate, 1);
    assert.equal(db.prepare('SELECT purchase_category_id FROM transactions WHERE id=100').get().purchase_category_id, null);
    assert.equal(db.prepare('SELECT purchase_category_id FROM transactions WHERE id=200').get().purchase_category_id, null);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM purchase_categories WHERE user_id=2').get().n, 0);

    const applied = runBackfill(db, { apply: true });
    assert.equal(applied.mode, 'apply');
    assert.equal(applied.updated, 2);
    assert.equal(applied.categoriesCreated, 1);
    assert.equal(db.prepare('SELECT purchase_category_id FROM transactions WHERE id=100').get().purchase_category_id, 10);
    assert.equal(db.prepare('SELECT purchase_category_id FROM transactions WHERE id=101').get().purchase_category_id, 99, 'categoria manual existente deve permanecer intacta');

    const shared = db.prepare(`SELECT t.purchase_category_id,pc.name
      FROM transactions t JOIN purchase_categories pc ON pc.id=t.purchase_category_id AND pc.user_id=t.user_id
      WHERE t.id=200`).get();
    assert.equal(shared.name, 'Taxi and ride-hailing');
    assert.ok(Number(shared.purchase_category_id) > 0);

    const again = runBackfill(db, { apply: true });
    assert.equal(again.candidates, 0);
    assert.equal(again.updated, 0);
  } finally {
    db.close();
  }
});
