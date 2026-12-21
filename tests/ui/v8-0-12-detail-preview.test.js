'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { selectDashboardCardPreview } = require('../../src/services/dashboardPreview.service');

const root = path.resolve(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const card = (id, due, remaining = 0, name = `Card ${id}`) => ({
  card_id: id, card_name: name, due_date: due,
  total_cents: 10000, paid_cents: 10000 - remaining, remaining_cents: remaining
});

test('8.0.12: open statements take precedence; each group is ordered by effective due date', () => {
  const original = [
    card(1, '2026-12-01', 0),
    card(2, '2026-12-22', 2500),
    card(3, '2026-12-11', 9000),
    card(4, '2026-12-05', 0),
    card(5, '2026-12-18', 300),
    card(6, '2026-12-28', 0)
  ];
  const before = original.map((item) => item.card_id);
  assert.deepEqual(selectDashboardCardPreview(original).map((item) => item.card_id), [3, 5, 2, 1, 4]);
  assert.deepEqual(original.map((item) => item.card_id), before, 'must not mutate card-health or statement ordering');
});

test('8.0.12: when all cards are paid, show the earliest five by due date', () => {
  const rows = Array.from({ length: 7 }, (_, index) => card(index + 1, `2026-12-${String(28 - index * 3).padStart(2, '0')}`));
  assert.deepEqual(selectDashboardCardPreview(rows).map((r) => r.card_id), [7, 6, 5, 4, 3]);
});

test('8.0.12: five open cards exclude paid ones; no fake rows or duplicates', () => {
  const rows = Array.from({length: 9}, (_, index) => card(index + 1, `2026-12-${String(index + 1).padStart(2, '0')}`, index % 2 === 0 ? 1500 : 0));
  assert.deepEqual(selectDashboardCardPreview(rows).map((r) => r.card_id), [1, 3, 5, 7, 9]);
});

test('8.0.12: empty lists, short lists, missing due dates and deterministic ties are safe', () => {
  assert.deepEqual(selectDashboardCardPreview(null), []);
  assert.deepEqual(selectDashboardCardPreview([]), []);
  assert.deepEqual(selectDashboardCardPreview([card(1, '2026-12-10')]).map((r) => r.card_id), [1]);
  assert.deepEqual(selectDashboardCardPreview([
    card(3, null, 100, 'Beta'), card(2, '2026-12-06', 100, 'Alpha'),
    card(5, '2026-12-06', 100, 'Alpha'), card(4, '2026-12-06', 100, 'Zeta')
  ]).map((r) => r.card_id), [2, 5, 4, 3]);
  assert.deepEqual(selectDashboardCardPreview([card(1, '2026-12-12')], 0), []);
});

test('8.0.12: dashboard route uses preview only, preserving complete health summary and institution logos', () => {
  const runtime = read('server.runtime.js');
  const view = read('views/detalhamento.ejs');
  assert.match(runtime, /const \{ selectDashboardCardPreview \} = require\('\.\/src\/services\/dashboardPreview\.service'\)/);
  assert.match(runtime, /cardHealthDetailModuleSummary\.current\.cards\.forEach\(\(card\) => \{ card\.logo_path = logoForDashboardCard\(card\.card_id\); \}\);\s+cardHealthDetailModuleSummary\.current\.previewCards = selectDashboardCardPreview\(cardHealthDetailModuleSummary\.current\.cards\);/);
  assert.match(view, /const mobileCardRows = Array\.isArray\(cardHealthDetailModuleSummary\?\.current\?\.previewCards\)/);
  assert.match(view, /mobileCardRows\.forEach\(\(card\) =>/);
  assert.doesNotMatch(view, /mobileCardRows\.slice\(0,\s*3\)/);
  assert.match(view, /card\.logo_path \|\| '\/brand-mark\.svg'/);
  assert.match(view, /href="\/cards-overview\//);
});

test('8.0.12: recent purchases query returns five ordered by date and retains owner/competence filters', () => {
  const runtime = read('server.runtime.js');
  const fragment = runtime.slice(runtime.indexOf('const dashboardRecentPurchases = db.prepare(`'), runtime.indexOf('applyCardDisplayNames(userId, dashboardRecentPurchases)'));
  assert.ok(fragment.startsWith('const dashboardRecentPurchases = db.prepare(`'));
  assert.match(fragment, /a\.person_id = \? AND a\.share_cents > 0/);
  assert.match(fragment, /WHERE t\.user_id = \?/);
  assert.match(fragment, /EFFECTIVE_DUE_MONTH_SQL/);
  assert.match(fragment, /ORDER BY t\.txn_date IS NULL ASC, t\.txn_date DESC, t\.id DESC\s+LIMIT 5/);
  assert.match(read('views/detalhamento.ejs'), /mobileRecentRows\.forEach\(\(row\) =>/);
  assert.match(read('views/detalhamento.ejs'), /href="\/month\/<%= year %>\/<%= month %>\?focus_txn=<%= row\.id %>"/);
});

test('8.0.12: the real mobile EJS renders five cards and five purchases with existing links', () => {
  const vm = require('node:vm');
  const template = read('views/detalhamento.ejs');
  const setupStart = template.indexOf('    <% \n        let incCents');
  const setupEnd = template.indexOf('    %>', setupStart) + '    %>'.length;
  const mobileStart = template.indexOf('<header class="dv80-intro"');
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
  const render = vm.runInNewContext(source, {}, { timeout: 2500 });
  const cards = Array.from({ length: 7 }, (_, i) => card(i + 1, `2026-12-${String(i + 5).padStart(2, '0')}`, (i % 3 === 0) ? 2000 : 0));
  const previews = selectDashboardCardPreview(cards);
  const purchases = Array.from({ length: 5 }, (_, i) => ({
    id: i + 501, card_id: i + 1, description: `Purchase ${i + 1}`,
    category_name: 'Home', txn_date: '2026-12-19', amount_cents: 15000,
    logo_path: '/brand-mark.svg'
  }));
  const brl = (cents) => (Number(cents || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const html = render({
    year: 2026, month: 12,
    owner: { name: 'Example' }, finances: [],
    cardTotalCents: 15000, cardPaymentProgress: { totalCents: 15000, paidCents: 0, remainingCents: 15000, progressPct: 0 },
    expensePaymentProgress: {}, alerts: [], categories: [], cards: [{ id: 1 }], isClosed: false,
    cardHealthDetailModuleSummary: { current: { cards, previewCards: previews } },
    dashboardRecentPurchases: purchases, formatBRLFromCents: brl,
    visibleCards: [], getCardBrandMeta: () => null
  });
  const cardsHtml = html.split('id="dv80-cards"')[1].split('id="dv80-purchases"')[0];
  const purchasesHtml = html.split('id="dv80-purchases"')[1];
  assert.equal((cardsHtml.match(/class="dv80-list-row"/g) || []).length, 5);
  assert.equal((purchasesHtml.match(/class="dv80-list-row"/g) || []).length, 5);
  assert.match(html, /href="\/month\/2026\/12\?focus_txn=505"/);
  assert.match(html, /href="\/cards-overview\/2026\/12"/);
});
