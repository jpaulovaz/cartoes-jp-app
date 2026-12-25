'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

test('7.12 remove administracao estrutural de categorias de /month e move para Settings', () => {
  const month = read('views/month.ejs');
  const settings = read('views/settings.ejs');
  const partial = read('views/partials/settings/categories-section.ejs');

  assert.doesNotMatch(month, /op-month-categories-card/);
  assert.match(settings, /key:'categories'/);
  assert.match(settings, /data-settings-panel="categories"/);
  assert.match(settings, /partials\/settings\/categories-section/);
  assert.match(partial, /<section id="categories"/);
  assert.match(partial, /Nova categoria/);
  assert.match(partial, /Renomear/);
  assert.match(partial, /Remover/);
  assert.doesNotMatch(partial, /<details/);
  assert.doesNotMatch(partial, /Categorias arquivadas/);
});

test('7.12 remocao de categoria preserva historico e libera apenas mapeamentos Pluggy', () => {
  const runtime = read('server.runtime.js');
  const start = runtime.indexOf('function removePurchaseCategory');
  const end = runtime.indexOf('\nfunction normalizeProfileKind', start);
  assert.ok(start >= 0 && end > start);
  const block = runtime.slice(start, end);

  assert.match(block, /DELETE FROM pluggy_category_mappings/);
  assert.match(block, /UPDATE purchase_categories SET active = 0/);
  assert.match(block, /FROM transactions WHERE user_id = \? AND purchase_category_id = \?/);
  assert.match(block, /FROM recurring_rules WHERE user_id = \? AND purchase_category_id = \?/);
  assert.doesNotMatch(block, /DELETE FROM purchase_categories/);
  assert.doesNotMatch(block, /UPDATE transactions[\s\S]*purchase_category_id\s*=\s*NULL/i);
  assert.doesNotMatch(block, /UPDATE recurring_rules[\s\S]*purchase_category_id\s*=\s*NULL/i);
});

test('7.12 categoria padrao renomeada conserva identidade interna e nao renasce com nome antigo', () => {
  const migration = read('src/purchase-categories/schema-v712.js');
  const runtime = read('server.runtime.js');
  assert.match(migration, /ADD COLUMN seed_key TEXT/);
  assert.match(migration, /SET seed_key = normalized_name/);
  assert.match(migration, /idx_purchase_categories_seed_key/);
  assert.match(runtime, /row\.seed_key \|\| row\.normalized_name/);
  assert.match(runtime, /WHERE user_id = \? AND seed_key = \?/);
  assert.match(runtime, /reactivateInactive = true/);
  assert.match(read('src/pluggy/categories-v711.js'), /reactivateInactive: false/);
});

test('7.12 padroniza picklists de compra e exibe bandeira/final do cartao', () => {
  const partial = read('views/partials/manual-purchase-desktop.ejs');
  for (const file of ['views/home.ejs','views/detalhamento.ejs','views/month.ejs']) {
    assert.match(read(file), /include\('partials\/manual-purchase-desktop'/, file);
  }
  assert.match(partial, /name="card_id"[^>]*data-op-rich-select/);
  assert.match(partial, /name="purchase_category_id"[^>]*data-op-rich-select[^>]*data-rich-searchable="1"/);
  assert.match(partial, /data-rich-icon=/);
  assert.match(partial, /data-rich-meta=/);
  assert.match(partial, /data-rich-kind="create"[^>]*>\+ Nova categoria/);
  assert.match(partial, /getCardBrandMeta\(card\.brand\)/);
  const month = read('views/month.ejs');
  assert.match(month, /cardSelect\.setAttribute\('data-op-rich-select', '1'\)/);
  assert.match(month, /categorySelect\.setAttribute\('data-rich-searchable', '1'\)/);
  assert.match(month, /newOption\.dataset\.richKind = 'create'/);
  assert.match(month, /select\.setAttribute\('data-rich-searchable', '1'\)/);
});

test('7.12 rich select mantem select nativo como contrato de formulario e suporta busca', () => {
  const app = read('public/app.js');
  const css = read('public/app.css');
  assert.match(app, /select\[data-op-rich-select\]/);
  assert.match(app, /op-rich-select-native/);
  assert.match(app, /richSearchable/);
  assert.match(app, /window\.enhanceOpRichSelects/);
  assert.match(app, /MutationObserver/);
  assert.match(css, /\.op-rich-select-field\s*>\s*\.op-rich-select-native/);
  assert.doesNotMatch(css, /\.op-rich-select-native\{[^}]*!important/);
});
