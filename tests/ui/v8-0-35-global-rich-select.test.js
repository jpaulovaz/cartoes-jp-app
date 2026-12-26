'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const modal = read('views/partials/mobile-global-purchase.ejs');
const app = read('public/app.js');
const css = read('public/app.css');
const rebrand = read('public/rebrand.css');
const start = app.indexOf('function setupGlobalManualPurchaseModal()');
const end = app.indexOf("document.addEventListener('DOMContentLoaded', async () =>", start);
const globalScript = app.slice(start, end);

test('8.0.35: global Cartao and Categoria use the existing rich-select, without replacing native submitted fields', () => {
  const card = modal.match(/<select\b[^>]*name="card_id"[^>]*>/)?.[0] || '';
  const category = modal.match(/<select\b[^>]*name="purchase_category_id"[^>]*>/)?.[0] || '';
  assert.match(card, /data-manual-card-select/);
  assert.match(card, /data-op-rich-select/);
  assert.match(card, /required/);
  assert.match(category, /data-purchase-category-select/);
  assert.match(category, /data-op-rich-select/);
  assert.match(category, /data-rich-searchable="1"/);
  assert.match(modal, /<option value="__new__" data-rich-kind="create">\+ Nova categoria<\/option>/);
  assert.match(modal, /<label for="op-global-purchase-card">Cartão<\/label>/);
  assert.match(modal, /<label for="op-global-purchase-category">Categoria \(opcional\)<\/label>/);
  assert.match(modal, /data-purchase-category-custom-shell/);
  assert.match(modal, /data-purchase-category-custom-input/);
});

test('8.0.35: both lists rebuild after refreshing scoped API options, and support no active cards', () => {
  assert.match(globalScript, /fetch\('\/txn\/manual\/options'/);
  assert.match(globalScript, /populateOptions\(result\.cards, cardSelect/);
  assert.match(globalScript, /populateOptions\(result\.categories, categorySelect/);
  assert.match(globalScript, /window\.enhanceOpRichSelects\(modal\)/);
  assert.match(globalScript, /\[cardSelect, categorySelect\]\.forEach\(\(select\) => \{\s*if \(typeof select\.__opRichRebuild/);
  assert.match(globalScript, /if \(!result\.cards\.length\)/);
  assert.match(globalScript, /submitButton\.disabled = true/);
  assert.match(globalScript, /const createOption = new Option\('\+ Nova categoria', '__new__'\)/);
  assert.match(globalScript, /createOption\.dataset\.richKind = 'create'/);
});

test('8.0.35: the shared listbox refreshes its visual selection after last card or draft restoration', () => {
  assert.match(globalScript, /syncManualPurchaseDefaults\(modal\);\s*await maybeRestoreManualPurchaseDraft\(modal, form\);/);
  assert.match(globalScript, /typeof select\.__opRichSync === 'function'/);
  assert.match(globalScript, /categorySelect\.dispatchEvent\(new Event\('change'/);
  assert.match(globalScript, /cardSelect\.dispatchEvent\(new Event\('change'/);
  assert.match(globalScript, /resetManualPurchaseForm\(modal, form\)/);
});

test('8.0.35: floating dropdown closes with modal; hidden native selects stay outside focus trap', () => {
  // The successful save and post-commit recovery both close floating menus.
  assert.equal((globalScript.match(/window\.closeOpRichSelectMenus\(\)/g)||[]).length, 3);
  assert.match(globalScript, /if \(committed\)[\s\S]*?closeOpRichSelectMenus\(\)/);
  assert.match(globalScript, /!node\.classList\.contains\('op-rich-select-native'\)/);
  assert.match(css, /\.op-rich-select-menu\.hidden \{ display: none !important; \}/);
  assert.match(css, /\.op-rich-select-option \{[\s\S]*?background: transparent;/);
  assert.match(rebrand, /\.op-global-purchase__select-field \{ display: grid; gap: 5px; min-width: 0; \}/);
  assert.match(rebrand, /\.op-global-purchase__form select:not\(\[data-op-rich-select\]\)/);
});

test('8.0.35: scope limited to listboxes; global save stays asynchronous and other controls remain', () => {
  for (const inputName of ['date', 'card_id', 'amount', 'installments', 'first_due', 'description', 'purchase_category_id', 'assign_to_owner', 'is_recurring']) {
    assert.ok(modal.includes(`name="${inputName}"`), inputName);
  }
  assert.match(modal, /<button type="submit" class="op-btn op-btn-success op-global-purchase__submit"/);
  assert.match(globalScript, /fetch\(form\.action/);
  assert.match(globalScript, /redirect: 'manual'/);
  assert.match(globalScript, /window\.dispatchEvent\(new CustomEvent\('op:manual-purchase-created'/);
  assert.match(globalScript, /clearManualPurchaseDraftRecord\(\)/);
  assert.match(globalScript, /Sem internet/);
});

test('8.0.35: version and static cache updated without changing Android PWA manifest', () => {
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  const manifest = JSON.parse(read('public/manifest.json'));
  assert.equal(pkg.version, '8.0.50');
  assert.equal(lock.version, '8.0.50');
  assert.equal(lock.packages[''].version, '8.0.50');
  assert.equal(manifest.theme_color, '#000000');
  const sw = read('public/sw.js');
  assert.match(sw, /acerttapay-static-v8\.0\.50-settings-prototype-complete1/);
  assert.match(sw, /acerttapay-runtime-v8\.0\.50-settings-prototype-complete1/);
  assert.ok(fs.existsSync(path.join(root, 'docs/releases/8.0.35.md')));
});
