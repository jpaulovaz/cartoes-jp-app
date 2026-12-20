'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname,'../..');
const read = file => fs.readFileSync(path.join(root,file),'utf8');
const view = read('views/analytics.ejs');
const js = read('public/app.js');
const css = read('public/rebrand.css');

test('8.0.27: only approved Analytics views change, Gastos retains its original view-model', () => {
  for (const label of ['overview','spending','cards','flow']) assert.match(view,new RegExp(`id="analytics-panel-${label}"`));
  assert.match(view,/id="analytics-panel-spending"[\s\S]*?data-analytics-category-search/);
  assert.match(view,/data-analytics-category-sort/);
  assert.match(view,/analyticsSource = analyticsCharts/);
  assert.match(view,/financeAnalytics\.totals/);
});

test('8.0.27: compact overview retains all twelve months and removes duplicate period UI', () => {
  assert.doesNotMatch(view,/class="op-analytics-v7__period"/);
  assert.match(view,/data-analytics-range="12"/);
  assert.match(js,/let range = 12; const drawSpend/);
  assert.match(js,/compact:true/);
  assert.match(css,/\.op-analytics-v7__kpi--main \{ border-color:var\(--ap-line\); \}/);
  assert.match(css,/\.op-analytics-v7__two-column--overview \{ align-items:start/);
  assert.doesNotMatch(view,/op-analytics-v7__insight/);
  assert.match(view,/data-analytics-go="spending"/);
});

test('8.0.27: unified card list supports independent multi-selection and clear without changing data', () => {
  assert.match(view,/data-analytics-card-list/);
  assert.match(view,/data-analytics-card-clear hidden/);
  assert.match(view,/data-analytics-card-stats/);
  assert.doesNotMatch(view,/data-analytics-card-breakdown/);
  assert.doesNotMatch(view,/data-analytics-card-picker/);
  assert.match(js,/const selectedCardIds=new Set\(\)/);
  assert.match(js,/selectedCardIds\.add\(id\)/);
  assert.match(js,/selectedCardIds\.delete\(id\)/);
  assert.match(js,/selectedCardIds\.clear\(\)/);
  assert.match(js,/renderAnalyticsCardComparison\(chart,chosen,cards\)/);
  assert.match(js,/const series=chosen\.length===1/);
  assert.match(js,/cardButtons\.forEach/);
  assert.match(css,/\.op-analytics-v7__card-workspace \{ display:grid/);
  assert.match(css,/\.op-analytics-v7__card-clear\[hidden\] \{ display:none/);
});

test('8.0.27: card chart uses DOM-based text and original card identifiers, not unsanitized HTML', () => {
  assert.match(js,/function renderAnalyticsCardComparison\(node, selectedCards, allCards\)/);
  assert.match(js,/document\.createElementNS/);
  assert.match(js,/el\.textContent=String\(content\)/);
  assert.match(js,/encodeURIComponent\(String\(card\.label\|\|\'\'\)\)/);
  assert.match(js,/setAttribute\(\'aria-pressed\',String\(on\)\)/);
});

test('8.0.27: Flow retains all 12 months and moves history alongside chart with mobile stack', () => {
  assert.match(view,/flowHistory = flowTrend\.slice\(-12\)/);
  assert.match(js,/filter\(Boolean\)\.slice\(-12\)/);
  assert.match(view,/flowHistory\.slice\(\)\.reverse\(\)/);
  assert.match(view,/op-analytics-v7__flow-workspace/);
  assert.match(css,/\.op-analytics-v7__flow-workspace \{ display:grid/);
  assert.match(css,/@media \(max-width:1000px\)/);
  assert.match(css,/max-height:none/);
});

test('8.0.27: package, lockfile and PWA cache are aligned', () => {
  const pkg=JSON.parse(read('package.json')),lock=JSON.parse(read('package-lock.json'));
  for(const v of [pkg.version,lock.version,lock.packages[''].version])assert.equal(v,'8.0.35');
  assert.match(read('public/sw.js'),/acerttapay-static-v8\.0\.35-global-rich-select1/);
  assert.match(read('public/sw.js'),/acerttapay-runtime-v8\.0\.35-global-rich-select1/);
});
