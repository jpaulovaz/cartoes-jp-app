'use strict';

function tableExists(db, name) {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
}

function migratePluggyV711(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS pluggy_category_catalog (
      category_id TEXT PRIMARY KEY,
      description TEXT NOT NULL DEFAULT '',
      description_translated TEXT NOT NULL DEFAULT '',
      parent_id TEXT,
      parent_description TEXT,
      fetched_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_pluggy_category_catalog_parent
      ON pluggy_category_catalog(parent_id, category_id);

    CREATE TABLE IF NOT EXISTS pluggy_category_mappings (
      user_id INTEGER NOT NULL,
      category_id TEXT NOT NULL,
      purchase_category_id INTEGER NOT NULL,
      mapping_source TEXT NOT NULL DEFAULT 'pluggy_translation',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, category_id),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE INDEX IF NOT EXISTS idx_pluggy_category_mappings_purchase
      ON pluggy_category_mappings(user_id, purchase_category_id, category_id);
  `);
}

module.exports = { migratePluggyV711 };
