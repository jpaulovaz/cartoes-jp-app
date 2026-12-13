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

function migratePluggyV57(db) {
  for (const table of ['cards','pluggy_items','pluggy_accounts','pluggy_openfinance_organisations']) {
    if (!tableExists(db, table)) throw new Error(`Pluggy 5.7 exige a tabela ${table}.`);
  }

  // Manual directory selection is deliberately separate from the automatic
  // resolver and from the user's free-form display-name override.
  addColumn(db, 'pluggy_items', 'institution_manual_organisation_id', "TEXT NOT NULL DEFAULT ''");
  addColumn(db, 'pluggy_items', 'institution_manual_authorisation_server_id', "TEXT NOT NULL DEFAULT ''");
  addColumn(db, 'pluggy_items', 'institution_manual_registration_number', "TEXT NOT NULL DEFAULT ''");
  addColumn(db, 'pluggy_items', 'institution_manual_legal_name', "TEXT NOT NULL DEFAULT ''");
  addColumn(db, 'pluggy_items', 'institution_manual_friendly_name', "TEXT NOT NULL DEFAULT ''");
  addColumn(db, 'pluggy_items', 'institution_manual_logo_url', "TEXT NOT NULL DEFAULT ''");
  addColumn(db, 'pluggy_items', 'institution_manual_updated_at', 'TEXT');

  // Dynamic card presentation data. Billing dates remain in pluggy_bills.
  addColumn(db, 'pluggy_accounts', 'available_credit_limit_cents', 'INTEGER');

  // Manual cards may optionally store only the visible final four digits.
  addColumn(db, 'cards', 'last4', 'TEXT');
}

module.exports = { migratePluggyV57 };
