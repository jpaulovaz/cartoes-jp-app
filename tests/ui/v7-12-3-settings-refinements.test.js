'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createPurchaseCategoriesController } = require('../../src/controllers/purchaseCategories.controller');

const root = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

test('7.12.3 remove placeholders vazios que renderizavam faixas no Perfil', () => {
  const profile = read('views/partials/settings/profile-section.ejs');
  assert.doesNotMatch(profile, /op-settings-context-note rounded-xl border border-ap-accent-100/);
  assert.doesNotMatch(profile, /op-settings-photo-note/);
  assert.match(profile, /op-settings-profile-actions/);
});

test('7.12.3 compacta Receber por Pix sem retirar campos ou o resumo atual', () => {
  const pix = read('views/partials/settings/pix-section.ejs');
  const css = read('public/app.css');
  for (const token of [
    'op-settings-pix-panel--compact',
    'op-settings-pix-toolbar',
    'op-settings-pix-toggle',
    'op-settings-pix-fields',
    'op-settings-pix-field--name',
    'op-settings-pix-summary-card--compact'
  ]) {
    assert.ok(pix.includes(token), `estrutura compacta ausente: ${token}`);
    assert.ok(css.includes(`.${token}`), `estilo compacto ausente: ${token}`);
  }
  for (const field of ['selfPixEnabled', 'selfPixKeyType', 'selfPixKeyValue', 'selfPixState', 'selfPixCity', 'selfPixLabel']) {
    assert.ok(pix.includes(`id="${field}"`), `campo Pix perdido: ${field}`);
  }
  assert.doesNotMatch(pix, /op-settings-pix-switch-card/);
  assert.doesNotMatch(pix, /selfPixDormantHint/);
  assert.match(pix, /Resumo atual/);
  assert.match(pix, /Salvar Pix/);
});

test('7.12.3 renomear/remover categoria usa mutacao em-place e preserva scroll do modal', () => {
  const settings = read('views/settings.ejs');
  const controller = read('src/controllers/purchaseCategories.controller.js');
  const categories = read('views/partials/settings/categories-section.ejs');

  assert.match(settings, /const submitMutation=async\(form\)=>/);
  assert.match(settings, /'Accept':'application\/json'/);
  assert.match(settings, /keepScroll\(savedScroll\)/);
  assert.match(settings, /row\?\.remove\(\)/);
  assert.match(settings, /removeForm\.dataset\.categoryName=nextName/);
  assert.doesNotMatch(settings, /form\.dataset\.confirmed='1';\s*form\.submit\(\);/);
  assert.match(controller, /res\.json\(\{ ok: true/);
  assert.match(controller, /res\.status\(400\)\.json\(\{ ok: false/);
  assert.match(categories, /data-category-manager-count/);
  assert.match(categories, /data-category-list/);
});

test('controller de categorias mantem redirect HTML e responde JSON sem gravar flash residual', () => {
  const flashes = [];
  const service = {
    rename() { return { flash: { type: 'success', message: 'Categoria renomeada para Mercado.' } }; },
    remove() { return { flash: { type: 'success', message: 'Mercado foi removida.' } }; }
  };
  const controller = createPurchaseCategoriesController({ service, setFlash: (...args) => flashes.push(args) });

  const jsonResult = {};
  controller.rename({
    user: { id: 1 }, params: { id: '9' }, body: { name: 'Mercado' },
    get(name) { return String(name).toLowerCase() === 'accept' ? 'application/json' : ''; }
  }, {
    json(payload) { jsonResult.payload = payload; return this; },
    status(code) { jsonResult.status = code; return this; },
    redirect(value) { jsonResult.redirect = value; return this; }
  });
  assert.equal(jsonResult.payload.ok, true);
  assert.equal(jsonResult.payload.message, 'Categoria renomeada para Mercado.');
  assert.equal(jsonResult.redirect, undefined);
  assert.equal(flashes.length, 0);

  const htmlResult = {};
  controller.remove({
    user: { id: 1 }, params: { id: '9' }, body: {},
    get() { return 'text/html'; }
  }, {
    json(payload) { htmlResult.payload = payload; return this; },
    status(code) { htmlResult.status = code; return this; },
    redirect(value) { htmlResult.redirect = value; return this; }
  });
  assert.equal(htmlResult.redirect, '/settings#categories');
  assert.equal(flashes.length, 1);
});
