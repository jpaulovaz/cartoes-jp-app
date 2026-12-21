'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=rel=>fs.readFileSync(path.join(root,rel),'utf8');
const importView=read('views/import.ejs');
const shares=read('views/pluggy-shares.ejs');
const component=read('public/app.js');
const pkg=JSON.parse(read('package.json'));
const lock=JSON.parse(read('package-lock.json'));

function selects(view){return [...view.matchAll(/<select\b[^>]*>/g)].map(m=>m[0]);}

test('8.0.45: all four redundant header chips were removed without removing the import hero',()=>{
 assert.doesNotMatch(importView,/<div class="op-page-hero__meta mt-4">/);
 for(const label of ['cartões disponíveis','Disponível conforme sua permissão','PDF com IA disponível','Prévia pronta para revisão']) assert.ok(!importView.includes(`<span class="badge">${label}`),label);
 assert.match(importView,/Importar fatura por CSV ou PDF/);
 assert.match(importView,/data-open-import-review/);
});

test('8.0.45: CSV and PDF use the same rich picklist for card, month and year',()=>{
 const list=selects(importView).filter(x=>/name="(?:card_id|month|year)"/.test(x));
 assert.equal(list.length,6);
 for(const field of ['card_id','month','year']){
  const pair=list.filter(x=>x.includes(`name="${field}"`));
  assert.equal(pair.length,2,field);
  for(const pick of pair){assert.match(pick,/data-op-rich-select/);assert.match(pick,/required/);assert.match(pick,/aria-label=/);}
 }
 for(const endpoint of ['/import','/import/pdf']) assert.ok(importView.includes(`action="${endpoint}"`));
});

test('8.0.45: native field names and selected month/year/card values remain unchanged',()=>{
 assert.match(importView,/Number\(card\.id\) === selectedCardId \? 'selected'/);
 assert.match(importView,/\(index \+ 1\) === selectedMonth \? 'selected'/);
 assert.match(importView,/year === selectedYear \? 'selected'/);
 for(const label of ['Selecione um cartão','value="<%= card.id %>"','value="<%= index + 1 %>"','value="<%= year %>"']) assert.ok(importView.includes(label));
});

test('8.0.45: CSV duplicate count uses rich picklist while keeping native input for calculations',()=>{
 const el=importView.split('\n').find(x=>x.includes('name="keep_csv_') && x.includes('data-csv-keep')) || ''; 
 assert.match(el,/data-op-rich-select/);assert.match(el,/name="keep_csv_<%= group.id %>"/);assert.match(el,/data-group-id="<%= group.id %>"/);
 assert.match(importView,/for \(let keepCount = 0; keepCount <= group\.occurrenceCount; keepCount \+= 1\)/);
 assert.match(importView,/csvSelects\.forEach\(\(select\) => select\.addEventListener\('change', updateFinalPreview\)\)/);
 assert.match(importView,/data-final-csv-position/);
 assert.match(importView,/for="op-import-csv-keep-<%= group\.id %>"/);
});

test('8.0.45: reconcile period uses rich picklist, preserving all four scope values',()=>{
 const list=selects(shares);
 assert.equal(list.length,1);
 assert.match(list[0],/name="scope"/);
 assert.match(list[0],/data-op-rich-select/);
 for(const value of ['current','next','month','all'])assert.ok(shares.includes(`value="${value}"`),value);
 assert.match(shares,/scope\.addEventListener\('change'/);
 assert.match(shares,/scope\.value === 'month'/);
});

test('8.0.45: reconciling prevents changing scope during pending operations and restores focus',()=>{
 assert.match(shares,/element\.disabled = busy \|\| step === 'done'/);
 assert.match(shares,/scope\.__opRichSync\?\.\(\)/);
 assert.match(shares,/scope\.__opRichClose\?\.\(\)/);
 assert.match(shares,/scope\.closest\('\.op-rich-select-field'\)\?\.querySelector\('\.op-rich-select-toggle'\)/);
 assert.match(shares,/data-reconcile-preview-button/);
 assert.match(shares,/data-reconcile-confirm/);
 assert.match(shares,/data-reconcile-retry/);
 assert.match(shares,/reconcile\/preview/);
 assert.match(shares,/reconcile\/execute/);
});

test('8.0.45: shared rich-select still syncs hidden native select and dispatches change event',()=>{
 assert.match(component,/\(function bindAcerttaPayRichSelects\(\)\{/);
 assert.match(component,/select\.dispatchEvent\(new Event\('change',\{bubbles:true\}\)\)/);
 assert.match(component,/select\.__opRichSync=syncDisplay/);
 assert.match(component,/window\.enhanceOpRichSelects=enhanceAll/);
 assert.match(read('public/app.css'),/\.op-rich-select-menu\.hidden \{ display: none !important; \}/);
});

test('8.0.45: version and PWA cache updated, business controllers not in UI scope',()=>{
 assert.equal(pkg.version,'8.0.50');assert.equal(lock.version,pkg.version);assert.equal(lock.packages[''].version,pkg.version);
 assert.match(read('public/sw.js'),/v8\.0\.50-settings-prototype-complete1/);
 assert.match(read('docs/releases/8.0.45.md'),/8\.0\.44/);
});
