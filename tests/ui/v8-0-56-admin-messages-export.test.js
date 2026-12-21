'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const view = read('views/admin-messages.ejs');
const css = read('public/app.css');
const routes = read('src/routes/adminMessages.routes.js');
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));

const testTitle = (title, fn) => test(title, fn);

testTitle('CSV export remains a visible navigation link in the messages catalog', () => {
  assert.match(view, /class="op-page-shell op-admin-messages-screen-v4[^\"]*ap-ui-screen--admin-messages"/);
  assert.match(view, /<a href="\/admin\/messages\/export\.csv"[^>]*>\s*Exportar CSV\s*<\/a>/);
  assert.match(view, /<div class="op-admin-v5-action-grid grid /);
});

testTitle('Desktop-only Admin cleanup does not target the messages actions', () => {
  assert.match(css, /body\[data-op-desktop-ui="v2"\] \.ap-ui-screen--admin \.op-admin-v5-action-grid,/);
  assert.doesNotMatch(css, /body\[data-op-desktop-ui="v2"\] \.op-admin-v5-action-grid,/);
  assert.match(css, /body\[data-op-desktop-ui="v2"\] \.ap-ui-screen--admin \.op-admin-v5-hero > div/);
  assert.doesNotMatch(css, /body\[data-op-desktop-ui="v2"\] \.op-admin-v5-hero > div/);
  assert.doesNotMatch(view, /class="[^\"]*\bap-ui-screen--admin\b(?!-)/);
});

testTitle('CSV export remains authenticated and maps to the existing export controller', () => {
  assert.match(routes, /router\.get\('\/messages\/export\.csv', deps\.ensureAuthenticated, controller\.exportCsv\)/);
});

testTitle('Importation review is clearly separate from the final commit', () => {
  assert.match(view, /<form action="\/admin\/messages\/import" method="POST" enctype="multipart\/form-data"/);
  assert.match(view, /Conferir importa\u00e7\u00e3o/);
  assert.doesNotMatch(view, /Ver pr\u00e9via do lote/);
  assert.match(view, /<form action="\/admin\/messages\/import\/confirm" method="POST"/);
  assert.match(view, /Aplicar lote/);
  assert.match(view, /<form action="\/admin\/messages\/import\/cancel" method="POST"/);
});

testTitle('Version and PWA cache are synchronized', () => {
  assert.equal(pkg.version, '8.0.56');
  assert.equal(lock.version, pkg.version);
  assert.equal(lock.packages[''].version, pkg.version);
  assert.match(read('public/sw.js'), /v8\.0\.56-admin-messages-export1/);
  assert.match(read('README.md'), /8\.0\.55 \u2192 8\.0\.56/);
});
