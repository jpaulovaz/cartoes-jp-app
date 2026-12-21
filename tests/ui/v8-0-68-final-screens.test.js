'use strict';
const { assertReleaseMetadata } = require('../helpers/releaseMetadata');
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=(name)=>fs.readFileSync(path.join(root,name),'utf8');
test('Setup conserva os cinco campos, o POST e as mensagens de erro',()=>{
 const s=read('views/setup.ejs');
 for(const key of ['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','GOOGLE_CALLBACK_URL','admin_name','admin_email']) assert.match(s,new RegExp('name="'+key+'"'));
 for(const marker of ['action="/setup"','method="post"','googleReady','error','success','type="password"','type="email"','required']) assert.ok(s.includes(marker),marker);
 assert.ok(!s.includes('name="admin_password"'));
});
test('Diagnostico Pluggy conserva acao e CSRF',()=>{
 const s=read('views/pluggy-diagnostics.ejs');
 for(const field of ['item.item_id','item.last_error','consent_expires_at','remote_updated_at','last_success_at','pluggyCSRF','/check']) assert.ok(s.includes(field),field);
 assert.ok(s.includes("include('partials/pluggy/movements-panel'"));
 for(const field of ['stats.cards','stats.statuses','availableAccounts','availableBills','availableRuns','movementsBasePath']) assert.ok(s.includes(field),field);
});
test('Offline nao remove recuperacao e controles de estado',()=>{
 const s=read('public/offline.html');
 for(const key of ['retryButton','lastPageButton','networkStatus','lastPageLabel','lastVisitLabel','draftSummaryItem','draftSummaryLabel','acerttapay:last-visit','acerttapay:offline-draft-summary','acerttapay:purge-local-drafts']) assert.ok(s.includes(key),key);
 assert.ok(s.includes('window.location.reload()'));
 assert.ok(!s.includes('/api/finance/save'));
});
test('Erro preserva mensagens e retorno dinamicos',()=>{
 const s=read('views/error.ejs');
 for(const key of ['errorTitle','errorMessage','actionHref','actionLabel','partials/header','partials/footer','history.back()']) assert.ok(s.includes(key),key);
 assert.ok(s.includes('ref.origin===location.origin'));
});
test('CSS e cache em versao correta e sem dependencia externa',()=>{
 const pkg=JSON.parse(read('package.json')), lock=JSON.parse(read('package-lock.json'));
 assertReleaseMetadata();assert.equal(lock.version,pkg.version);assert.equal(lock.packages[''].version,pkg.version);
 assert.ok(read('public/sw.js').includes("'/final-screens.css'"));
 assertReleaseMetadata();
 assert.ok(read('public/final-screens.css').includes('.af-diag'));
 assert.ok(read('public/final-screens.css').includes('.af-setup'));
 assert.ok(read('public/final-screens.css').includes('.af-error'));
});

test('Setup nao devolve Google Client Secret no HTML e preserva valor existente apenas no servidor',()=>{
 const server=read('server.runtime.js');
 const service=read('src/services/auth.service.js');
 assert.ok(server.includes("GOOGLE_CLIENT_SECRET: '', // Never render"));
 assert.ok(server.includes('setupSecretConfigured:'));
 assert.ok(service.includes("key === 'GOOGLE_CLIENT_SECRET'"));
 assert.ok(service.includes('getSettingValue(key)'));
 assert.ok(read('views/setup.ejs').includes('setupSecretConfigured'));
});
test('Setup conserva Client Secret do servidor apenas quando usuario deixa campo vazio',()=>{
 const {createAuthService}=require('../../src/services/auth.service');
 let saved=null;
 const service=createAuthService({
   repository:{completeInitialSetup:record=>{saved=record;}},
   isInitialSetupRequired:()=>true,normalizeEmail:x=>String(x||'').trim().toLowerCase(),
   GOOGLE_SETUP_KEYS:['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','GOOGLE_CALLBACK_URL'],
   getSettingDefinition:()=>({}),getSettingValue:key=>key==='GOOGLE_CLIENT_SECRET'?'stored-secret':'',
   sanitizeSettingValue:(_d,value)=>String(value||'').trim(),buildSeedValue:()=>'',
   currentConfigTimestamp:()=>new Date('2026-12-21'),DEFAULT_FINANCE_CATEGORIES:[],refreshRuntimeSettings:()=>{}
 });
 service.completeInitialSetupFromBody({admin_name:'Admin',admin_email:'admin@example.com',GOOGLE_CLIENT_ID:'google-client',GOOGLE_CLIENT_SECRET:'',GOOGLE_CALLBACK_URL:'https://example.com/auth/google/callback'});
 assert.ok(saved);
 assert.equal(saved.nextSettings.GOOGLE_CLIENT_SECRET,'stored-secret');
 service.completeInitialSetupFromBody({admin_name:'Admin',admin_email:'admin@example.com',GOOGLE_CLIENT_ID:'google-client',GOOGLE_CLIENT_SECRET:'new-secret',GOOGLE_CALLBACK_URL:'https://example.com/auth/google/callback'});
 assert.equal(saved.nextSettings.GOOGLE_CLIENT_SECRET,'new-secret');
});
