'use strict';
// Independent HTML regression test: no server, database, or third-party dependencies.
// Ensures the original financial sections and manual payment form survive social cleanup.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'views/summary.ejs'), 'utf8');
const tag = /<%([=#-]?)([\s\S]*?)%>/g;
let code = 'function render(locals) { with(locals) { let out="";\n';
let last=0, match;
while ((match = tag.exec(source)) !== null) {
  code += `out+=${JSON.stringify(source.slice(last, match.index))};\n`;
  if(match[1]==='=' || match[1]==='-') code+=`out+=(${match[2]});\n`;
  else if(match[1]!== '#') code+=match[2]+'\n';
  last = match.index+match[0].length;
}
code+=`out+=${JSON.stringify(source.slice(last))};\nreturn out; }}; render`;
const render=vm.runInNewContext(code, {}, {filename:'views/summary.ejs',timeout:2500});
const model={
  month:12, year:2026, isClosed:false, isAdmin:true,
  include: ()=>'', formatBRLFromCents: n=>'R$ '+(Number(n||0)/100).toFixed(2),
  formatDateBR: date=>date || '',
  unassigned: [],
  cardsPanel:[{card_id:5,card_name:'Cartão QA',due_date:'2026-12-20',computed_due_date:'2026-12-20',total_cents:10000,paid_cents:2500}],
  personPanel:[{person_id:6,person_name:'Pessoa QA',total_cents:4500,manual_paid_cents:1250,paid_cents:1250,auto_paid_cents:0}],
  people:[{id:6,name:'Pessoa QA',phone:'5511999999999'}],
  cards:[{id:5,name:'Cartão QA'}],
  rows:[{person_id:6,card_id:5,total_cents:4500}],
  previousSummaryRef:{month:11,year:2026},
  nextSummaryRef:{month:1,year:2027}
};
for(const closed of [false,true]){
  const html=render({...model,isClosed:closed});
  for(const text of ['Faturas do período','Acertos por pessoa','Distribuição por pessoa e cartão','Pessoa QA','Cartão QA','data-summary-cash-balance-value','data-summary-person-paid','data-summary-person-remaining','data-summary-person-combined','data-summary-edit-save','data-summary-edit-cancel','data-summary-autosave-root','/whatsapp/2026/12/6','Valor recebido','Saldo pendente']){
    assert.ok(html.includes(text), `Missing original UI element: ${text}`);
  }
  for(const obsolete of ['data-summary-person-auto','/shared-debts','Recebidas de amigos','Acertos a receber']){
    assert.ok(!html.includes(obsolete), `Unexpected social UI remnant: ${obsolete}`);
  }
  assert.match(html, /data-summary-person-paid[^>]+value=|value="R\$ 12\.50"[^>]+data-summary-person-paid/, 'Manual paid input is missing a value');
  if(closed) assert.ok(html.includes('disabled'), 'Closed month must disable editing');
}
const withoutPhone=render({...model, people:[{id:6,name:'Pessoa QA',phone:''}]});
assert.ok(withoutPhone.includes('/share/2026/12/6'), 'Administrator without a phone must keep general sharing available');
assert.ok(!withoutPhone.includes('/whatsapp/2026/12/6'), 'WhatsApp must not be advertised when there is no number');
console.log('OK: summary consolidado, edições de pagamentos e proteções de mês fechado renderizadas.');
