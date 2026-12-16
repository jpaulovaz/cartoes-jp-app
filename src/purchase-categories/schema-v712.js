'use strict';

function tableExists(db, name) {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
}

function columns(db, table) {
  return new Set(db.prepare(`PRAGMA table_info("${String(table).replaceAll('"', '""')}")`).all().map((row) => row.name));
}

function migratePurchaseCategoriesV712(db) {
  if (!tableExists(db, 'purchase_categories')) {
    throw new Error('AcerttaPay 7.12.0 exige a tabela purchase_categories.');
  }

  if (!columns(db, 'purchase_categories').has('seed_key')) {
    db.exec('ALTER TABLE purchase_categories ADD COLUMN seed_key TEXT;');
  }

  db.exec(`
    UPDATE purchase_categories
    SET seed_key = normalized_name
    WHERE kind = 'default'
      AND COALESCE(seed_key, '') = '';

    CREATE UNIQUE INDEX IF NOT EXISTS idx_purchase_categories_seed_key
      ON purchase_categories(user_id, seed_key)
      WHERE seed_key IS NOT NULL AND seed_key <> '';
  `);
}

module.exports = { migratePurchaseCategoriesV712 };
