'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const view = read('views/detalhamento.ejs');
const css = read('public/detalhamento-v80.css');
const header = read('views/partials/header.ejs');
const runtime = read('server.runtime.js');
const brl = cents => `R$ ${(Number(cents) / 100).toFixed(2).replace('.', ',')}`;

// The real EJS business expressions in the approved dashboard; the full app's
// HTTP/database adapters are deliberately not faked here.
const setupStart = view.indexOf('    <% \n        let incCents');
const setupEnd = view.indexOf('    %>', setupStart) + '    %>'.length;
const displayStart = view.indexOf('<header class="dv80-intro"');
const displayEnd = view.indexOf('<div id="modalManualDetalhamento"', displayStart);
function compileFragment() {
  assert.ok(setupStart >= 0 && setupEnd > setupStart && displayStart > setupEnd && displayEnd > displayStart);
  const fragment = view.slice(setupStart, setupEnd) + '\n' + view.slice(displayStart, displayEnd);
  const token = /<%([=#-]?)([\s\S]*?)%>/g;
  let cursor = 0;
  let source = 'function render(locals) { with (locals) { let output = "";\n';
  let match;
  while ((match = token.exec(fragment)) !== null) {
    source += `output += ${JSON.stringify(fragment.slice(cursor, match.index))};\n`;
    if (match[1] === '=' || match[1] === '-') {
      source += `output += String(${match[2]});\n`;
    } else if (match[1] !== '#') {
      source += `${match[2]}\n`;
    }
    cursor = match.index + match[0].length;
  }
  source += `output += ${JSON.stringify(fragment.slice(cursor))};\nreturn output; }}; render`;
  return vm.runInNewContext(source, {}, {timeout:2500});
}
const render = compileFragment();
function fixture(overrides = {}) {
  const cards = Array.from({length:5},(_,i)=>({id:i+1,brand:'visa',last4:`${7000+i}`}));
  const previewCards = cards.map((c,i)=>({card_id:c.id,card_name:`Cartão ${i+1}`,due_date:'2026-12-11',total_cents:10000,paid_cents:0,remaining_cents:10000,logo_path:'/brand-mark.svg'}));
  const previewPurchases = cards.map((c,i)=>({id:100+i,card_id:c.id,description:`Compra ${i+1}`,amount_cents:1500,txn_date:'2026-12-11',card_name:`Cartão ${i+1}`,category_name:'Teste',logo_path:'/brand-mark.svg'}));
  return {
    year:2026,month:12,owner:{name:'Usuário de Teste'},isClosed:false,
    finances:[{type:'income',amount_cents:30000},{type:'expense',amount_cents:7500}],
    cardTotalCents:10500,cardPaymentProgress:{progressPct:50,paidCents:5250,remainingCents:5250},expensePaymentProgress:{},
    alerts:[{type:'warning',title:'Compra sem distribuição',description:'Revisar compras pendentes',href:'/month/2026/12?f_allocated=nao',actionLabel:'Revisar'}],
    categories:[],cards,visibleCards:cards,getCardBrandMeta:brand=>({asset:`/card-brands/${brand}.svg`}),
    cardHealthDetailModuleSummary:{current:{previewCards}},dashboardRecentPurchases:previewPurchases,
    formatBRLFromCents:brl, ...overrides
  };
}

test('8.0.80: uma única estrutura real para Desktop e Mobile, sem capa legada', () => {
  assert.match(view,/op-screen--detalhamento[^\"]*ap-dv80/);
  assert.doesNotMatch(view, /<section class="op-mobile-pro-home"/);
  assert.doesNotMatch(view, /op-dashboard-hero-v4/);
  assert.equal((view.match(/id="grana-entra"/g)||[]).length,1);
  assert.equal((view.match(/id="grana-sai"/g)||[]).length,1);
  assert.equal((view.match(/id="op-dashboard-alerts"/g)||[]).length,1);
  assert.match(view,/dv80-overview[\s\S]*id="op-dashboard-alerts"[\s\S]*id="dv80-cards"[\s\S]*id="dv80-purchases"/);
  assert.match(view,/dv80-bank[\s\S]*dv80-month-control[\s\S]*dv80-finance-grid[\s\S]*dv80-tools-heading/);
});

test('8.0.80: somatórios usam centavos e a fonte de dados financeira original', () => {
  assert.match(view,/finances\.forEach\(\(f\) =>/);
  assert.match(view,/const saldoCents = incCents - expCents - cardTotalCents/);
  const html = render(fixture());
  assert.match(html,/Saldo previsto/i);
  assert.match(html,/R\$ 120,00/);
  assert.match(html,/R\$ 300,00/);
  assert.match(html,/R\$ 75,00/);
  assert.match(html,/R\$ 105,00/);
  assert.match(html,/data-sensitive-visible-value/);
  assert.match(html,/data-sensitive-masked-value/);
});

test('8.0.80: competência aberta/fechada mantém comandos reais e bloqueio de nova compra', () => {
  const open = render(fixture());
  const closed = render(fixture({isClosed:true}));
  assert.match(open,/onclick="toggleLock\('close'\)"/);
  assert.doesNotMatch(open,/onclick="toggleLock\('open'\)"/);
  assert.match(closed,/onclick="toggleLock\('open'\)"/);
  assert.match(closed,/data-manual-modal-open disabled/);
  assert.match(open,/data-manual-modal-open\s+class=/);
  assert.match(view,/id="modalManualDetalhamento"/);
  assert.match(view,/data-manual-modal-close/);
  assert.match(view,/data-manual-card-select/);
  assert.match(view,/data-recurring-toggle/);
  assert.match(view,/name="assign_to_owner"/);
});

test('8.0.80: cinco cartões e cinco compras reais; logos por ID e URLs contextualizadas', () => {
  const html=render(fixture());
  const cards=html.split('id="dv80-cards"')[1].split('id="dv80-purchases"')[0];
  const purchases=html.split('id="dv80-purchases"')[1];
  assert.equal((cards.match(/class="dv80-list-row"/g)||[]).length,5);
  assert.equal((purchases.match(/class="dv80-list-row"/g)||[]).length,5);
  assert.match(cards,/\/card-brands\/visa\.svg/);
  assert.match(cards,/•••• 7000/);
  assert.match(purchases,/href="\/month\/2026\/12\?focus_txn=104"/);
  assert.match(runtime,/visibleCards: visibleCards\.map\(\(\{ id, brand, last4 \}\) => \(\{ id, brand, last4 \}\)\)/);
});

test('8.0.80: pontos de atenção só aparecem quando há pendências reais', () => {
  const withAlerts=render(fixture());
  const noAlerts=render(fixture({alerts:[]}));
  assert.match(withAlerts,/Compra sem distribuição/);
  assert.match(withAlerts,/href="\/month\/2026\/12\?f_allocated=nao"/);
  assert.doesNotMatch(noAlerts,/id="op-dashboard-alerts"/);
  assert.match(view,/alert\.href/);
});

test('8.0.80: editores financeiros, pagamentos, exclusão e ferramentas originais seguem intactos', () => {
  for (const pattern of [
    /openFinanceCreator\('income'\)/, /openFinanceCreator\('expense'\)/,
    /id="financeModal"/, /id="financeDeleteModal"/, /data-finance-description-edit/,
    /data-fixed-action="replace"/, /data-variable-item-paid/,
    /finance-delete-future-confirm/, /id="calc-pad"/, /oninput="calculatePad\(\)"/,
    /saveNotes\('math'/, /saveNotes\('text'/, /id="calc-result"/,
    /data-sensitive-toggle/, /data-month-swipe-prev/, /data-month-swipe-next/
  ]) assert.match(view,pattern);
});

test('8.0.80: contas atuais condicionais e independentes do mês financeiro', () => {
  assert.match(view,/if \(bankAccountsToday && bankAccountsToday\.enabled && bankAccountsToday\.count > 0\)/);
  assert.match(view,/bankAccountsToday\.totalBalanceCents/);
  assert.match(view,/bankAccountsToday\.accounts/);
  assert.match(view,/href="\/bank-account\/<%= year %>\/<%= month %>"/);
  assert.ok(view.indexOf('dv80-bank-inner') < view.indexOf('id="grana-entra"'));
});

test('8.0.80: estilos exclusivos, adaptativos e cache do PWA atualizados', () => {
  assert.match(header,/typeof currentPath === 'string'/);
  assert.match(header,/\/detalhamento\(\?:/);
  assert.match(header,/href="\/detalhamento-v80\.css\?v=8\.0\.80"/);
  assert.match(css,/\.ap-dv80/);
  for (const rule of ['max-width:700px','max-width:389px','max-width:900px','prefers-reduced-motion:reduce']) {
    assert.ok(css.includes(rule),rule);
  }
  const sw = read('public/sw.js');
  assert.match(sw,/v8\.0\.83-cards-overview-redesign1/);
  assert.match(sw,/\/detalhamento-v80\.css\?v=8\.0\.80/);
  const pkg=JSON.parse(read('package.json'));
  const lock=JSON.parse(read('package-lock.json'));
  assert.equal(pkg.version,'8.0.83');
  assert.equal(lock.version,pkg.version);
  assert.equal(lock.packages[''].version,pkg.version);
});
