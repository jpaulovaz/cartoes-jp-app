'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createGeralRadarService } = require('../../src/services/geralRadar.service');
const root = path.resolve(__dirname, '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE cards(id INTEGER, user_id INTEGER, name TEXT, brand TEXT);
    CREATE TABLE imports(id INTEGER, user_id INTEGER, year INTEGER, month INTEGER);
    CREATE TABLE transactions(id INTEGER, user_id INTEGER, card_id INTEGER, due_year INTEGER,
      due_month INTEGER, import_id INTEGER, amount_cents INTEGER);
    CREATE TABLE card_statements(user_id INTEGER, card_id INTEGER, year INTEGER,
      month INTEGER, paid_cents INTEGER);
    CREATE TABLE people(id INTEGER, user_id INTEGER, active INTEGER, status TEXT);
    CREATE TABLE allocations(user_id INTEGER, transaction_id INTEGER, person_id INTEGER, share_cents INTEGER);
    CREATE TABLE person_payments(user_id INTEGER, person_id INTEGER, year INTEGER,
      month INTEGER, paid_cents INTEGER);
  `);
  const cards = db.prepare('INSERT INTO cards VALUES(?,?,?,?)');
  cards.run(1,1,'Black','visa'); cards.run(2,1,'Gold','mastercard'); cards.run(3,1,'Crédito','visa');
  cards.run(9,2,'Private','visa');
  const txns = db.prepare('INSERT INTO transactions VALUES(?,?,?,?,?,?,?)');
  txns.run(1,1,1,2026,12,null,10000);
  txns.run(2,1,2,2026,12,null,5000);
  txns.run(3,1,3,2026,12,null,-500); // refund-only card: not in /summary positive card totals.
  txns.run(4,1,1,2027,1,null,3000);
  txns.run(9,2,9,2026,12,null,999999);
  const stmts = db.prepare('INSERT INTO card_statements VALUES(?,?,?,?,?)');
  stmts.run(1,1,2026,12,4000);
  stmts.run(1,2,2026,12,5500); // overpaid second card.
  stmts.run(1,3,2026,12,200); // /summary omits this card because total <= 0.
  stmts.run(1,1,2027,1,0);
  stmts.run(2,9,2026,12,999999);
  const people=db.prepare('INSERT INTO people VALUES(?,?,?,?)');
  people.run(1,1,1,'active'); people.run(2,1,0,'inactive');
  people.run(3,1,0,'deleted'); people.run(4,1,1,'active');
  people.run(9,2,1,'active');
  const alloc=db.prepare('INSERT INTO allocations VALUES(?,?,?,?)');
  alloc.run(1,1,1,5000); alloc.run(1,2,2,6000);
  alloc.run(1,1,3,1000); // Deleted contact retains historical financial attribution.
  alloc.run(2,9,9,999999);
  const personPayments=db.prepare('INSERT INTO person_payments VALUES(?,?,?,?,?)');
  personPayments.run(1,1,2026,12,1000);
  personPayments.run(1,2,2026,12,7000); // person 2 overpaid by 1000.
  personPayments.run(1,3,2026,12,800);
  personPayments.run(1,4,2026,12,1200); // /summary includes payments even without shares.
  personPayments.run(2,9,2026,12,999999);
  let heavyMonths=[];
  const tracking = { prepare(sql) {
    if (sql.includes('FROM allocations a')) heavyMonths.push('shares');
    return db.prepare(sql);
  }};
  const service = createGeralRadarService({
    db:tracking, getClosedMonthsSet:()=>new Set(),
    getPreferredDashboardMonth:()=>({year:2026,month:12}),
    monthKey:(month,year)=>`${year}-${String(month).padStart(2,'0')}`,
    getCardsPage:user=>({cards:user===1
      ? [{id:1,name:'Black'}, {id:2,name:'Gold'}, {id:3,name:'Crédito'}]
      : [{id:9,name:'Private'}]}),
    applyCardDisplayNames:()=>{}
  });
  return { db,service,heavyMonths,close:()=>db.close() };
}

test('8.0.16: cinco indicadores e progresso reproduzem as regras consolidadas de /summary',()=>{
  const f=fixture();
  try {
    const current=f.service.getPage(1,2026,12).featured;
    const s=current.summaryMetrics;
    assert.equal(s.total_cents,15000);
    assert.equal(s.paid_cents,9500);
    assert.equal(s.remaining_cents,5500);
    assert.equal(s.gathered_cents,10000);
    assert.equal(s.receivable_cents,4200);
    assert.equal(s.cash_cents,500);
    assert.equal(s.percent_paid,63);
    assert.equal(s.participant_count,4);
    assert.equal(s.card_count,3);
    // Legacy totals remain unchanged for cards expansion/other use.
    assert.equal(current.total_cents,14500);
    assert.equal(current.paid_cents,9700);
    assert.equal(current.cards.length,3);
  } finally { f.close(); }
});

test('8.0.16: months queried in batches, with no cross-month or cross-user payments',()=>{
  const f=fixture();
  try {
    const page=f.service.getPage(1,2026,12);
    const next=page.sections.find(s=>s.kind==='future').groups[0];
    assert.equal(next.label,'01/2027');
    assert.equal(next.summaryMetrics.total_cents,3000);
    assert.equal(next.summaryMetrics.paid_cents,0);
    assert.equal(next.summaryMetrics.gathered_cents,0);
    assert.equal(next.summaryMetrics.receivable_cents,0);
    assert.equal(next.summaryMetrics.cash_cents,0);
    const other=f.service.getPage(2,2026,12).featured.summaryMetrics;
    assert.equal(other.total_cents,999999);
    assert.equal(other.gathered_cents,999999);
    assert.equal(other.cash_cents,0);
    assert.ok(f.heavyMonths.length>0, 'allocations queried only for populated periods');
    assert.equal(f.service.getBatch(1,2026,12,'future',5).groups.length,0);
  } finally { f.close(); }
});

test('8.0.81: resumo preserva seis valores em centavos e os quatro destinos',()=>{
  const partial=read('views/partials/geral-month-card.ejs');
  const cardRows=read('views/partials/geral-card-rows.ejs');
  const actions=read('views/partials/geral-period-actions.ejs');
  for (const term of ['Total nas faturas','Pago','Restante','Já reunido','Falta receber',
    'Saldo em caixa','Cartões · acompanhamento','sm.card_count', 'role="progressbar"',
    'aria-valuenow="<%= sm.percent_paid %>"']) assert.ok(partial.includes(term),term);
  for(const key of ['total_cents','paid_cents','remaining_cents','gathered_cents',
    'receivable_cents','cash_cents']) assert.ok(partial.includes(`formatBRLFromCents(sm.${key})`),key);
  assert.ok(partial.includes('data-radar-period'));
  assert.ok(partial.includes('class="period-card"'));
  assert.ok(partial.includes('class="featured"'));
  assert.doesNotMatch(partial,/VISÃO CONSOLIDADA|Fechado bonitinho/);
  for(const action of ['/month/<%= group.year %>/<%= group.month %>',
    '/summary/<%= group.year %>/<%= group.month %>',
    '/analytics/<%= group.year %>/<%= group.month %>', 'data-monthly-summary-email-open']) {
    assert.ok(actions.includes(action), action);
  }
  for(const action of ['data-confirm-phrase="Quero apagar"','if (group.isClosed)',
    'Ver compras','Apagar compras','card.txn_count','card.import_total']) {
    assert.ok(cardRows.includes(action), action);
  }
});

test('8.0.16: serviço preserva limite de cinco e evita cálculos carregados de meses ocultos',()=>{
  const service=read('src/services/geralRadar.service.js');
  const repo=read('src/repositories/geralRadar.repository.js');
  assert.ok(service.includes('GERAL_BATCH_SIZE = 5'));
  assert.ok(service.includes('const periods = [index.featured, ...sections.flatMap(section => section.periods)]'));
  assert.ok(repo.includes('listPersonShares(userId, periods)'));
  assert.ok(repo.includes('listPersonPayments(userId, periods)'));
  assert.ok(repo.includes('WHERE a.user_id = ? AND (${filter.clause})'));
  assert.ok(repo.includes('WHERE user_id = ? AND (${filter.clause})'));
  assert.ok(!repo.includes('LIMIT 5'));
});
