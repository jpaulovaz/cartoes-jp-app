'use strict';


const test=require('node:test');


const assert=require('node:assert/strict');


const fs=require('node:fs');


const path=require('node:path');


const root=path.resolve(__dirname,'../..');


const read=file=>fs.readFileSync(path.join(root,file),'utf8');


const view=read('views/analytics.ejs');


const js=read('public/app.js');


const css=read('public/rebrand.css');


const server=read('server.runtime.js');





test('8.0.27: approved Analytics has four accessible views and keeps the global shell',()=>{


  assert.match(view,/include\('partials\/header'/);


  assert.match(view,/include\('partials\/footer'\)/);


  assert.match(view,/\['overview','Visão geral'/);


  assert.match(view,/\['spending','Gastos'/);


  assert.match(view,/\['cards','Cartões'/);


  assert.match(view,/\['flow','Fluxo'/);


  assert.match(view,/role="tablist"/);


  assert.match(view,/role="tabpanel"/);


  assert.match(view,/aria-controls="analytics-panel-<%= key %>"/);


  assert.match(view,/data-op-tab-panel="overview"/);


  assert.doesNotMatch(view,/href="https:\/\/fonts/);


});





test('8.0.27: KPI and category amounts are supplied by the existing financial view-model',()=>{


  for(const source of ['analyticsCharts','financeAnalytics','categoryComparisons','monthlyTrend','cardTrendByCard','flowTrend','totalSpentCents','averageSixMonthSpendCents'])assert.ok(view.includes(source),source);


  assert.match(view,/formatBRLFromCents\(currentSpendCents\)/);


  assert.match(view,/formatBRLFromCents\(incomeCents\)/);


  assert.match(view,/formatBRLFromCents\(totalOutflowCents\)/);


  assert.match(view,/formatBRLFromCents\(netCents\)/);


  assert.match(server,/getPersonShareMonthlyTrend\(userId, selfPersonId, month, year, 11\)/);


  assert.match(server,/getCardMonthlyTrend\(userId, month, year, 12\)/);


  assert.match(server,/getMonthlyFinanceAnalytics\(userId, month, year, 12\)/);


});





test('8.0.27: range controls, point links and card filters still work with real competence',()=>{


  for(const part of ['data-analytics-range="3"','data-analytics-range="6"','data-analytics-range="12"','data-analytics-spend-chart','data-analytics-card-chart','data-analytics-flow-chart','data-analytics-card-list'])assert.ok(view.includes(part),part);


  assert.match(js,/function renderAnalyticsLine\(/);


  assert.match(js,/function renderFlow\(/);


  assert.match(js,/let range = 12; const drawSpend/);


  assert.match(js,/renderAnalyticsCardComparison/);


  assert.match(server,/where\.push\("c\.name LIKE \?"\)/);


  assert.match(js,/window\.location\.assign\(`\/detalhamento\/\$\{y\}\/\$\{m\}`\)/);


});





test('8.0.27: category filters, sorting and links apply to full dataset, not only top categories',()=>{


  assert.match(view,/categories\.forEach\(\(item,i\)/);


  assert.match(view,/data-analytics-category-search/);


  assert.match(view,/data-analytics-category-sort/);


  assert.match(view,/data-analytics-category-rows/);


  assert.match(view,/data-analytics-category-mobile/);


  assert.match(view,/const categoryHref = id =>/);
  assert.match(view,/f_category=\$\{encodeURIComponent/);
  assert.match(view,/f_person=\$\{Number\(scope\.ids\[0\]\)\}/);
  assert.match(view,/<%= categoryHref\(item\.id\) %>/);


  assert.match(js,/function filterCategories\(/);


  assert.match(js,/categoryName\.localeCompare/);


  assert.match(js,/dataset\.categoryDelta/);


  assert.match(js,/dataset\.categoryAmount/);


});





test('8.0.27: responsive Analytics is isolated and theme-native, without secondary navigation',()=>{


  assert.match(view,/op-screen--analytics op-analytics-v7/);


  for(const token of ['--ap-surface','--ap-ink','--ap-muted','--ap-line','--ap-teal','--ap-soft'])assert.ok(css.includes(token),token);


  assert.match(css,/body\.op-rebrand-v73 \.op-screen--analytics \.op-analytics-v7__tabs/);


  assert.match(css,/@media \(max-width:480px\)/);


  assert.match(css,/\.op-analytics-v7__mobile-category-list/);


  assert.match(css,/\.op-analytics-v7__flow-history tbody tr \{ display:grid/);


  assert.match(js,/scroller\.scrollLeft = Math\.max\(0, scroller\.scrollWidth - scroller\.clientWidth\)/);


  assert.doesNotMatch(view,/op-bottom-nav|data-mobile-more-root/);


});





test('8.0.27: category names are escaped and analytics payload is safe inside JSON script',()=>{


  assert.match(view,/const payloadJson = JSON\.stringify\(/);


  assert.match(view,/replace\(\/<\/g,'\\\\u003c'\)/);


  assert.match(view,/JSON\.stringify\(\{monthlyTrend, cardTrendByCard, flowTrend\}\)/);


  assert.match(view,/<%= item\.label %>/);


  assert.match(view,/data-analytics-card-list/);


  assert.match(js,/name\.textContent=String\(card\.label/);


});





test('8.0.27: card selection reset is initially hidden and dark theme choices stay readable',()=>{


  assert.match(view,/data-analytics-card-clear hidden/);


  assert.match(view,/data-analytics-card-list/);


  assert.match(css,/\.op-analytics-v7__card-clear\[hidden\] \{ display:none; \}/);


  assert.match(css,/\.op-analytics-v7__card-choice \{ color:var\(--ap-ink\); background:var\(--ap-surface\); \}/);


});





test('8.0.27: release metadata and PWA cache are synchronized without a migration',()=>{


  const pkg=JSON.parse(read('package.json'));const lock=JSON.parse(read('package-lock.json'));


  assert.equal(pkg.version,'8.0.50');assert.equal(lock.version,'8.0.50');assert.equal(lock.packages[''].version,'8.0.50');


  assert.match(read('public/sw.js'),/acerttapay-static-v8\.0\.50-settings-prototype-complete1/);


  assert.match(read('public/sw.js'),/acerttapay-runtime-v8\.0\.50-settings-prototype-complete1/);


  assert.match(read('README.md'),/Atualização 8\.0\.25 — Refinamento compacto de Análises/);


  assert.ok(fs.existsSync(path.join(root,'docs/releases/8.0.27.md')));


});


