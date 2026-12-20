'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('7.2.0 establishes the professional five-destination Mobile/PWA shell', () => {
  const pkg = JSON.parse(read('package.json'));
  const sw = read('public/sw.js');
  const header = read('views/partials/header.ejs');
  const footer = read('views/partials/footer.ejs');
  const css = read('public/app.css');
  const app = read('public/app.js');

  assert.equal(pkg.version, '8.0.35');
  assert.match(sw, /acerttapay-static-v8\.0\.35-global-rich-select1/);
  assert.match(sw, /acerttapay-runtime-v8\.0\.35-global-rich-select1/);
  assert.match(header, /op-mobile-pro-v72/);
  assert.match(header, /op-mobile-pro-wordmark/);
  assert.match(header, /op-mobile-pro-avatar/);

  // The approved 8.0.30 shell retains four destinations around the central action.
  const nav = footer.slice(footer.indexOf('<nav class="op-bottom-nav'), footer.indexOf('</nav>'));
  const positions = ['>Painel</span>', '>Compras</span>', 'data-global-purchase-open', '>Cartões</span>', '>Mais</span>']
    .map(label => nav.indexOf(label));
  assert.ok(positions.every(value => value >= 0));
  assert.deepEqual([...positions].sort((a,b)=>a-b), positions);
  assert.match(footer, /<strong>Resumo<\/strong>/);
  assert.match(footer, /<strong>Conta Bancária<\/strong>/);
  assert.match(footer, /data-mobile-more-open/);
  for (const label of ['Visão Mensal', 'Minha Rede', 'Análises', 'Gerenciar cartões', 'Pluggy', 'Configurações']) {
    assert.match(footer, new RegExp(label));
  }
  assert.match(css, /AcerttaPay 7\.2\.0 — Mobile\/PWA Professional/);
  assert.match(css, /grid-template-columns:\s*repeat\(5, minmax\(0, 1fr\)\)/);
  assert.match(app, /cards-overview/);
  assert.match(app, /op-mobile-pro-v72/);
});

test('7.2.0 provides purpose-built mobile Home, Purchases, Cards and Summary surfaces', () => {
  const detail = read('views/detalhamento.ejs');
  const month = read('views/month.ejs');
  const summary = read('views/summary.ejs');
  const cards = read('views/cards-overview.ejs');
  const routes = read('src/routes/summary.routes.js');
  const service = read('src/services/summary.service.js');
  const controller = read('src/controllers/summary.controller.js');
  const server = read('server.runtime.js');

  assert.match(detail, /data-mobile-pro-home/);
  assert.match(detail, /Visão financeira do mês/);
  assert.match(detail, /Compras recentes/);
  assert.match(server, /dashboardRecentPurchases/);
  assert.match(server, /cards:\s*currentCards/);

  assert.match(month, /data-mobile-pro-purchases/);
  assert.match(month, /data-mobile-month-filter-toggle/);
  assert.match(month, /op-month-cell-description/);

  assert.match(summary, /data-mobile-pro-summary/);
  assert.match(summary, /id="summary-cards"/);
  assert.match(summary, /id="summary-people"/);

  assert.match(routes, /\/cards-overview\/:year\/:month/);
  assert.match(service, /getCardsOverviewPage/);
  assert.match(controller, /renderCardsOverviewPage/);
  assert.match(cards, /Total nas faturas/);
  assert.match(cards, /Faturas do período/);
  assert.doesNotMatch(cards, /Resumo do período/);
  assert.match(cards, /Gerenciar Cartões/);
});
