'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const view=read('views/analytics.ejs');
const css=read('public/rebrand.css');

test('8.0.27: flow history adopts the monthly ledger style without changing month or purchase views',()=>{
  assert.match(view,/op-analytics-v7__table op-analytics-v7__table--flow-ledger/);
  assert.match(view,/flowHistory\.slice\(\)\.reverse\(\)/);
  assert.match(view,/analytics-flow-history-title/);
  assert.match(css,/\.op-analytics-v7__flow-history \{ min-width:0; padding:0; overflow:hidden;/);
  assert.match(css,/\.op-analytics-v7__flow-history \.op-analytics-v7__table thead \{ position:sticky; top:0; z-index:1; background:var\(--ap-soft\);/);
  assert.match(css,/\.op-analytics-v7__flow-history \.op-analytics-v7__table td \{/);
  assert.match(css,/\.op-analytics-v7__flow-history \.op-analytics-v7__table \.is-numeric|\.op-analytics-v7__table \.is-numeric/);
  assert.match(css,/@media \(max-width:480px\) \{[\s\S]*?\.op-analytics-v7__flow-history \{ padding:\.85rem; overflow:visible;/);
  assert.match(read('views/month.ejs'),/op-month-ledger-table/);
});
test('8.0.27: spending chart and comparison share compact aligned headings on desktop',()=>{
  assert.match(css,/\.op-analytics-v7__two-column--spending > \.op-analytics-v7__chart-block > \.op-analytics-v7__chart-heading \{\s*min-height:2\.65rem;\s*margin-bottom:\.24rem;/);
  assert.match(view,/analytics-spending-composition-title/);
  assert.match(view,/analytics-spending-compare-title/);
  assert.match(view,/op-analytics-v7__donut/);
});
test('8.0.27: no financial calculation or chart payload changes',()=>{
  assert.match(view,/data-analytics-flow-chart/);
  assert.match(view,/data-analytics-category-search/);
  assert.match(view,/data-analytics-card-clear hidden/);
  assert.match(view,/flowHistory = flowTrend\.slice\(-12\)/);
  const p=JSON.parse(read('package.json')),l=JSON.parse(read('package-lock.json'));
  assert.equal(p.version,'8.0.35');
  assert.equal(l.version,'8.0.35');
  assert.equal(l.packages[''].version,'8.0.35');
  assert.match(read('public/sw.js'),/v8\.0\.35-global-rich-select1/);
});
