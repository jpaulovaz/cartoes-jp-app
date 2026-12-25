'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');

test('8.3.7: sensitive values action is in detail header exactly once, not in green balance card',()=>{
  const view=read('views/detalhamento.ejs');
  const headerStart=view.indexOf('<header class="dv80-intro">');
  const headerEnd=view.indexOf('</header>',headerStart);
  const balance=view.indexOf('<div class="dv80-balance ap-indicator ap-indicator--solid"');
  assert.ok(headerStart>=0&&headerEnd>headerStart&&balance>headerEnd);
  assert.equal((view.match(/data-sensitive-toggle(?=\s|>)/g)||[]).length,1);
  assert.match(view.slice(headerStart,headerEnd),/data-sensitive-toggle/);
  assert.doesNotMatch(view.slice(balance,view.indexOf('</section>',balance)),/data-sensitive-toggle/);
  assert.match(view,/scope\.querySelectorAll\('\[data-sensitive-toggle\]'\)/);
  const css=read('public/detalhamento-v80.css');
  assert.match(css,/\.dv80-header-actions \.dv80-eye/);
});

test('8.3.7: green KPI icons use translucent white circles, no stripes, dark surfaces retained',()=>{
  const css=read('public/financial-indicators-v836.css');
  assert.match(css,/\.ap-indicator--solid::before\s*\{\s*display:none/);
  assert.match(css,/\.ap-indicator--solid \.ap-indicator__icon\s*\{[^}]*background:rgba\(255,255,255,\.15\);\s*color:#fff;/);
  assert.match(css,/html\.dark\s*\{[^}]*--ap-indicator-surface:\s*#17282e/);
  const header=read('views/partials/header.ejs');
  const sw=read('public/sw.js');
  const version=JSON.parse(read('package.json')).version;
  assert.ok(header.includes('/financial-indicators-v836.css?v='+version));
  assert.ok(sw.includes('/financial-indicators-v836.css?v='+version));
  assert.ok(sw.includes('acerttapay-static-v'+version));
});
