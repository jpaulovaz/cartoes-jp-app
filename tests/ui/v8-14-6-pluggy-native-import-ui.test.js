'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');

test('8.14.6: institution no longer renders reconnection-import panel for any item',()=>{
  const header=read('views/partials/pluggy/institution-header.ejs');
  assert.doesNotMatch(header,/Compras autorizadas na reconex[aã]o|data-reconnect-import|import-approved/);
  assert.doesNotMatch(header,/Selecionar todas as dispon[ií]veis|Importar selecionadas agora/);
  assert.match(header,/data-ap-of-institution-hero/);
  assert.match(header,/institution_display_name/);
  assert.match(header,/data-institution-name-open/);
});

test('8.14.6: original import and duplication flows remain accessible',()=>{
  const nav=read('views/partials/pluggy/page-nav.ejs');
  const routes=read('src/pluggy/routes.js');
  const modal=read('views/partials/pluggy/institution-edit-modal.ejs');
  assert.match(nav,/\/importacao/);
  assert.match(nav,/>Importação<\/a>/);
  assert.match(nav,/\/transacoes/);
  assert.match(routes,/router\.get\('\/items\/:itemId\/importacao'/);
  assert.match(routes,/router\.post\('\/duplicidades\/resolve-bulk'/);
  assert.match(routes,/finance\.importRemote/);
  assert.doesNotMatch(modal,/data-item-id-review-action|data-item-id-review/);
  assert.match(modal,/data-item-id-preview-form/);
});

test('8.14.6: unused UI asset and styles are actually removed',()=>{
  const nav=read('views/partials/pluggy/page-nav.ejs');
  const css=read('public/pluggy-item-replacement-v8141.css');
  const sw=read('public/sw.js');
  assert.equal(fs.existsSync(path.join(root,'public/pluggy-reconnection-import-v8145.js')),false);
  assert.equal(fs.existsSync(path.join(root,'tests/ui/v8-14-5-reconnection-import-ui.test.js')),false);
  assert.doesNotMatch(nav,/pluggy-reconnection-import-v8145\.js/);
  assert.doesNotMatch(sw,/pluggy-reconnection-import-v8145\.js/);
  assert.doesNotMatch(css,/\.ap-reconnect-import/);
  assert.doesNotMatch(css,/\.ap-item-review/,'old parallel review styles were removed');
  assert.match(css,/\.ap-item-confirm-tile/,'keep the confirmation of the Item ID change');
  const pkg=require(path.join(root,'package.json'));
  const pwa=pkg.pwaAssetVersion || pkg.version;
  assert.ok(nav.includes('pluggy-institution-edit.js?v='+pwa));
  assert.ok(nav.includes('pluggy-item-replacement-v8141.css?v='+pwa));
  assert.ok(sw.includes('acerttapay-static-v'+pwa+'-pluggy-ux'));
  assert.ok(sw.includes('pluggy-institution-edit.js?v='+pwa));
  assert.ok(sw.includes('pluggy-item-replacement-v8141.css?v='+pwa));
});

test('8.14.6: versioning matches lockfile without changes to dependency resolution',()=>{
  const pkg=require(path.join(root,'package.json'));
  const lock=require(path.join(root,'package-lock.json'));
  assert.match(pkg.version,/^8\.\d+\.\d+$/);
  assert.equal(lock.version,pkg.version);
  assert.equal(lock.packages[''].version,pkg.version);
  assert.deepEqual(pkg.dependencies,lock.packages[''].dependencies);
});

test('8.14.6: existing server reconciliation and audit routes stay available',()=>{
  const routes=read('src/pluggy/routes.js');
  const bridge=read('src/pluggy/remote-id-bridge.js');
  const backend=read('src/pluggy/reconnection-import-v8145.js');
  assert.match(routes,/router\.get\('\/items\/:itemId\/item-id\/import-approved'/);
  assert.match(routes,/router\.post\('\/items\/:itemId\/item-id\/import-approved\/start'/);
  assert.match(bridge,/review_decision==='independent'/);
  assert.match(bridge,/review_decision==='ignored'/);
  assert.match(backend,/finance\.importRemote/);
});
