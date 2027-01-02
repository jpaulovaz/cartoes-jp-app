'use strict';

// 8.17.0: preserve the institution-reported total limit independently from
// the already persisted available limit. No existing card or bill is changed.
function migratePluggyV817(db) {
  const exists = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_accounts'").get();
  if (!exists) throw new Error('Missing pluggy_accounts for credit limit migration');
  const cols = new Set(db.prepare('PRAGMA table_info(pluggy_accounts)').all().map(row => row.name));
  if (!cols.has('credit_limit_cents')) db.exec('ALTER TABLE pluggy_accounts ADD COLUMN credit_limit_cents INTEGER');
}

module.exports = { migratePluggyV817 };
