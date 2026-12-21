'use strict';
// Regression of the approved /summary contract; works without EJS or a live database.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const summary = read('views/summary.ejs');
const app = read('public/app.js');
const css = read('public/app.css');
const mobileCss = read('public/rebrand.css');
const backend = read('server.runtime.js');
const tags = /<%([=#-]?)([\s\S]*?)%>/g;
let generated = 'function render(locals) { with(locals) { let out="";\n';
let cursor = 0;
let match;
while ((match = tags.exec(summary)) !== null) {
  generated += `out+=${JSON.stringify(summary.slice(cursor, match.index))};\n`;
  if (match[1] === '=' || match[1] === '-') generated += `out+=(${match[2]});\n`;
  else if (match[1] !== '#') generated += `${match[2]}\n`;
  cursor = match.index + match[0].length;
}
generated += `out+=${JSON.stringify(summary.slice(cursor))};\nreturn out; }}; render`;
const render = vm.runInNewContext(generated, {}, { filename: 'views/summary.ejs', timeout: 2500 });

const formatMoney = (cents) => `R$ ${(Number(cents || 0) / 100).toFixed(2)}`;
const model = {
  year: 2026, month: 12, isClosed: false, isAdmin: false,
  include: () => '', formatBRLFromCents: formatMoney, formatDateBR: (iso) => String(iso || '').split('-').reverse().join('/'),
  unassigned: [],
  cardsPanel: [
    { card_id: 5, card_name: 'Cartão local', logo_path: '/brand-mark.svg', computed_due_date: '2027-01-10', due_date: '2027-01-10', override_due_date: null, paid_cents: 12000, total_cents: 10000 },
    { card_id: 6, card_name: 'Cartão integrado', logo_path: '/pluggy/items/test-id/logo', computed_due_date: '2027-01-20', due_date: '2027-01-23', override_due_date: '2027-01-23', paid_cents: 1000, total_cents: 5000 }
  ],
  personPanel: [
    { person_id: 7, person_name: 'Pessoa QA', paid_cents: 1100, manual_paid_cents: 1100, total_cents: 3000 },
    { person_id: 8, person_name: 'Amigo QA', paid_cents: 3200, manual_paid_cents: 3200, total_cents: 2500 }
  ],
  people: [{ id: 7, name: 'Pessoa QA' }, { id: 8, name: 'Amigo QA' }],
  cards: [{ id: 5, name: 'Cartão local' }, { id: 6, name: 'Cartão integrado' }],
  rows: [{ person_id: 7, card_id: 5, total_cents: 3000 }, { person_id: 8, card_id: 6, total_cents: 2500 }]
};

test('8.0.3: consolidated summary keeps mobile structure and replaces redundant cash panel', () => {
  const html = render(model);
  assert.match(html, /ap-summary-overview-card ap-ui-card/);
  for (const label of ['Total nas faturas', 'Pago', 'Restante', 'Já reunido', 'Saldo em caixa']) {
    assert.ok(html.includes(label), `Missing consolidated label: ${label}`);
  }
  assert.match(html, /data-summary-cash-inflow>R\$ 43\.00/);
  assert.match(html, /data-summary-cash-balance-value class="op-summary-negative">R\$ -87\.00/);
  assert.doesNotMatch(html, /Caixa disponível para faturas/);
  assert.equal((html.match(/class="ap-summary-kpi(?: ap-summary-kpi--[^"]+)?"/g) || []).length, 6);
  assert.match(html, /data-summary-progress-bar/);
  assert.match(css, /body\.op-device-large \.op-summary-screen-v5 \.op-mobile-pro-summary \{ display: block;/);
});

test('8.0.3: person paid fields remain single-sourced and edit in place', () => {
  const html = render(model);
  const head = html.match(/<table class="[^"]+op-summary-people-table">[\s\S]*?<\/thead>/);
  assert.ok(head);
  assert.equal((head[0].match(/<th /g) || []).length, 4);
  for (const label of ['Total devido', 'Valor recebido', 'Falta receber']) assert.ok(head[0].includes(label));
  assert.doesNotMatch(head[0], />Pagamento</);
  assert.equal((html.match(/data-summary-person-combined/g) || []).length, 2);
  assert.equal((html.match(/data-summary-person-paid/g) || []).length, 2);
  assert.match(html, /data-summary-people-total-paid/);
  assert.doesNotMatch(html, /data-summary-people-total-manual/);
  assert.match(mobileCss, /grid-template-areas: "person person" "total received" "\. remaining" !important/);
  assert.match(app, /paidCents = centsFromValue\(paidInput \? paidInput\.value/);
  assert.match(app, /window\.OPMoneyMask = \{/);
  assert.match(app, /querySelectorAll\('\[data-money-mask\]'\)\.forEach\(bindMoneyMask\)/);
  assert.match(app, /isCard \? 'cards' : 'people'/);
  assert.match(app, /payment_action: action/);
});

test('8.0.3: invoices preserve mobile 4 fields and show financial values with pencil', () => {
  const html = render(model);
  const cards = html.match(/<table class="[^"]+op-summary-cards-table">[\s\S]*?<\/thead>/);
  assert.ok(cards);
  assert.equal((cards[0].match(/<th /g) || []).length, 5);
  assert.match(cards[0], /Valor pago/);
  assert.doesNotMatch(cards[0], /Já saiu daqui/);
  assert.match(mobileCss, /grid-template-areas: "card card" "bill remaining" "due paid" !important/);
  assert.match(html, /data-summary-card-due/);
  assert.match(html, /data-summary-card-paid/);
  assert.match(html, /data-summary-edit-reset>Usar vencimento automático/);
  assert.match(app, /override_due: editor.dataset.resetAutomatic === '1' \? '' : input.value/);
  assert.match(app, /await postForm\(submission\.url, submission\.payload\)/);
  assert.match(app, /finish\(editor\);\s*} catch/);
});

test('8.0.3: closed month never offers a pencil or writes through the UI', () => {
  const html = render({ ...model, isClosed: true });
  assert.doesNotMatch(html, /data-summary-edit-trigger/);
  assert.match(html, /data-summary-card-due[\s\S]*?disabled|disabled[\s\S]*?data-summary-card-due/);
  assert.match(html, /data-summary-card-paid/);
  assert.match(html, /data-summary-person-paid/);
  assert.match(html, /Mês fechado/);
});

test('8.0.3: bank logo sources have per-user scope and local fallback', () => {
  const html = render(model);
  assert.match(html, /src="\/brand-mark.svg" data-summary-card-logo/);
  assert.match(html, /src="\/pluggy\/items\/test-id\/logo" data-summary-card-logo/);
  assert.match(backend, /FROM pluggy_account_links l\s+JOIN pluggy_items i ON i\.user_id = l\.user_id AND i\.item_id = l\.item_id\s+WHERE l\.user_id = \?/);
  assert.match(backend, /logo_path: !card\.is_synthetic && logoItemByCard\.has/);
  assert.match(app, /image\.addEventListener\('error'/);
});

test('8.0.3: negative and outstanding are visible in light/dark, including recalculation', () => {
  const html = render(model);
  assert.match(html, /op-summary-negative/);
  assert.match(css, /--ap-summary-red: #b91c1c;/);
  assert.match(css, /html\.dark \.op-summary-screen-v5 \{ --ap-summary-red: #fda4af; \}/);
  assert.match(app, /node\.classList\.toggle\('op-summary-negative', cents < 0\)/);
  assert.match(app, /setFinancialTone\(balanceCell, balance\)/);
  assert.match(app, /syncConsolidatedSummary\(root, cardsState, peopleState\)/);
});
