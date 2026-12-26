'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {migratePluggyL51}=require('../../src/pluggy/schema-l5-1');
const {createDiscoveryService}=require('../../src/pluggy/discovery-l5-1');
const {getMessageCatalogByKey,syncMessageCatalogWithDatabase}=require('../../src/messageCatalog');

function dbFixture(){
  const db=new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE pluggy_items(user_id INTEGER,item_id TEXT,last_success_at TEXT);
    CREATE TABLE pluggy_sync_runs(id INTEGER PRIMARY KEY,user_id INTEGER,item_id TEXT);
    CREATE TABLE pluggy_transactions(
      user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,transaction_date TEXT,description TEXT,amount_cents INTEGER,type TEXT,status TEXT,operation_type TEXT,card_last4 TEXT,bill_id TEXT,forecast_month TEXT,installment_number INTEGER,total_installments INTEGER,purchase_date TEXT,transaction_datetime TEXT,bill_post_date TEXT
    );
  `);
  db.transaction=fn=>(...args)=>{db.exec('BEGIN');try{const out=fn(...args);db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}};
  return db;
}

test('L5.1 migration seeds current snapshot so upgrade does not notify old history',()=>{
  const db=dbFixture();try{
    db.prepare("INSERT INTO pluggy_transactions(user_id,item_id,account_id,transaction_id,description,amount_cents,status) VALUES(1,'i','a','old','ANTIGA',1000,'POSTED')").run();
    migratePluggyL51(db);migratePluggyL51(db);
    const service=createDiscoveryService(db);
    assert.equal(service.capture(1,'i',1).length,0);
    db.prepare("INSERT INTO pluggy_transactions(user_id,item_id,account_id,transaction_id,description,amount_cents,status) VALUES(1,'i','a','new','NOVA',2000,'PENDING')").run();
    const found=service.capture(1,'i',2);
    assert.equal(found.length,1);assert.equal(found[0].transaction_id,'new');
    assert.equal(service.capture(1,'i',3).length,0);
  }finally{db.close();}
});

test('Pluggy discovery messages exist in the customizable message catalog',()=>{
  const one=getMessageCatalogByKey('notification.pluggy.new.single');
  const many=getMessageCatalogByKey('notification.pluggy.new.multi');
  assert.equal(one.category,'Pluggy');assert.equal(many.category,'Pluggy');
  assert.match(many.defaultTitle,/novas transações via Pluggy/);
});


test('Pluggy message catalog migrates the legacy movement-count placeholder without losing customization',()=>{
  const db=new DatabaseSync(':memory:');
  db.transaction=fn=>(...args)=>{db.exec('BEGIN');try{const out=fn(...args);db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}};
  try{
    db.exec('CREATE TABLE users(id INTEGER PRIMARY KEY);');
    syncMessageCatalogWithDatabase(db);
    db.prepare("UPDATE message_templates SET custom_title=?,custom_body=? WHERE message_key='notification.pluggy.new.multi'")
      .run('{n_movimentos} novidades','Recebi {n_movimentos} itens.');
    syncMessageCatalogWithDatabase(db);
    const row=db.prepare("SELECT custom_title,custom_body FROM message_templates WHERE message_key='notification.pluggy.new.multi'").get();
    assert.equal(row.custom_title,'{n_transacoes} novidades');
    assert.equal(row.custom_body,'Recebi {n_transacoes} itens.');
  }finally{db.close();}
});

test('monthly UI identifies Pluggy origin accessibly and shows human invoice state',()=>{
  const month=(fs.readFileSync(path.join(__dirname,'../../views/month.ejs'),'utf8') + fs.readFileSync(path.join(__dirname,'../../views/partials/month-ledger-rows.ejs'),'utf8'));
  const diag=fs.readFileSync(path.join(__dirname,'../../views/pluggy-diagnostics.ejs'),'utf8')+fs.readFileSync(path.join(__dirname,'../../views/partials/pluggy/movements-panel.ejs'),'utf8');
  assert.match(month,/Importada via Pluggy/);assert.match(month,/Fatura Aberta/);assert.match(month,/Fatura Fechada/);
  assert.match(month,/Via Pluggy/);assert.match(diag,/Fatura Aberta/);assert.match(diag,/Fatura Fechada/);
});
