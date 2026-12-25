'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const view=read('views/pluggy.ejs');
const css=read('public/design-system.css');

test('8.0.46: search and five filters share a semantic control region',()=>{
  assert.match(view,/<div class="ap-of-institution-controls">/);
  const section=view.split('<div class="ap-of-institution-controls">')[1].split('<% if (!pluggyItems.length)')[0];
  assert.match(section,/class="ap-of-search-wrap"/);
  assert.match(section,/data-ap-of-search/);
  assert.match(section,/role="group" aria-label="Filtrar instituições"/);
  const ids=[...section.matchAll(/data-ap-of-filter="([^"]+)"/g)].map(x=>x[1]);
  assert.deepEqual(ids,['all','connected','paused','attention','deleted']);
  assert.match(section,/aria-pressed="true"/);
  assert.match(section,/aria-pressed="false"/);
});

test('8.0.46: desktop search and five buttons occupy equal-width columns',()=>{
  assert.match(css,/\.ap-of-home \.ap-of-institution-controls\s*\{[\s\S]*?width: min\(100%, 620px\)/);
  assert.match(css,/\.ap-of-home \.ap-of-institution-controls \.ap-of-search-wrap\s*\{[\s\S]*?width: 100%/);
  assert.match(css,/\.ap-of-home \.ap-of-institution-controls \.ap-of-filters\s*\{[\s\S]*?grid-template-columns: repeat\(5,minmax\(0,1fr\)\)/);
  assert.match(css,/\.ap-of-home \.ap-of-institution-controls \.op-btn\.ap-of-filter\s*\{[\s\S]*?min-height: 42px/);
});

test('8.0.46: mobile/PWA filter grid has two columns and finger-sized targets',()=>{
  assert.match(css,/@media \(max-width: 600px\)\s*\{[\s\S]*?\.ap-of-home \.ap-of-institution-controls \.ap-of-filters\s*\{\s*grid-template-columns: repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css,/@media \(max-width: 600px\)\s*\{[\s\S]*?\.ap-of-home \.ap-of-institution-controls \.op-btn\.ap-of-filter\s*\{\s*min-height: 44px/);
  assert.match(css,/white-space: normal;/);
});

test('8.0.46: search/filter interactions, card access and statuses unchanged',()=>{
  for(const s of ["const term=normalized(search.value.trim())","card.hidden=!matched","chip.setAttribute('aria-pressed',on?'true':'false')","if(none)none.hidden=visible!==0",'search.addEventListener(\'input\',refresh)']) assert.ok(view.includes(s),s);
  assert.match(view,/href="\/pluggy\/items\/<%= item\.item_id %>"/);
  assert.match(view,/data-ap-of-status="<%= currentStatus %>"/);
  assert.match(view,/data-ap-of-search-haystack/);
  assert.match(view,/data-ap-of-no-results hidden/);
});

test('8.0.46: version and PWA cache references are coherent',()=>{
  const pkg=JSON.parse(read('package.json'));
  const lock=JSON.parse(read('package-lock.json'));
  assert.equal(pkg.version,'8.0.50');
  assert.equal(lock.version,pkg.version);
  assert.equal(lock.packages[''].version,pkg.version);
  assert.match(read('public/sw.js'),/v8\.0\.50-settings-prototype-complete1/);
  assert.match(read('docs/releases/8.0.46.md'),/8\.0\.45/);
});
