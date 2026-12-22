'use strict';


const test=require('node:test');


const assert=require('node:assert/strict');


const fs=require('node:fs');


const path=require('node:path');


const root=path.resolve(__dirname,'../..');


const read=file=>fs.readFileSync(path.join(root,file),'utf8');


const view=read('views/analytics.ejs');


const css=read('public/rebrand.css');


const js=read('public/app.js');


const blocks=[


  ['analytics-overview-trend-title','data-analytics-spend-chart'],


  ['analytics-overview-category-title','data-analytics-go="spending"'],


  ['analytics-spending-composition-title','op-analytics-v7__composition'],


  ['analytics-spending-compare-title','op-analytics-v7__changes'],


  ['analytics-card-trend-title','data-analytics-card-chart'],


  ['analytics-card-list-title','data-analytics-card-list'],


  ['analytics-flow-chart-title','data-analytics-flow-chart'],


  ['analytics-flow-history-title','flowHistory.slice().reverse()'],


];


test('8.0.86: every analytics chart and data panel has its title inside the original card',()=>{


  assert.equal((view.match(/<section class="op-analytics-v7__chart-block">/g)||[]).length,8);


  assert.equal((view.match(/op-analytics-v7__chart-heading/g)||[]).length,8);


  for (const [heading, content] of blocks){


    const position=view.indexOf(`id="${heading}"`);


    assert.ok(position>0,`${heading} exists`);


    const scopeStart=view.lastIndexOf('<section class="op-analytics-v7__chart-block">',position);


    const cardStart=view.lastIndexOf(heading==='analytics-card-list-title' ? '<aside class="op-analytics-v7__panel' : '<article class="op-analytics-v7__panel',position);


    const contentAt=view.indexOf(content,position);


    assert.ok(scopeStart>0 && scopeStart<cardStart && cardStart<position && position<contentAt,`${heading}: heading inside the card and before content`);


  }


  assert.match(css,/\.op-analytics-v7__chart-heading \{ background:transparent; border:0; border-bottom:1px solid var\(--ap-line\);/);


  assert.match(css,/\.op-analytics-v7__chart-block \{ min-width:0;/);


  assert.doesNotMatch(view,/<article class="op-analytics-v7__panel[^>]*>\s*<header class="op-analytics-v7__panel-head"/);


});


test('8.0.27: navigation and data interactions remain connected to the same view-model',()=>{


  for(const marker of ['data-analytics-range="3"','data-analytics-range="6"','data-analytics-range="12"','data-analytics-card-clear hidden','data-analytics-card-stats','data-analytics-card-list','data-analytics-category-search','data-analytics-category-sort','data-analytics-flow-chart']){


    assert.ok(view.includes(marker),marker);


  }


  assert.match(view,/const payloadJson = JSON\.stringify\(\{monthlyTrend, cardTrendByCard, flowTrend\}\)/);


  assert.match(view,/financeAnalytics\.totals/);


  assert.match(js,/renderAnalyticsCardComparison\(chart,chosen,cards\)/);


});


test('8.0.27: financial views, historical flow and theme remain intact',()=>{


  for(const key of ['overview','spending','cards','flow'])assert.ok(view.includes(`analytics-panel-${key}`));


  assert.match(view,/flowHistory = flowTrend\.slice\(-12\)/);


  assert.match(view,/op-analytics-v7__flow-workspace/);


  for(const token of ['var(--ap-ink)','var(--ap-muted)','var(--ap-surface)','var(--ap-line)'])assert.ok(css.includes(token));


  assert.match(css,/@media \(max-width:1000px\)/);


});


test('8.0.27: package, lockfile and cache are synchronized',()=>{


  const p=JSON.parse(read('package.json')),l=JSON.parse(read('package-lock.json'));


  assert.equal(p.version,'8.0.50');assert.equal(l.version,'8.0.50');assert.equal(l.packages[''].version,'8.0.50');


  assert.match(read('public/sw.js'),/acerttapay-static-v8\.0\.50-settings-prototype-complete1/);


  assert.match(read('public/sw.js'),/acerttapay-runtime-v8\.0\.50-settings-prototype-complete1/);


});


