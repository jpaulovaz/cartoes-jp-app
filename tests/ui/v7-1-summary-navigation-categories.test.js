'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('7.1 summary gives more desktop space to cards and keeps compact one-line labels', () => {
  const css = read('public/app.css');
  const summary = read('views/summary.ejs');
  assert.match(css, /AcerttaPay 7\.1\.0 - Summary desktop:[\s\S]*grid-template-columns:\s*minmax\(0, 1\.16fr\)\s+minmax\(0, \.84fr\)/);
  assert.match(css, /\.op-summary-card-name[\s\S]*white-space:\s*nowrap/);
  assert.match(css, /\.op-summary-cards-col-card[^\n]*width:\s*34%/);
  assert.match(summary, /summaryPersonDisplayName[\s\S]*slice\(0, 2\)\.join\(' '\)/);
  assert.match(summary, /op-summary-person-name" title="<%= pp\.person_name %>">[\s\S]*summaryPersonDisplayName\(pp\.person_name\)/);
  assert.match(summary, /op-summary-card-name" title="<%= cp\.card_name %>"/);
});

test('7.1 user-facing /geral naming is Visão Mensal and desktop primary order is stable', () => {
  const header = read('views/partials/header.ejs');
  const footer = read('views/partials/footer.ejs');
  const home = read('views/home.ejs');
  const app = read('public/app.js');
  const offline = read('public/offline.html');
  const server = read('server.runtime.js');

  for (const source of [header, footer, home, app, offline, server]) {
    assert.match(source, /Visão Mensal/);
  }
  assert.doesNotMatch(home, />Meses<\/h1>/);
  assert.doesNotMatch(footer, />Meses<\/span>/);

  const order = ['<span>Painel</span>', '<span>Visão Mensal</span>', '<span>Resumo</span>', '<span>Compras</span>']
    .map((label) => header.indexOf(label));
  assert.ok(order.every((value) => value >= 0));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
});

test('7.1 category remains editable for Pluggy while full purchase edit stays protected', () => {
  const month = read('views/month.ejs');
  const txn = read('views/txn.ejs');
  const server = read('server.runtime.js');
  const migration = read('src/pluggy/schema-v71.js');

  assert.match(month, /const allAllowCategory = selectedCount > 0;/);
  assert.match(month, /\{ label: 'Trocar categoria', value: 'category', tone: 'secondary' \}/);
  assert.match(txn, /<% if \(!isClosed\) \{ %>[\s\S]*action="\/txn\/<%= txn\.id %>\/category"/);
  assert.doesNotMatch(server, /Categoria bancária bloqueada/);
  assert.match(server, /app\.post\("\/txn\/:id\/edit"[\s\S]*isPluggyFinancialTxn/);
  const triggerBlock = migration.match(/CREATE TRIGGER trg_pluggy_l4_no_finance_edit[\s\S]*?BEGIN SELECT RAISE\(ABORT,'PLUGGY_FINANCIAL_IMMUTABLE'\); END;/)?.[0] || '';
  assert.ok(triggerBlock);
  assert.doesNotMatch(triggerBlock, /purchase_category_id/);
  assert.match(triggerBlock, /NEW\.amount_cents IS NOT OLD\.amount_cents/);
});
