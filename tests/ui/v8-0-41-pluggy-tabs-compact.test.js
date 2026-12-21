'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const style = read('public/design-system.css');
const home = read('views/pluggy.ejs');
const item = read('views/pluggy-item.ejs');
const account = read('views/pluggy-account.ejs');
const importPage = read('views/pluggy-import.ejs');
const movements = read('views/pluggy-movements.ejs');
const sharing = read('views/pluggy-shares.ejs');
const navigation = read('views/partials/pluggy/page-nav.ejs');
const tabs = read('public/pluggy-tabs.js');
const route = read('src/pluggy/routes.js');

test('8.0.41: three institution cards on broad desktop, fewer columns on narrow screens', () => {
  assert.match(style, /\.ap-of-institution-grid\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(style, /@media \(min-width:769px\) and \(max-width:1120px\)/);
  assert.match(style, /@media \(max-width:\s*768px\)/);
  assert.match(home, /data-ap-of-search/);
  assert.match(home, /data-ap-of-filter/);
  assert.match(home, /institution_effective_logo_url/);
});

test('8.0.41: share safeguards explanation removed without touching reconciler', () => {
  assert.doesNotMatch(sharing, /Proteções mantidas|ap-of-share-safeguards/);
  for (const attr of ['data-reconcile-open', 'data-reconcile-modal', 'data-reconcile-preview-button', 'data-reconcile-confirm', 'data-reconcile-retry']) {
    assert.ok(sharing.includes(attr), attr);
  }
  assert.match(sharing, /purchaseSharingCSRF/);
});

test('8.0.41: tab navigation is canonical and has no redundant page footer links', () => {
  for (const tab of ['overview', 'links', 'import', 'transactions', 'history']) {
    assert.ok(navigation.includes(`data-tab="${tab}"`), tab);
  }
  for (const pathOrQuery of ['?tab=links', '/importacao', '/transacoes', '?tab=history']) {
    assert.ok(navigation.includes(pathOrQuery), pathOrQuery);
  }
  assert.match(navigation, /pluggy-tabs\.js\?v=8\.0\.48/);
  assert.doesNotMatch(item, /ap-of-item-import/);
  assert.match(item, /data-ap-of-workspace/);
});

test('8.0.41: overview only sync and bank, while links and history have dedicated local panels', () => {
  for (const token of ['data-ap-of-tab-panel="overview"', 'data-ap-of-tab-panel="links"', 'data-ap-of-tab-panel="history"', 'data-ap-of-bank', 'ap-of-item-sync', 'ap-of-item-links', 'ap-of-item-history']) {
    assert.ok(item.includes(token), token);
  }
  assert.match(item, /const selectedTab/);
  assert.match(item, /runs\.slice\(0,15\)/);
  assert.match(route, /activeTab/);
});

test('8.0.41: import and transaction filters remain on direct URLs and participate in tabs', () => {
  for (const template of [importPage, movements]) {
    assert.match(template, /data-ap-of-workspace/);
    assert.match(template, /data-ap-of-tab-content/);
    assert.match(template, /partials\/pluggy\/page-nav/);
    assert.match(template, /partials\/pluggy\/institution-header/);
  }
  assert.match(importPage, /\/politica/);
  assert.match(importPage, /name="_csrf"/);
  assert.match(movements, /partials\/pluggy\/movements-panel/);
  assert.match(read('views/partials/pluggy/movements-panel.ejs'), /data-pluggy-filter-toggle/);
});

test('8.0.41: tab navigation is progressive: GET fetch, history restore, abort and native fallback', () => {
  for (const token of ['new AbortController()', 'X-Requested-With', 'history.pushState', "window.addEventListener('popstate'", 'DOMParser()', 'replaceChildren', 'location.assign', 'data-ap-of-tab-panel', 'runInline']) {
    assert.ok(tabs.includes(token), token);
  }
  assert.doesNotMatch(tabs, /method:\s*['"]POST['"]|fetch\([^,]+,\s*\{\s*method:\s*['"]POST/);
  assert.match(tabs, /incoming\.dataset\.apOfItemId !== itemId/);
  assert.match(tabs, /credentials:\s*'same-origin'/);
});

test('8.0.41: account card previews use compact bounds and bank-link actions unchanged', () => {
  assert.match(style, /\.ap-of\.ap-of-account\s+\.ap-of-account-preview-grid/);
  assert.match(style, /max-width:\s*355px/);
  assert.match(account, /data-pluggy-card-picker/);
  assert.match(account, /data-pluggy-person-picker/);
  assert.match(account, /name="_csrf"/);
  assert.match(account, /enlargedLogos:\s*true/);
});

test('8.0.41: shared identity editor is still actionable in every tab', () => {
  for (const template of [item, importPage, movements]) {
    assert.match(template, /partials\/pluggy\/institution-header/);
    assert.match(template, /partials\/pluggy\/institution-edit-modal/);
  }
  const editor = read('public/pluggy-institution-edit.js');
  assert.match(editor, /data-institution-name-open/);
  assert.match(editor, /data-institution-name-modal/);
  assert.match(read('views/partials/pluggy/institution-edit-modal.ejs'), /name="_csrf" value="<%= pluggyCSRF %>"/);
});

test('8.0.41: semantic version and cache are synchronized', () => {
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  assert.equal(pkg.version, '8.0.50');
  assert.equal(lock.version, '8.0.50');
  assert.equal(lock.packages[''].version, '8.0.50');
  assert.match(read('public/sw.js'), /v8\.0\.50-settings-prototype-complete1/);
  assert.match(read('README.md'), /8\.0\.41/);
  assert.match(read('docs/releases/8.0.41.md'), /8\.0\.40/);
});
