'use strict';

// Isolated regression test for the summary view model. It does not open a database,
// start the server, modify records, or require third-party packages.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { resolveAnalyticsSelection } = require('../src/services/analyticsSelection.service');

const source = fs.readFileSync(path.join(__dirname, '..', 'server.runtime.js'), 'utf8');
const first = source.indexOf('function buildMonthlyReviewViewModel(userId, month, year, options = {}) {');
const last = source.indexOf('\nregisterSummaryRoutes(app, {', first);
assert.ok(first >= 0 && last > first, 'Summary view model was not found');

const people = [
  { id: 1, name: 'Titular', active: 1 },
  { id: 2, name: 'Pessoa 2', active: 1 }
];
const cards = [{ id: 10, name: 'Cartao Teste', due_day: 15, holiday_scope: 'BR' }];
const db = {
  prepare(sql) {
    let rows;
    if (sql.includes('SELECT a.person_id, t.card_id')) {
      rows = [
        { person_id: 1, card_id: 10, total_cents: 6000 },
        { person_id: 2, card_id: 10, total_cents: 4000 }
      ];
    } else if (sql.includes('SELECT c.id AS card_id') && sql.includes('c.name AS card_name')) {
      rows = [];
    } else if (sql.includes('SELECT t.card_id, SUM(t.amount_cents)')) {
      rows = [{ card_id: 10, total_cents: 10000 }];
    } else if (sql.includes('SELECT card_id, computed_due_date, override_due_date, paid_cents')) {
      rows = [{ card_id: 10, computed_due_date: '2026-12-15', override_due_date: null, paid_cents: 2500 }];
    } else if (sql.includes('FROM pluggy_account_links l') && sql.includes('JOIN pluggy_items i')) {
      rows = [{ card_id: 10, item_id: 'qa-test-item' }];
    } else {
      throw new Error(`Unrecognized database query in summary smoke test: ${sql.slice(0, 100)}`);
    }
    return { all: () => rows };
  }
};

const sandbox = {
  db,
  EFFECTIVE_DUE_MONTH_SQL: 't.due_month',
  EFFECTIVE_DUE_YEAR_SQL: 't.due_year',
  isMonthClosed: () => false,
  getVisiblePeopleForMonth: () => people,
  getVisibleCardsForMonth: () => cards,
  getLocalPersonPaymentMap: () => new Map([[1,1500],[2,2400]]),
  computeDueDate: () => '2026-12-15',
  dayjs: (value) => ({ valueOf: () => Date.parse(value) }),
  buildAnalyticsBreakdown: (rows) => ({ count: rows.length }),
  isSelfPersonRow: (person) => person.id === 1,
  getSelfPerson: () => people[0],
  getPeopleAll: () => people,
  resolveAnalyticsSelection,
  getSelectedAnalyticsCategories: (_userId, selection) => {
    assert.deepEqual(selection.ids, [1], 'Analytics deve iniciar no titular');
    return [{ id: 1, label: 'Mercado', total_cents: 4000, is_uncategorized: false }];
  },
  getSelectedAnalyticsTrend: (_userId, selection) => {
    assert.deepEqual(selection.ids, [1], 'Analytics deve usar o mesmo filtro nas séries');
    return [
      { key: '2026-11', year: 2026, month: 11, label: 'Nov', total_cents: 5000, own_card_cents: 5000 },
      { key: '2026-12', year: 2026, month: 12, label: 'Dez', total_cents: 6000, own_card_cents: 6000 }
    ];
  },
  getPersonShareCategoryDistribution: () => [
    { label: 'Mercado', total_cents: 4000, is_uncategorized: false }
  ],
  getPersonShareMonthlyTrend: () => [
    { key: '2026-11', year: 2026, month: 11, label: 'Nov', total_cents: 5000, own_card_cents: 5000 },
    { key: '2026-12', year: 2026, month: 12, label: 'Dez', total_cents: 6000, own_card_cents: 6000 }
  ],
  getCardMonthlyTrend: () => ({ cards: [] }),
  applyCardDisplayNames: (_userId, rows) => rows,
  shiftMonth: (year, month, delta) => {
    const date = new Date(Date.UTC(year, month - 1 + delta, 1));
    return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
  }
};

const isolatedSource = source.slice(first, last) + '\nbuildMonthlyReviewViewModel;';
const buildModel = vm.runInNewContext(isolatedSource, sandbox, { timeout: 1000 });
const model = buildModel(1, 12, 2026);
assert.equal(model.month, 12);
assert.equal(model.year, 2026);
assert.equal(model.cardsPanel.length, 1);
assert.equal(model.cardsPanel[0].total_cents, 10000);
assert.equal(model.cardsPanel[0].logo_path, '/pluggy/items/qa-test-item/logo');
assert.equal(model.personPanel.length, 2);
assert.equal(model.personPanel[0].total_cents, 6000);
assert.equal(model.personPanel[0].manual_paid_cents, 1500);
assert.equal(model.personPanel[0].paid_cents, 1500);
assert.equal(model.personPanel[0].auto_paid_cents, 0);
assert.equal(model.personPanel[1].manual_paid_cents, 2400);
assert.equal(model.analyticsCharts.kpis.totalSpentCents, 6000);
assert.equal(model.analyticsScope.label, 'Você');
assert.deepEqual(Array.from(model.analyticsScope.ids), [1]);
assert.equal(model.analyticsCharts.kpis.totalPaidCardsCents, 2500);
assert.equal(model.analyticsCharts.kpis.totalRemainingCardsCents, 7500);
assert.equal(model.personalFinancialSnapshot.totalCents, 6000);
assert.equal(Object.hasOwn(model.analyticsCharts, 'flowTrend'), false);
assert.equal(model.isClosed, false);
assert.equal(model.previousSummaryRef.month, 11);
assert.equal(model.nextSummaryRef.month, 1);
assert.equal(model.nextSummaryRef.year, 2027);
assert.equal(Object.hasOwn(model.analyticsCharts, 'analyticsCharts'), false);
assert.equal(Object.hasOwn(model.analyticsCharts, 'month'), false);
const leanModel = buildModel(1, 12, 2026, { includeAnalytics: false });
assert.equal(leanModel.cardsPanel.length, 1);
assert.equal(leanModel.personPanel.length, 2);
assert.equal(Object.hasOwn(leanModel, 'analyticsCharts'), false);
assert.equal(Object.hasOwn(leanModel, 'financeAnalytics'), false);
console.log('OK: summary view model returns lean Summary data and full Analytics data without merchant legacy.');
