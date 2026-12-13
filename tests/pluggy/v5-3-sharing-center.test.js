'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {migratePluggyL52}=require('../../src/pluggy/schema-l5-2');
const {migratePluggyL61}=require('../../src/pluggy/schema-l6-1');
const {migratePluggyFin07C1}=require('../../src/pluggy/schema-fin07c1');
const {createShareService}=require('../../src/pluggy/sharing-l5-2');
const root=path.resolve(__dirname,'../..');

function setup(){
  const db=new DatabaseSync(':memory:');
  db.transaction=fn=>(...args)=>{db.exec('BEGIN');try{const out=fn(...args);db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}};
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,email TEXT,status TEXT);
    CREATE TABLE people(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,active INTEGER,status TEXT,profile_kind TEXT,is_owner INTEGER);
    CREATE TABLE friendships(user_low_id INTEGER,user_high_id INTEGER,status TEXT);
    CREATE TABLE person_app_links(owner_user_id INTEGER,person_id INTEGER,linked_user_id INTEGER);
    CREATE TABLE cards(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,close_day INTEGER,due_day INTEGER,active INTEGER,holiday_scope TEXT,brand TEXT,created_at TEXT);
    CREATE TABLE pluggy_items(user_id INTEGER,item_id TEXT,label TEXT DEFAULT '',institution_name TEXT DEFAULT '',PRIMARY KEY(user_id,item_id));
    CREATE TABLE pluggy_accounts(user_id INTEGER,item_id TEXT,account_id TEXT,name TEXT,PRIMARY KEY(user_id,item_id,account_id));
    CREATE TABLE pluggy_account_links(user_id INTEGER,item_id TEXT,account_id TEXT,card_id INTEGER,PRIMARY KEY(user_id,item_id,account_id));
    CREATE TABLE pluggy_transactions(user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,card_last4 TEXT,PRIMARY KEY(user_id,item_id,account_id,transaction_id));
    CREATE TABLE pluggy_card_endings(user_id INTEGER,item_id TEXT,account_id TEXT,last4 TEXT,classification TEXT,person_id INTEGER,manually_added INTEGER,updated_at TEXT,PRIMARY KEY(user_id,item_id,account_id,last4));
    CREATE TABLE transactions(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,card_id INTEGER,txn_date TEXT,description TEXT,amount_cents INTEGER,card_number TEXT,raw_json TEXT,due_month INTEGER,due_year INTEGER,created_at TEXT);
    CREATE TABLE allocations(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,transaction_id INTEGER,person_id INTEGER,share_cents INTEGER,created_at TEXT);
    CREATE TABLE pluggy_financial_links(user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,local_txn_id INTEGER,state TEXT,bank_status TEXT);
  `);
  db.prepare("INSERT INTO users VALUES(1,'Titular','titular@example.test','active')").run();
  db.prepare("INSERT INTO users VALUES(2,'Destino','destino@example.test','active')").run();
  db.prepare("INSERT INTO people VALUES(11,1,'Destino local',1,'active','contact',0)").run();
  db.prepare("INSERT INTO people VALUES(21,2,'Eu destino',1,'active','self',1)").run();
  db.prepare('INSERT INTO person_app_links VALUES(1,11,2)').run();
  db.prepare("INSERT INTO friendships VALUES(1,2,'active')").run();
  db.prepare("INSERT INTO cards VALUES(100,1,'Inter BLACK',20,28,1,'BR','MASTERCARD','x')").run();
  db.prepare("INSERT INTO cards VALUES(200,2,'Cartão destino',10,18,1,'BR','MASTERCARD','x')").run();
  db.prepare("INSERT INTO pluggy_items VALUES(1,'item-1','Banco Inter','Banco Inter')").run();
  db.prepare("INSERT INTO pluggy_accounts VALUES(1,'item-1','account-1','BLACK')").run();
  db.prepare("INSERT INTO pluggy_account_links VALUES(1,'item-1','account-1',100)").run();
  db.prepare("INSERT INTO pluggy_card_endings VALUES(1,'item-1','account-1','7125','card',11,0,'2026-12-11T00:00:00Z')").run();
  migratePluggyL52(db);migratePluggyL61(db);migratePluggyFin07C1(db);
  return {db,shares:createShareService(db)};
}

test('5.3 central lists relevant outgoing shares and hides terminal history at route level',()=>{
  const {db,shares}=setup();
  try{
    const invite=shares.invite(1,'item-1','account-1','7125',11);
    let outgoing=shares.listOutgoing(1);
    assert.equal(outgoing.length,1);
    assert.equal(outgoing[0].status,'pending');
    assert.equal(outgoing[0].recipient_name,'Destino');
    shares.respond(2,invite.id,{action:'accept',scope:'all',recipient_card_mode:'existing',recipient_card_id:200});
    outgoing=shares.listOutgoing(1);
    assert.equal(outgoing[0].status,'accepted');
    shares.revoke(1,invite.id);
    outgoing=shares.listOutgoing(1);
    assert.equal(outgoing[0].status,'revoked');
  } finally {db.close();}
});

test('5.3 sharing center UI has received/sent sections and explicit confirmation dialogs',()=>{
  const main=fs.readFileSync(path.join(root,'views/pluggy.ejs'),'utf8');
  const center=fs.readFileSync(path.join(root,'views/pluggy-shares.ejs'),'utf8');
  const routes=fs.readFileSync(path.join(root,'src/pluggy/routes.js'),'utf8');
  assert.match(main,/hasRelevantShares/);
  assert.match(main,/Gerenciar compartilhamentos/);
  assert.doesNotMatch(main,/Cartões compartilhados comigo/);
  assert.match(center,/Central de compartilhamentos/);
  assert.match(center,/>Recebidos</);
  assert.match(center,/>Enviados</);
  assert.match(center,/data-share-stop-form/);
  assert.match(center,/showActionDialog/);
  assert.match(center,/Cancelar convite/);
  assert.match(center,/Interromper compartilhamento/);
  assert.match(routes,/listOutgoing/);
  assert.match(routes,/if\(!incomingShares\.length&&!outgoingShares\.length\)return res\.redirect\('\/pluggy'\)/);
});
