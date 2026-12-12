'use strict';
// New nullable fields preserve Pluggy's raw meanings; no financial rows touched.
function migratePluggyL4A(db){
  const table=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_transactions'").get();
  if(!table)throw new Error('L4A exige a tabela pluggy_transactions.');
  const found=new Set(db.prepare('PRAGMA table_info(pluggy_transactions)').all().map(x=>x.name));
  for(const name of ['purchase_date','transaction_datetime','bill_post_date']){
    if(!found.has(name)) db.exec(`ALTER TABLE pluggy_transactions ADD COLUMN ${name} TEXT`);
  }
}
module.exports={migratePluggyL4A};
