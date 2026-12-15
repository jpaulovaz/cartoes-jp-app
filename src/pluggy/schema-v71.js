'use strict';

function tableExists(db, name) {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
}

function columns(db, table) {
  const safe = String(table).replaceAll('"', '""');
  return new Set(db.prepare(`PRAGMA table_info("${safe}")`).all().map((row) => row.name));
}

function addColumn(db, table, name, definition) {
  if (!columns(db, table).has(name)) db.exec(`ALTER TABLE "${String(table).replaceAll('"', '""')}" ADD COLUMN ${name} ${definition}`);
}

function relaxPluggyCategoryWriteGuard(db) {
  if (!['transactions', 'pluggy_financial_links', 'pluggy_financial_write_guards'].every((name) => tableExists(db, name))) return;

  // Categoria e uma classificacao local editavel. Os demais dados financeiros
  // continuam protegidos e so podem ser alterados pela reconciliacao autorizada.
  db.exec(`
    DROP TRIGGER IF EXISTS trg_pluggy_l4_no_finance_edit;
    CREATE TRIGGER trg_pluggy_l4_no_finance_edit
    BEFORE UPDATE ON transactions
    WHEN EXISTS(SELECT 1 FROM pluggy_financial_links p
                WHERE p.user_id=OLD.user_id AND p.local_txn_id=OLD.id AND p.state='active')
       AND NOT EXISTS(SELECT 1 FROM pluggy_financial_write_guards g
                WHERE g.user_id=OLD.user_id AND g.local_txn_id=OLD.id)
       AND (
         NEW.id IS NOT OLD.id OR NEW.created_at IS NOT OLD.created_at OR
         NEW.user_id IS NOT OLD.user_id OR NEW.import_id IS NOT OLD.import_id OR
         NEW.card_id IS NOT OLD.card_id OR NEW.txn_date IS NOT OLD.txn_date OR
         NEW.description IS NOT OLD.description OR NEW.amount_cents IS NOT OLD.amount_cents OR
         NEW.card_number IS NOT OLD.card_number OR NEW.due_month IS NOT OLD.due_month OR
         NEW.due_year IS NOT OLD.due_year OR NEW.parent_txn_id IS NOT OLD.parent_txn_id OR
         NEW.recurring_rule_id IS NOT OLD.recurring_rule_id OR NEW.raw_json IS NOT OLD.raw_json
       )
    BEGIN SELECT RAISE(ABORT,'PLUGGY_FINANCIAL_IMMUTABLE'); END;
  `);
}

function migratePluggyV71(db) {
  if (!tableExists(db, 'pluggy_transactions')) {
    throw new Error('Pluggy 7.1 exige a tabela pluggy_transactions.');
  }

  // Taxonomia original da Pluggy: metadado descritivo, sem substituir escolhas
  // manuais feitas pelo usuario nas compras locais.
  addColumn(db, 'pluggy_transactions', 'category_name', 'TEXT');
  addColumn(db, 'pluggy_transactions', 'category_id', 'TEXT');
  relaxPluggyCategoryWriteGuard(db);
}

module.exports = { migratePluggyV71 };
