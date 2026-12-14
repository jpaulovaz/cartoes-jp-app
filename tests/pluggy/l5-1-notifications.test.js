'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {migratePluggyL51}=require('../../src/pluggy/schema-l5-1');
const {createDiscoveryService}=require('../../src/pluggy/discovery-l5-1');
const {getMessageCatalogByKey}=require('../../src/messageCatalog');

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
  assert.match(many.defaultTitle,/novos movimentos via Pluggy/);
});

test('monthly UI identifies Pluggy origin accessibly and shows human invoice state',()=>{
  const month=fs.readFileSync(path.join(__dirname,'../../views/month.ejs'),'utf8');
  const txn=fs.readFileSync(path.join(__dirname,'../../views/txn.ejs'),'utf8');
  const diag=fs.readFileSync(path.join(__dirname,'../../views/pluggy-diagnostics.ejs'),'utf8')+fs.readFileSync(path.join(__dirname,'../../views/partials/pluggy/movements-panel.ejs'),'utf8');
  assert.match(month,/Importada via Pluggy/);assert.match(month,/Fatura Aberta/);assert.match(month,/Fatura Fechada/);
  assert.match(txn,/Via Pluggy/);assert.match(diag,/Fatura Aberta/);assert.match(diag,/Fatura Fechada/);
});
