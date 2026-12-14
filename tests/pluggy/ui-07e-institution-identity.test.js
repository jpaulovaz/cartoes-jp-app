'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {normalizePluggyDisplayText,normalizeInstitutionDisplayText,connectionMetadata}=require('../../src/pluggy/display');
const {migratePluggyL1}=require('../../src/pluggy/schema');
const {migratePluggyUi07E}=require('../../src/pluggy/schema-ui07e');
const {createRepository}=require('../../src/pluggy/repository');

const ITEM='7b97c2c3-fca8-482d-b6dc-852ad16d781a';
const ACC='ce572d0d-4c07-4452-b91d-6b2a381c4c28';

function makeDb(){
  const db=new DatabaseSync(':memory:');
  db.transaction=fn=>(...args)=>{db.exec('BEGIN');try{const out=fn(...args);db.exec('COMMIT');return out;}catch(error){db.exec('ROLLBACK');throw error;}};
  db.exec('CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT);');
  migratePluggyL1(db);
  migratePluggyUi07E(db);
  return db;
}

test('UI-07E normalizes only all-upper/all-lower Pluggy labels and preserves mixed case',()=>{
  assert.equal(normalizePluggyDisplayText('itau'),'Itau');
  assert.equal(normalizePluggyDisplayText('BANCO INTER'),'Banco Inter');
  assert.equal(normalizePluggyDisplayText('JOAO PAULO DE MATTOS FERREIRA VAZ'),'Joao Paulo de Mattos Ferreira Vaz');
  assert.equal(normalizePluggyDisplayText('Itaú Click Múltiplo MC Plat'),'Itaú Click Múltiplo MC Plat');
  assert.equal(normalizePluggyDisplayText('Pão de Açúcar Mastercard Gold'),'Pão de Açúcar Mastercard Gold');
  assert.equal(normalizePluggyDisplayText('PLATINUM'),'Platinum');
  assert.equal(normalizeInstitutionDisplayText('BANCO CSF S/A'),'Banco CSF S/A');
});

test('UI-07E derives institution only from BANK name and owner only when unambiguous',()=>{
  const metadata=connectionMetadata([
    {type:'BANK',name:'itau',owner:'JOAO PAULO DE MATTOS FERREIRA VAZ'},
    {type:'CREDIT',name:'Itaú Click Múltiplo MC Plat',owner:'JOAO PAULO DE MATTOS FERREIRA VAZ'},
    {type:'CREDIT',name:'PASSAI ITAU VISA GOLD',owner:'JOAO PAULO DE MATTOS FERREIRA VAZ'}
  ]);
  assert.equal(metadata.institutionName,'itau');
  assert.equal(metadata.ownerName,'JOAO PAULO DE MATTOS FERREIRA VAZ');
  assert.equal(metadata.institutionAmbiguous,false);
  assert.equal(metadata.ownerAmbiguous,false);
  const ambiguous=connectionMetadata([{type:'BANK',name:'Banco A'},{type:'BANK',name:'Banco B'}]);
  assert.equal(ambiguous.institutionName,'');
  assert.equal(ambiguous.institutionAmbiguous,true);
});

test('UI-07E stores Pluggy image/institution/owner and card level without changing financial snapshot shape',()=>{
  const db=makeDb();
  try{
    const repo=createRepository(db);
    repo.addItem(1,ITEM,{id:ITEM,status:'UPDATED',executionStatus:'SUCCESS',connector:{name:'MeuPluggy',imageUrl:'https://cdn.pluggy.ai/test.svg'}},[
      {type:'BANK',name:'itau',owner:'JOAO PAULO DE MATTOS FERREIRA VAZ'},
      {type:'CREDIT',subtype:'CREDIT_CARD',name:'PASSAI ITAU VISA GOLD',owner:'JOAO PAULO DE MATTOS FERREIRA VAZ'}
    ]);
    const before=repo.getItem(1,ITEM);
    assert.equal(before.institution_name,'itau');
    assert.equal(before.institution_display_name,'Itau');
    assert.equal(before.owner_display_name,'Joao Paulo de Mattos Ferreira Vaz');
    assert.equal(before.connector_image_url,'https://cdn.pluggy.ai/test.svg');

    const run=repo.beginRun(1,ITEM);
    repo.commitSnapshot(1,ITEM,run,{id:ITEM,status:'UPDATED',executionStatus:'SUCCESS',connector:{name:'MeuPluggy',imageUrl:'https://cdn.pluggy.ai/test.svg'}},[
      {account:{id:ACC,type:'CREDIT',subtype:'CREDIT_CARD',name:'PASSAI ITAU VISA GOLD',number:'7762',creditData:{brand:'VISA',level:'GOLD',status:'ACTIVE'}},bills:[],transactions:[]}
    ],1,[
      {type:'BANK',name:'itau',owner:'JOAO PAULO DE MATTOS FERREIRA VAZ'},
      {id:ACC,type:'CREDIT',subtype:'CREDIT_CARD',name:'PASSAI ITAU VISA GOLD',owner:'JOAO PAULO DE MATTOS FERREIRA VAZ'}
    ]);
    const account=repo.listAccounts(1,ITEM)[0];
    assert.equal(account.name,'PASSAI ITAU VISA GOLD');
    assert.equal(account.display_name,'Passai Itau Visa Gold');
    assert.equal(account.level,'GOLD');
    assert.equal(account.display_level,'Gold');
  }finally{db.close();}
});

test('UI-07E view contract removes manual alias, renders Pluggy logo fallback and card level',()=>{
  const root=path.resolve(__dirname,'../..');
  const pluggy=fs.readFileSync(path.join(root,'views/pluggy.ejs'),'utf8');
  const item=fs.readFileSync(path.join(root,'views/pluggy-item.ejs'),'utf8');
  const account=fs.readFileSync(path.join(root,'views/pluggy-account.ejs'),'utf8');
  const collector=fs.readFileSync(path.join(root,'src/pluggy/collector.js'),'utf8');
  assert.doesNotMatch(pluggy,/name="label"/);
  assert.match(pluggy,/connector_image_url/);
  assert.match(pluggy,/\/institutions\/default\.svg/);
  assert.match(pluggy,/owner_display_name/);
  assert.match(item,/display_level/);
  assert.match(account,/display_level/);
  assert.match(collector,/api\.allAccounts\(itemId\)/);
});
