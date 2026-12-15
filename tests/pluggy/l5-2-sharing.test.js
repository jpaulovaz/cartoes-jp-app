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

function setup(){
  const db=new DatabaseSync(':memory:');
  db.transaction=fn=>(...args)=>{db.exec('BEGIN');try{const out=fn(...args);db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}};
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,email TEXT,status TEXT);
    CREATE TABLE people(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,active INTEGER,status TEXT,profile_kind TEXT,is_owner INTEGER);
    CREATE TABLE friendships(user_low_id INTEGER,user_high_id INTEGER,status TEXT);
    CREATE TABLE person_app_links(owner_user_id INTEGER,person_id INTEGER,linked_user_id INTEGER);
    CREATE TABLE cards(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,close_day INTEGER,due_day INTEGER,active INTEGER,holiday_scope TEXT,brand TEXT,created_at TEXT);
    CREATE TABLE pluggy_items(user_id INTEGER,item_id TEXT,PRIMARY KEY(user_id,item_id));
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
  db.prepare("INSERT INTO users VALUES(3,'Terceiro','terceiro@example.test','active')").run();
  db.prepare("INSERT INTO people VALUES(1,1,'Eu',1,'active','self',1)").run();
  db.prepare("INSERT INTO people VALUES(11,1,'Destino local',1,'active','contact',0)").run();
  db.prepare("INSERT INTO people VALUES(12,1,'Terceiro local',1,'active','contact',0)").run();
  db.prepare("INSERT INTO people VALUES(21,2,'Eu destino',1,'active','self',1)").run();
  db.prepare("INSERT INTO person_app_links VALUES(1,11,2)").run();
  db.prepare("INSERT INTO person_app_links VALUES(1,12,3)").run();
  db.prepare("INSERT INTO friendships VALUES(1,2,'active')").run();
  db.prepare("INSERT INTO friendships VALUES(1,3,'blocked')").run();
  db.prepare("INSERT INTO cards VALUES(100,1,'Inter BLACK',20,28,1,'BR','MASTERCARD','x')").run();
  db.prepare("INSERT INTO cards VALUES(200,2,'Cartão destino',10,18,1,'BR','MASTERCARD','x')").run();
  db.prepare("INSERT INTO pluggy_items VALUES(1,'item-1')").run();
  db.prepare("INSERT INTO pluggy_accounts VALUES(1,'item-1','account-1','BLACK')").run();
  db.prepare("INSERT INTO pluggy_account_links VALUES(1,'item-1','account-1',100)").run();
  db.prepare("INSERT INTO pluggy_transactions VALUES(1,'item-1','account-1','remote-old','7125')").run();
  db.prepare("INSERT INTO pluggy_card_endings VALUES(1,'item-1','account-1','7125','card',11,0,'2026-12-11T00:00:00Z')").run();
  db.prepare("INSERT INTO pluggy_card_endings VALUES(1,'item-1','account-1','0402','card',12,0,'2026-12-11T00:00:00Z')").run();
  db.prepare("INSERT INTO transactions(id,user_id,card_id,txn_date,description,amount_cents,card_number,raw_json,due_month,due_year,created_at) VALUES(501,1,100,'2026-12-10','Compra antiga',6000,'7125','{}',12,2026,'x')").run();
  db.prepare("INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(1,501,11,6000,'x')").run();
  db.prepare("INSERT INTO pluggy_financial_links VALUES(1,'item-1','account-1','remote-old',501,'active','POSTED')").run();
  migratePluggyL52(db);migratePluggyL61(db);migratePluggyFin07C1(db);
  const events=[];
  const service=createShareService(db,{notifyShareEvent:e=>events.push(e)});
  return {db,service,events};
}
function codeOf(fn){try{fn();return null;}catch(e){return e.code||e.message;}}
function shadows(db,userId=2){return db.prepare(`SELECT l.*,t.description,t.amount_cents,t.card_id,t.due_month,t.due_year
  FROM pluggy_shared_financial_links l JOIN transactions t ON t.user_id=l.recipient_user_id AND t.id=l.recipient_local_txn_id
  WHERE l.recipient_user_id=? AND l.state='active' ORDER BY l.id`).all(userId);}


