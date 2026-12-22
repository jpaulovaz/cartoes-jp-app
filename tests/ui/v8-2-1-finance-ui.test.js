'use strict';
const assert=require('node:assert/strict');const {test}=require('node:test');const fs=require('node:fs');const path=require('node:path');
const root=path.join(__dirname,'../..');const read=f=>fs.readFileSync(path.join(root,f),'utf8');
test('Drawer cancel event delegation covers dynamically created buttons',()=>{
 const js=read('public/finance-control-v820.js');
 assert.match(js,/drawer\.addEventListener\('click',[\s\S]+?\[data-finance-dismiss\]/);
 assert.match(js,/function closeDrawer\(/);
});
test('Amount masking, manual date input and native calendar are wired',()=>{
 const js=read('public/finance-control-v820.js');
 for(const keyword of ['data-finance-money','maskValue','data-finance-date','parseDateField','data-finance-picker','setSelectionRange'])assert.ok(js.includes(keyword),keyword);
 assert.match(js,/data-op-rich-select/);
 assert.match(js,/enhanceOpRichSelects/);
 assert.match(js,/ac-finance-loading-indicator/);
});
test('Finance cards keep one-line table layout and the full amount plus action column',()=>{
 const css=read('public/finance-control-v820.css');
 assert.match(css,/grid-template-columns:minmax\(0,1fr\) 42px 93px 88px/);
 assert.match(css,/\.fin-value[^\n]+min-width:93px/);
 assert.match(css,/\.ac-finance-row strong[^\n]+text-overflow:ellipsis/);
 const template=read('views/partials/finance-control-v820.ejs');
 for(const title of ['Entradas deste mês','Compromissos mensais','Gastos ocasionais'])assert.ok(template.includes(title));
});
test('Dark theme uses design-system surfaces rather than isolated green backgrounds',()=>{
 const css=read('public/finance-control-v820.css');const quick=read('public/finance-quick-add-v820.css');
 assert.ok(!css.includes('html.dark .ac-finance-drawer,html.dark .ac-finance-confirm{background:#152923'));
 assert.ok(!quick.includes('html.dark .ac-quick-sheet{background:#152923'));
 assert.ok(css.includes('var(--surface,var(--ap-surface'));
 assert.ok(quick.includes('html.dark .ac-quick-sheet{background:var(--ap-surface)'));
});
test('Cash flow and dashboard use financial summary, no changes to bank-account',()=>{
 const detail=read('views/detalhamento.ejs'),analytics=read('views/analytics.ejs');
 assert.match(detail,/financialCommittedCents/);
 assert.match(detail,/financialBalanceCents/);
 assert.match(analytics,/data-analytics-flow-chart/);
 assert.match(analytics,/pending_cents/);
 assert.ok(!analytics.includes('Fluxo financeiro em preparação'));
});
