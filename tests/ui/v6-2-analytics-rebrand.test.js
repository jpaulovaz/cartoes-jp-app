'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=(file)=>fs.readFileSync(path.join(root,file),'utf8');

test('6.2 rebrands analytics around useful financial questions',()=>{
  const pkg=JSON.parse(read('package.json'));
  const view=read('views/analytics.ejs');
  const app=read('public/app.js');
  const server=read('server.runtime.js');
  assert.equal(pkg.version,'8.0.35');
  for(const label of ['Visão geral','Gastos','Cartões','Fluxo']) assert.ok(view.includes(label),label);
  assert.doesNotMatch(view,/Estabelecimentos|Regras já aprendidas|Sugestões para validar|Maior pressão/);
  assert.match(view,/data-analytics-spend-chart/);
  assert.match(view,/data-analytics-card-chart/);
  assert.match(view,/data-analytics-flow-chart/);
  assert.match(view,/categoryComparisons/);
  assert.match(app,/function initAnalytics\(\)/);
  assert.match(app,/renderAnalyticsLine/);
  assert.match(server,/getPersonShareMonthlyTrend\(userId, selfPersonId, month, year, 11\)/);
  assert.match(server,/getMonthlyFinanceAnalytics\(userId, month, year, 12\)/);
  assert.match(server,/getCardMonthlyTrend\(userId, month, year, 12\)/);
});

test('6.2 mobile card edit actions move outside the physical card face',()=>{
  const view=read('views/cards.ejs');
  const css=read('public/app.css');
  assert.match(view,/op-credit-card-mobile-actions/);
  assert.match(view,/Salvar alterações/);
  assert.match(view,/Remover cartão/);
  assert.match(css,/\.op-credit-card-back-actions\{display:none!important\}/);
  assert.match(css,/\.op-credit-card-scene\.is-flipped \+ \.op-credit-card-mobile-actions/);
});

test('6.2 duplicate review aligns Pluggy installment naming with local purchases',()=>{
  const view=read('views/partials/pluggy-duplicate-review.ejs');
  assert.match(view,/function dupWithInstallment/);
  assert.match(view,/pluggy_installment_number/);
  assert.match(view,/Parcela provável/);
  assert.doesNotMatch(view,/Parcela <%= String\(row\.pluggy_installment_number\)/);
});

test('6.2 updates navigation naming and PWA cache',()=>{
  const header=read('views/partials/header.ejs');
  const home=read('views/home.ejs') + read('views/partials/geral-month-card.ejs');
  const sw=read('public/sw.js');
  assert.match(header,/label: 'Análises'/);
  assert.match(home,/href="\/analytics\/<%= group\.year %>\/<%= group\.month %>"[\s\S]*?<span>Análises<\/span>/);
  assert.match(sw,/acerttapay-static-v8\.0\.35-global-rich-select1/);
  assert.match(sw,/acerttapay-runtime-v8\.0\.35-global-rich-select1/);
});
