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

test('8.0.50 Receber por Pix segue prototipo sem perder estado, campos e contrato', () => {
  const pix = read('views/partials/settings/pix-section.ejs');
  const css = read('public/settings-social.css');
  assert.match(pix,/class="ssv-card op-settings-pix-panel"/);
  assert.match(pix,/class="ssv-form-grid op-settings-pix-fields"/);
  assert.match(css,/\.ssv-card/);
  assert.match(css,/\.ssv-form-grid/);
  for(const [field,name] of [['selfPixEnabled','pix_enabled'],['selfPixKeyType','pix_key_type'],['selfPixKeyValue','pix_key_value'],['selfPixState','pix_state'],['selfPixCity','pix_city'],['selfPixLabel','pix_label']]){
    assert.ok(pix.includes(`id="${field}"`),`Pix perdeu controle ${field}`);
    assert.ok(pix.includes(`name="${name}"`),`Pix perdeu campo ${name}`);
  }
  for(const field of ['id','profile_section','return_to'])assert.ok(pix.includes(`name="${field}"`));
  assert.match(pix,/action="\/settings\/pix"/);
  assert.match(pix,/selfPixKeyType === 'phone'/);
  assert.match(pix,/Salvar Pix/);
  assert.doesNotMatch(pix,/op-settings-pix-summary-card--compact/);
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
  assert.match(categories, /ssv-category-row/);
  assert.match(categories, /data-settings-category-edit/);
  assert.match(read('public/settings-social.js'), /MutationObserver/);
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
