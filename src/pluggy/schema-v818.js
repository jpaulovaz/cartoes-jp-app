'use strict';

// 8.18.0: bank-reported MAIN/ADDITIONAL classification for CREDIT accounts.
// No local card ownership, transactions, purchases or financial history changes.
function migratePluggyV818(db) {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_accounts'").get()) {
    throw new Error('Missing pluggy_accounts for card holder classification migration');
  }
  const columns = new Set(db.prepare('PRAGMA table_info(pluggy_accounts)').all().map(row => row.name));
  if (!columns.has('holder_type')) db.exec('ALTER TABLE pluggy_accounts ADD COLUMN holder_type TEXT');
}
module.exports = { migratePluggyV818 };
