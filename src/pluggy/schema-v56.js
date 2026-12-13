'use strict';

function tableExists(db, name) {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
}
function columns(db, table) {
  return new Set(db.prepare(`PRAGMA table_info("${String(table).replaceAll('"','""')}")`).all().map(row => row.name));
}
function addColumn(db, table, name, definition) {
  if (!columns(db, table).has(name)) db.exec(`ALTER TABLE "${table}" ADD COLUMN ${name} ${definition}`);
}

function migratePluggyV56(db) {
  if (!tableExists(db, 'pluggy_items')) throw new Error('Pluggy 5.6 exige a tabela pluggy_items.');

  addColumn(db, 'pluggy_items', 'institution_cnpj', "TEXT NOT NULL DEFAULT ''");
  addColumn(db, 'pluggy_items', 'institution_legal_name', "TEXT NOT NULL DEFAULT ''");
  addColumn(db, 'pluggy_items', 'institution_friendly_name', "TEXT NOT NULL DEFAULT ''");
  addColumn(db, 'pluggy_items', 'institution_custom_name', "TEXT NOT NULL DEFAULT ''");
  addColumn(db, 'pluggy_items', 'institution_logo_url', "TEXT NOT NULL DEFAULT ''");
  addColumn(db, 'pluggy_items', 'institution_name_source', "TEXT NOT NULL DEFAULT ''");
  addColumn(db, 'pluggy_items', 'institution_logo_source', "TEXT NOT NULL DEFAULT ''");
  addColumn(db, 'pluggy_items', 'institution_match_source', "TEXT NOT NULL DEFAULT ''");
  addColumn(db, 'pluggy_items', 'institution_match_confidence', 'REAL');
  addColumn(db, 'pluggy_items', 'institution_identity_updated_at', 'TEXT');

  db.exec(`
    CREATE TABLE IF NOT EXISTS pluggy_openfinance_directory_meta (
      id INTEGER PRIMARY KEY CHECK(id=1),
      fetched_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pluggy_openfinance_organisations (
      registration_number TEXT PRIMARY KEY,
      organisations_json TEXT NOT NULL,
      fetched_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pluggy_institution_logo_cache (
      source_url TEXT PRIMARY KEY,
      content_type TEXT NOT NULL,
      body BLOB NOT NULL,
      sha256 TEXT NOT NULL,
      fetched_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );
  `);
}

module.exports = { migratePluggyV56 };