test('L5.2/FIN-07C1 requires active friendship, explicit acceptance and a recipient card',()=>{
  const {db,service,events}=setup();
  try{
    assert.equal(codeOf(()=>service.invite(1,'item-1','account-1','0402',12)),'L52_ACTIVE_FRIEND_REQUIRED');
    assert.deepEqual(service.candidates(1).map(x=>x.person_id),[11]);
    const share=service.invite(1,'item-1','account-1','7125',11);
    assert.equal(share.status,'pending');assert.equal(events.at(-1).kind,'invite');
    assert.equal(codeOf(()=>service.respond(3,share.id,{action:'accept',scope:'all',recipient_card_id:200})),'L52_SHARE_NOT_FOUND');
    assert.equal(codeOf(()=>service.respond(2,share.id,{action:'accept',scope:'all'})),'SHARED_CARD_REQUIRED');
    const accepted=service.respond(2,share.id,{action:'accept',scope:'all',recipient_card_mode:'existing',recipient_card_id:200});
    assert.equal(accepted.status,'accepted');assert.equal(accepted.scope,'all');assert.equal(Number(accepted.recipient_card_id),200);
    assert.equal(events.at(-1).kind,'accepted');
    const rows=shadows(db);assert.equal(rows.length,1);assert.equal(rows[0].description,'Compra antiga');assert.equal(rows[0].amount_cents,6000);assert.equal(rows[0].card_id,200);
    assert.equal(service.listSharedRowsForRecipient(2,12,2026,{}).length,0,'ledger virtual antigo deve permanecer vazio para nao duplicar a compra local');
    assert.equal(codeOf(()=>service.revoke(2,share.id)),'L52_SHARE_NOT_FOUND');
    service.revoke(1,share.id);assert.equal(shadows(db).length,0);
  } finally {db.close();}
});

test('recipient can leave accepted share, projections leave totals and owner can invite again',()=>{
  const {db,service,events}=setup();
  try{
    const pending=service.invite(1,'item-1','account-1','7125',11);
    service.respond(2,pending.id,{action:'accept',scope:'all',recipient_card_mode:'existing',recipient_card_id:200});
    assert.equal(shadows(db).length,1);
    const left=service.leave(2,pending.id);assert.equal(left.status,'revoked');assert.equal(events.at(-1).kind,'left');assert.equal(shadows(db).length,0);
    assert.equal(codeOf(()=>service.leave(1,pending.id)),'L52_SHARE_NOT_FOUND');
    assert.equal(service.invite(1,'item-1','account-1','7125',11).status,'pending');
  } finally {db.close();}
});

test('sharing keeps the five scope choices and never stores an import mode',()=>{
  const {db,service}=setup();
  try{
    const tableCols=db.prepare("PRAGMA table_info('pluggy_card_ending_shares')").all().map(x=>x.name);
    assert.equal(tableCols.includes('mode'),false);assert.equal(tableCols.includes('recipient_card_id'),true);
    for(const scope of ['current','all','next','new','custom']){
      const pending=service.invite(1,'item-1','account-1','7125',11);
      const input={action:'accept',scope,recipient_card_mode:'existing',recipient_card_id:200};
      if(scope==='current'||scope==='next')input.reference_month='2026-12';
      if(scope==='custom')input.initial_month='2027-02';
      const accepted=service.respond(2,pending.id,input);assert.equal(accepted.scope,scope);
      if(scope==='current')assert.equal(accepted.start_month,'2026-12');
      if(scope==='next')assert.equal(accepted.start_month,'2027-01');
      if(scope==='custom')assert.equal(accepted.start_month,'2027-02');
      service.revoke(1,pending.id);
    }
  } finally {db.close();}
});

