'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {createLinkService}=require('../../src/pluggy/links');

function dbForTest(){
  const db=new DatabaseSync(':memory:');
  db.transaction=fn=>(...args)=>{db.exec('BEGIN');try{const out=fn(...args);db.exec('COMMIT');return out;}catch(error){db.exec('ROLLBACK');throw error;}};
  db.exec(`
    CREATE TABLE cards(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL,name TEXT NOT NULL,due_day INTEGER,close_day INTEGER,holiday_scope TEXT,brand TEXT,active INTEGER NOT NULL DEFAULT 1,created_at TEXT,UNIQUE(user_id,name));
    CREATE TABLE pluggy_accounts(user_id INTEGER NOT NULL,item_id TEXT NOT NULL,account_id TEXT NOT NULL,name TEXT NOT NULL DEFAULT '',last4 TEXT NOT NULL DEFAULT '',brand TEXT NOT NULL DEFAULT '',level TEXT NOT NULL DEFAULT '',account_status TEXT NOT NULL DEFAULT '',additional_cards_json TEXT NOT NULL DEFAULT '[]',PRIMARY KEY(user_id,item_id,account_id));
    CREATE TABLE pluggy_account_links(user_id INTEGER NOT NULL,item_id TEXT NOT NULL,account_id TEXT NOT NULL,card_id INTEGER,updated_at TEXT,PRIMARY KEY(user_id,item_id,account_id));
    CREATE TABLE pluggy_card_endings(user_id INTEGER,item_id TEXT,account_id TEXT,last4 TEXT,classification TEXT,person_id INTEGER,manually_added INTEGER,updated_at TEXT,UNIQUE(user_id,item_id,account_id,last4));
    CREATE TABLE pluggy_transactions(user_id INTEGER,item_id TEXT,account_id TEXT,card_last4 TEXT,type TEXT,transaction_date TEXT);
    CREATE TABLE people(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,active INTEGER,is_owner INTEGER,profile_kind TEXT,status TEXT,created_at TEXT);
    CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,profile_photo_mode TEXT,profile_photo_url TEXT,google_photo_url TEXT,status TEXT);
    CREATE TABLE person_app_links(owner_user_id INTEGER,person_id INTEGER,linked_user_id INTEGER);
    CREATE TABLE friendships(user_low_id INTEGER,user_high_id INTEGER,status TEXT);
  `);
  return db;
}

test('5.2.0 creates and links a local card from authoritative Pluggy card metadata',()=>{
  const db=dbForTest();
  try{
    db.prepare(`INSERT INTO pluggy_accounts(user_id,item_id,account_id,name,last4,brand,level,account_status,additional_cards_json)
      VALUES(1,'item','acc','PASSAI ITAU VISA GOLD','7762','VISA','GOLD','ACTIVE','[]')`).run();
    const links=createLinkService(db);
    const id=links.createCardFromAccountAndLink(1,'item','acc');
    const card=db.prepare('SELECT * FROM cards WHERE id=?').get(id);
    assert.equal(card.name,'Passai Itau Visa Gold');
    assert.equal(card.brand,'visa');
    assert.equal(card.close_day,null);
    assert.equal(card.due_day,null);
    assert.equal(db.prepare('SELECT card_id FROM pluggy_account_links WHERE user_id=1 AND item_id=? AND account_id=?').get('item','acc').card_id,id);
  }finally{db.close();}
});

test('5.2.0 never invents a duplicate card name during automatic creation',()=>{
  const db=dbForTest();
  try{
    db.prepare(`INSERT INTO pluggy_accounts(user_id,item_id,account_id,name,last4,brand,level,account_status,additional_cards_json)
      VALUES(1,'item','acc','BANCO INTER BLACK','1702','MASTERCARD','BLACK','ACTIVE','[]')`).run();
    db.prepare(`INSERT INTO cards(user_id,name,brand,active) VALUES(1,'Banco Inter Black','mastercard',1)`).run();
    const links=createLinkService(db);
    assert.throws(()=>links.createCardFromAccountAndLink(1,'item','acc'),error=>error&&error.code==='CARD_ALREADY_EXISTS');
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM cards').get().n,1);
  }finally{db.close();}
});
