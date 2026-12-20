'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const read = (p) => fs.readFileSync(path.join(root,p), 'utf8');
const css = read('public/app.css');
const template = read('views/summary.ejs');

function renderSummary(cardPaidCents) {
  // Tiny EJS evaluator for the same template, without server dependencies.
  const tag = /<%([=#-]?)([\s\S]*?)%>/g;
  let code = 'function render(locals) { with(locals) { let out="";\n';
  let prev=0, match;
  while ((match=tag.exec(template))!==null) {
    code += `out+=${JSON.stringify(template.slice(prev,match.index))};\n`;
    if (match[1] === '=' || match[1] === '-') code += `out+=(${match[2]});\n`;
    else if (match[1] !== '#') code += match[2]+'\n';
    prev=match.index+match[0].length;
  }
  code += `out+=${JSON.stringify(template.slice(prev))};\nreturn out; }}; render`;
  const render=vm.runInNewContext(code,{}, {timeout:2500});
  const model={
    year:2026,month:12,isClosed:false,isAdmin:false,include:()=>'',
    formatBRLFromCents:n=>'R$ '+(Number(n||0)/100).toFixed(2), formatDateBR:()=> '15/01/2027', unassigned:[],
    cardsPanel:[{card_id:7,card_name:'Cartão QA',logo_path:'/brand-mark.svg',due_date:'2027-01-15',computed_due_date:'2027-01-15',total_cents:10000,paid_cents:cardPaidCents}],
    personPanel:[{person_id:2,person_name:'Maria QA',total_cents:5000,paid_cents:2500,manual_paid_cents:2500}],
    people:[{id:2,name:'Maria QA',phone:''}],cards:[{id:7,name:'Cartão QA'}],rows:[{person_id:2,card_id:7,total_cents:5000}]
  };
  return render(model);
}

test('8.0.7: Restante negativo recebe classe de perigo e positivo nao recebe classe negativa',()=>{
  const negative=renderSummary(15000);
  assert.match(negative, /data-summary-consolidated-remaining class="op-summary-negative">R\$ -50\.00/);
  const positive=renderSummary(3000);
  assert.match(positive,/data-summary-consolidated-remaining class="op-summary-outstanding">R\$ 70\.00/);
});

test('8.0.7: cor do negativo prevalece sobre cor generica do resumo mobile, incluindo tema escuro',()=>{
  const defaultRule=css.indexOf('body.op-mobile-pro-v72 .op-mobile-pro-balance-card__split strong,');
  const negativeRule=css.indexOf('body.op-mobile-pro-v72 .op-summary-screen-v5 .op-mobile-pro-balance-card__split strong.op-summary-negative { color: var(--ap-summary-red); }');
  assert.ok(defaultRule > 0 && negativeRule > defaultRule,'negative override must follow generic mobile strong declaration');
  assert.match(css,/\.op-summary-screen-v5 \{ --ap-summary-red: #b91c1c; \}/);
  assert.match(css,/html\.dark \.op-summary-screen-v5 \{ --ap-summary-red: #fda4af; \}/);
  // Mesma variavel do Desktop; nenhum valor financeiro alterado.
  assert.match(css,/body\.op-device-large \.op-summary-screen-v5 \.op-mobile-pro-balance-card :is\(\.op-summary-negative,\.op-summary-outstanding\) \{ color: var\(--ap-summary-red\); \}/);
});

test('8.0.7: saldo em caixa usa segunda coluna e mesmo recuo de Falta receber, sem ir para canto direito',()=>{
  assert.match(css,/body\.op-mobile-pro-v72 \.op-summary-screen-v5 \.op-mobile-pro-balance-card__cash \{[^}]*grid-template-columns: repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css,/body\.op-mobile-pro-v72 \.op-summary-screen-v5 \.op-mobile-pro-balance-card__cash > div \+ div \{ padding-left: 1rem; border-left: 1px solid var\(--op-mobile-pro-line\); \}/);
  const balanceRule=css.match(/body\.op-mobile-pro-v72 \.op-summary-screen-v5 \.op-mobile-pro-balance-card__cash > \.op-summary-cash-balance \{([^}]*)\}/);
  assert.ok(balanceRule);
  assert.match(balanceRule[1],/grid-column: 2;/);
  assert.doesNotMatch(balanceRule[1],/padding-left:\s*0|border-left:\s*0|grid-column:\s*1\s*\/\s*-1|text-align:\s*right/);
  assert.match(css,/body\.op-device-large \.op-summary-screen-v5 \.op-mobile-pro-balance-card__cash \{[^}]*grid-template-columns: repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(css,/body\.op-device-large \.op-summary-screen-v5 \.op-mobile-pro-balance-card__cash > \.op-summary-cash-balance \{[^}]*grid-column: auto/);
  const html=renderSummary(15000);
  const cash=html.indexOf('data-summary-cash-inflow');
  const pending=html.indexOf('data-summary-cash-pending');
  const balance=html.indexOf('data-summary-cash-balance-value');
  assert.ok(cash < pending && pending < balance,'component remains after Falta receber');
});

test('8.0.7: metadata, cache e documentacao coerentes',()=>{
  assert.equal(JSON.parse(read('package.json')).version,'8.0.35');
  assert.equal(JSON.parse(read('package-lock.json')).packages[''].version,'8.0.35');
  assert.match(read('public/sw.js'),/v8\.0\.35-global-rich-select1/);
  assert.match(read('docs/releases/8.0.6.md'),/Saldo em caixa/);
});
