'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const template = fs.readFileSync(path.join(root, 'views/detalhamento.ejs'), 'utf8');
const css = fs.readFileSync(path.join(root, 'public/app.css'), 'utf8');

// Render the real EJS setup and mobile Home without requiring a server, DB or
// third-party packages. The financial values are the same inputs as desktop.
const setupStart = template.indexOf('    <% \n        let incCents');
const setupEnd = template.indexOf('    %>', setupStart) + '    %>'.length;
const mobileStart = template.indexOf('<section class="op-mobile-pro-home"');
const mobileEnd = template.indexOf('<div id="modalManualDetalhamento"', mobileStart);
assert.ok(setupStart >= 0 && setupEnd > setupStart && mobileStart > setupEnd && mobileEnd > mobileStart);
const fragment = template.slice(setupStart, setupEnd) + '\n' + template.slice(mobileStart, mobileEnd);
const token = /<%([=#-]?)([\s\S]*?)%>/g;
let source = 'function render(locals) { with (locals) { let output = "";\n';
let cursor = 0;
let match;
while ((match = token.exec(fragment)) !== null) {
  source += `output += ${JSON.stringify(fragment.slice(cursor, match.index))};\n`;
  if (match[1] === '=' || match[1] === '-') source += `output += String(${match[2]});\n`;
  else if (match[1] !== '#') source += match[2] + '\n';
  cursor = match.index + match[0].length;
}
source += `output += ${JSON.stringify(fragment.slice(cursor))};\nreturn output; }}; render`;
const render = vm.runInNewContext(source, {}, { filename: 'mobile-home.ejs', timeout: 2500 });

const brl = (cents) => (Number(cents || 0) / 100).toLocaleString('pt-BR', {
  style: 'currency', currency: 'BRL'
});
function locals(overrides = {}) {
  return {
    year: 2026, month: 12,
    owner: { name: 'Pessoa Exemplo' },
    finances: [
      { type: 'income', amount_cents: 600000 },
      { type: 'expense', amount_cents: 120000 }
    ],
    cardTotalCents: 235000,
    cardPaymentProgress: {
      totalCents: 235000,
      paidCents: 159800,
      remainingCents: 75200,
      progressPct: 68
    },
    expensePaymentProgress: {},
    alerts: [],
    categories: [],
    cards: [{ id: 1, name: 'Cartão teste' }],
    isClosed: false,
    cardHealthDetailModuleSummary: {
      current: { cards: [
        { card_name: 'Nubank', total_cents: 235000, remaining_cents: 75200, due_date: '2026-12-18' }
      ] }
    },
    dashboardRecentPurchases: [
      { id: 3, description: 'Compra teste', amount_cents: 5000, txn_date: '2026-12-12', category_name: 'Mercado', participant_name: 'Pessoa Exemplo' }
    ],
    formatBRLFromCents: brl,
    ...overrides
  };
}

test('7.2.1 mobile Home uses the existing monthly financial equation and keeps card payment separate', () => {
  const html = render(locals());
  assert.match(html, /Visão financeira do mês/);
  assert.match(html, /Saldo previsto/);
  assert.match(html, /R\$\s*2\.450,00/); // 6000 - 1200 - 2350
  assert.match(html, /Entradas[\s\S]*?R\$\s*6\.000,00/);
  assert.match(html, /Despesas do mês[\s\S]*?R\$\s*1\.200,00/);
  assert.match(html, /Cartões · sua parte[\s\S]*?R\$\s*2\.350,00/);
  assert.match(html, /Total comprometido[\s\S]*?R\$\s*3\.550,00/);
  assert.match(html, /Cartões · acompanhamento[\s\S]*?68% pago/);
  assert.match(html, /Pago: [\s\S]*?R\$\s*1\.598,00/);
  assert.match(html, /Restante: [\s\S]*?R\$\s*752,00/);
  assert.match(html, /aria-valuenow="68"/);
  assert.ok(html.indexOf('Saldo previsto') < html.indexOf('Meus cartões'));
  assert.ok(html.indexOf('Meus cartões') < html.indexOf('Compras recentes'));
  assert.doesNotMatch(html, /Sua parte no período/);
  assert.doesNotMatch(template, /op-dashboard-hero-v4|op-dashboard-kpi-strip/);
  assert.match(template, /class="op-mobile-pro-home__balance"/);
  assert.match(template, /const saldoCents = incCents - expCents - cardTotalCents/);
});

test('7.2.1 mobile Home handles negative balances and empty months without changing rules', () => {
  const negative = render(locals({
    finances: [{ type: 'income', amount_cents: 10000 }, { type: 'expense', amount_cents: 20000 }],
    cardTotalCents: 15000,
    cardPaymentProgress: { totalCents: 15000, paidCents: 0, remainingCents: 15000, progressPct: 0 }
  }));
  assert.match(negative, /op-mobile-pro-home__total is-negative/);
  assert.match(negative, /-R\$\s*250,00/);
  assert.match(negative, /R\$\s*350,00/); // 200 expenses + 150 card
  const empty = render(locals({
    finances: [], cardTotalCents: 0, cardPaymentProgress: {},
    cardHealthDetailModuleSummary: { current: { cards: [] } },
    dashboardRecentPurchases: [], month: 1, year: 2027
  }));
  assert.match(empty, /R\$\s*0,00/);
  assert.match(empty, /Nenhuma fatura com valor neste período/);
  assert.match(empty, /Nenhuma compra encontrada neste período/);
  assert.doesNotMatch(empty, /NaN|undefined/);
});

test('7.2.1 mobile Home stays responsive and sensitive-value masking includes the new KPIs', () => {
  const html = render(locals());
  assert.match(html, /data-sensitive-toggle/);
  assert.ok((html.match(/data-sensitive-text/g) || []).length >= 10);
  assert.match(html, /data-sensitive-masked-value="R\$\s*•{4,}/);
  assert.match(css, /op-mobile-pro-home__finance-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2, minmax\(0,1fr\)\)/);
  assert.match(css, /op-mobile-pro-home__finance-grid strong[^}]*overflow-wrap:\s*anywhere/);
  assert.match(css, /op-mobile-pro-home__total\.is-negative/);
  assert.match(css, /op-mobile-pro-sensitive-toggle:focus-visible/);
  assert.match(fs.readFileSync(path.join(root, 'public/sw.js'), 'utf8'), /acerttapay-static-v8\.0\.35-global-rich-select1/);
});
