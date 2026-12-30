'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const template = fs.readFileSync(path.join(root,'views/analytics.ejs'),'utf8');
const css = fs.readFileSync(path.join(root,'public/analytics-v813.css'),'utf8');
const code = fs.readFileSync(path.join(root,'public/app.js'),'utf8');

test('8.13.2: fluxo possui hierarquia compacta sem area de faturas integrais',()=>{
 const section=template.slice(template.indexOf('id="analytics-panel-flow"'));
 for(const item of ['ap-analytics-flow__strip','ap-analytics-flow__wide-chart','ap-analytics-flow__pending-strip',
   'data-analytics-flow-range="6"','data-analytics-flow-range="12"','ap-analytics-flow__details'])
   assert.ok(section.includes(item),`Elemento nao encontrado: ${item}`);
 assert.ok(section.includes('Despesas previstas'));
 assert.ok(section.includes('Diferença estimada do mês'));
 assert.doesNotMatch(section,/Compromissos em aberto/);
 assert.doesNotMatch(section,/Faturas dos cartões \(total\)/);
 assert.ok(css.includes('grid-template-columns:minmax(0,1.24fr) repeat(3,minmax(0,1fr))'));
 assert.ok(css.includes('@media(max-width:370px)'));
});

test('8.13.2: grafico de 6/12 meses exibe valor estimado sem recalculo no browser',()=>{
 const a=code.indexOf('  function renderFlow(node, points, range = 6) {');
 const b=code.indexOf('  // Only the selected card series',a);
 assert.ok(a>0&&b>a);
 const sandbox={
  numericValue:(p,k)=>Math.max(0, Number(p?.[k]||0)),
  emptyChart:()=>{throw Error('Grafico vazio')},
  monthLabel:p=>`${p.month}/${p.year}`,
  compactMoney:c=>String(c),money:c=>`R$ ${c}`,
  window:{matchMedia:()=>({matches:false})},requestAnimationFrame:fn=>fn()
 };
 const render=vm.runInNewContext(code.slice(a,b)+'\nrenderFlow;',sandbox);
 const node={innerHTML:'',querySelector:()=>null,querySelectorAll:()=>[]};
 const pts=Array.from({length:12},(_,i)=>({year:2026,month:i+1,
  result_cents:i*1000,estimated_result_cents:i%2?-(i+1)*1000:(i+1)*1000,
  income_cents:100000,paid_finance_cents:0,estimated_expenses_cents:50000,personal_cards_cents:50000}));
 render(node,pts,6);
 assert.equal((node.innerHTML.match(/class="op-analytics-v7__flow-group/g)||[]).length,6);
 assert.ok(node.innerHTML.includes('R$ -12000'));
 assert.ok(node.innerHTML.includes('op-analytics-v7__flow-negative'));
 assert.ok(node.innerHTML.includes('--chart-natural-width:900px'));
 render(node,pts,12);
 assert.equal((node.innerHTML.match(/class="op-analytics-v7__flow-group/g)||[]).length,12);
 assert.ok(node.innerHTML.includes('--chart-natural-width:1040px'));
 assert.ok(code.includes("root.querySelectorAll('[data-analytics-flow-range]')"));
});
