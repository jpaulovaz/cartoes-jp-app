'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');

test('7.8.0 keeps paid fixed expense due-day editable and later releases may refine its visual treatment',()=>{
  const view=read('views/detalhamento.ejs');
  const css=read('public/rebrand.css');
  assert.match(view,/data-fixed-finance-paid-state/);
  assert.match(view,/data-fixed-finance-schedule-button/);
  assert.match(view,/metaGroup\.dataset\.fixedFinancePaidState = isPaid \? '1' : '0'/);
  assert.match(view,/ap-finance-meta-action/);
  assert.match(css,/\.ap-finance-meta-action/);
  assert.match(css,/background:\s*transparent/);
});

test('7.8.0 deployment includes additive installment identity migration and cache bump',()=>{
  const migration=read('src/pluggy/migrations.js');
  const schema=read('src/pluggy/schema-v780.js');
  const sw=read('public/sw.js');
  assert.match(migration,/schema-v780/);
  assert.match(schema,/card_last4/);
  assert.match(schema,/purchase_datetime/);
  assert.match(sw,/v8\.0\.35-global-rich-select1/);
});
