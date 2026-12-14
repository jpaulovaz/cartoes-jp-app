'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const {migratePluggyL1}=require('../../src/pluggy/schema');
const {createRepository}=require('../../src/pluggy/repository');

function makeDb(){
  const db=new DatabaseSync(':memory:');
  db.exec("CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT); INSERT INTO users(id,name) VALUES (1,'A')");
  db.transaction=(fn)=>(...args)=>{
    db.exec('BEGIN');
    try { const value=fn(...args);db.exec('COMMIT');return value; }
    catch(e){db.exec('ROLLBACK');throw e;}
  };
  return db;
}

test('UI-07C removes Pluggy credentials without deleting local connection state',()=>{
  const db=makeDb();
  const env={PLUGGY_ENCRYPTION_KEY:crypto.randomBytes(32).toString('base64')};
  const itemId='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  try {
    migratePluggyL1(db);
    const repo=createRepository(db);
    repo.saveCredentials(1,'client-id','client-secret',env);
    repo.addItem(1,itemId,'Inter',{id:itemId,status:'UPDATED',executionStatus:'SUCCESS',connector:{name:'Inter'}});

    assert.equal(repo.credentialsStatus(1).configured,true);
    assert.equal(repo.listItems(1).length,1);
    assert.equal(repo.removeCredentials(1),1);
    assert.equal(repo.credentialsStatus(1).configured,false);
    assert.equal(repo.listItems(1).length,1,'instituição local deve permanecer após remover credenciais');
    assert.throws(()=>repo.privateCredentials(1,env),/CREDENTIALS_NOT_CONFIGURED/);
    assert.equal(repo.removeCredentials(1),0,'remoção repetida deve ser idempotente');
  } finally { db.close(); }
});
