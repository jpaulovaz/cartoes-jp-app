'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const account = read('views/pluggy-account.ejs');
const hub = read('views/pluggy.ejs');
const routes = read('src/pluggy/routes.js');
const tabs = read('public/pluggy-tabs.js');
const nav = read('views/partials/pluggy/page-nav.ejs');

test('8.0.43: remove only redundant descriptions, preserving bank-link controls', () => {
  for (const text of [
    'A escolha não altera os finais detectados',
    'A opção “Adicionar novo cartão” usa o nome',
    'Um final bancário não determina sozinho o destinatário'
  ]) assert.ok(!account.includes(text), text);
  for (const token of ['data-pluggy-endings-batch', 'data-pluggy-card-picker', 'data-pluggy-classification-picker', 'data-pluggy-person-picker', 'name="_csrf"', 'actionBase']) {
    assert.ok(account.includes(token), token);
  }
});

test('8.0.43: remove visible institution count without breaking search and zero-result state', () => {
  assert.doesNotMatch(hub, /instituições exibidas|instituição exibida|data-ap-of-count/);
  assert.match(hub, /data-ap-of-no-results/);
  assert.match(hub, /search\.addEventListener\('input',refresh\)/);
  assert.match(hub, /data-ap-of-filter/);
  assert.match(hub, /if\(none\)none\.hidden=visible!==0/);
});

test('8.0.43: server renders authenticated GET fragments, preserving original full URLs', () => {
  assert.match(routes, /router\.use\(ensureAuthenticated\)/);
  assert.match(routes, /req\.get\('X-Requested-With'\)==='AcerttaPay-Pluggy-Tabs'/);
  assert.match(routes, /res\.vary\('X-Requested-With'\)/);
  assert.match(routes, /X-AcerttaPay-Tab-Fragment/);
  assert.match(routes, /'Cache-Control','no-store, private'/);
  assert.match(routes, /Server-Timing/);
  assert.match(routes, /pluggy-data;dur=/);
  for (const [route, tab] of [['/items/:itemId/importacao','import'],['/items/:itemId/transacoes','transactions']]) {
    assert.ok(routes.includes(`router.get('${route}'`),route);
    assert.ok(routes.includes(`},'${tab}',startedAt)`),tab);
  }
  for (const file of ['views/pluggy-item.ejs','views/pluggy-import.ejs','views/pluggy-movements.ejs']) {
    const template=read(file);
    assert.match(template, /typeof tabOnly !== 'undefined' && tabOnly === true/);
    assert.match(template, /data-ap-of-tab-content data-ap-of-item-id="<%= item\.item_id %>"/);
    assert.match(template, /if \(!tabOnlyPage\)/);
    assert.match(template, /partials\/pluggy\/page-nav/);
    assert.match(template, /partials\/footer/);
  }
});

test('8.0.43: tabs load only same-item GET fragments with feedback and native fallback', () => {
  for (const required of [
    'new AbortController()', 'X-Requested-With', "credentials: 'same-origin'", "cache: 'no-store'",
    'LOAD_TIMEOUT_MS = 12000', 'setTimeout(', 'clearTimeout(', 'aria-busy', 'is-loading',
    'X-AcerttaPay-Tab-Fragment', 'incoming.dataset.apOfItemId !== itemId',
    'history.pushState', "window.addEventListener('popstate'", 'location.assign',
    'DOMParser()', 'replaceChildren', 'runInline', 'response.redirected'
  ]) assert.ok(tabs.includes(required),required);
  assert.doesNotMatch(tabs, /method:\s*['"]POST['"]/);
  assert.match(nav,/data-ap-of-tab-status/);
  assert.match(nav,/pluggy-tabs\.js\?v=8\.0\.48/);
  assert.match(read('public/design-system.css'), /\.ap-of-workspace \.ap-of-page-nav a\.is-loading::after/);
});

test('8.0.43: cards, import decisions and transaction controls remain in place', () => {
  assert.match(account,/data-pluggy-ending-card/);
  assert.match(read('views/pluggy-import.ejs'),/name="_csrf"/);
  assert.match(read('views/pluggy-import.ejs'),/\/importacao\/politica/);
  assert.match(read('views/partials/pluggy/movements-panel.ejs'),/data-pluggy-filter-toggle/);
  assert.match(routes,/router\.post\('\/items\/:itemId\/importacao\/politica'/);
  assert.match(routes,/router\.post\('\/items\/:itemId\/accounts\/:accountId\/endings'/);
});

test('8.0.43: version, cache and release documentation consistent', () => {
  const pkg=JSON.parse(read('package.json'));
  const lock=JSON.parse(read('package-lock.json'));
  assert.equal(pkg.version,'8.0.50');
  assert.equal(lock.version,'8.0.50');
  assert.equal(lock.packages[''].version,'8.0.50');
  assert.match(read('public/sw.js'), /v8\.0\.50-settings-prototype-complete1/);
  assert.match(read('README.md'), /8\.0\.42 → 8\.0\.43/);
  assert.match(read('docs/releases/8.0.43.md'), /8\.0\.42/);
});
