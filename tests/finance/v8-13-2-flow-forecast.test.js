'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {combineAnalyticsFlow} = require('../../src/services/analyticsFlow.service');

function jan({income=681369,paid=0,pending=71309,own=612583,cardPaid=2538673}={}) {
  return combineAnalyticsFlow({points:[{
    year:2027,month:1,key:'2027-01',income_cents:income,total_outflow_cents:paid,
    pending_cents:pending,pending_fixed_cents:56899,pending_variable_cents:14410
  }]},{ownCardExpenses:new Map([['2027-01',own]]),
       cardPayments:new Map([['2027-01',cardPaid]]),
       cardsPanel:[{total_cents:2453678,paid_cents:0,is_synthetic:false}]});
}

test('8.13.2: diferenca estimada usa gastos pessoais e despesas pendentes, nunca faturas integrais',()=>{
  const row=jan().current;
  assert.equal(row.estimated_expenses_cents,71309);
  assert.equal(row.estimated_result_cents,-2523); // 6.813,69 - 6.125,83 - 713,09
  assert.equal(row.result_cents,68786); // criterio anterior preservado
  assert.equal(row.paid_cards_cents,2538673); // pago ao banco mantido, mas fora da estimativa
  assert.equal(row.pending_cards_cents,2453678); // total integral separado
  assert.equal(row.pending_finance_cents,71309);
  assert.equal(row.pending_fixed_cents+row.pending_variable_cents,71309);
});

test('8.13.2: despesas ja pagas e pendentes compoem a previsao sem duplicar receitas',()=>{
  const row=jan({paid:15000,pending:71309}).current;
  assert.equal(row.estimated_expenses_cents,86309);
  assert.equal(row.estimated_result_cents,-17523);
  assert.equal(row.result_cents,53786);
});

test('8.13.2: mudar pagamento integral do cartao nao altera diferenca estimada',()=>{
  assert.equal(jan({cardPaid:0}).current.estimated_result_cents,jan({cardPaid:50000000}).current.estimated_result_cents);
});

test('8.13.2: a serie mensal nao modifica os dados de origem e usa centavos inteiros',()=>{
  const source={points:[{key:'2026-12',year:2026,month:12,income_cents:30000,total_outflow_cents:9900,
    pending_cents:0,pending_fixed_cents:0,pending_variable_cents:0},
    {key:'2027-01',year:2027,month:1,income_cents:681369,total_outflow_cents:0,
     pending_cents:71309,pending_fixed_cents:56899,pending_variable_cents:14410}]};
  const flow=combineAnalyticsFlow(source,{ownCardExpenses:new Map([['2026-12',50000],['2027-01',612583]])});
  assert.equal(flow.points.length,2);
  assert.equal(flow.points[0].estimated_result_cents,-29900);
  assert.equal(flow.current.estimated_result_cents,-2523);
  assert.equal(source.points[1].pending_cents,71309);
  assert.equal(source.points[1].estimated_result_cents,undefined);
});

test('8.13.2: rejeita valores inseguros nos novos totais',()=>{
  assert.throws(()=>jan({paid:Number.MAX_SAFE_INTEGER}),/limite/);
  assert.throws(()=>jan({paid:0.5}),/invalido/);
});
