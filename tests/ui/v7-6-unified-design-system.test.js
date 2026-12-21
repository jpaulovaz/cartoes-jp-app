'use strict';





const test = require('node:test');


const assert = require('node:assert/strict');


const fs = require('node:fs');


const path = require('node:path');





const root = path.resolve(__dirname, '../..');


const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');





const css = read('public/rebrand.css');


const detail = read('views/detalhamento.ejs');


const summary = read('views/summary.ejs');


const month = read('views/month.ejs');


const admin = read('views/admin.ejs');


const header = read('views/partials/header.ejs');


const sw = read('public/sw.js');





test('7.6.0 exposes one restrained design-system scale instead of per-screen card styling', () => {


  const pkg = JSON.parse(read('package.json'));


  assert.equal(pkg.version, '8.0.50');


  assert.match(css, /AcerttaPay 7\.6\.0 - unified visual system/);


  assert.match(css, /--ap-shadow:\s*none;/);


  assert.match(css, /--ap-radius:\s*12px;/);


  assert.match(css, /--ap-radius-control:\s*10px;/);


  for (const token of ['--ap-type-caption', '--ap-type-meta', '--ap-type-body', '--ap-type-section', '--ap-type-page']) {


    assert.ok(css.includes(token), `typography token missing: ${token}`);


  }


  assert.match(css, /\.op-page-hero\s*\{[\s\S]*?background:\s*transparent\s*!important;[\s\S]*?box-shadow:\s*none\s*!important;/);


});





test('7.6.0 moves operational dashboard headings outside their data surfaces', () => {


  // Na interface integrada 8.0.80, os títulos ficam nos painéis reais;
  // não há uma segunda camada de cards do design-system anterior.
  const expected = ['id="op-dashboard-alerts"', 'id="grana-entra"', 'id="grana-sai"',
    'dv80-finance-panel--calc', 'dv80-finance-panel--notes'];
  for (const marker of expected) assert.ok(detail.includes(marker), `detail block missing: ${marker}`);
  assert.match(detail, /dv80-section-heading[\s\S]*Entradas e despesas/);
  assert.match(read('public/detalhamento-v80.css'), /dv80-finance-panel\{[^}]*border:1px solid var\(--line\)/);


  assert.match(css, /\.ap-section-block\s*\{[\s\S]*?border:\s*0\s*!important;[\s\S]*?background:\s*transparent\s*!important;/);


  assert.match(css, /\.ap-section-block__surface\s*\{[\s\S]*?border:\s*1px solid var\(--ap-line\)/);


});





test('7.6.0 applies the same section contract beyond the dashboard', () => {


  assert.match(summary, /data-summary-cash-section/);


  assert.match(summary, /op-mobile-pro-balance-card/);


  assert.doesNotMatch(summary, /data-summary-cash-section[^>]*ap-section-block__surface/);


  assert.match(month, /op-month-ledger-section ap-section-block/);


  assert.match(month, /op-month-ledger-card ap-section-block__surface/);


  assert.match(month, /op-table-shell op-month-table-shell/);


  assert.match(admin, /op-surface-card ap-section-block/);


  assert.match(admin, /ap-section-block__head/);


  assert.match(admin, /ap-section-block__surface/);


  for (const className of ['op-settings-profile-panel', 'op-network-list-section', 'op-pluggy-panel-v6', 'op-import-upload-card', 'op-admin-messages-section-card']) {


    assert.ok(css.includes(className), `global surface coverage missing: ${className}`);


  }


});





test('7.6.0 preserves two shells and gives phones their own density instead of redefining functionality', () => {


  assert.match(header, /data-op-rebrand="v7\.14\.6"/);


  assert.match(css, /body\.op-rebrand-v73\.op-device-large/);


  assert.match(css, /body\.op-rebrand-v73\.op-device-phone/);


  assert.match(css, /@media \(orientation:\s*landscape\)/);


  assert.match(css, /op-device-phone \.op-page-hero__title/);


  assert.match(css, /op-device-phone \.ap-section-block__surface/);


  assert.doesNotMatch(css, /\(pointer:\s*(?:coarse|fine)\)/);


  assert.doesNotMatch(css, /\(hover:\s*hover\)/);


});





test('7.6.0 keeps semantic overlays distinct while removing decorative page elevation', () => {


  assert.match(css, /retaining dialog,[\s\S]*menu and notification elevation/);


  assert.match(css, /\.op-app-main \[class~="shadow-sm"\]\s*\{\s*box-shadow:\s*none\s*!important;/);


  assert.doesNotMatch(css, /\.op-app-main \[class~="shadow-lg"\]\s*\{\s*box-shadow:\s*none/);


});





test('7.6.0 rotates the PWA caches for the visual migration', () => {


  assert.match(sw, /acerttapay-static-v8\.0\.50-settings-prototype-complete1/);


  assert.match(sw, /acerttapay-runtime-v8\.0\.50-settings-prototype-complete1/);


});


