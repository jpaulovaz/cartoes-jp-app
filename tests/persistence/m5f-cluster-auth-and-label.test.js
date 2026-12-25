'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {resolveInstanceLabel,parseLabel} = require('../../src/services/instanceIdentity.service');
const {assertMariaDbAuthClusterParity} = require('../../src/services/mariadbClusterAuthReadiness.service');
const ROOT = path.resolve(__dirname,'../..');
const PROFILE = Object.freeze({
  engine:'mariadb', sessionStore:'mariadb', database:'acerttapay_lab',
  databaseHost:'db.example.test',databasePort:3315,databaseTlsVerified:true,
  publicOrigin:'https://pay.example.test', cookieName:'ap.mariadb.lab',
  cookieSecure:true,cookieHttpOnly:true,cookieSameSite:'lax',version:'8.19.0',
  oauth:{clientID:'fake-oidc-client',clientSecret:'test-only-google-secret',
    callbackURL:'https://pay.example.test/auth/google/callback'},
  sessionSecret:'synthetic-strong-shared-session-key-'.repeat(3)
});
test('M5-F: rotulo de instancia usa hostname curto e aceita apelido sem vazar configuracoes',()=>{
  assert.equal(resolveInstanceLabel({configured:'',hostname:()=> 'odroidn2.lab.internal'}),'odroidn2');
  assert.equal(resolveInstanceLabel({configured:'app-principal',hostname:()=> 'odroidn2.lab'}),'app-principal');
  assert.equal(resolveInstanceLabel({configured:'app secundario',hostname:()=> 'nodo2'}),'nodo2');
  assert.equal(resolveInstanceLabel({configured:'<script>',hostname:()=> 'nodo2'}),'nodo2');
  assert.equal(resolveInstanceLabel({configured:'abc',hostname:()=> '***'}),'abc');
  assert.equal(resolveInstanceLabel({configured:'',hostname:()=> '***'}),'instancia');
  assert.equal(parseLabel('x'.repeat(41)),null);
  assert.equal(parseLabel('nome\\nhtml'),null);
});
test('M5-F: footer desktop tem indicador discreto, escapado e somente para sessao',()=>{
  const view=fs.readFileSync(path.join(ROOT,'views/partials/header.ejs'),'utf8');
  const source=fs.readFileSync(path.join(ROOT,'server.runtime.js'),'utf8');
  assert.match(view,/op-desktop-v2-sidebar__footer[\s\S]{0,370}ap-instance-label/);
  assert.match(view,/title="Instância: <%= instanceLabel %>"/);
  assert.match(view,/· <%= instanceLabel %>/);
  assert.doesNotMatch(view,/<%- instanceLabel %>/);
  assert.match(source,/res\.locals\.instanceLabel = INSTANCE_LABEL;/);
  const style=fs.readFileSync(path.join(ROOT,'public/app.css'),'utf8');
  assert.match(style,/\.op-desktop-v2-sidebar__footer \.ap-instance-label/);
});
test('M5-F: nos MariaDB podem usar o mesmo login Google e sessão compartilhada sem expor segredos',()=>{
  const result=assertMariaDbAuthClusterParity(PROFILE,{...PROFILE});
  assert.equal(result.aligned,true);
  assert.equal(result.liveTwoNodeDatabaseProofPending,true);
  assert.equal(result.sameSessionSigningKey,true);
  assert.equal(result.canonicalHttpsCallback,true);
  assert.equal(JSON.stringify(result).includes(PROFILE.oauth.clientSecret),false);
  assert.equal(JSON.stringify(result).includes(PROFILE.sessionSecret),false);
});
test('M5-F: recusa bancos, cookies, callbacks ou segredos distintos (sem cair no SQLite)',()=>{
  const pair=x=>assertMariaDbAuthClusterParity(PROFILE,{...PROFILE,...x});
  assert.throws(()=>pair({engine:'sqlite'}),/M5F_SHARED_MARIADB_REQUIRED/);
  assert.throws(()=>pair({database:'outra_instancia'}),/M5F_DATABASE_DIFFERENT/);
  assert.throws(()=>pair({databaseHost:'other.example.test'}),/M5F_DATABASE_DIFFERENT/);
  assert.throws(()=>pair({databaseTlsVerified:false}),/M5F_DATABASE_TLS_REQUIRED/);
  assert.throws(()=>pair({sessionStore:'sqlite'}),/M5F_SHARED_MARIADB_REQUIRED/);
  assert.throws(()=>pair({publicOrigin:'https://outro.example.test', oauth:{...PROFILE.oauth,
    callbackURL:'https://outro.example.test/auth/google/callback'}}),/M5F_PUBLIC_ORIGIN_DIFFERENT/);
  assert.throws(()=>pair({oauth:{...PROFILE.oauth,clientSecret:'outro'}}),/M5F_GOOGLE_OAUTH_SECRET_DIFFERENT/);
  assert.throws(()=>pair({sessionSecret:'outro-segredo-que-tem-muito-mais-de-40-caracteres'}),/M5F_SESSION_SECRET_DIFFERENT/);
  assert.throws(()=>pair({oauth:{...PROFILE.oauth,clientID:'outro'}}),/M5F_GOOGLE_OAUTH_DIFFERENT/);
  assert.throws(()=>pair({cookieSecure:false}),/M5F_COOKIE_POLICY_REQUIRED/);
  assert.throws(()=>pair({version:'8.18.0'}),/M5F_VERSION_DIFFERENT/);
  assert.throws(()=>pair({oauth:{...PROFILE.oauth,callbackURL:'https://outro.example.test/auth/google/callback'}}),/M5F_CALLBACK_MUST_USE_PUBLIC_ORIGIN/);
  assert.throws(()=>pair({publicOrigin:'http://pay.example.test', oauth:{...PROFILE.oauth,
    callbackURL:'http://pay.example.test/auth/google/callback'}}),/M5F_ORIGIN_INVALID/);
});
