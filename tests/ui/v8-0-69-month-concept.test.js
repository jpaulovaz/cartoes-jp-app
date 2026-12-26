const { assertReleaseMetadata } = require('../helpers/releaseMetadata');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { calculateMonthPageKpis } = require('../../src/services/monthPageKpis.service');
const read = (file) => fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf8');

test('indicadores usam fatura integral, parte propria e saldo dos terceiros em centavos', () => {
  const review = {
    cardsPanel: [{total_cents: 25000}, {total_cents: 9000}],
    people: [{id: 1, profile_kind: 'self'}, {id: 2, profile_kind: 'contact'}, {id:3, profile_kind: 'contact'}],
    personPanel: [{person_id:1,total_cents:17000,paid_cents:0},{person_id:2,total_cents:10000,paid_cents:4000},{person_id:3,total_cents:7000,paid_cents:1000}]
  };
  assert.deepEqual(calculateMonthPageKpis(review), {
    totalInvoiceCents:34000, myPartCents:17000, toReceiveCents:12000
  });
});

test('valor nao distribuido fica na parte propria; pagamento excedente nao vira saldo a receber negativo', () => {
  const review = { cardsPanel:[{total_cents:12345}], people:[{id:1,is_owner:1},{id:2}],
    personPanel:[{person_id:1,total_cents:4500,paid_cents:0},{person_id:2,total_cents:3500,paid_cents:4000}]};
  assert.deepEqual(calculateMonthPageKpis(review), {
    totalInvoiceCents:12345,myPartCents:8845,toReceiveCents:0
  });
});

test('lancamentos negativos e valores nao inteiros sao tratados sem arredondar centavos', () => {
  assert.deepEqual(calculateMonthPageKpis({cardsPanel:[{total_cents:-201}],people:[],personPanel:[]}),
    {totalInvoiceCents:-201,myPartCents:-201,toReceiveCents:0});
  assert.throws(() => calculateMonthPageKpis({cardsPanel:[{total_cents:10.7}]}), /centavos/);
});

test('rota usa totais da competencia inteira sem reconstruir os paineis do resumo', () => {
  const runtime = read('server.runtime.js');
  const route = runtime.slice(runtime.indexOf('function renderMonthWithProgressiveRows'), runtime.indexOf('app.get("/txn/manual/options"'));
  assert.match(route, /calculateMonthPageKpis\(monthOverviewForKpis\(userId, month, year\)\)/);
  assert.doesNotMatch(route, /buildMonthlyReviewViewModel\(/);
  assert.match(runtime, /monthLedgerRows,\s*monthInitialLimit: MONTH_LEDGER_PAGE_SIZE,\s*monthPagingSignature,\s*monthLedgerRowHelpers,\s*monthFinancialKpis,/);
});

test('interface mantém filtros originais e ordenacao em GET', () => {
  const view = read('views/month.ejs');
  for (const field of ['f_date','f_desc','f_card','f_number','f_amount','f_category','f_allocated','f_person','order']) {
    assert.match(view, new RegExp(`name="${field}"`), `filtro ${field} ausente`);
  }
  assert.match(view, /method="get" action="\/month\/<%= year %>\/<%= month %>"/);
  assert.match(view, /data-month-mobile-filter-toggle|data-mobile-month-filter-toggle/);
});

test('tabela preserva oito colunas, rateios e capacidade de selecao em lote', () => {
  const view = read('views/month.ejs') + read('views/partials/month-ledger-rows.ejs');
  for (const field of ['Data','Descrição','Categoria','Cartão','Nº','Valor','Status','Distribuição']) assert.ok(view.includes(field),field);
  assert.match(view,/participantPeople\.slice\(0, 4\)/);
  assert.match(view,/participantPeople\.length - 4/);
  assert.match(view,/data-month-participant-avatars/);
  assert.match(view,/id="monthEnterSelectionBtn"/);
  assert.match(view,/id="monthSelectionToolbar"/);
  assert.match(view,/data-manual-modal-open/);
});

test('recorrencias mantem as acoes do backend e suas confirmacoes', () => {
  const view = read('views/month.ejs');
  assert.match(view,/id="monthRecurringDialog"/);
  for (const value of ['pause','resume','end']) assert.match(view,new RegExp(`name="action" value="${value}"`));
  assert.match(view,/data-confirm-prompt="Pausar/);
  assert.match(view,/data-confirm-prompt="Encerrar/);
  assert.match(view,/data-month-recurring-open/);
});

test('layout proprio e cache PWA cobrem desktop e mobile sem alterar outras paginas', () => {
  const view = read('views/month.ejs') + read('views/partials/month-ledger-rows.ejs'); const css = read('public/month-concept.css'); const sw=read('public/sw.js');
  assert.match(view,/op-month-concept-desktop-kpis/);
  assert.match(view,/op-month-concept-mobile-kpis/);
  assert.match(view,/op-month-concept-card-name/);
  assert.match(css, /body\.op-mobile-pro-v72 \.op-month-concept/);
  assert.match(css, /@media \(min-width: 1400px\)/);
  assert.match(css, /overflow-x: auto/);
  assertReleaseMetadata();
  assert.match(sw, new RegExp("'\\/month-concept\\.css\\?v=" + JSON.parse(read('package.json')).version.replace(/\./g, '\\.') + "'"));
});
