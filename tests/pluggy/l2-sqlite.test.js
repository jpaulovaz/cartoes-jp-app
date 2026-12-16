'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {migratePluggyL1}=require('../../src/pluggy/schema');
const {migratePluggyL2}=require('../../src/pluggy/schema-l2');
const {createRepository}=require('../../src/pluggy/repository');
const {createLinkService}=require('../../src/pluggy/links');

const ITEM_A='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ITEM_B='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const ACCOUNT_A='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ACCOUNT_B='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const REMOTE=id=>({id,status:'UPDATED',executionStatus:'SUCCESS',connector:{name:'Banco de teste'}});
const account=(id=ACCOUNT_A)=>({id,type:'CREDIT',subtype:'CREDIT_CARD',name:'BLACK',number:'1702',creditData:{brand:'MASTERCARD',status:'ACTIVE',additionalCards:[{number:'0402'},{number:'7125'}]}});
const tx=(id,number,type='DEBIT')=>({id,accountId:ACCOUNT_A,date:'2026-12-11T09:00:00Z',amount:type==='CREDIT'?-2:2,type,status:'POSTED',description:'EXEMPLO SINTETICO',creditCardMetadata:{cardNumber:number,billForecastDate:'2027-01'}});
function makeDb(){
  const db=new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY);
    INSERT INTO users VALUES(1),(2);
    CREATE TABLE cards(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL,name TEXT NOT NULL,
      due_day INTEGER,close_day INTEGER,holiday_scope TEXT,brand TEXT,active INTEGER DEFAULT 1,created_at TEXT,UNIQUE(user_id,name));
    CREATE TABLE people(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL,name TEXT NOT NULL,
      active INTEGER DEFAULT 1,is_owner INTEGER DEFAULT 0,profile_kind TEXT,status TEXT DEFAULT 'active',created_at TEXT,UNIQUE(user_id,name));
    CREATE TABLE transactions(id INTEGER PRIMARY KEY,user_id INTEGER,amount_cents INTEGER);
    INSERT INTO transactions VALUES(1,1,98765);`);
  db.transaction=fn=>(...args)=>{
    db.exec('BEGIN');
    try {const result=fn(...args);db.exec('COMMIT');return result;}
    catch(err) {db.exec('ROLLBACK');throw err;}
  };
  migratePluggyL1(db);migratePluggyL2(db);
  return db;
}
function snapshot(db, userId=1, item=ITEM_A, acct=ACCOUNT_A, txs){
  const repo=createRepository(db);
  repo.addItem(userId,item,'Banco de teste',REMOTE(item));
  const run=repo.beginRun(userId,item);
  repo.commitSnapshot(userId,item,run,REMOTE(item),[
    {account:account(acct),bills:[],transactions:txs??[
      tx('11111111-1111-4111-8111-111111111111','0402'),
      tx('22222222-2222-4222-8222-222222222222','7125'),
      tx('33333333-3333-4333-8333-333333333333','9845','CREDIT'),
      tx('44444444-4444-4444-8444-444444444444','9845','CREDIT')
    ].map(t=>({...t,accountId:acct}))}
  ],2);
  return repo;
}
function errorCode(code){return e=>e.code===code;}

test('L2 migration is additive and idempotent; financial transactions remain unchanged',()=>{
  const db=makeDb();try{
    migratePluggyL2(db);migratePluggyL2(db);
    assert.equal(db.prepare('SELECT amount_cents FROM transactions WHERE id=1').get().amount_cents,98765);
    assert.equal(db.prepare('SELECT count(*) n FROM pluggy_card_endings').get().n,0);
    assert.equal(db.prepare('SELECT count(*) n FROM pluggy_account_links').get().n,0);
  }finally{db.close();}
});
test('discovery distinguishes account, additional endings, transaction-only and administrative hints; no auto-create',()=>{
  const db=makeDb();try{
    snapshot(db);const svc=createLinkService(db);const endings=svc.detectEndings(1,ITEM_A,ACCOUNT_A);
    assert.deepEqual(endings.map(e=>e.last4).sort(),['0402','1702','7125','9845']);
    assert.ok(endings.find(e=>e.last4==='0402').sources.includes('Adicional'));
    assert.ok(endings.find(e=>e.last4==='1702').sources.includes('Conta'));
    assert.equal(endings.find(e=>e.last4==='9845').possibleAdministrative,true);
    assert.ok(endings.every(e=>e.classification==='review'));
    assert.equal(db.prepare('SELECT COUNT(*) n FROM cards').get().n,0);
    assert.equal(svc.itemOverview(1,ITEM_A).pending,4);
  }finally{db.close();}
});
test('account can link only to an active card belonging to current user',()=>{
  const db=makeDb();try{
    snapshot(db);const svc=createLinkService(db);
    db.exec("INSERT INTO cards(user_id,name,active) VALUES(1,'Ativo',1),(1,'Inativo',0),(2,'Outro titular',1)");
    assert.throws(()=>svc.accountCardLink(1,ITEM_A,ACCOUNT_A,3),errorCode('CARD_NOT_FOUND'));
    assert.throws(()=>svc.accountCardLink(1,ITEM_A,ACCOUNT_A,2),errorCode('CARD_NOT_FOUND'));
    assert.throws(()=>svc.accountCardLink(2,ITEM_A,ACCOUNT_A,3),errorCode('ACCOUNT_NOT_FOUND'));
    assert.equal(svc.accountCardLink(1,ITEM_A,ACCOUNT_A,1),1);
    assert.equal(svc.getAccount(1,ITEM_A,ACCOUNT_A).linked_card_name,'Black');
    assert.equal(db.prepare('SELECT name FROM cards WHERE id=1').get().name,'Black');
    svc.accountCardLink(1,ITEM_A,ACCOUNT_A,'');
    assert.equal(svc.getAccount(1,ITEM_A,ACCOUNT_A).card_id,null);
    assert.equal(db.prepare('SELECT name FROM cards WHERE id=1').get().name,'Black');
  }finally{db.close();}
});
test('link rename is atomic when the Pluggy name already belongs to another local card',()=>{
  const db=makeDb();try{
    snapshot(db);const svc=createLinkService(db);
    db.exec("INSERT INTO cards(user_id,name,active) VALUES(1,'Destino local',1),(1,'Black',1)");
    assert.throws(()=>svc.accountCardLink(1,ITEM_A,ACCOUNT_A,1),errorCode('CARD_ALREADY_EXISTS'));
    assert.equal(db.prepare('SELECT name FROM cards WHERE id=1').get().name,'Destino local');
    assert.equal(db.prepare('SELECT COUNT(*) n FROM pluggy_account_links WHERE user_id=1 AND item_id=? AND account_id=?').get(ITEM_A,ACCOUNT_A).n,0);
  }finally{db.close();}
});
test('create new local card with native schema, link account; duplicate/invalid rollback',()=>{
  const db=makeDb();try{
    snapshot(db);const svc=createLinkService(db);
    const card=svc.createCardAndLink(1,ITEM_A,ACCOUNT_A,{name:'Inter BLACK',due_day:'12',close_day:'4',brand:'mastercard'});
    const row=db.prepare('SELECT * FROM cards WHERE id=?').get(card);
    assert.equal(row.user_id,1);assert.equal(row.due_day,12);assert.equal(row.close_day,4);
    assert.equal(row.holiday_scope,'BR');assert.equal(row.brand,'mastercard');
    assert.equal(svc.getAccount(1,ITEM_A,ACCOUNT_A).card_id,card);
    assert.throws(()=>svc.createCardAndLink(1,ITEM_A,ACCOUNT_A,{name:'inter black'}),errorCode('CARD_ALREADY_EXISTS'));
    assert.throws(()=>svc.createCardAndLink(1,ITEM_A,ACCOUNT_A,{name:'Other',due_day:'32'}),errorCode('INVALID_DAY'));
    assert.equal(db.prepare('SELECT count(*) n FROM cards').get().n,1);
    assert.equal(db.prepare('SELECT count(*) n FROM transactions').get().n,1);
  }finally{db.close();}
});
test('create local person without friendship; classify ending and optionally assign person',()=>{
  const db=makeDb();try{
    snapshot(db);const svc=createLinkService(db);
    const person=svc.createLocalPerson(1,'Pessoa do laboratório');
    const row=db.prepare('SELECT * FROM people WHERE id=?').get(person);
    assert.equal(row.profile_kind,'contact');assert.equal(row.is_owner,0);assert.equal(row.user_id,1);
    assert.throws(()=>svc.createLocalPerson(1,'pessoa do laboratório'),errorCode('PERSON_ALREADY_EXISTS'));
    const assigned=svc.saveEnding(1,ITEM_A,ACCOUNT_A,'7125','card',person);
    assert.equal(assigned.personId,person);
    assert.equal(svc.detectEndings(1,ITEM_A,ACCOUNT_A).find(e=>e.last4==='7125').person_name,'Pessoa do laboratório');
    // Regression: the previous L2 silently dropped the person and showed success.
    assert.throws(()=>svc.saveEnding(1,ITEM_A,ACCOUNT_A,'7125','review',person),errorCode('PERSON_REQUIRES_CARD_CLASSIFICATION'));
    assert.equal(svc.detectEndings(1,ITEM_A,ACCOUNT_A).find(e=>e.last4==='7125').person_id,person);
    svc.saveEnding(1,ITEM_A,ACCOUNT_A,'7125','administrative','');
    const ignored=svc.detectEndings(1,ITEM_A,ACCOUNT_A).find(e=>e.last4==='7125');
    assert.equal(ignored.person_id,null);assert.equal(ignored.classification,'administrative');
  }finally{db.close();}
});
test('cross-user person cannot be used, no person assigned by default',()=>{
  const db=makeDb();try{
    snapshot(db);const svc=createLinkService(db);
    db.exec("INSERT INTO people(user_id,name,active,status) VALUES(2,'Contato de outro usuario',1,'active'),(1,'Inativo',0,'inactive')");
    assert.throws(()=>svc.saveEnding(1,ITEM_A,ACCOUNT_A,'0402','card',1),errorCode('PERSON_NOT_FOUND'));
    assert.throws(()=>svc.saveEnding(1,ITEM_A,ACCOUNT_A,'0402','card',2),errorCode('PERSON_NOT_FOUND'));
    svc.saveEnding(1,ITEM_A,ACCOUNT_A,'0402','card','');
    assert.equal(svc.detectEndings(1,ITEM_A,ACCOUNT_A).find(e=>e.last4==='0402').person_id,null);
  }finally{db.close();}
});
test('manual final requires exactly four digits, is initially review and cannot be duplicated',()=>{
  const db=makeDb();try{
    snapshot(db);const svc=createLinkService(db);
    assert.throws(()=>svc.addManualEnding(1,ITEM_A,ACCOUNT_A,'12'),errorCode('INVALID_ENDING'));
    assert.throws(()=>svc.addManualEnding(1,ITEM_A,ACCOUNT_A,'0402'),errorCode('ENDING_ALREADY_EXISTS'));
    svc.addManualEnding(1,ITEM_A,ACCOUNT_A,'9999');
    const end=svc.detectEndings(1,ITEM_A,ACCOUNT_A).find(e=>e.last4==='9999');
    assert.equal(end.classification,'review');assert.ok(end.sources.includes('Manual'));
    assert.throws(()=>svc.saveEnding(1,ITEM_A,ACCOUNT_A,'9998','card',''),errorCode('ENDING_NOT_FOUND'));
  }finally{db.close();}
});
test('bindings survive a successful L1 snapshot refresh; no purchases or users modified',()=>{
  const db=makeDb();try{
    const repo=snapshot(db),svc=createLinkService(db);
    const person=svc.createLocalPerson(1,'Contato local');
    svc.saveEnding(1,ITEM_A,ACCOUNT_A,'0402','card',person);
    const run=repo.beginRun(1,ITEM_A);
    const altered=tx('55555555-5555-4555-8555-555555555555','0402');
    repo.commitSnapshot(1,ITEM_A,run,REMOTE(ITEM_A),[
      {account:account(),bills:[],transactions:[altered]}
    ],1);
    assert.equal(svc.detectEndings(1,ITEM_A,ACCOUNT_A).find(e=>e.last4==='0402').person_id,person);
    assert.equal(db.prepare('SELECT count(*) n FROM transactions').get().n,1);
    assert.equal(db.prepare('SELECT amount_cents FROM transactions WHERE id=1').get().amount_cents,98765);
  }finally{db.close();}
});
test('two banks with the same card ending have independent account and person bindings',()=>{
  const db=makeDb();try{
    snapshot(db);snapshot(db,1,ITEM_B,ACCOUNT_B,[{...tx('77777777-7777-4777-8777-777777777777','0402'),accountId:ACCOUNT_B}]);
    const svc=createLinkService(db),first=svc.createLocalPerson(1,'Pessoa banco A'),second=svc.createLocalPerson(1,'Pessoa banco B');
    svc.saveEnding(1,ITEM_A,ACCOUNT_A,'0402','card',first);
    svc.saveEnding(1,ITEM_B,ACCOUNT_B,'0402','card',second);
    assert.equal(svc.detectEndings(1,ITEM_A,ACCOUNT_A).find(e=>e.last4==='0402').person_id,first);
    assert.equal(svc.detectEndings(1,ITEM_B,ACCOUNT_B).find(e=>e.last4==='0402').person_id,second);
    assert.equal(svc.itemOverview(1,ITEM_A).accounts,1);
    assert.equal(svc.itemOverview(1,ITEM_B).accounts,1);
  }finally{db.close();}
});