test('new-only baseline excludes old remote IDs and materializes later assigned purchases locally',()=>{
  const {db,service}=setup();
  try{
    const pending=service.invite(1,'item-1','account-1','7125',11);
    service.respond(2,pending.id,{action:'accept',scope:'new',recipient_card_mode:'existing',recipient_card_id:200});
    assert.equal(shadows(db).length,0);
    db.prepare("INSERT INTO pluggy_transactions VALUES(1,'item-1','account-1','remote-new','7125')").run();
    db.prepare("INSERT INTO transactions(id,user_id,card_id,txn_date,description,amount_cents,card_number,raw_json,due_month,due_year,created_at) VALUES(502,1,100,'2026-12-11','Compra nova',2500,'7125','{}',12,2026,'x')").run();
    db.prepare("INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(1,502,11,2500,'x')").run();
    db.prepare("INSERT INTO pluggy_financial_links VALUES(1,'item-1','account-1','remote-new',502,'active','PENDING')").run();
    service.syncShare(pending.id);
    const rows=shadows(db);assert.equal(rows.length,1);assert.equal(rows[0].description,'Compra nova');assert.equal(rows[0].amount_cents,2500);
    db.prepare("DELETE FROM person_app_links WHERE owner_user_id=1 AND person_id=11 AND linked_user_id=2").run();
    service.syncShare(pending.id);assert.equal(shadows(db).length,0);
  } finally {db.close();}
});

test('custom scope materializes only eligible competence into recipient financial flow',()=>{
  const {db,service}=setup();
  try{
    db.prepare("INSERT INTO pluggy_transactions VALUES(1,'item-1','account-1','remote-future','7125')").run();
    db.prepare("INSERT INTO transactions(id,user_id,card_id,txn_date,description,amount_cents,card_number,raw_json,due_month,due_year,created_at) VALUES(503,1,100,'2027-02-02','Compra futura',3100,'7125','{}',2,2027,'x')").run();
    db.prepare("INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(1,503,11,3100,'x')").run();
    db.prepare("INSERT INTO pluggy_financial_links VALUES(1,'item-1','account-1','remote-future',503,'active','POSTED')").run();
    const pending=service.invite(1,'item-1','account-1','7125',11);
    service.respond(2,pending.id,{action:'accept',scope:'custom',initial_month:'2027-02',recipient_card_mode:'existing',recipient_card_id:200});
    const rows=shadows(db);assert.equal(rows.length,1);assert.equal(rows[0].description,'Compra futura');assert.equal(rows[0].due_month,2);assert.equal(rows[0].due_year,2027);
  } finally {db.close();}
});

test('sharing UI asks for local card and removes legacy read-only wording',()=>{
  const {getMessageCatalogByKey}=require('../../src/messageCatalog');
  for(const key of ['notification.pluggy.share.invite','notification.pluggy.share.accepted','notification.pluggy.share.rejected','notification.pluggy.share.revoked','notification.pluggy.share.left']){
    const entry=getMessageCatalogByKey(key);assert.equal(entry.category,'Pluggy');assert.equal(entry.channel,'Central de avisos do app + Push');
  }
  const shares=fs.readFileSync(path.join(__dirname,'../../views/pluggy-shares.ejs'),'utf8');
  const month=fs.readFileSync(path.join(__dirname,'../../views/month.ejs'),'utf8');
  for(const label of ['Fatura atual e futuras','Todo o histórico disponível','Próxima fatura e futuras','Somente novas transações após ativação','Escolher a fatura inicial']) assert.match(shares,new RegExp(label));
  assert.doesNotMatch(shares,/name=["']mode["']/);assert.match(shares,/recipient_card_id/);assert.match(shares,/Criar um cartão novo/);
  assert.match(month,/Importada via Pluggy/);assert.match(month,/Compartilhada por/);assert.match(month,/shared_pluggy/);
  assert.doesNotMatch(month,/Compartilhada via Pluggy/);assert.doesNotMatch(month,/Esta compra foi atribuída a você por/);
});
