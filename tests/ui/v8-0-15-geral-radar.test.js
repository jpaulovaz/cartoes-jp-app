'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createGeralRadarService, GERAL_BATCH_SIZE } = require('../../src/services/geralRadar.service');
const root = path.resolve(__dirname, '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

function fixture() {
  const raw = new DatabaseSync(':memory:');
  raw.exec(`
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
  raw.prepare('INSERT INTO cards VALUES(1,1,?,?)').run('Black', 'visa');
  raw.prepare('INSERT INTO cards VALUES(2,1,?,?)').run('Gold', 'mastercard');
  raw.prepare('INSERT INTO cards VALUES(3,2,?,?)').run('Outro usuário', 'visa');
  const closed = new Set(['2025-11','2025-12','2026-01','2026-02','2026-03','2026-07']);
  let tid = 1;
  const add = (year, month, cents = 1000, user = 1, card = user === 1 ? 1 : 3) => {
    raw.prepare('INSERT INTO transactions VALUES(?,?,?,?,?,?,?)').run(tid++,user,card,year,month,null,cents);
  };
  for (const value of ['2025-11','2025-12','2026-01','2026-02','2026-03','2026-04',
    '2026-05','2026-06','2026-07','2026-08','2026-09','2026-10','2026-11','2026-12',
    '2027-01','2027-02','2027-03','2027-04','2027-05','2027-06','2027-07']) {
    const [year,month] = value.split('-').map(Number);
    add(year,month);
  }
  add(2026,12,20000,1,2);
  add(2026,12,990000,2,3); // Another user's fatura must not influence user 1.
  raw.prepare('INSERT INTO card_statements VALUES(?,?,?,?,?)').run(1,1,2026,12,500);
  raw.prepare('INSERT INTO card_statements VALUES(?,?,?,?,?)').run(2,3,2026,12,990000);
  let lastVisualCalls = 0;
  const db = {
    prepare(sql) { return raw.prepare(sql); }
  };
  const service = createGeralRadarService({
    db,
    getClosedMonthsSet: user => user === 1 ? closed : new Set(),
    getPreferredDashboardMonth: () => ({ year: 2026, month: 12 }),
    monthKey: (month, year) => `${year}-${String(month).padStart(2,'0')}`,
    getCardsPage: user => {
      lastVisualCalls += 1;
      return { cards: user === 1 ? [{ id: 1, name: 'Black', visual_tone:'neutral' }, { id: 2, name:'Gold' }] : [{id:3,name:'Outro usuário'}] };
    },
    applyCardDisplayNames: () => undefined
  });
  return { raw, service, getVisualCalls: () => lastVisualCalls, close: () => raw.close() };
}

function dates(groups) { return groups.map(g => `${g.year}-${String(g.month).padStart(2,'0')}`); }

test('8.0.15: /geral conserva mês vigente e separa passado aberto, futuro aberto e fechado', () => {
  const f=fixture();
  try {
    const result=f.service.getPage(1,2026,12);
    assert.equal(result.totalPeriods,21);
    assert.equal(result.featured.label,'12/2026');
    assert.deepEqual(result.sections.map(s=>s.kind),['past','future','closed']);
    const [past,future,closed] = result.sections;
    assert.deepEqual(dates(past.groups),['2026-11','2026-10','2026-09','2026-08','2026-06']);
    assert.equal(past.total,7);
    assert.deepEqual(dates(future.groups),['2027-01','2027-02','2027-03','2027-04','2027-05']);
    assert.equal(future.total,7);
    assert.deepEqual(dates(closed.groups),['2026-07','2026-03','2026-02','2026-01','2025-12']);
    assert.equal(closed.total,6);
    assert.ok(result.sections.every(s=>s.groups.length === GERAL_BATCH_SIZE && s.hasMore));
  } finally { f.close(); }
});

test('8.0.15: API entrega lotes independentes de no máximo cinco, sem repetir o primeiro lote', () => {
  const f=fixture();
  try {
    assert.deepEqual(dates(f.service.getBatch(1,2026,12,'past',5).groups),['2026-05','2026-04']);
    assert.deepEqual(dates(f.service.getBatch(1,2026,12,'future',5).groups),['2027-06','2027-07']);
    assert.deepEqual(dates(f.service.getBatch(1,2026,12,'closed',5).groups),['2025-11']);
    for (const kind of ['past','future','closed']) {
      const result=f.service.getBatch(1,2026,12,kind,5);
      assert.equal(result.hasMore,false);
      assert.equal(result.nextOffset,result.total);
      assert.ok(result.groups.length<=5);
    }
    assert.equal(f.service.getBatch(1,2026,12,'unknown',5),null);
    assert.equal(f.service.getBatch(1,2026,12,'past',0),null);
    assert.equal(f.service.getBatch(1,2026,12,'past',5.5),null);
  } finally { f.close(); }
});

test('8.0.15: totais por competência preservados e isolados por usuário', () => {
  const f=fixture();
  try {
    const page=f.service.getPage(1,2026,12);
    assert.equal(page.featured.total_cents,21000);
    assert.equal(page.featured.paid_cents,500);
    assert.equal(page.featured.remaining_cents,20500);
    assert.deepEqual(page.featured.cards.map(c=>c.card_name),['Black','Gold']);
    assert.deepEqual(page.featured.cards.map(c=>c.txn_count),[1,1]);
    assert.equal(page.featured.own_total_cents,21000);
    assert.equal(page.featured.own_paid_cents,500);
    const other=f.service.getPage(2,2026,12);
    assert.equal(other.totalPeriods,1);
    assert.equal(other.featured.total_cents,990000);
    assert.equal(other.featured.paid_cents,990000);
  } finally { f.close(); }
});

test('8.0.15: sem meses anteriores em aberto, seção desaparece; sem nenhuma competência, lista vazia', () => {
  const f=fixture();
  try {
    const noOpenPast = createGeralRadarService({
      db: { prepare: sql => f.raw.prepare(sql) },
      getClosedMonthsSet: () => new Set([...Array.from({length:12}, (_,i) => `2026-${String(i+1).padStart(2,'0')}`), '2025-11', '2025-12']),
      getPreferredDashboardMonth: () => ({year:2027,month:1}),
      monthKey:(m,y)=>`${y}-${String(m).padStart(2,'0')}`,
      getCardsPage:()=>({cards:[{id:1,name:'Black'},{id:2,name:'Gold'}]}),
      applyCardDisplayNames:()=>{}
    });
    assert.equal(noOpenPast.getPage(1,2027,1).sections[0].total,0);
    assert.equal(noOpenPast.getPage(1,2027,1).featured.label,'01/2027');
    assert.equal(f.service.getPage(99,2026,12).totalPeriods,0);
    assert.equal(f.service.getPage(99,2026,12).featured,null);
  } finally { f.close(); }
});

test('8.0.81: cards carregados depois preservam operações, permissões e paginação segura', () => {
  const period=read('views/partials/geral-month-card.ejs');
  const cardRows=read('views/partials/geral-card-rows.ejs');
  const actions=read('views/partials/geral-period-actions.ejs');
  const home=read('views/home.ejs');
  const app=read('public/app.js');
  const server=read('server.runtime.js');
  for (const action of ['Resumo no e-mail','Compras','Resumo','Análises']) {
    assert.ok(actions.includes(action), `ação ausente: ${action}`);
  }
  for (const action of ['Ver compras','Apagar compras','data-confirm-phrase="Quero apagar"',
    'data-confirm-prompt', 'if (group.isClosed)']) {
    assert.ok(cardRows.includes(action), `ação/proteção ausente: ${action}`);
  }
  assert.ok(period.includes("include('geral-period-actions'"));
  assert.ok(period.includes("include('geral-card-rows'"));
  assert.ok(actions.includes('data-monthly-summary-email-open'));
  assert.doesNotMatch(actions, /data-monthly-summary-email-open[^>]*onclick=/);
  assert.ok(app.includes("closest('[data-monthly-summary-email-open]')"));
  assert.ok(app.includes("closest('[data-geral-load-more]')"));
  assert.ok(app.includes('existing.has(identity)'), 'não criar cards duplicados');
  assert.ok(server.includes("app.get('/geral/more', ensureAuthenticated"));
  assert.ok(home.includes('sections.filter(section => section.total > 0)'));
  assert.ok(home.includes('data-geral-load-more'));
  assert.ok(home.includes('data-geral-error'));
  assert.doesNotMatch(home, /competências no radar/i, 'contagem redundante foi removida');
  for (const label of ['Total nas faturas','Pago','Restante','Cartões desta competência']) {
    assert.ok(period.includes(label), label);
  }
});

test('8.0.15: consultas pesadas filtram competências selecionadas, sem LIMIT sobre cartões da competência', () => {
  const repository = read('src/repositories/geralRadar.repository.js');
  assert.ok(repository.includes('SELECT DISTINCT'));
  assert.ok(repository.includes('WHERE t.user_id = ? AND (${filter.clause})'));
  assert.ok(repository.includes('GROUP BY'));
  assert.ok(!repository.includes('LIMIT 5'));
  assert.ok(repository.includes('c.user_id = t.user_id'));
  const css = read('public/rebrand.css');
  for (const token of ['.op-radar-v815__heading','--ap-line', '.op-radar-v815__load:hover', '.op-radar-v815__heading--past']) assert.ok(css.includes(token));
});
