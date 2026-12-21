'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname,'../..');
const read = (rel) => fs.readFileSync(path.join(root, rel),'utf8');

test('8.0.50 central de settings conserva todos os grupos e navega por paines',()=>{
 const html=read('views/settings.ejs'),script=read('public/settings-social.js'),css=read('public/settings-social.css');
 for(const key of ['profile','rede','alerts','categories','pix','security','pluggy']){
  assert.match(html,new RegExp('data-settings-panel="'+key+'"'));
  assert.match(html,new RegExp('key:\\x27'+key+'\\x27'));
 }
 assert.match(html,/data-settings-home/);
 assert.match(html,/data-settings-detail/);
 assert.match(html,/data-settings-search/);
 assert.match(html,/ss-identity-card/);
 assert.match(script,/hashchange/);
 assert.match(script,/popstate/);
 assert.match(script,/aliases.*profile-photo/);
 assert.match(css,/max-width:767px/);
 assert.match(css,/grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});

test('8.0.50 preserva POSTs originais, foto, PIN, categorias, Pix e Pluggy',()=>{
 const html=read('views/settings.ejs');
 for (const section of ['profile-section','alerts-section','categories-section','pix-section','security-section','pluggy-section'])
  assert.ok(html.includes("partials/settings/"+section),`secao perdida: ${section}`);
 const profile=read('views/partials/settings/profile-section.ejs');
 assert.match(profile,/action="\/people"/);
 assert.match(profile,/action="\/people\/profile-photo"/);
 assert.match(profile,/profilePhotoCropModal/);
 assert.match(read('views/partials/settings/pix-section.ejs'),/action="\/settings\/pix"/);
 assert.match(read('views/partials/settings/alerts-section.ejs'),/action="\/people\/notification-preferences"/);
 assert.match(read('views/partials/settings/categories-section.ejs'),/action="\/purchase-categories"/);
 const pluggy=read('views/partials/settings/pluggy-section.ejs');
 assert.match(pluggy,/action="\/pluggy\/credentials"/);
 assert.match(pluggy,/_csrf/);
 const script=read('public/settings-social.js');
 assert.doesNotMatch(script,/fetch\(|sendBeacon|XMLHttpRequest/);
});

test('8.0.50 aplica os ajustes Pluggy aprovados e deixa contratos intactos',()=>{
 const nav=read('views/partials/pluggy/page-nav.ejs');
 assert.doesNotMatch(nav,/ap-of-mobile-section-eyebrow">Seção/);
 assert.match(nav,/data-ap-of-current-label/);
 assert.match(read('views/pluggy-item.ejs'),/ap-of-manage-links-action/);
 assert.match(read('public/design-system.css'),/\.ap-of-manage-links-action\s*\{\s*margin-left:auto/);
 assert.match(read('views/pluggy-import.ejs'),/flex flex-wrap items-center justify-end gap-3[^>]*><button[^>]*type="submit">Salvar configuração/);
});

test('8.0.50 cache PWA, scripts e versoes coerentes',()=>{
 const pkg=JSON.parse(read('package.json'));
 const lock=JSON.parse(read('package-lock.json'));
 assert.equal(pkg.version,'8.0.50');
 assert.equal(lock.version,'8.0.50');
 assert.equal(lock.packages[''].version,'8.0.50');
 const sw=read('public/sw.js');
 for(const x of ['settings-social.css','settings-social.js','v8.0.50-settings-prototype-complete1'])assert.ok(sw.includes(x));
 assert.match(read('README.md'),/8\.0\.50/);
 assert.match(read('docs/releases/8.0.50.md'),/8\.0\.50/);
});
