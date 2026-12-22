'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const source = fs.readFileSync(path.join(root, 'views/summary.ejs'), 'utf8');
const styles = fs.readFileSync(path.join(root, 'public/summary-v82.css'), 'utf8');
const header = fs.readFileSync(path.join(root, 'views/partials/header.ejs'), 'utf8');
const runtime = fs.readFileSync(path.join(root, 'server.runtime.js'), 'utf8');
const appJs = fs.readFileSync(path.join(root, 'public/app.js'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'public/sw.js'), 'utf8');

const tag = /<%([=#-]?)([\s\S]*?)%>/g;
let code = 'function render(locals) { with(locals) { let out="";\n';
let last = 0;
let match;
while ((match = tag.exec(source)) !== null) {
  code += `out+=${JSON.stringify(source.slice(last, match.index))};\n`;
  if (match[1] === '=' || match[1] === '-') code += `out+=(${match[2]});\n`;
  else if (match[1] !== '#') code += match[2] + '\n';
  last = match.index + match[0].length;
}
code += `out+=${JSON.stringify(source.slice(last))};\nreturn out; }}; render`;
const render = vm.runInNewContext(code, {}, { filename: 'views/summary.ejs', timeout: 3000 });
const model = {
  month: 12, year: 2026, isClosed: false, isAdmin: true,
  include: () => '',
  formatBRLFromCents: (value) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value || 0) / 100),
  formatDateBR: (value) => value || '',
  unassigned: [{ card_name: 'A', total_cents: 6000, purchases_count: 2 }, { card_name: 'B', total_cents: 4000, purchases_count: 3 }],
  cardsPanel: [
    { card_id: 5, card_name: 'Cartão QA', due_date: '2026-12-20', computed_due_date: '2026-12-20', total_cents: 2553351, paid_cents: 1200000 }
  ],
  personPanel: [{ person_id: 6, person_name: 'Pessoa QA', total_cents: 305959, manual_paid_cents: 142000, paid_cents: 142000, auto_paid_cents: 0 }],
  people: [{ id: 6, name: 'Pessoa QA', phone: '' }],
  cards: [{ id: 5, name: 'Cartão QA' }],
  rows: [{ person_id: 6, card_id: 5, total_cents: 305959 }],
  previousSummaryRef: { month: 11, year: 2026 },
  nextSummaryRef: { month: 1, year: 2027 }
};

function renderCase(overrides = {}) { return render({ ...model, ...overrides }); }

test('Cabeçalho aprovado e seis valores preservam centavos', () => {
  const html = renderCase();
  assert.ok(html.includes('Resumo do período'));
  assert.match(html, /<h1[^>]*>Faturas e acertos<\/h1>/);
  assert.ok(html.includes('Dezembro de 2026'));
  for (const title of ['Total nas faturas', 'Pago', 'Restante', 'Já reunido', 'Falta receber', 'Saldo em caixa']) {
    assert.ok(html.includes(title), title);
  }
  assert.ok(html.includes('R$ 25.533,51') || html.includes('R$ 25.533,51'));
  assert.ok(html.includes('R$ 13.533,51') || html.includes('R$ 13.533,51'));
  assert.ok(html.includes('-R$ 10.580,00') || html.includes('-R$ 10.580,00'));
});

test('Percentual e barra usam o estado financeiro existente e mantêm autosave', () => {
  const html = renderCase();
  assert.match(html, /47% pago/);
  assert.match(html, /data-summary-progress-bar style="width:47%"/);
  assert.match(html, /data-summary-progress-track/);
  for (const attr of [
    'data-summary-autosave-root', 'data-summary-consolidated-paid',
    'data-summary-consolidated-remaining', 'data-summary-cash-inflow',
    'data-summary-cash-pending', 'data-summary-cash-balance-value',
    'data-summary-desktop-paid', 'data-summary-desktop-remaining'
  ]) assert.ok(html.includes(attr), attr);
  assert.ok(appJs.includes("progressTrack.setAttribute('aria-valuenow', String(percentage))"));
});

test('Aviso representa quantidade de compras e navega para filtro real', () => {
  const html = renderCase();
  assert.match(html, /5 compras sem responsável/);
  assert.match(html, /Distribuição pendente nesta competência/);
  assert.match(html, /href="\/month\/2026\/12\?f_allocated=nao"/);
  assert.match(runtime, /COUNT\(t\.id\) AS purchases_count/);
  assert.doesNotMatch(renderCase({ unassigned: [] }), /ap-summary-unassigned/);
});

test('Aviso pluraliza uma compra e respeita competência sem pendência', () => {
  const single = renderCase({ unassigned: [{ card_name: 'X', total_cents: 1000, purchases_count: 1 }] });
  assert.match(single, /1 compra sem responsável/);
  assert.doesNotMatch(single, /1 compras sem responsável/);
  assert.doesNotMatch(renderCase({ unassigned: [] }), /Ver compras/);
});

test('Tabelas originais continuam lado a lado no Desktop, sem modais de pagamento novos', () => {
  const html = renderCase();
  assert.match(html, /op-summary-primary-grid grid grid-cols-1 .*xl:grid-cols-2/);
  for (const title of ['Faturas do período', 'Acertos por pessoa', 'Distribuição por pessoa e cartão']) {
    assert.ok(html.includes(title));
  }
  for (const attr of ['data-summary-card-due', 'data-summary-card-paid', 'data-summary-person-paid',
    'data-summary-edit-trigger', 'data-summary-edit-controls', 'data-summary-payment-action="add"',
    'data-summary-payment-action="replace"', 'data-summary-payment-action="zero"']) {
    assert.ok(html.includes(attr), attr);
  }
  assert.ok(!html.includes('op-mobile-pro-summary-tabs'));
  assert.ok(!html.includes('href="#summary-cards"'));
  assert.ok(!html.includes('href="#summary-people"'));
});

test('Competência fechada permanece com campos bloqueados e histórico acessível', () => {
  const html = renderCase({ isClosed: true });
  assert.match(html, /Mês fechado — pagamentos e vencimentos em leitura/);
  assert.match(html, /data-summary-card-due[^>]*disabled|disabled[^>]*data-summary-card-due/);
  assert.ok(!html.includes('data-summary-edit-trigger'));
});

test('Estilos e cache são exclusivos de /summary, sem alterar outras páginas', () => {
  assert.ok(header.includes("/^\\/summary(?:\\/|$)/.test(currentPath)"));
  assert.ok(header.includes('/summary-v82.css?v=8.0.82'));
  assert.ok(sw.includes('/summary-v82.css?v=8.0.82'));
  assert.ok(sw.includes('v8.1.2-purchase-action-feedback1'));
  assert.match(styles, /\.ap-summary-kpis/);
  assert.match(styles, /@media \(max-width: 767px\)/);
  assert.ok(!styles.includes('op-summary-primary-grid'));
  assert.ok(!styles.includes('data-summary-editor'));
});
