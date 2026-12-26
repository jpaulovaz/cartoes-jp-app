'use strict';
const { assertReleaseMetadata } = require('../helpers/releaseMetadata');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root,file),'utf8');
const month = (read('views/month.ejs') + read('views/partials/month-ledger-rows.ejs'));
const partial = read('views/partials/month-concept-kpis.ejs');
const css = read('public/month-concept.css');

test('8.0.71: seletor de mes aparece apenas no cabecalho global do Mobile/PWA', () => {
  const header = read('views/partials/header.ejs');
  assert.match(header, /<nav class="ap-mobile-month-nav op-mobile-pro-periodbar"/);
  assert.match(header, /safeMonthNavigation/);
  assert.doesNotMatch(month, /op-month-concept-monthnav|currentCompetenceLabel|previousCompetence|nextCompetence/);
  assert.doesNotMatch(css, /op-month-concept-monthnav/);
  assert.match(month, /op-month-concept-mobile-kpis/);
  assert.match(month, /op-mobile-pro-pagehead/);
  assert.match(month, /op-month-mobile-shortcuts/);
});

test('8.0.71: tres KPIs aparecem em linha unica no shell mobile inclusive telas estreitas', () => {
  assert.match(css, /body\.op-mobile-pro-v72 \.op-month-concept \.op-month-concept-mobile-kpis \.op-month-concept-kpis \{ grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(css, /@media \(max-width: 359px\)/);
  assert.match(css, /\.op-month-concept-kpi--receivable \{ grid-column: auto; \}/);
  assert.match(css, /\.op-month-concept-kpi__label \{[\s\S]*?min-height: 2\.5em/);
  assert.match(css, /\.op-month-concept-kpi__amount \{[\s\S]*?max-width: 100%;[\s\S]*?overflow-wrap: anywhere/);
  assert.match(css, /\.op-month-concept-kpi__hint,\s*\nbody\.op-mobile-pro-v72[\s\S]*?\.op-month-concept-kpi > svg \{ display: none; \}/);
});

test('8.0.71: valores exibem centavos e sinais sem novos calculos financeiros', () => {
  const helper = partial.match(/function monthKpiCurrencyParts\(cents\) \{[\s\S]*?\n  \}/);
  assert.ok(helper, 'helper de divisao visual encontrado');
  const fmt = v => (v/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
  const money = vm.runInNewContext(`(${helper[0]})`, {formatBRLFromCents:fmt});
  for (const value of [0,1,-1,2538673,-540332,100000000010]) {
    const parts = money(value);
    assert.equal(`${parts.currency} ${parts.amount}`.trim(),fmt(value).replace(/\u00a0/g,' '),`formatacao de ${value} centavos`);
    assert.ok(parts.amount, 'parte numerica nao pode ser vazia');
  }
  assert.deepEqual(JSON.parse(JSON.stringify(money(2538673))),{currency:'R$',amount:'25.386,73'});
  assert.deepEqual(JSON.parse(JSON.stringify(money(-1))),{currency:'-R$',amount:'0,01'});
  assert.match(month, /include\('partials\/month-concept-kpis', \{ mobileCompact: true \}\)/);
  for (const key of ['totalInvoiceCents','myPartCents','toReceiveCents']) {
    assert.match(partial,new RegExp(`formatBRLFromCents\\(monthFinancialKpis\\.${key}\\)`));
    assert.match(partial,new RegExp(`monthKpiCurrencyParts\\(monthFinancialKpis\\.${key}\\)`));
  }
});

test('8.0.71: atalho de recorrencias no celular nao sobrepoe compras ou valores', () => {
  const mobile = month.slice(month.indexOf('<section class="op-month-recurring-mobile-entry'), month.indexOf('<form method="get"',month.indexOf('<section class="op-month-recurring-mobile-entry')));
  assert.ok(mobile.length > 400);
  assert.match(mobile, /monthRecurringMobileOverviewTitle/);
  assert.match(mobile, /activeRecurringCount/);
  assert.match(mobile, /pausedRecurringCount/);
  assert.match(mobile, /endedRecurringCount/);
  assert.match(mobile, /data-month-recurring-open/);
  assert.match(mobile, /aria-controls="monthRecurringDialog"/);
  assert.doesNotMatch(mobile, /recurringItemsForView\.filter|recurring-peek|rule\.amount_cents|rule\.description/);
  assert.match(css, /\.op-month-recurring-mobile-entry \.op-month-recurring-overview \{[\s\S]*?grid-template-columns: 2\.15rem minmax\(0, 1fr\) auto/);
});

test('8.0.71: Pausar, Retomar, Encerrar e confirmacoes reais estao preservados', () => {
  const dialog = month.slice(month.indexOf('<div id="monthRecurringDialog"'), month.indexOf('<div id="modalManual"'));
  assert.match(dialog, /data-month-recurring-modal/);
  for (const action of ['pause','resume','end']) assert.match(dialog, new RegExp(`name="action" value="${action}"`));
  assert.match(dialog, /data-confirm-prompt="Pausar/);
  assert.match(dialog, /data-confirm-prompt="Encerrar/);
  assert.match(dialog, /action="\/recurring\/<%= rule\.id %>\/state"/);
  assert.match(month, /document\.body\.classList\.add\('op-month-recurring-modal-open'\)/);
});

test('8.0.71: desktop preserva os tres KPIs, textos e atalhos originais', () => {
  const desktop = month.slice(month.indexOf('<section class="op-month-concept-hero'),month.indexOf('<section class="op-mobile-pro-purchases'));
  assert.match(desktop, /op-month-concept-desktop-kpis/);
  assert.match(desktop, /<%- include\('partials\/month-concept-kpis'\) %>/);
  assert.match(desktop, /Nova compra|Selecionar em lote/);
  assert.match(css, /\.op-month-concept-kpis \{ display: grid; grid-template-columns: repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(partial,/typeof mobileCompact !== 'undefined' && mobileCompact/);
  assert.match(partial,/else \{ %><%= formatBRLFromCents\(monthFinancialKpis\.totalInvoiceCents\) %>/);
});

test('8.0.71: release consistente, cache atualizado, sem mudanca de dependencias', () => {
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  assertReleaseMetadata();
  assert.equal(lock.version,pkg.version);
  assert.equal(lock.packages[''].version,pkg.version);
  assertReleaseMetadata();
  assert.ok(read('public/sw.js').includes(`'/month-concept.css?v=${pkg.version}'`));
  assert.match(read('README.md'), /Atualizacao 8\.0\.71/);
  assert.match(read('docs/releases/8.0.71.md'), /8\.0\.70/);
  assert.equal(pkg.scripts.migrate,'node scripts/migrate.js');
});
