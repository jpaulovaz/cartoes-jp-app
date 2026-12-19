'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { createGeralRadarService } = require('../../src/services/geralRadar.service');

// All amounts are INTEGER cents. No access to a real user database.
function fixture({ closedMonths = [] } = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE cards(id INTEGER PRIMARY KEY, user_id INTEGER, name TEXT, brand TEXT);
    CREATE TABLE imports(id INTEGER PRIMARY KEY, user_id INTEGER, year INTEGER, month INTEGER);
    CREATE TABLE transactions(id INTEGER PRIMARY KEY, user_id INTEGER, card_id INTEGER,
      due_year INTEGER, due_month INTEGER, import_id INTEGER, amount_cents INTEGER);
    CREATE TABLE card_statements(user_id INTEGER, card_id INTEGER, year INTEGER, month INTEGER, paid_cents INTEGER);
    CREATE TABLE people(id INTEGER PRIMARY KEY, user_id INTEGER, active INTEGER, status TEXT);
    CREATE TABLE allocations(user_id INTEGER, transaction_id INTEGER, person_id INTEGER, share_cents INTEGER);
    CREATE TABLE person_payments(user_id INTEGER, person_id INTEGER, year INTEGER, month INTEGER, paid_cents INTEGER);
    INSERT INTO cards VALUES (1, 1, 'Black', 'visa'), (2, 2, 'Privado', 'visa');
    INSERT INTO people VALUES
      (1,1,1,'active'), (2,1,1,'active'), (40,1,0,'deleted'),
      (55,1,0,'inactive'), (90,1,0,'deleted'), (201,2,1,'active');
    INSERT INTO transactions VALUES
      (10,1,1,2026,10,NULL,2553351), (11,1,1,2026,11,NULL,2000),
      (20,2,2,2026,10,NULL,999900);
    INSERT INTO card_statements VALUES
      (1,1,2026,10,2553351), (1,1,2026,11,0), (2,2,2026,10,999900);
    INSERT INTO allocations VALUES
      (1,10,1,2362935), (1,10,2,50000), (1,10,40,140616),
      (2,20,201,999900);
    INSERT INTO person_payments VALUES
      (1,1,2026,10,2198976), (1,2,2026,10,50104), (1,40,2026,10,141000),
      (1,55,2026,11,1000), (1,90,2026,11,250),
      (2,201,2026,10,999900);
  `);
  const closed = new Set(closedMonths);
  const service = createGeralRadarService({
    db,
    getClosedMonthsSet: () => closed,
    getPreferredDashboardMonth: () => ({ year: 2026, month: 10 }),
    monthKey: (month, year) => `${year}-${String(month).padStart(2, '0')}`,
    getCardsPage: userId => ({cards: userId === 1
      ? [{id: 1, name: 'Black', brand: 'visa'}]
      : [{id: 2, name: 'Privado', brand: 'visa'}]}),
    applyCardDisplayNames: () => {}
  });
  return { db, service, close: () => db.close() };
}

test('8.0.19: /geral reproduces /summary for 10/2026 with contact 40 deleted and R$ 1,410 received', () => {
  const f = fixture();
  try {
    // Read-only is deliberate: the hotfix must not repair or write financial records.
    f.db.exec('PRAGMA query_only=ON');
    const p = f.service.getPage(1,2026,10).featured;
    assert.equal(p.label, '10/2026');
    assert.deepEqual(Object.assign({}, p.summaryMetrics), {
      total_cents: 2553351,
      paid_cents: 2553351,
      remaining_cents: 0,
      gathered_cents: 2390080,
      receivable_cents: 163959,
      cash_cents: -163271,
      percent_paid: 100,
      participant_count: 3,
      card_count: 1
    });
    assert.equal(p.isClosed, false);
  } finally { f.close(); }
});

test('8.0.19: historical deleted contact remains included for a closed period', () => {
  const f = fixture({closedMonths:['2026-10']});
  try {
    const page = f.service.getPage(1,2026,11);
    const closed = page.sections.find(section => section.kind === 'closed');
    const period = closed.groups.find(p => p.label === '10/2026');
    assert.equal(period.isClosed, true);
    assert.equal(period.summaryMetrics.gathered_cents, 2390080);
    assert.equal(period.summaryMetrics.cash_cents, -163271);
  } finally { f.close(); }
});

test('8.0.19: payment-only deleted and inactive contacts are counted in the same period', () => {
  const f = fixture();
  try {
    const period = f.service.getPage(1,2026,10).sections
      .find(section => section.kind === 'future').groups[0];
    assert.equal(period.label, '11/2026');
    assert.equal(period.summaryMetrics.total_cents, 2000);
    assert.equal(period.summaryMetrics.gathered_cents, 1250);
    assert.equal(period.summaryMetrics.receivable_cents, 0);
    assert.equal(period.summaryMetrics.cash_cents, 1250);
    assert.equal(period.summaryMetrics.participant_count, 2);
    // A payment belonging to another user must never leak into this user.
    assert.equal(period.summaryMetrics.gathered_cents < 999900, true);
  } finally { f.close(); }
});

test('8.0.19: no orphaned or cross-user payments or allocations are counted', () => {
  const f = fixture();
  try {
    f.db.exec(`
      INSERT INTO person_payments VALUES (1,201,2026,10,40000);
      INSERT INTO allocations VALUES (1,20,201,60000);
      INSERT INTO allocations VALUES (1,10,201,70000);
      INSERT INTO person_payments VALUES (1,999,2026,10,80000);
    `);
    const summary = f.service.getPage(1,2026,10).featured.summaryMetrics;
    assert.equal(summary.gathered_cents, 2390080);
    assert.equal(summary.receivable_cents, 163959);
    assert.equal(summary.participant_count, 3);
    const foreign = f.service.getPage(2,2026,10).featured.summaryMetrics;
    assert.equal(foreign.gathered_cents, 999900);
    assert.equal(foreign.cash_cents, 0);
  } finally { f.close(); }
});

test('8.0.19: progressive batches only compute the requested months, including payment-only history', () => {
  const f = fixture();
  try {
    const addTxn = f.db.prepare('INSERT INTO transactions VALUES (?,1,1,?,?,NULL,1000)');
    for (const [id, year, month] of [[12,2026,12],[13,2027,1],[14,2027,2],
      [15,2027,3],[16,2027,4]]) addTxn.run(id,year,month);
    f.db.prepare('INSERT INTO person_payments VALUES (1,90,2027,4,777)').run();
    const first = f.service.getPage(1,2026,10);
    const future = first.sections.find(section => section.kind === 'future');
    assert.equal(future.groups.length, 5);
    assert.equal(future.hasMore, true);
    assert.equal(future.groups.some(p => p.label === '04/2027'), false);
    const batch = f.service.getBatch(1,2026,10,'future',5);
    assert.equal(batch.groups.length, 1);
    assert.equal(batch.groups[0].label, '04/2027');
    assert.equal(batch.groups[0].summaryMetrics.gathered_cents, 777);
    assert.equal(batch.groups[0].summaryMetrics.cash_cents, 777);
    assert.equal(batch.hasMore, false);
  } finally { f.close(); }
});
