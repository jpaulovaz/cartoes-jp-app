'use strict';

function tableExists(db,name){
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
}
function columns(db,table){return new Set(db.prepare(`PRAGMA table_info("${String(table).replaceAll('"','""')}")`).all().map(x=>x.name));}
function addColumn(db,table,name,definition){
  if(!columns(db,table).has(name))db.exec(`ALTER TABLE "${table}" ADD COLUMN ${name} ${definition}`);
}
function migratePluggyL5(db){
  for(const name of ['pluggy_items','pluggy_sync_runs','pluggy_import_policies','pluggy_financial_links','pluggy_transactions','transactions','allocations','closed_months']){
    if(!tableExists(db,name))throw new Error('Pluggy L5 exige a tabela existente: '+name);
  }

  addColumn(db,'pluggy_items','auto_sync_enabled','INTEGER NOT NULL DEFAULT 1 CHECK(auto_sync_enabled IN (0,1))');
  addColumn(db,'pluggy_items','next_sync_at','TEXT');
  addColumn(db,'pluggy_items','last_reconciled_at','TEXT');
  addColumn(db,'pluggy_items','last_import_at','TEXT');
  addColumn(db,'pluggy_import_policies','activated_at','TEXT');
  addColumn(db,'pluggy_sync_runs','trigger_kind',"TEXT NOT NULL DEFAULT 'manual'");
  addColumn(db,'pluggy_sync_runs','imported_count','INTEGER NOT NULL DEFAULT 0');
  addColumn(db,'pluggy_sync_runs','updated_count','INTEGER NOT NULL DEFAULT 0');
  addColumn(db,'pluggy_sync_runs','confirmed_count','INTEGER NOT NULL DEFAULT 0');
  addColumn(db,'pluggy_sync_runs','removed_count','INTEGER NOT NULL DEFAULT 0');
  addColumn(db,'pluggy_sync_runs','review_count','INTEGER NOT NULL DEFAULT 0');

  db.exec(`
    CREATE TABLE IF NOT EXISTS pluggy_remote_absences (
      user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      transaction_id TEXT NOT NULL,
      missing_streak INTEGER NOT NULL DEFAULT 1 CHECK(missing_streak >= 1),
      first_missing_at TEXT NOT NULL,
      last_missing_at TEXT NOT NULL,
      PRIMARY KEY(user_id,item_id,account_id,transaction_id)
    );
    CREATE INDEX IF NOT EXISTS idx_pluggy_absence_user_item
      ON pluggy_remote_absences(user_id,item_id,missing_streak);

    CREATE TABLE IF NOT EXISTS pluggy_reconciliation_queue (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      transaction_id TEXT NOT NULL,
      local_txn_id INTEGER,
      issue_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved','ignored')),
      source_digest TEXT,
      details_json TEXT NOT NULL DEFAULT '{}',
      detected_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      resolved_at TEXT,
      UNIQUE(user_id,item_id,account_id,transaction_id,issue_type)
    );
    CREATE INDEX IF NOT EXISTS idx_pluggy_reconciliation_open
      ON pluggy_reconciliation_queue(user_id,item_id,status,updated_at DESC);

    CREATE TABLE IF NOT EXISTS pluggy_audit_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      transaction_id TEXT NOT NULL,
      local_txn_id INTEGER,
      event_type TEXT NOT NULL,
      before_json TEXT,
      after_json TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_pluggy_audit_user_item
      ON pluggy_audit_events(user_id,item_id,id DESC);

    CREATE TABLE IF NOT EXISTS pluggy_financial_write_guards (
      user_id INTEGER NOT NULL,
      local_txn_id INTEGER NOT NULL,
      token TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY(user_id,local_txn_id)
    );
  `);

  // Trusted L5 reconciliation writes are authorized only inside the same SQLite
  // transaction through the ephemeral guard table. A crash rolls the guard back.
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
         NEW.recurring_rule_id IS NOT OLD.recurring_rule_id OR
         NEW.purchase_category_id IS NOT OLD.purchase_category_id OR NEW.raw_json IS NOT OLD.raw_json
       )
    BEGIN SELECT RAISE(ABORT,'PLUGGY_FINANCIAL_IMMUTABLE'); END;
  `);

  // Existing L4 installations that already imported a bank transaction have
  // already completed the explicit first financial confirmation.
  const now=new Date().toISOString();
  const policies=db.prepare(`SELECT p.user_id,p.item_id,p.mode,p.activated_at
    FROM pluggy_import_policies p JOIN pluggy_items i ON i.user_id=p.user_id AND i.item_id=p.item_id`).all();
  const hasLinks=db.prepare(`SELECT MAX(imported_at) AS imported_at FROM pluggy_financial_links
    WHERE user_id=? AND item_id=?`);
  const activate=db.prepare('UPDATE pluggy_import_policies SET activated_at=? WHERE user_id=? AND item_id=? AND activated_at IS NULL');
  const schedule=db.prepare('UPDATE pluggy_items SET next_sync_at=? WHERE user_id=? AND item_id=? AND next_sync_at IS NULL AND auto_sync_enabled=1');
  const firstNext=new Date(Date.now()+6*60*60*1000).toISOString();
  for(const p of policies){
    const linked=hasLinks.get(p.user_id,p.item_id)?.imported_at||null;
    const activatedAt=p.activated_at||linked;
    if(!p.activated_at&&linked)activate.run(linked,p.user_id,p.item_id);
    // Upgrade safety: never execute an inherited L4 connection immediately on
    // first L5 boot just because its last manual check is old. Give the owner a
    // full six-hour window after installation. Manual/unconfirmed policies stay unscheduled.
    if(activatedAt&&p.mode!=='manual')schedule.run(firstNext,p.user_id,p.item_id);
  }
}
module.exports={migratePluggyL5};
