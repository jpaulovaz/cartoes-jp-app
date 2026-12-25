'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const base = path.join(__dirname, '..', '..');
const read = (file) => fs.readFileSync(path.join(base, file), 'utf8');

test('8.2.2 metadata is consistent without dependency changes', () => {
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  assert.equal(pkg.version, '8.2.2');
  assert.equal(lock.version, '8.2.2');
  assert.equal(lock.packages[''].version, '8.2.2');
});
test('global form stylesheet and quick add assets are versioned', () => {
  const header = read('views/partials/header.ejs');
  assert.match(header, /\/form-sheet-v822\.css\?v=8\.2\.2/);
  assert.match(header, /\/finance-quick-add-v820\.(css|js)\?v=8\.2\.2/);
  assert.match(header, /\/finance-control-v820\.css\?v=8\.2\.2/);
});
test('approved new purchase forms opt into sheets, across all routes', () => {
  const shared=read('views/partials/manual-purchase-desktop.ejs');
  assert.match(shared, /data-manual-modal data-ap-form-sheet/);
  assert.match(shared, /ap-form-sheet__layout/);
  assert.match(shared, /ap-form-sheet__panel/);
  for (const f of ['views/home.ejs', 'views/month.ejs', 'views/detalhamento.ejs']) {
    assert.match(read(f), /include\('partials\/manual-purchase-desktop'/, f);
  }
});

test('month purchase action editor retains the sheet class on reopen', () => {
  const file = read('views/month.ejs');
  assert.match(file, /root\.setAttribute\('data-ap-form-sheet'/);
  assert.match(file, /state\.surface\.className = `ap-form-sheet__panel/);
  assert.match(file, /ap-form-sheet__panel--wide', size !== 'default'/);
  assert.match(file, /op-month-recurring-modal ap-form-sheet/);
});
test('people and settings edit/photo forms are included', () => {
  assert.match(read('views/partials/people/contact-modal.ejs'), /id="contactModal" data-ap-form-sheet/);
  assert.match(read('views/partials/people/contact-photo-editor.ejs'), /id="profilePhotoCropModal" data-ap-form-sheet/);
  assert.match(read('public/settings-prototype.js'), /class="modal-overlay ap-form-sheet"/);
  assert.match(read('public/settings-prototype.js'), /class="dialog ap-form-sheet__panel/);
});
test('Pluggy add, edit, bank-activation, duplicate review and reconciliation opted in', () => {
  for (const f of ['views/pluggy.ejs', 'views/partials/pluggy/institution-edit-modal.ejs', 'views/pluggy-item.ejs', 'views/pluggy-shares.ejs']) {
    assert.match(read(f), /data-ap-form-sheet/, f);
  }
  assert.match(read('views/partials/pluggy-duplicate-review.ejs'), /ap-of-duplicate-dialog ap-form-sheet/);
});
test('monthly email modal is included; inline and admin forms are not converted', () => {
  assert.match(read('views/partials/monthly-email-summary-modal.ejs'), /data-monthly-email-modal data-ap-form-sheet/);
  for (const f of ['views/import.ejs', 'views/admin.ejs', 'views/admin-messages.ejs']) {
    if (fs.existsSync(path.join(base, f))) assert.doesNotMatch(read(f), /data-ap-form-sheet/, f);
  }
});
test('both themes use the app surface token in cards, drawers and new forms', () => {
  const css = read('public/form-sheet-v822.css');
  assert.match(css, /\.ac-finance-card\{[\s\S]*?background:var\(--ap-surface\)/);
  assert.match(css, /\.ac-finance-drawer,[\s\S]+?\.ac-quick-sheet\{[\s\S]+?background:var\(--ap-surface\)/);
  assert.match(css, /\.modal-overlay\.ap-form-sheet>[\s\S]*?background:var\(--ap-surface\)/);
});
test('mobile animation, safe area and reduced motion are included', () => {
  const css = read('public/form-sheet-v822.css');
  assert.match(css, /@media\(max-width:767px\)/);
  assert.match(css, /@keyframes ap-form-sheet-mobile-enter/);
  assert.match(css, /env\(safe-area-inset-top,0px\)/);
  assert.match(css, /prefers-reduced-motion:reduce/);
  assert.match(css, /\.ap-wallet-drawer\{animation:ap-form-sheet-mobile-enter/);
});
test('quick add choices are opaque, aligned and have matching icons', () => {
  const js = read('public/finance-quick-add-v820.js');
  const css = read('public/finance-quick-add-v820.css');
  for (const type of ['purchase','receipt','fixed','variable']) assert.match(js, new RegExp('quickIcon\\(\''+type+'\'\\)'));
  assert.match(css, /button\[data-quick-action\]\{[\s\S]*?display:flex;align-items:center/);
  assert.match(css, /background:var\(--ap-soft\)/);
});
test('PWA precache includes the sheet and invalidates the prior asset cache', () => {
  const sw = read('public/sw.js');
  assert.match(sw, /v8\.2\.2-form-sheets1/);
  assert.match(sw, /\/form-sheet-v822\.css\?v=8\.2\.2/);
});
