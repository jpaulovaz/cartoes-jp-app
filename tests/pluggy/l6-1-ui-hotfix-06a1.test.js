'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {createLinkService}=require('../../src/pluggy/links');
const root=path.join(__dirname,'../..');
const read=rel=>fs.readFileSync(path.join(root,rel),'utf8');

test('06A1 keeps one graphical card brand and uses a visual person picker',()=>{
  const cards=read('views/cards.ejs')+read('views/partials/credit-card-front.ejs');
  const account=read('views/pluggy-account.ejs');
  assert.doesNotMatch(cards,/op-card-brand-badge/);
  assert.match(cards,/op-card-brand-face__logo/);
  assert.doesNotMatch(account,/op-card-brand-badge/);
  assert.match(account,/data-pluggy-person-picker/);
  assert.match(account,/data-pluggy-person-option/);
  assert.match(account,/Minha Rede/);
  assert.doesNotMatch(account,/<select name="person_id_/);
});

test('06A1 person picker data exposes profile photo and active friendship per local person',()=>{
  const db=new DatabaseSync(':memory:');
  try{
    db.exec(`
      CREATE TABLE users(
        id INTEGER PRIMARY KEY,
        status TEXT,
        profile_photo_mode TEXT,
        profile_photo_url TEXT,
        google_photo_url TEXT
      );
      CREATE TABLE people(
        id INTEGER PRIMARY KEY,
        user_id INTEGER,
        name TEXT,
        active INTEGER,
        status TEXT,
        profile_kind TEXT,
        is_owner INTEGER
      );
      CREATE TABLE person_app_links(owner_user_id INTEGER,person_id INTEGER,linked_user_id INTEGER);
      CREATE TABLE friendships(user_low_id INTEGER,user_high_id INTEGER,status TEXT);
    `);
    db.prepare("INSERT INTO users VALUES(1,'active','default','/uploads/profile-photos/me.webp',NULL)").run();
    db.prepare("INSERT INTO users VALUES(2,'active','manual','/uploads/profile-photos/friend.webp',NULL)").run();
    db.prepare("INSERT INTO people VALUES(10,1,'Eu',1,'active','self',1)").run();
    db.prepare("INSERT INTO people VALUES(11,1,'Maria da Silva',1,'active','contact',0)").run();
    db.prepare("INSERT INTO people VALUES(12,1,'Contato local',1,'active','contact',0)").run();
    db.prepare('INSERT INTO person_app_links VALUES(1,11,2)').run();
    db.prepare("INSERT INTO friendships VALUES(1,2,'active')").run();
    const rows=createLinkService(db).listPeople(1);
    const self=rows.find(r=>r.id===10);
    const friend=rows.find(r=>r.id===11);
    const local=rows.find(r=>r.id===12);
    assert.equal(self.photo_url,'/uploads/profile-photos/me.webp');
    assert.equal(friend.photo_url,'/uploads/profile-photos/friend.webp');
    assert.equal(friend.friendship_active,1);
    assert.equal(local.friendship_active,0);
    assert.equal(local.photo_url,null);
  }finally{db.close();}
});
