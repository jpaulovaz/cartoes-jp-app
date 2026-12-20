'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const root = path.resolve(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const server = read('server.runtime.js');
const detail = read('views/detalhamento.ejs');
const summary = read('views/summary.ejs');
const css = read('public/rebrand.css');
const analytics = read('views/analytics.ejs');
const app = read('public/app.js');

test('7.3.1 Home recent purchases show only the signed-in owner allocation and its share', () => {
  const marker = 'const dashboardRecentPurchases = db.prepare(`';
  const start = server.indexOf(marker);
  const end = server.indexOf('`).all(owner.id, userId, currentMonth, currentYear, currentMonth, currentYear)', start);
  assert.ok(start > 0 && end > start, 'owner-scoped purchase query not found');
  const sql = server.slice(start + marker.length, end)
    .replaceAll('${EFFECTIVE_DUE_MONTH_SQL}', 't.due_month')
    .replaceAll('${EFFECTIVE_DUE_YEAR_SQL}', 't.due_year');
  assert.match(sql, /JOIN allocations a ON a\.transaction_id = t\.id/);
  assert.match(sql, /a\.person_id = \? AND a\.share_cents > 0/);
  assert.match(sql, /a\.share_cents AS amount_cents/);

  const db = new DatabaseSync(':memory:');
  try {
    db.exec(`
      CREATE TABLE transactions (id INTEGER PRIMARY KEY, user_id INTEGER, txn_date TEXT,
        description TEXT, amount_cents INTEGER, card_id INTEGER, import_id INTEGER,
        purchase_category_id INTEGER, due_month INTEGER, due_year INTEGER);
      CREATE TABLE allocations (id INTEGER PRIMARY KEY, transaction_id INTEGER,
        user_id INTEGER, person_id INTEGER, share_cents INTEGER);
      CREATE TABLE cards (id INTEGER PRIMARY KEY, user_id INTEGER, name TEXT);
      CREATE TABLE imports (id INTEGER PRIMARY KEY, user_id INTEGER);
      CREATE TABLE purchase_categories (id INTEGER PRIMARY KEY, user_id INTEGER, name TEXT);
      INSERT INTO cards VALUES (5, 1, 'Cartão teste');
      INSERT INTO transactions VALUES
        (10,1,'2026-12-11','Compartilhada',10000,5,NULL,NULL,12,2026),
        (11,1,'2026-12-12','Só de outra pessoa',9000,5,NULL,NULL,12,2026),
        (12,1,'2026-12-13','Integralmente minha',4500,5,NULL,NULL,12,2026),
        (13,1,'2026-11-13','Mês anterior',8000,5,NULL,NULL,11,2026),
        (14,2,'2026-12-14','Outro usuário',12000,5,NULL,NULL,12,2026);
      INSERT INTO allocations VALUES
        (1,10,1,100,3000), (2,10,1,200,7000),
        (3,11,1,200,9000), (4,12,1,100,4500),
        (5,13,1,100,8000), (6,14,2,100,12000);
    `);
    const rows = db.prepare(sql).all(100, 1, 12, 2026, 12, 2026);
    assert.deepEqual(rows.map(r => [r.description, r.amount_cents]), [
      ['Integralmente minha', 4500], ['Compartilhada', 3000]
    ]);
  } finally { db.close(); }
  assert.match(detail, /Compras recentes/);
  assert.match(detail, /Sua parte/);
  assert.doesNotMatch(detail, /row\.participant_name/);
});

