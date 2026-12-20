'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root,file),'utf8');
const ejs = read('views/summary.ejs');
const css = read('public/app.css');
const app = read('public/app.js');
const tag = /<%([=#-]?)([\s\S]*?)%>/g;
let code = 'function render(locals) { with(locals) { let out="";\n';
let previous = 0, match;
while ((match = tag.exec(ejs)) !== null) {
  code += `out+=${JSON.stringify(ejs.slice(previous, match.index))};\n`;
  if (match[1] === '=' || match[1] === '-') code += `out+=(${match[2]});\n`;
  else if (match[1] !== '#') code += match[2]+'\n';
  previous = match.index + match[0].length;
}
code += `out+=${JSON.stringify(ejs.slice(previous))};\nreturn out; }}; render`;
const render = vm.runInNewContext(code, {}, {filename:'views/summary.ejs', timeout:2500});
const model = {
  year:2026, month:12, isClosed:false, isAdmin:false, include:()=>'',
  formatBRLFromCents:n=>'R$ '+(Number(n||0)/100).toFixed(2), formatDateBR:()=> '15/01/2027', unassigned:[],
  cardsPanel:[{card_id:7,card_name:'Cartão QA',logo_path:'/brand-mark.svg',due_date:'2027-01-15',computed_due_date:'2027-01-15',total_cents:20000,paid_cents:12000}],
  personPanel:[
    {person_id:2,person_name:'Maria QA',total_cents:10000,paid_cents:2000,manual_paid_cents:2000},
    {person_id:3,person_name:'Pedro QA',total_cents:5000,paid_cents:9000,manual_paid_cents:9000}
  ],
  people:[{id:2,name:'Maria QA',phone:''},{id:3,name:'Pedro QA',phone:''}],
  cards:[{id:7,name:'Cartão QA'}], rows:[{person_id:2,card_id:7,total_cents:10000},{person_id:3,card_id:7,total_cents:5000}]
};

test('8.0.5: consolidated pending uses per-person positive balances, not global owed minus paid', () => {
  const html = render(model);
  const pending = html.match(/<strong data-summary-cash-pending class="([^"]+)">([^<]+)<\/strong>/);
  assert.ok(pending);
  assert.equal(pending[1], 'op-summary-outstanding');
  assert.equal(pending[2], 'R$ 80.00'); // 100 - 20 + max(0, 50 - 90)
  const tableTotal = html.match(/<td data-summary-people-total-remaining[^>]*>([^<]+)<\/td>/);
  assert.equal(tableTotal?.[1], pending[2]);
  assert.match(html, /data-summary-cash-inflow>R\$ 110\.00/);
  assert.match(html, /data-summary-cash-balance-value class="op-summary-negative">R\$ -10\.00/);
  assert.equal((html.match(/data-summary-cash-pending/g) || []).length, 1);
  assert.equal((html.match(/>Falta receber</g) || []).length, 2); // card + table heading
  assert.doesNotMatch(html, />Saldo pendente</);
});

test('8.0.5: no pending people renders neutral zero without eliminating original cash controls', () => {
  const html = render({...model, personPanel:[]});
  assert.match(html, /data-summary-cash-pending class="op-summary-settled">R\$ 0\.00/);
  for(const marker of ['data-summary-consolidated-paid','data-summary-consolidated-remaining','data-summary-cash-inflow','data-summary-cash-balance-value','data-summary-progress-bar']) {
    assert.ok(html.includes(marker),`missing ${marker}`);
  }
  const closed = render({...model, isClosed:true});
  assert.doesNotMatch(closed, /data-summary-edit-trigger/);
});

test('8.0.5: CSS keeps 2+3 desktop split and two-column mobile cash group with balance in second column', () => {
  assert.match(css,/body\.op-device-large \.op-summary-screen-v5 \.op-summary-metrics \{[\s\S]*?grid-template-columns: minmax\(0,2fr\) minmax\(0,3fr\)/);
  assert.match(css,/body\.op-device-large \.op-summary-screen-v5 \.op-mobile-pro-balance-card__cash \{[\s\S]*?grid-template-columns: repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(css,/\.op-mobile-pro-balance-card__cash > \.op-summary-cash-balance \{[\s\S]*?grid-column: 2/);
  assert.match(css,/\.op-mobile-pro-balance-card__cash strong:is\(\.op-summary-outstanding,\.op-summary-negative\) \{ color: var\(--ap-summary-red\)/);
  assert.match(css,/html\.dark \.op-summary-screen-v5 \{ --ap-summary-red: #fda4af; \}/);
  assert.match(css,/\.op-summary-people-table tbody td:nth-child\(4\)::before \{ content: 'Falta receber'; \}/);
});

test('8.0.5: actual recalculation updates pending and preserves excess payments separately', () => {
  const end = app.indexOf('  async function postForm(');
  const start = app.lastIndexOf("  const brlFormatter = new Intl.NumberFormat('pt-BR'",end);
  assert.ok(start > 0 && end > start);
  const functions = vm.runInNewContext(app.slice(start,end)+'\n({syncSummaryPanels})', {Intl},{timeout:2500});
  const node = () => ({textContent:'', style:{},hidden:false, classList:{flags:new Set(),toggle(name,enabled){if(enabled)this.flags.add(name);else this.flags.delete(name);}}});
  const personNodeA = node(), personNodeB = node();
  const p1paid = {value:'R$ 20,00'}, p2paid = {value:'R$ 90,00'}, cardPaid = {value:'R$ 120,00'};
  const person = (id, total, paid, remain) => ({
    getAttribute:name=>name==='data-total-cents'?String(total):String(id),
    querySelector:selector=>selector==='[data-summary-person-paid]'?paid:(selector==='[data-summary-person-remaining]'?remain:null)
  });
  const cardRow = {getAttribute:key=>key==='data-total-cents'?'20000':'7',querySelector:s=>s==='[data-summary-card-paid]'?cardPaid:null};
  const nodes = Object.fromEntries([
    '[data-summary-card-remaining][data-card-id="7"]','[data-summary-cards-total-paid]','[data-summary-cards-total-remaining]',
    '[data-summary-people-total-paid]','[data-summary-people-total-remaining]','[data-summary-consolidated-paid]',
    '[data-summary-consolidated-remaining]','[data-summary-cash-inflow]','[data-summary-cash-pending]',
    '[data-summary-cash-balance-value]','[data-summary-progress-bar]','[data-summary-progress-caption]',
    '[data-summary-progress-caption-desktop]','[data-summary-desktop-paid]','[data-summary-desktop-remaining]',
    '[data-summary-people-overpaid-note]','[data-summary-people-overpaid]'
  ].map(key=>[key,node()]));
  const dom = {querySelectorAll:s=>s==='[data-summary-card-row]'?[cardRow]:s==='[data-summary-person-row]'?[
    person(2,10000,p1paid,personNodeA),person(3,5000,p2paid,personNodeB)
  ]:[], querySelector:s=>nodes[s]||null};
  functions.syncSummaryPanels(dom);
  assert.match(nodes['[data-summary-cash-pending]'].textContent,/80,00/);
  assert.match(nodes['[data-summary-cash-inflow]'].textContent,/110,00/);
  assert.match(nodes['[data-summary-cash-balance-value]'].textContent,/-R\$\s*10,00/);
  assert.ok(nodes['[data-summary-cash-pending]'].classList.flags.has('op-summary-outstanding'));
  assert.match(nodes['[data-summary-people-overpaid]'].textContent,/40,00/);
  p1paid.value='R$ 100,00';
  functions.syncSummaryPanels(dom);
  assert.match(nodes['[data-summary-cash-pending]'].textContent,/0,00/);
  assert.ok(nodes['[data-summary-cash-pending]'].classList.flags.has('op-summary-settled'));
  assert.ok(!nodes['[data-summary-cash-pending]'].classList.flags.has('op-summary-outstanding'));
  assert.match(app,/await postForm\(submission.url, submission.payload\);[\s\S]*?syncSummaryPanels\(root\);/);
});

test('8.0.7: release metadata and cache are coherent', () => {
  assert.equal(JSON.parse(read('package.json')).version,'8.0.35');
  assert.equal(JSON.parse(read('package-lock.json')).packages[''].version,'8.0.35');
  assert.match(read('public/sw.js'),/v8\.0\.35-global-rich-select1/);
  assert.match(read('docs/releases/8.0.5.md'),/Falta receber/);
  assert.match(read('docs/releases/8.0.7.md'),/Saldo em caixa/);
});
