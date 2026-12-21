'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const main = read('views/pluggy.ejs');
const item = read('views/pluggy-item.ejs');
const nav = read('views/partials/pluggy/page-nav.ejs');
const style = read('public/design-system.css');
const routes = read('src/pluggy/routes.js');

test('8.0.39: removes only the global totals strip, retaining real alerts', () => {
  assert.doesNotMatch(main, /instituições ativas.*contas vinculadas.*itens para conferir/s);
  assert.match(main, /include\('partials\/pluggy-duplicate-review'/);
  assert.match(main, /data-ap-of-no-results/);
  assert.match(main, /ap-of-health/);
});
test('8.0.39: institution images use real Pluggy logo or documented fallback without decorative background', () => {
  assert.match(main, /institution_effective_logo_url/);
  assert.match(main, /'\/pluggy\/items\/'\+item\.item_id\+'\/logo'/);
  assert.match(main, /connector_image_url \|\| '\/institutions\/default.svg'/);
  assert.match(main, /<img class="ap-of-logo"/);
  assert.match(style, /\.ap-of-logo\s*\{[\s\S]*?background: transparent; border: none;[\s\S]*?box-shadow: none;/);
});
test('8.0.39: search/filter state is purely client-side and preserves API operations', () => {
  assert.match(main, /data-ap-of-search/);
  assert.match(main, /data-ap-of-filter="all"/);
  assert.match(main, /data-ap-of-filter="attention"/);
  assert.match(main, /data-ap-of-filter="deleted"/);
  assert.match(main, /search\.addEventListener\('input',refresh\)/);
  assert.match(main, /card\.hidden=!matched/);
  assert.match(main, /href="\/pluggy\/items\/<%= item\.item_id %>"/);
  assert.doesNotMatch(main, /fetch\(|fetcher\(|window\.location\.reload\(\)/);
});
test('8.0.39: original add-institution POST and CSRF stay in place', () => {
  assert.match(main, /data-pluggy-add-modal/);
  assert.match(main, /method="post" action="\/pluggy\/items"/);
  assert.match(main, /name="_csrf" value="<%= pluggyCSRF %>"/);
  assert.match(main, /name="item_id" required maxlength="36"/);
  assert.match(main, /href="\/settings#pluggy"/);
  assert.match(main, /href="\/pluggy\/compartilhamentos"/);
});
test('8.0.39: institution navigation links only to existing endpoints and native anchors', () => {
  for(const href of ['?tab=links','/importacao','/transacoes','?tab=history']) assert.ok(nav.includes(href),href);
  assert.match(item, /id="cartoes-e-vinculos"/);
  assert.match(item, /id="historico"/);
  for(const route of ["router.get('/items/:itemId'","router.get('/items/:itemId/importacao'","router.get('/items/:itemId/transacoes'","router.get('/compartilhamentos'"]) assert.ok(routes.includes(route), route);
  for(const view of ['views/pluggy-item.ejs','views/pluggy-account.ejs','views/pluggy-import.ejs','views/pluggy-movements.ejs']) assert.match(read(view),/partials\/pluggy\/page-nav/);
});
test('8.0.39: sensitive forms and actions stay in their original templates', () => {
  for (const token of ['/check','/sync/toggle','/remove']) assert.ok(item.includes(token),token);
  assert.match(read('views/partials/pluggy/institution-header.ejs'),/data-institution-name-open/);
  assert.match(read('views/partials/pluggy/institution-edit-modal.ejs'),/data-directory-search/);
  for (const token of ['data-reconcile-preview-button','data-reconcile-confirm','data-reconcile-retry','data-reconcile-progress']) assert.ok(read('views/pluggy-shares.ejs').includes(token),token);
  for(const token of ['data-import-policy-picker','data-import-policy-menu','/politica']) assert.ok(read('views/pluggy-import.ejs').includes(token),token);
  for(const token of ['data-pluggy-card-picker','data-pluggy-person-picker','data-pluggy-classification-picker']) assert.ok(read('views/pluggy-account.ejs').includes(token),token);
});
test('8.0.39: Open Finance styles scoped to two themes and responsive widths', () => {
  assert.match(style, /\.ap-of-home/);
  assert.match(style, /html\.dark \.ap-of/);
  assert.match(style, /grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(style, /@media \(min-width:769px\) and \(max-width:1120px\)/);
  assert.match(style, /@media \(max-width: 768px\)/);
  assert.match(style, /@media \(max-width: 390px\)/);
  assert.match(style, /\.ap-of-item \{ display:grid/);
});
test('8.0.39: version and PWA cache updated without dependencies or migrations', () => {
  const pkg=JSON.parse(read('package.json'));
  const lock=JSON.parse(read('package-lock.json'));
  assert.equal(pkg.version,'8.0.50');
  assert.equal(lock.version,'8.0.50');
  assert.equal(lock.packages[''].version,'8.0.50');
  assert.match(read('public/sw.js'),/v8\.0\.50-settings-prototype-complete1/);
});
