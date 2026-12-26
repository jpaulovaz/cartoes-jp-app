'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const {migratePluggyL1}=require('../../src/pluggy/schema');
const {createRepository}=require('../../src/pluggy/repository');

const root=path.join(__dirname,'../..');
const pluggyViews=[
  'views/pluggy.ejs',
  'views/pluggy-item.ejs',
  'views/pluggy-account.ejs',
  'views/pluggy-import.ejs',
  'views/pluggy-diagnostics.ejs',
  'views/pluggy-shares.ejs'
];

function read(rel){return fs.readFileSync(path.join(root,rel),'utf8');}

function makeDb(){
  const db=new DatabaseSync(':memory:');
  db.exec("CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT); INSERT INTO users(id,name) VALUES(1,'A'),(2,'B')");
  db.transaction=fn=>(...args)=>{db.exec('BEGIN');try{const out=fn(...args);db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}};
  migratePluggyL1(db);
  return db;
}

test('L6 Pluggy UI uses the AcerttaPay component hierarchy and hides milestone jargon',()=>{
  for(const rel of pluggyViews){
    const text=read(rel);
    assert.match(text,/op-pluggy-screen-v6/,`${rel} sem shell L6`);
    if(rel==='views/pluggy-item.ejs') {
      assert.match(text,/partials\/pluggy\/institution-header/);
      assert.match(read('views/partials/pluggy/institution-header.ejs'),/op-pluggy-hero-v6/);
    } else {
      assert.match(text,/(?:op-pluggy-hero-v6|ap-of-editorial-head|partials\/pluggy\/institution-header)/,`${rel} sem cabecalho visual padronizado`);
    }
    assert.doesNotMatch(text,/\bL[1-5](?:\.|\b)/,`${rel} exibe marco tecnico`);
    for(const m of text.matchAll(/<button\b[^>]*class="([^"]*)"[^>]*>/g)){
      if(/data-pluggy-(?:person|classification|card)-(?:toggle|option)|data-import-policy-(?:toggle|option)/.test(m[0])) continue; // listbox internals are controls, not action buttons
      assert.match(m[1],/(?:^|\s)op-btn(?:\s|$)/,`${rel} contem botao fora do padrao: ${m[0]}`);
    }
  }
  const settings=read('views/partials/settings/pluggy-section.ejs');
  assert.doesNotMatch(settings,/Credenciais pessoais desta conta/);
  assert.match(settings,/ssv-card/);
  assert.match(settings,/data-pluggy-remove-credentials-form/);
  assert.match(settings,/op-btn-danger-soft/);
  const css=read('public/app.css');
  for(const cls of ['op-pluggy-screen-v6','op-pluggy-panel-v6','op-pluggy-hero-v6','op-settings-pluggy-panel']) assert.match(css,new RegExp('\\.'+cls));
});

test('L6 keeps per-user Pluggy credentials isolated',()=>{
  const db=makeDb();
  try{
    const repo=createRepository(db);
    const env={PLUGGY_ENCRYPTION_KEY:crypto.randomBytes(32).toString('base64')};
    repo.saveCredentials(1,'client-user-a-111','secret-user-a-111',env);
    repo.saveCredentials(2,'client-user-b-222','secret-user-b-222',env);
    assert.equal(repo.privateCredentials(1,env).clientId,'client-user-a-111');
    assert.equal(repo.privateCredentials(1,env).clientSecret,'secret-user-a-111');
    assert.equal(repo.privateCredentials(2,env).clientId,'client-user-b-222');
    assert.equal(repo.privateCredentials(2,env).clientSecret,'secret-user-b-222');
    assert.notEqual(repo.credentialsStatus(1).clientSuffix,repo.credentialsStatus(2).clientSuffix);
  } finally {db.close();}
});

test('8.0.0 route layer keeps final rules bound to the authenticated user and blocks legacy writes',()=>{
  const routes=read('src/pluggy/routes.js');
  assert.match(routes,/purchaseSharingService\.syncPluggyEndingRule\(req\.user\.id,itemId,accountId/);
  assert.match(routes,/purchaseSharingService\?purchaseSharingService\.getPluggyShareCenter\(req\.user\.id\)/);
  assert.match(routes,/router\.post\(\['\/cartoes-locais\/convites'[\s\S]{0,500}Esse fluxo foi substituído pelo compartilhamento por compra/);
  assert.match(routes,/repo\.getItem\(req\.user\.id,itemId\)/);
  assert.match(routes,/links\.getAccount\(req\.user\.id,itemId,accountId\)/);
});

test('8.0.0 preserves Pluggy provenance while received purchases use the unified local projection',()=>{
  const month=(read('views/month.ejs') + read('views/partials/month-ledger-rows.ejs'));
  assert.match(month,/Importada via Pluggy/);assert.match(month,/Recebida de:/);assert.doesNotMatch(month,/Compartilhada via Pluggy|Esta compra foi atribuída a você por/);
  const account=read('views/pluggy-account.ejs');
  assert.match(account,/person_id_/);assert.doesNotMatch(account,/Convite pendente|Encerrar compartilhamento/);
  const shares=read('views/pluggy-shares.ejs');
  assert.match(shares,/Reconciliar compras/);assert.doesNotMatch(shares,/recipient_card_id|Recusar convite|Encerrar compartilhamento/);
});
