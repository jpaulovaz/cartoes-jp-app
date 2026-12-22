'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..','..');
const read=rel=>fs.readFileSync(path.join(root,rel),'utf8');

test('8.2.7 version and lock are aligned without changing dependencies',()=>{
 const p=JSON.parse(read('package.json')),l=JSON.parse(read('package-lock.json'));
 assert.equal(p.version,'8.2.7');assert.equal(l.version,'8.2.7');
 assert.equal(l.packages[''].version,'8.2.7');
 assert.deepEqual(p.dependencies,l.packages[''].dependencies);
});
test('Recebimentos and Despesas Variaveis use the original native date control',()=>{
 const js=read('public/finance-control-v820.js');
 assert.match(js,/const dateInput=\(name,value\)=>input\(name,'date',value\|\|'','required'\)/);
 assert.match(js,/field\(type==='receipt'\?'Data do recebimento':'Vencimento',dateInput\('event_date',date\)\)/);
 assert.doesNotMatch(js,/data-finance-date|data-finance-picker|ac-finance-date-wrap|ac-finance-native-picker/);
 assert.match(js,/for\(const name of \['event_date','paid_at'\]\)/);
 assert.match(js,/const parsed=parseDateField\(obj\[name\]\)/);
});
test('Pagamento keeps actual date and its own native picker',()=>{
 const js=read('public/finance-control-v820.js');
 assert.match(js,/field\('Data do pagamento',dateInput\('paid_at',localToday\(\)\),true\)/);
 assert.match(js,/function parseDateField\(value\)/);
 assert.match(js,/d\.toISOString\(\)\.slice\(0,10\)===date/);
});
test('No leftover transparent calendar overlay or composite calendar CSS',()=>{
 const css=read('public/finance-control-v820.css');
 assert.match(css,/input\[type="date"\]/);
 assert.match(css,/color-scheme:dark/);
 for(const token of ['.ac-finance-native-picker','.ac-finance-calendar','.ac-finance-date-wrap'])assert.ok(!css.includes(token),token);
});
test('Both finance overlays mount under body to escape main stacking contexts',()=>{
 const js=read('public/finance-control-v820.js');
 const css=read('public/finance-control-v820.css');
 assert.match(js,/document\.body\.append\(drawer,confirm\)/);
 assert.match(css,/\.ac-finance-overlay\{position:fixed;inset:0;z-index:10110/);
 assert.match(css,/\.ac-finance-overlay-confirm\{[^}]*z-index:10111/);
});
test('Preserve existing render/submit/rich selects/close events and finance API',()=>{
 const js=read('public/finance-control-v820.js');
 for(const piece of ['renderType','formData','enhanceOpRichSelects','ac-finance-loading-indicator','data-finance-dismiss','data-finance-money','maskValue','window.AcFinanceV820={openNew}','/finance-control/oneoffs','/finance-control/fixed'])
   assert.ok(js.includes(piece),piece);
});
test('Asset versions and service worker cache are updated together',()=>{
 const header=read('views/partials/header.ejs'),sw=read('public/sw.js');
 for(const asset of ['finance-control-v820.css','finance-control-v820.js']){
  assert.ok(header.includes(`/${asset}?v=8.2.7`),`header ${asset}`);
  assert.ok(sw.includes(`/${asset}?v=8.2.7`),`sw ${asset}`);
 }
 assert.match(sw,/v8\.2\.7-finance-native-date-layer1/);
});
test('Unrelated finance services and database migrations are untouched by this test',()=>{
 const css=read('public/form-sheet-v822.css');
 assert.match(css,/ap-form-sheet-mobile-enter/);
 const js=read('public/finance-control-v820.js');
 assert.doesNotMatch(js,/DELETE FROM|DROP TABLE|ALTER TABLE/);
});
