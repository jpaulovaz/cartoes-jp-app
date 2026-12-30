'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('8.3.2: o popup de Banco/Categoria compartilha a camada do drawer financeiro', () => {
  const app = read('public/app.js');
  const css = read('public/finance-control-v820.css');
  const finance = read('public/finance-control-v820.js');
  const overlay = Number(css.match(/\.ac-finance-overlay\{[^}]*z-index:(\d+)/)?.[1]);
  const confirm = Number(css.match(/\.ac-finance-overlay-confirm\{[^}]*z-index:(\d+)/)?.[1]);
  assert.equal(overlay, 10110);
  assert.equal(confirm, 10111);
  assert.ok(confirm > overlay, 'confirmacao deve sobrepor dropdown');
  assert.match(app, /const financeOverlay=select\.closest\('#ac-finance-drawer'\)/);
  assert.match(app, /window\.getComputedStyle\(financeOverlay\)\.zIndex/);
  assert.match(app, /financeOverlay \? String\(Number\.isFinite\(financeLayer\)\?financeLayer:10110\)/);
  assert.match(app, /document\.body\.appendChild\(menu\)/);
  assert.match(app, /\[aria-modal="true"\]/);
  assert.match(finance, /window\.enhanceOpRichSelects\?\.\(fields\)/);
  assert.match(finance, /<select name="category_id" data-op-rich-select/);
  assert.match(finance, /<select name="bank" data-op-rich-select/);
});

test('8.3.2: os outros rich selects mantem seu nivel original', () => {
  const app = read('public/app.js');
  assert.match(app, /select\.closest\('\.asp-pix-panel'\) \? '120000'/);
  assert.match(app, /: '10080';/);
  assert.match(app, /select\.dispatchEvent\(new Event\('change',\{bubbles:true\}\)\)/);
  assert.match(app, /field\.appendChild\(menu\)/);
});

test('8.3.2: modal financeiro preservado na versão 8.3.3 e assets renovados', () => {
  const pack = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  const header = read('views/partials/header.ejs');
  const sw = read('public/sw.js');
  const parts = pack.version.split('.').map(Number);
  assert.equal(parts[0], 8);
  assert.ok(parts[1] > 3 || (parts[1] === 3 && parts[2] >= 6));
  assert.equal(lock.version, pack.version);
  assert.equal(lock.packages[''].version, pack.version);
  assert.deepEqual(pack.dependencies, lock.packages[''].dependencies);
  const pwaVersion = pack.pwaAssetVersion || pack.version;
  assert.ok(header.includes('/app.js?v=' + pwaVersion));
  assert.ok(sw.includes('/app.js?v=' + pwaVersion));
  assert.ok(sw.includes('acerttapay-static-v' + pwaVersion + '-'));
  assert.ok(sw.includes('acerttapay-runtime-v' + pwaVersion + '-'));
  assert.match(header, /\/finance-control-v820\.js\?v=8\.3\.1/);
});
