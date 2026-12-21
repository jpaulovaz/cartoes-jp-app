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
const {createLinkService}=require('../../src/pluggy/links');
const root=path.join(__dirname,'../..');
const read=rel=>fs.readFileSync(path.join(root,rel),'utf8');

function tx(db,fn){db.exec('BEGIN');try{const out=fn();db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}}
function setup(){
  const db=new DatabaseSync(':memory:');
  db.transaction=fn=>(...args)=>tx(db,()=>fn(...args));
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,email TEXT,status TEXT);
    CREATE TABLE people(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,active INTEGER,status TEXT,profile_kind TEXT,is_owner INTEGER);
    CREATE TABLE friendships(user_low_id INTEGER,user_high_id INTEGER,status TEXT);
    CREATE TABLE person_app_links(owner_user_id INTEGER,person_id INTEGER,linked_user_id INTEGER);
    CREATE TABLE cards(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,brand TEXT,close_day INTEGER,due_day INTEGER,active INTEGER,holiday_scope TEXT,created_at TEXT);
    CREATE TABLE pluggy_items(user_id INTEGER,item_id TEXT,PRIMARY KEY(user_id,item_id));
    CREATE TABLE pluggy_accounts(user_id INTEGER,item_id TEXT,account_id TEXT,name TEXT,last4 TEXT,brand TEXT,account_status TEXT,additional_cards_json TEXT,PRIMARY KEY(user_id,item_id,account_id));
    CREATE TABLE pluggy_account_links(user_id INTEGER,item_id TEXT,account_id TEXT,card_id INTEGER,PRIMARY KEY(user_id,item_id,account_id));
    CREATE TABLE pluggy_card_endings(user_id INTEGER,item_id TEXT,account_id TEXT,last4 TEXT,classification TEXT,person_id INTEGER,manually_added INTEGER,updated_at TEXT,PRIMARY KEY(user_id,item_id,account_id,last4));
    CREATE TABLE pluggy_transactions(user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,card_last4 TEXT,type TEXT,transaction_date TEXT,PRIMARY KEY(user_id,item_id,account_id,transaction_id));
    CREATE TABLE transactions(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,card_id INTEGER,txn_date TEXT,description TEXT,amount_cents INTEGER,card_number TEXT,raw_json TEXT,due_month INTEGER,due_year INTEGER,created_at TEXT);
    CREATE TABLE allocations(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,transaction_id INTEGER,person_id INTEGER,share_cents INTEGER,created_at TEXT);
    CREATE TABLE pluggy_financial_links(user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,local_txn_id INTEGER,state TEXT,bank_status TEXT);
  `);
  db.prepare("INSERT INTO users VALUES(1,'Titular','titular@test','active')").run();
  db.prepare("INSERT INTO users VALUES(2,'Irmã','irma@test','active')").run();
  db.prepare("INSERT INTO people VALUES(11,1,'Irmã',1,'active','contact',0)").run();
  db.prepare("INSERT INTO people VALUES(12,1,'Outro',1,'active','contact',0)").run();
  db.prepare("INSERT INTO people VALUES(21,2,'Eu',1,'active','self',1)").run();
  db.prepare('INSERT INTO person_app_links VALUES(1,11,2)').run();
  db.prepare("INSERT INTO friendships VALUES(1,2,'active')").run();
  db.prepare("INSERT INTO cards VALUES(100,1,'Inter BLACK','mastercard',6,15,1,'BR','x')").run();
  db.prepare("INSERT INTO cards VALUES(200,2,'Cartão destino','mastercard',8,18,1,'BR','x')").run();
  db.prepare("INSERT INTO pluggy_items VALUES(1,'item-1')").run();
  db.prepare("INSERT INTO pluggy_accounts VALUES(1,'item-1','account-1','BLACK','1702','MASTERCARD','ACTIVE','[\"7125\",\"0402\"]')").run();
  db.prepare("INSERT INTO pluggy_account_links VALUES(1,'item-1','account-1',100)").run();
  db.prepare("INSERT INTO pluggy_card_endings VALUES(1,'item-1','account-1','7125','card',11,0,'2026-12-11')").run();
  db.prepare("INSERT INTO pluggy_card_endings VALUES(1,'item-1','account-1','0402','card',11,0,'2026-12-11')").run();
  db.prepare("INSERT INTO pluggy_transactions VALUES(1,'item-1','account-1','remote-7125','7125','DEBIT','2026-12-11')").run();
  db.prepare("INSERT INTO pluggy_transactions VALUES(1,'item-1','account-1','remote-0402','0402','DEBIT','2026-12-11')").run();
  db.prepare("INSERT INTO transactions(id,user_id,card_id,txn_date,description,amount_cents,card_number,raw_json,due_month,due_year,created_at) VALUES(501,1,100,'2026-12-11','Compra adicional',5000,'7125','{}',12,2026,'x')").run();
  db.prepare("INSERT INTO transactions(id,user_id,card_id,txn_date,description,amount_cents,card_number,raw_json,due_month,due_year,created_at) VALUES(502,1,100,'2026-12-11','Compra outro final',7000,'0402','{}',12,2026,'x')").run();
  db.prepare("INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(1,501,11,5000,'x')").run();
  db.prepare("INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(1,502,11,7000,'x')").run();
  db.prepare("INSERT INTO pluggy_financial_links VALUES(1,'item-1','account-1','remote-7125',501,'active','POSTED')").run();
  db.prepare("INSERT INTO pluggy_financial_links VALUES(1,'item-1','account-1','remote-0402',502,'active','POSTED')").run();
  migratePluggyL52(db);migratePluggyL61(db);migratePluggyFin07C1(db);
  const events=[];
  return {db,events,shares:createShareService(db,{notifyShareEvent:e=>events.push(e)}),links:createLinkService(db)};
}

test('L6.1 sharing is bound to ending and person, never the whole account',()=>{
  const {db,shares}=setup();
  try{
    const share=shares.invite(1,'item-1','account-1','7125',11);
    shares.respond(2,share.id,{action:'accept',scope:'all',recipient_card_mode:'existing',recipient_card_id:200});
    const rows=db.prepare(`SELECT t.description,t.amount_cents,t.card_id,s.card_label
      FROM pluggy_shared_financial_links l
      JOIN transactions t ON t.user_id=l.recipient_user_id AND t.id=l.recipient_local_txn_id
      JOIN pluggy_card_ending_shares s ON s.id=l.share_id
      WHERE l.recipient_user_id=2 AND l.state='active'`).all();
    assert.deepEqual(rows.map(r=>r.description),['Compra adicional']);
    assert.equal(rows[0].card_label,'Inter BLACK • final 7125');
    assert.equal(rows[0].card_id,200);
  }finally{db.close();}
});

test('L6.1 saving person can create ending invite and changing binding revokes it',()=>{
  const {db,shares,events}=setup();
  try{
    let result=shares.syncEndingShare(1,'item-1','account-1','7125');
    assert.equal(result.action,'invited');
    assert.equal(events.filter(e=>e.kind==='invite').length,1);
    const pending=db.prepare("SELECT * FROM pluggy_card_ending_shares WHERE card_last4='7125'").get();
    assert.equal(pending.status,'pending');
    db.prepare("UPDATE pluggy_card_endings SET person_id=12 WHERE user_id=1 AND item_id='item-1' AND account_id='account-1' AND last4='7125'").run();
    result=shares.syncEndingShare(1,'item-1','account-1','7125');
    assert.equal(result.action,'local-only');
    assert.equal(db.prepare('SELECT status FROM pluggy_card_ending_shares WHERE id=?').get(pending.id).status,'revoked');
  }finally{db.close();}
});

test('L6.1 batch ending save updates all cards atomically without touching old transactions',()=>{
  const {db,links}=setup();
  try{
    const before=db.prepare('SELECT COUNT(*) n FROM transactions').get().n;
    const rows=links.saveEndingsBatch(1,'item-1','account-1',[
      {last4:'7125',classification:'card',person_id:11},
      {last4:'0402',classification:'ignored',person_id:''},
      {last4:'1702',classification:'review',person_id:''}
    ]);
    assert.equal(rows.length,3);
    assert.equal(db.prepare("SELECT classification FROM pluggy_card_endings WHERE last4='0402'").get().classification,'ignored');
    assert.equal(db.prepare('SELECT COUNT(*) n FROM transactions').get().n,before);
  }finally{db.close();}
});

test('L6.1 UI is simpler, uses one save for endings, card brands and no arrow glyphs',()=>{
  const account=read('views/pluggy-account.ejs');
  assert.match(account,/Salvar cartões/);
  assert.match(account,/action="<%= actionBase %>\/endings"/);
  assert.match(account,/getCardBrandMeta\(account\.brand\)/);
  assert.doesNotMatch(account,/Compartilhar este cartão/);
  assert.doesNotMatch(account,/action="<%= actionBase %>\/shares"/);
  for(const rel of ['views/pluggy.ejs','views/pluggy-item.ejs','views/pluggy-account.ejs','views/pluggy-import.ejs','views/pluggy-diagnostics.ejs','views/pluggy-shares.ejs']){
    assert.doesNotMatch(read(rel),/[←→]/,`${rel} ainda usa seta textual`);
  }
  const settings=read('views/partials/settings/pluggy-section.ejs');
  assert.doesNotMatch(settings,/Credenciais pessoais desta conta/);
  assert.match(settings,/op-settings-pluggy-shell/);
  assert.match(settings,/ssv-card/);
  assert.match(settings,/action="\/pluggy\/credentials"/);
});

test('L6.1 migration preserves unambiguous existing share and revokes ambiguous one',()=>{
  const db=new DatabaseSync(':memory:');
  db.transaction=fn=>(...args)=>tx(db,()=>fn(...args));
  try{
    db.exec(`
      CREATE TABLE users(id INTEGER PRIMARY KEY);
      CREATE TABLE people(id INTEGER PRIMARY KEY,user_id INTEGER);
      CREATE TABLE friendships(user_low_id INTEGER,user_high_id INTEGER,status TEXT);
      CREATE TABLE person_app_links(owner_user_id INTEGER,person_id INTEGER,linked_user_id INTEGER);
      CREATE TABLE cards(id INTEGER PRIMARY KEY,user_id INTEGER);
      CREATE TABLE pluggy_items(user_id INTEGER,item_id TEXT);
      CREATE TABLE pluggy_accounts(user_id INTEGER,item_id TEXT,account_id TEXT);
      CREATE TABLE pluggy_account_links(user_id INTEGER,item_id TEXT,account_id TEXT,card_id INTEGER);
      CREATE TABLE pluggy_financial_links(user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,local_txn_id INTEGER,state TEXT,bank_status TEXT);
      CREATE TABLE transactions(id INTEGER PRIMARY KEY,user_id INTEGER);
      CREATE TABLE allocations(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,transaction_id INTEGER,person_id INTEGER,share_cents INTEGER,created_at TEXT);
      CREATE TABLE pluggy_transactions(user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,card_last4 TEXT);
      CREATE TABLE pluggy_card_endings(user_id INTEGER,item_id TEXT,account_id TEXT,last4 TEXT,classification TEXT,person_id INTEGER,manually_added INTEGER,updated_at TEXT);
    `);
    migratePluggyL52(db);
    db.prepare("INSERT INTO pluggy_card_endings VALUES(1,'item','acct','7125','card',11,0,'x')").run();
    db.prepare("INSERT INTO pluggy_card_shares(owner_user_id,recipient_user_id,owner_person_id,item_id,account_id,local_card_id,card_label,status,created_at,updated_at) VALUES(1,2,11,'item','acct',100,'Inter BLACK','accepted','x','x')").run();
    db.prepare("INSERT INTO pluggy_card_endings VALUES(1,'item','acct2','0402','card',12,0,'x')").run();
    db.prepare("INSERT INTO pluggy_card_endings VALUES(1,'item','acct2','5060','card',12,0,'x')").run();
    db.prepare("INSERT INTO pluggy_card_shares(owner_user_id,recipient_user_id,owner_person_id,item_id,account_id,local_card_id,card_label,status,created_at,updated_at) VALUES(1,3,12,'item','acct2',100,'Outro','accepted','x','x')").run();
    migratePluggyL61(db);
    migratePluggyL61(db);
    const rows=db.prepare('SELECT * FROM pluggy_card_ending_shares ORDER BY id').all();
    assert.equal(rows.length,1);
    assert.equal(rows[0].card_last4,'7125');
    assert.equal(rows[0].status,'accepted');
    assert.match(rows[0].card_label,/final 7125/);
    const oldRows=db.prepare('SELECT status FROM pluggy_card_shares ORDER BY id').all();
    assert.deepEqual(oldRows.map(r=>r.status),['revoked','revoked']);
  }finally{db.close();}
});
