'use strict';

// Indice aditivo para reconhecer uma identidade bancaria entre diferentes Items
// sem varrer todas as compras do usuario a cada importacao.
function migratePluggyV734(db){
  if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_financial_links'").get())
    throw new Error('Pluggy 7.3.4 exige pluggy_financial_links.');
  if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='transactions'").get())
    throw new Error('Pluggy 7.3.4 exige transactions.');
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_pluggy_financial_bank_identity
      ON pluggy_financial_links(user_id,account_id,transaction_id,state);
    CREATE INDEX IF NOT EXISTS idx_txn_duplicate_lookup
      ON transactions(user_id,card_id,txn_date,amount_cents,due_year,due_month);
  `);
}
module.exports={migratePluggyV734};
