'use strict';
/**
 * L4: audited bank-origin links/tombstones. The financial row remains in the
 * AcerttaPay transactions table. DB triggers reject financial mutation via
 * legacy edit/bulk/automation flows even if a route is accidentally missed.
 * Allocation entries are intentionally not protected: people attribution is local.
 */
function migratePluggyL4(db){
  for(const name of ['transactions','allocations','closed_months','pluggy_import_policies','pluggy_transactions','pluggy_card_endings']){
    if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name))throw new Error('Pluggy L4 exige '+name);
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS pluggy_financial_links (
      user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      transaction_id TEXT NOT NULL,
      local_txn_id INTEGER,
      state TEXT NOT NULL CHECK(state IN ('active','user_deleted','bank_deleted')),
      bank_status TEXT NOT NULL CHECK(bank_status IN ('PENDING','POSTED')),
      kind TEXT NOT NULL,
      source_digest TEXT NOT NULL,
      imported_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      PRIMARY KEY(user_id,item_id,account_id,transaction_id),
      UNIQUE(local_txn_id),
      CHECK ((state='active' AND local_txn_id IS NOT NULL) OR (state<>'active' AND local_txn_id IS NULL))
    );
    CREATE INDEX IF NOT EXISTS idx_pluggy_financial_user_item
      ON pluggy_financial_links(user_id,item_id,state);
    CREATE INDEX IF NOT EXISTS idx_pluggy_financial_txn
      ON pluggy_financial_links(user_id,local_txn_id);
    CREATE TRIGGER IF NOT EXISTS trg_pluggy_l4_no_finance_edit
    BEFORE UPDATE ON transactions
    WHEN EXISTS(SELECT 1 FROM pluggy_financial_links p
                WHERE p.user_id=OLD.user_id AND p.local_txn_id=OLD.id AND p.state='active')
       AND (
         NEW.id IS NOT OLD.id OR NEW.created_at IS NOT OLD.created_at OR
         NEW.user_id IS NOT OLD.user_id OR NEW.import_id IS NOT OLD.import_id OR
         NEW.card_id IS NOT OLD.card_id OR NEW.txn_date IS NOT OLD.txn_date OR
         NEW.description IS NOT OLD.description OR NEW.amount_cents IS NOT OLD.amount_cents OR
         NEW.card_number IS NOT OLD.card_number OR NEW.due_month IS NOT OLD.due_month OR
         NEW.due_year IS NOT OLD.due_year OR NEW.parent_txn_id IS NOT OLD.parent_txn_id OR
         NEW.recurring_rule_id IS NOT OLD.recurring_rule_id OR
         NEW.purchase_category_id IS NOT OLD.purchase_category_id OR NEW.raw_json IS NOT OLD.raw_json
       )
    BEGIN SELECT RAISE(ABORT,'PLUGGY_FINANCIAL_IMMUTABLE'); END;
    CREATE TRIGGER IF NOT EXISTS trg_pluggy_l4_no_bulk_delete
    BEFORE DELETE ON transactions
    WHEN EXISTS(SELECT 1 FROM pluggy_financial_links p
                WHERE p.user_id=OLD.user_id AND p.local_txn_id=OLD.id AND p.state='active')
    BEGIN SELECT RAISE(ABORT,'PLUGGY_INDIVIDUAL_DELETE_ONLY'); END;
  `);
}
module.exports={migratePluggyL4};
