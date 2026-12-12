'use strict';

function hasColumn(db, table, column) {
  return db.prepare(`PRAGMA table_info(${table})`).all().some(row => row.name === column);
}

function addColumn(db, table, definition) {
  const name = definition.trim().split(/\s+/)[0];
  if (!hasColumn(db, table, name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${definition}`);
}

function migratePluggyUi07E(db) {
  addColumn(db, 'pluggy_items', "institution_name TEXT NOT NULL DEFAULT ''");
  addColumn(db, 'pluggy_items', "owner_name TEXT NOT NULL DEFAULT ''");
  addColumn(db, 'pluggy_items', "connector_image_url TEXT NOT NULL DEFAULT ''");
  addColumn(db, 'pluggy_accounts', "level TEXT NOT NULL DEFAULT ''");
}

module.exports = { migratePluggyUi07E };