test('7.3.1 desktop controls are inside the finance overview, without a second hero', () => {
  const balanceStart = detail.indexOf('class="op-mobile-pro-home__balance"');
  const actionsStart = detail.indexOf('class="ap-dashboard-finance-actions"');
  const balanceEnd = detail.indexOf('<% if (detailAlertCount > 0)', balanceStart);
  assert.ok(balanceStart > 0 && actionsStart > balanceStart && actionsStart < balanceEnd);
  for (const label of ['Fechar mês','Abrir mês','Nova compra']) {
    assert.ok(detail.slice(actionsStart,balanceEnd).includes(label), label);
  }
  assert.doesNotMatch(detail.slice(actionsStart,balanceEnd), /Anterior|Próximo/);
  assert.match(read('views/partials/header.ejs'), /ap-desktop-month-nav[\s\S]*?Anterior[\s\S]*?Pr&oacute;ximo/);
  assert.doesNotMatch(detail, /op-dashboard-hero-v4/);
  assert.match(css, /\.ap-dashboard-finance-actions\s*\{\s*display: flex;/);
});

test('7.4 share uses distribution links on both desktop and mobile', () => {
  const header = read('views/partials/header.ejs');
  assert.match(header, /#summary-distribution/);
  assert.doesNotMatch(summary, /id="summary-share-actions"/);
  assert.match(summary, /id="summary-distribution"/);
  assert.doesNotMatch(css, /\.ap-share-hub--has-distribution/);
  assert.match(summary, /href="\/whatsapp\//);
  assert.match(summary, /href="\/share\//);
});

test('7.3.1 analytics opens 12-month evolution but keeps all range controls', () => {
  assert.match(analytics, /data-analytics-range="3"/);
  assert.match(analytics, /data-analytics-range="6">6m/);
  assert.match(analytics, /data-analytics-range="12" class="is-active" aria-pressed="true">12m/);
  assert.match(app, /let range = 12;\s*const drawSpend/);
  assert.match(analytics, /Média dos últimos 6 meses/);
});

test('7.3.1 mobile tables do not leak intrinsic widths and distribution can scroll', () => {
  assert.match(css, /\.op-summary-cards-table,\.op-summary-people-table\) \{\s*width: 100% !important;\s*max-width: 100% !important;\s*min-width: 0 !important/);
  assert.match(css, /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\) !important/);
  assert.match(css, /\.op-summary-cards-table tbody td:nth-child\(2\) \{ grid-area: due; \}/);
  assert.match(css, /\.ap-summary-distribution-scroll\s*\{[\s\S]*?overflow-x: auto !important/);
  assert.match(css, /\.ap-summary-distribution-table\s*\{[\s\S]*?min-width: 760px !important/);
  assert.match(summary, /tabindex="0" role="region" aria-label="Distribuição por pessoa e cartão: tabela com rolagem horizontal"/);
  assert.match(summary, /Deslize para os lados/);
  assert.match(summary, /data-summary-card-due/);
  assert.match(summary, /data-summary-person-paid/);
});

test('7.3.1 restores wallet identity in all icons and unifies action colors', () => {
  const pkg = JSON.parse(read('package.json'));
  const sw = read('public/sw.js');
  const header = read('views/partials/header.ejs');
  assert.equal(pkg.version,'8.0.35');
  assert.match(sw,/acerttapay-static-v8\.0\.35-global-rich-select1/);
  assert.match(sw,/brand-wallet\.png/);
  assert.match(header,/data-op-rebrand="v7\.14\.6"/);
  const svg = read('public/brand-mark.svg');
  assert.match(svg,/Carteira AcerttaPay/);
  assert.match(svg,/data:image\/png;base64,/);
  for (const asset of ['logo.png','brand-wallet.png','icon-192.png','icon-512.png','apple-touch-icon.png','favicon-16x16.png','favicon-32x32.png','favicon.ico']) {
    assert.ok(fs.statSync(path.join(root,'public',asset)).size>500,asset);
  }
  assert.match(css,/--ap-action-bg: #078c78/);
  assert.match(css,/\[class~="bg-ap-accent-600"\]/);
  assert.match(css,/\[class~="bg-ap-positive-600"\]/);
  assert.match(css,/\[class~="bg-ap-neutral-900"\]/);
  assert.match(css,/\.op-btn-danger/);
});
