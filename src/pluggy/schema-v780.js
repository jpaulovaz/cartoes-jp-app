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

function migratePluggyV780(db) {
  if (!tableExists(db, 'pluggy_installment_groups') || !tableExists(db, 'pluggy_installment_members')) {
    throw new Error('Pluggy 7.8.0 exige as tabelas de famílias de parcelamento.');
  }

  // Preserve the strongest bank-side identity signals instead of reducing the
  // original purchase to calendar date only. Both fields are descriptive and
  // additive; existing rows remain valid until the next reconciliation fills them.
  addColumn(db, 'pluggy_installment_groups', 'card_last4', "TEXT NOT NULL DEFAULT ''");
  addColumn(db, 'pluggy_installment_groups', 'purchase_datetime', 'TEXT');
  addColumn(db, 'pluggy_installment_members', 'card_last4', "TEXT NOT NULL DEFAULT ''");
  addColumn(db, 'pluggy_installment_members', 'purchase_datetime', 'TEXT');

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_pluggy_installment_groups_identity_v780
      ON pluggy_installment_groups(user_id, item_id, account_id, card_last4, total_installments, purchase_datetime);
    CREATE INDEX IF NOT EXISTS idx_pluggy_installment_members_number_v780
      ON pluggy_installment_members(group_id, installment_number, competence_month);
  `);
}

module.exports = { migratePluggyV780 };
