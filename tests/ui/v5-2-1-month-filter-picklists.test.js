'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=(file)=>fs.readFileSync(path.join(root,file),'utf8');

test('5.4.1 aligns version and cache',()=>{
  assert.equal(JSON.parse(read('package.json')).version,'8.0.35');
  assert.match(read('public/sw.js'),/acerttapay-static-v8\.0\.35-global-rich-select1/);
  assert.match(read('public/sw.js'),/acerttapay-runtime-v8\.0\.35-global-rich-select1/);
});

test('month filter uses the rich picklist family for every listbox in the filter card',()=>{
  const month=read('views/month.ejs');
  assert.match(month,/name="f_category"[\s\S]*?data-month-filter-input/);
  assert.match(month,/name="f_allocated"[\s\S]*?data-month-filter-input/);
  assert.match(month,/name="f_person"[\s\S]*?data-month-person-input/);
  assert.match(month,/name="order"[\s\S]*?data-month-filter-input/);
  assert.equal((month.match(/data-month-filter-picker/g)||[]).length >= 3,true);
  assert.match(month,/data-month-filter-menu role="listbox" aria-label="Categoria"/);
  assert.match(month,/data-month-filter-menu role="listbox" aria-label="Distribuído"/);
  assert.match(month,/data-month-filter-menu role="listbox" aria-label="Ordem dos itens"/);
});

test('month person picker has more width and filter actions are right aligned',()=>{
  const month=read('views/month.ejs');
  const css=read('public/app.css');
  assert.match(month,/xl:col-span-3 op-month-filter-person-field/);
  assert.match(month,/op-month-filter-actions[^\n]*xl:col-span-3[^\n]*sm:justify-end/);
  assert.match(css,/\.op-month-filter-actions[\s\S]*justify-content: flex-end/);
  assert.match(month,/Minha Rede/);
  assert.match(month,/data-month-person-option-content/);
});
