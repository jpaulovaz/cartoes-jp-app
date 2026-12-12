'use strict';
// Uses Node 22 built-in experimental sqlite solely for portable SQL validation.
// Production runs with the application's existing better-sqlite3 driver.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { migratePluggyL1 } = require('../../src/pluggy/schema');
const { createRepository } = require('../../src/pluggy/repository');
function makeDb() {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT); INSERT INTO users(id,name) VALUES (1,\'A\'),(2,\'B\')');
  db.transaction = (fn) => (...args) => {
    db.exec('BEGIN');
    try { const value=fn(...args);db.exec('COMMIT');return value; }
    catch(e) {db.exec('ROLLBACK');throw e;}
  };
  return db;
}
const ITEM='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', ACCOUNT='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CREDS={PLUGGY_ENCRYPTION_KEY:crypto.randomBytes(32).toString('base64')};
const REMOTE={id:ITEM,status:'UPDATED',executionStatus:'SUCCESS',connector:{name:'Banco Sintetico'}};
const acc={id:ACCOUNT,type:'CREDIT',subtype:'CREDIT_CARD',name:'BLACK',number:'1702',creditData:{brand:'MASTERCARD',status:'ACTIVE',additionalCards:[{number:'0402'},{number:'7125'}]}};
const tx=(id,amount=173)=>({id,accountId:ACCOUNT,amount,description:'COMPRA DEMO',status:'POSTED',type:amount<0?'CREDIT':'DEBIT',creditCardMetadata:{cardNumber:'0402',billForecastDate:'2026-12',billId:'cccccccc-cccc-4ccc-8ccc-cccccccccccc'}});
const BILLS=[{id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',dueDate:'2026-12-12',billClosingDate:'2026-12-04',totalAmount:0}];
test('schema idempotency, per-user credentials and staging rollback', () => {
  const db=makeDb();
  try {
    migratePluggyL1(db);migratePluggyL1(db);
    const repo=createRepository(db);
    repo.saveCredentials(1,'client-id-abc','some-secret-aaa',CREDS);
    repo.saveCredentials(2,'client-id-bcd','some-secret-bbb',CREDS);
    assert.equal(repo.privateCredentials(1,CREDS).clientSecret,'some-secret-aaa');
    assert.equal(repo.privateCredentials(2,CREDS).clientSecret,'some-secret-bbb');
    assert.equal(repo.credentialsStatus(1).configured,true);
    repo.addItem(1,ITEM,'Inter DEMO',REMOTE);
    assert.equal(repo.getItem(2,ITEM),undefined);
    const run=repo.beginRun(1,ITEM);
    assert.equal(repo.beginRun(1,ITEM),null);
    const a1=repo.commitSnapshot(1,ITEM,run,REMOTE,[{account:acc,bills:BILLS,transactions:[tx('1111'),tx('2222'),tx('3333',-173)]}],3);
    assert.deepEqual(a1,{accounts:1,bills:1,transactions:3});
    assert.equal(repo.stats(1,ITEM).total,3);
    assert.equal(repo.stats(2,ITEM).total,0);
    assert.equal(repo.movements(1,ITEM).count,3);
    assert.equal(repo.listAccounts(1,ITEM)[0].additionalCards.length,2);
    assert.equal(repo.runs(1,ITEM)[0].status,'SUCCESS');
    const run2=repo.beginRun(1,ITEM);
    const bad=tx('no-account');bad.accountId='other';
    assert.throws(()=>repo.commitSnapshot(1,ITEM,run2,REMOTE,[{account:acc,bills:BILLS,transactions:[bad]}],2));
    repo.failRun(1,ITEM,run2,'INVALID_SOURCE');
    assert.equal(repo.stats(1,ITEM).total,3);
    assert.equal(repo.runs(1,ITEM)[0].status,'FAILED');
    assert.equal(repo.listBills(1,ITEM).length,1);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM pluggy_transactions WHERE user_id=1 AND amount_cents = -17300').get().n,1);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name='transactions'").get().n,0);
  } finally { db.close(); }
});
