'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

test('7.12.1 redistribui a grade desktop da nova compra sem alterar o mobile', () => {
  for (const file of ['views/home.ejs', 'views/detalhamento.ejs', 'views/month.ejs']) {
    const view = read(file);
    assert.match(view, /op-manual-purchase-core-fields/);
    assert.match(view, /op-manual-purchase-field--date/);
    assert.match(view, /op-manual-purchase-field--card/);
    assert.match(view, /op-manual-purchase-field--amount/);
    assert.match(view, /op-manual-purchase-field--installments/);
  }

  const css = read('public/app.css');
  assert.match(css, /@media \(min-width:1024px\)[\s\S]*grid-template-columns:minmax\(9rem,\.9fr\) minmax\(17rem,1\.75fr\) minmax\(9rem,\.82fr\) minmax\(6\.5rem,\.58fr\)/);
  assert.match(css, /@media \(min-width:640px\) and \(max-width:1023px\)[\s\S]*repeat\(2,minmax\(0,1fr\)\)/);
});

test('7.12.1 rich-select em modal flutua fora da area rolavel e nao empurra o rodape', () => {
  const app = read('public/app.js');
  const css = read('public/app.css');
  const month = read('views/month.ejs');

  assert.match(app, /function positionFloating\(\)/);
  assert.match(app, /document\.body\.appendChild\(menu\)/);
  assert.match(app, /op-rich-select-menu--floating/);
  assert.match(app, /window\.closeOpRichSelectMenus/);
  assert.match(app, /window\.addEventListener\('scroll',positionFloating,true\)/);
  assert.match(css, /\.op-rich-select-menu--floating\{/);
  assert.match(css, /position:fixed!important/);
  assert.match(month, /data-month-sheet-root/);
  assert.match(month, /data-month-sheet-surface/);
  assert.match(month, /function openMonthSheet\(/);
});

test('7.12.1 labels de campos em modais seguem caixa de sentenca', () => {
  const css = read('public/app.css');
  assert.match(css, /\[data-manual-modal\][\s\S]*text-transform:none!important/);
  assert.match(css, /\.op-modal-field-label[\s\S]*text-transform:none!important/);

  for (const file of ['views/home.ejs', 'views/detalhamento.ejs', 'views/month.ejs']) {
    const view = read(file);
    assert.doesNotMatch(view, />DATA DA COMPRA</);
    assert.doesNotMatch(view, />VALOR TOTAL \(R\$\)</);
    assert.match(view, />Data da compra</);
  }
});

test('7.12.1 configuracoes mantem cabecalhos fora das superficies e categorias usam modal dedicado', () => {
  const settings = read('views/settings.ejs');
  const category = read('views/partials/settings/categories-section.ejs');
  const css = read('public/app.css');

  for (const file of [
    'views/partials/settings/profile-section.ejs',
    'views/partials/settings/alerts-section.ejs',
    'views/partials/settings/pix-section.ejs',
    'views/partials/settings/security-section.ejs',
    'views/partials/settings/pluggy-section.ejs',
    'views/partials/settings/categories-section.ejs'
  ]) {
    assert.match(read(file), /(?:ssv-card|op-settings-profile-shell)/);
  }

  assert.match(category, /data-category-manager-open/);
  assert.match(category, /id="purchaseCategoryManagerModal"/);
  assert.match(category, /op-category-manager-modal__scroll/);
  assert.match(category, />Gerenciar categorias</);
  assert.match(settings, /purchaseCategoryManagerModal/);
  assert.match(settings, /data-category-manager-open/);
  assert.match(css, /body\.op-rebrand-v73 \.op-settings-content\{[\s\S]*background:transparent!important/);
  assert.match(css, /\.op-category-manager-modal__scroll\{[\s\S]*overflow-y:auto/);
});
