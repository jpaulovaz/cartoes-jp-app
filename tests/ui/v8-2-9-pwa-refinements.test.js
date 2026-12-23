'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');
const root=path.join(__dirname,'../..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');

test('8.2.9: footer has hamburger icon and no duplicated Resumo/Visão Mensal in Mais',()=>{
 const foot=read('views/partials/footer.ejs');
 const bar=foot.split('<nav class="op-bottom-nav')[1].split('</nav>')[0];
 const more=foot.split('<div class="op-mobile-more__grid">')[1].split('</div>\n      <div class="op-mobile-more__footer">')[0];
 assert.match(bar,/data-nav-key="summary"/);
 assert.match(bar,/data-nav-key="geral"/);
 assert.match(bar,/M4 6\.5h16M4 12h16M4 17\.5h16/);
 assert.doesNotMatch(more,/<strong>Resumo<\/strong>/);
 assert.doesNotMatch(more,/<strong>Visão Mensal<\/strong>/);
 assert.match(more,/Compartilhar resumo/);
 assert.match(more,/Gerenciar cartões/);
});

test('8.2.9: the phone participant shell is clipped, and body scrolls without affecting desktop',()=>{
 const css=read('public/form-sheet-v822.css');
 assert.match(css,/\[data-month-sheet-root\]\[data-ap-form-sheet\] \[data-month-sheet-surface\]\s*\{\s*overflow:clip/);
 assert.match(css,/\[data-month-sheet-body\]\s*\{\s*overflow-y:auto/);
 assert.match(css,/min-width:0;display:inline-flex;align-items:center;justify-content:center/);
 assert.ok(css.indexOf('8.2.9 P08')>0);
});

test('8.2.9: account flow card keeps numeric content visible on phone without desktop changes',()=>{
 const css=read('public/rebrand.css');
 assert.match(css,/ap-bank-kpi--flow\{display:flex;flex-direction:column;align-items:stretch/);
 assert.match(css,/ap-bank-kpi--flow dd\{display:block;max-width:100%;margin:0;[^}]*white-space:nowrap/);
 assert.ok(read('views/bank-account.ejs').includes('fmtBank(bank.metrics.raw_credits)'));
 assert.ok(read('views/bank-account.ejs').includes('fmtBank(bank.metrics.raw_debits)'));
});

test('8.2.9: month tools remain multiline with original parser and persistent saves',()=>{
 const html=read('views/detalhamento.ejs');
 assert.match(html,/dv80-finance-grid dv80-tools-modern/);
 assert.match(html,/<textarea id="calc-pad"[\s\S]*?rows="5"[\s\S]*?oninput="calculatePad\(\)" onchange="saveNotes\('math', this.value\)"/);
 assert.match(html,/function calculatePad\(\)/);
 assert.match(html,/text\.split\('\\n'\)/);
 assert.match(html,/onchange="saveNotes\('text', this.value\)"/);
 assert.ok(read('public/rebrand.css').includes('8.2.9 P03'));
});

test('8.2.9: notification link opens the exact finance row in the selected month',()=>{
 const js=read('public/finance-control-v820.js');
 assert.match(js,/params\.get\('finance_kind'\)/);
 assert.match(js,/params\.get\('finance_id'\)/);
 assert.match(js,/findRecord\(focusKind,focusId\)/);
 assert.match(js,/openFixed\(row\):openOneoff\(focusKind,row\)/);
});

test('8.2.9: versions, PWA caches and new assets align',()=>{
 const pkg=JSON.parse(read('package.json')),lock=JSON.parse(read('package-lock.json'));
 assert.equal(pkg.version,'8.2.9');
 assert.equal(lock.version,pkg.version);
 assert.equal(lock.packages[''].version,pkg.version);
 for(const f of ['views/partials/header.ejs','public/sw.js']){
  const s=read(f);
  for(const asset of ['/rebrand.css?v=8.2.9','/form-sheet-v822.css?v=8.2.9','/finance-control-v820.js?v=8.2.9']) assert.ok(s.includes(asset),f+' '+asset);
 }
});
