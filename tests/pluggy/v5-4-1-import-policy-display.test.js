'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=rel=>fs.readFileSync(path.join(root,rel),'utf8');

test('5.4.1 import policy uses standard rich picklists',()=>{
  const view=read('views/pluggy-import.ejs');
  assert.match(view,/data-import-policy-picker/);
  assert.match(view,/name="scope"[\s\S]{0,140}data-import-policy-input/);
  assert.match(view,/name="mode"[\s\S]{0,140}data-import-policy-input/);
  assert.match(view,/op-rich-select-toggle op-rich-select-toggle--filter/);
  assert.match(view,/data-import-policy-menu role="listbox"/);
  assert.doesNotMatch(view,/<select name="scope"/);
  assert.doesNotMatch(view,/<select name="mode"/);
});

test('5.4.1 displays the first considered invoice month without changing the stored anchor',()=>{
  const view=read('views/pluggy-import.ejs');
  assert.match(view,/Primeira fatura considerada/);
  assert.match(view,/const firstConsideredMonth=function\(\)/);
  assert.match(view,/scope\.value==='next'\?plusMonths\(anchor,1\):anchor/);
  assert.match(view,/referenceLabel\.textContent=formatMonth\(firstConsideredMonth\(\)\)/);
  assert.match(view,/name="reference_month"/);
});

test('5.4.1 version and PWA cache are aligned',()=>{
  assert.equal(JSON.parse(read('package.json')).version,'8.0.35');
  const sw=read('public/sw.js');
  assert.match(sw,/acerttapay-static-v8\.0\.35-global-rich-select1/);
  assert.match(sw,/acerttapay-runtime-v8\.0\.35-global-rich-select1/);
});
