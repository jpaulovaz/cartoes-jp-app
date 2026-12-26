'use strict';
const { assertReleaseMetadata } = require('../helpers/releaseMetadata');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { applyMonthCardVisuals } = require('../../src/services/monthCardVisuals.service');
const read = rel => fs.readFileSync(path.join(__dirname, '../..', rel), 'utf8');
const view = (read('views/month.ejs') + read('views/partials/month-ledger-rows.ejs'));
const css = read('public/month-concept.css');

test('8.0.70: Desktop sem carrinho nem seletor duplicado, Mobile usa competencia global', () => {
  const hero = view.slice(view.indexOf('<section class="op-month-concept-hero '), view.indexOf('<section class="op-month-concept-desktop-kpis"'));
  assert.ok(hero.length > 0);
  assert.doesNotMatch(hero, /op-month-concept-hero__icon|op-month-concept-monthnav/);
  assert.match(hero, /id="monthConceptTitle"/);
  assert.match(hero, /data-manual-modal-open/);
  assert.match(hero, /data-month-batch-proxy/);
  assert.match(hero, /op-month-concept-quick/);
  assert.doesNotMatch(view, /op-month-concept-monthnav--mobile/);
  assert.doesNotMatch(view, /currentCompetenceLabel/);
});

test('8.0.70: nove filtros iniciais ocultos no Desktop, acessiveis e sem perder GET', () => {
  assert.match(view, /op-month-filter-card--v5 op-month-concept-filter-collapsed/);
  assert.match(view, /data-month-desktop-filter-toggle aria-expanded="false" aria-controls="monthFilterFields">Mostrar filtros/);
  assert.match(view, /id="monthFilterFields" method="get" action="\/month\/<%= year %>\/<%= month %>"/);
  for (const field of ['f_date','f_desc','f_card','f_number','f_amount','f_category','f_allocated','f_person','order']) {
    assert.match(view, new RegExp(`name="${field}"`));
  }
  assert.match(view, /activeDesktopFilterCount > 0/);
  assert.match(css, /\.op-month-concept-filter-collapsed \.op-month-filter-grid \{ display: none; \}/);
  assert.match(css, /body\.op-mobile-pro-v72 \.op-month-concept \.op-month-filter-card \.op-month-filter-grid \{ display: grid; \}/);
});

test('8.0.70: clique no filtro alterna texto, aria-expanded e estado visual', () => {
  const lastScript = view.slice(view.lastIndexOf('<script>')+8, view.lastIndexOf('</script>'));
  const values = new Set(['op-month-concept-filter-collapsed']);
  const panel = {classList:{ toggle(name){ if(values.has(name)){values.delete(name);return false;} values.add(name);return true;} }};
  const attributes = { 'aria-expanded': 'false' };
  const button = {textContent:'Mostrar filtros',setAttribute(name,value){attributes[name]=value;},addEventListener(type,callback){assert.equal(type,'click');this.click=callback;}};
  const fakeDocument = {querySelector(selector){if(selector === '.op-month-concept .op-month-filter-card')return panel;if(selector === '[data-month-desktop-filter-toggle]')return button;return null;}};
  vm.runInNewContext(lastScript, {document:fakeDocument});
  button.click();
  assert.equal(values.has('op-month-concept-filter-collapsed'),false);
  assert.equal(button.textContent,'Ocultar filtros');
  assert.equal(attributes['aria-expanded'],'true');
  button.click();
  assert.equal(values.has('op-month-concept-filter-collapsed'),true);
  assert.equal(button.textContent,'Mostrar filtros');
  assert.equal(attributes['aria-expanded'],'false');
});

test('8.0.70: bandeira por ID preserva cartoes Pluggy, sinteticos, inativos e desconhecidos', () => {
  const rows=[
    {id:1,card_id:9,card_name:'Cartão A',card_number:'1234'},
    {id:2,card_id:10,card_name:'Cartão A',card_number:'1234'},
    {id:3,card_id:11,card_name:'Cartão recebido'},
    {id:4,card_id:12,card_name:'Cartão inativo'},
    {id:5,card_id:99,card_name:'Cartão antigo',card_number:'1234'}
  ];
  const cards=[{id:9,display_brand:'visa'},{id:10,display_brand:'mastercard'}, {id:11,display_brand:'acerttapay'}, {id:12,display_brand:'elo',active:0}];
  assert.equal(applyMonthCardVisuals(rows,cards),rows);
  assert.deepEqual(rows.map(r=>r.card_brand),['visa','mastercard','acerttapay','elo','']);
  assert.match(read('server.runtime.js'), /sharedCardVisualService\.getMonthCardBrands\(userId\)/);
  assert.match(read('src/services/cards.service.js'), /getMonthCardBrands\(userId\)/);
  assert.match(read('server.runtime.js'), /applyMonthCardVisuals\(txns, cardVisuals\)/);
  assert.match(view, /getCardBrandMeta\(t\.card_brand\)/);
  assert.match(view, /src="<%= cardBrandMeta\.asset %>"/);
  assert.match(view, /src="\/brand-mark\.svg"/);
  assert.match(view, /Bandeira não informada/);
  const cell = view.slice(view.indexOf('<td class="op-month-cell-card'), view.indexOf('<td class="op-month-cell-number'));
  assert.doesNotMatch(cell, /<svg/);
});

test('8.0.70: alinhamento estavel, distribuicao e rateios/acoes preservados', () => {
  assert.match(view, /href="<%= sortLink\('card'\) %>">Cartão/);
  assert.match(view, /op-month-cell-card block md:table-cell[^\n]+text-left/);
  assert.match(css, /\.op-month-concept-card-name__brand \{[^\n]+flex: 0 0 1\.55rem/);
  assert.match(css, /\.op-month-concept-card-name__label \{[^\n]+overflow-wrap: break-word/);
  assert.match(view, />Distribuição<\/th>/);
  assert.doesNotMatch(view, /Resumo e ações<\/th>/);
  assert.match(view, /participantPeople\.slice\(0, 4\)/);
  assert.match(view, /participantPeople\.length - 4/);
  assert.match(view, /data-month-participant-avatars/);
  assert.match(view, /id="monthEnterSelectionBtn"/);
});

test('8.0.70: versoes, PWA e dependencias coerentes', () => {
  const pkg=JSON.parse(read('package.json'));const lock=JSON.parse(read('package-lock.json'));
  assertReleaseMetadata();
  assert.equal(lock.version,pkg.version);
  assert.equal(lock.packages[''].version,pkg.version);
  assertReleaseMetadata();
  assert.ok(read('public/sw.js').includes(`'/month-concept.css?v=${pkg.version}'`));
  assert.match(read('README.md'),/Atualiza[cç][aã]o 8\.0\.70/i);
});
