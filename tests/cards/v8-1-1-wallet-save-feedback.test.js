'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

test('8.1.1: the external save button has a dedicated busy state', () => {
  const html = read('views/cards.ejs');
  const js = read('public/cards-wallet.js');
  const css = read('public/cards-wallet.css');
  assert.match(html, /data-wallet-save data-loading-label="Salvando alterações…"/);
  assert.match(html, /form="ap-wallet-form-<%= c.id %>" data-wallet-save/);
  assert.match(js, /querySelectorAll\('\[data-wallet-edit-form\]'\)/);
  assert.match(js, /form\.addEventListener\('submit'/);
  assert.match(js, /form\.dataset\.walletSubmitting === '1'/);
  assert.match(js, /event\.preventDefault\(\); \/\/ A second Enter/);
  assert.match(js, /button\.disabled = true/);
  assert.match(js, /button\.setAttribute\('aria-busy', 'true'\)/);
  assert.match(js, /button\.innerHTML = .*ap-wallet-save-spinner/);
  assert.match(js, /event\.persisted\) editForms\.forEach\(restoreSaveButton\)/);
  assert.match(css, /prefers-reduced-motion:reduce/);
  assert.doesNotMatch(js, /fetch\(.*cards\//, 'POST/redirect remains unchanged');
});

test('8.1.1: assets and release version are synchronized', () => {
  const pkg = require(path.join(root, 'package.json'));
  const lock = require(path.join(root, 'package-lock.json'));
  assert.equal(pkg.version, '8.1.2');
  assert.equal(lock.version, pkg.version);
  assert.equal(lock.packages[''].version, pkg.version);
  assert.match(read('views/cards.ejs'), /cards-wallet\.js\?v=8\.1\.1/);
  assert.match(read('views/partials/header.ejs'), /cards-wallet\.css\?v=8\.1\.1/);
  assert.match(read('public/sw.js'), /v8\.1\.2-purchase-action-feedback1/);
});
