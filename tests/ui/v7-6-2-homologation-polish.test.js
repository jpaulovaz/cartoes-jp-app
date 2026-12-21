'use strict';





const test = require('node:test');


const assert = require('node:assert/strict');


const fs = require('node:fs');


const path = require('node:path');





const root = path.resolve(__dirname, '../..');


const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');





const pkg = JSON.parse(read('package.json'));


const month = read('views/month.ejs');


const pluggyAccount = read('views/pluggy-account.ejs');


const dup = read('views/partials/pluggy-duplicate-review.ejs');


const css = read('public/rebrand.css');


const sw = read('public/sw.js');





test('7.6.3 identifies the patch version and cache generation', () => {


  assert.equal(pkg.version, '8.0.50');


  assert.match(sw, /acerttapay-static-v8\.0\.50-settings-prototype-complete1/);


  assert.match(sw, /acerttapay-runtime-v8\.0\.50-settings-prototype-complete1/);


});





test('7.6.3 keeps month heading/action structurally outside the ledger card', () => {


  const head = month.indexOf('class="op-month-ledger-head ap-section-block__head"');


  const card = month.indexOf('class="op-month-ledger-card ap-section-block__surface"');


  const tableShell = month.indexOf('class="op-table-shell op-month-table-shell');


  assert.ok(head >= 0 && card > head && tableShell > card);


  assert.match(month, /class="op-month-ledger-section ap-section-block"/);


  assert.match(css, /op-month-ledger-section > \.op-month-ledger-card[\s\S]*?background:\s*var\(--ap-surface\)\s*!important;/);


});





test('7.6.3 uses the same credit-card grid for Pluggy endings as the wallet', () => {


  assert.match(pluggyAccount, /class="op-credit-card-grid op-pluggy-ending-grid ap-of-account-preview-grid"/);


  assert.doesNotMatch(pluggyAccount, /op-wallet-grid grid gap-4 sm:grid-cols-2/);


  assert.match(pluggyAccount, /include\("partials\/credit-card-front", \{ c: pluggyVisualCard, editable: false, enlargedLogos: true \}\)/);


});





test('7.6.3 duplicate bulk footer has only the three ordered actions on one desktop row', () => {


  assert.doesNotMatch(dup, /A fila desaparece quando todos os casos forem decididos/);


  assert.match(dup, /data-pluggy-duplicate-review-actions/);


  assert.match(dup, /sm:flex-row sm:flex-nowrap/);


  const keep = dup.indexOf('Manter todas as existentes');


  const include = dup.indexOf('Importar / mostrar todas');


  const overwrite = dup.lastIndexOf('Importar e sobrescrever todas');


  assert.ok(keep >= 0 && include > keep && overwrite > include);


});


