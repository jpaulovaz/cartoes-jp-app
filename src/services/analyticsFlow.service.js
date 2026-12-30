'use strict';

function cents(value) {
  const n = Number(value ?? 0);
  if (!Number.isSafeInteger(n)) throw new Error('Valor financeiro invalido na analise.');
  return n;
}

function sumCents(values) {
  return values.reduce((total, value) => {
    const next = total + cents(value);
    if (!Number.isSafeInteger(next)) throw new Error('Total financeiro fora do limite de centavos.');
    return next;
  }, 0);
}

// A analise pessoal combina as datas efetivas do Controle Financeiro com
// compras atribuídas ao titular pela COMPETENCIA da fatura. Ela NAO e fluxo
// bancario, nem pagamento ao banco. Pagamentos integrais das faturas e acertos
// recebidos sao SOMENTE informativos: incluir qualquer um deles no resultado
// provocaria mistura de conceitos ou dupla contagem.
function combineAnalyticsFlow(flow, {
  ownCardExpenses = new Map(),
  cardPayments = new Map(),
  personReceipts = new Map(),
  cardsPanel = []
} = {}) {
  const rows = Array.isArray(flow?.points) ? flow.points : [];
  const own = ownCardExpenses instanceof Map ? ownCardExpenses : new Map();
  const payments = cardPayments instanceof Map ? cardPayments : new Map();
  const receipts = personReceipts instanceof Map ? personReceipts : new Map();
  const cards = Array.isArray(cardsPanel) ? cardsPanel.filter(card => !card.is_synthetic) : [];
  const openCardsCents = sumCents(cards.map(card => Math.max(0, cents(card.total_cents) - cents(card.paid_cents))));

  const points = rows.map((row, index) => {
    const income = cents(row.income_cents);
    const paidFinance = cents(row.total_outflow_cents);
    const ownCards = cents(own.get(String(row.key)) || 0);
    const paidCards = cents(payments.get(String(row.key)) || 0);
    const receivedPeople = cents(receipts.get(String(row.key)) || 0);
    const pendingFinance = cents(row.pending_cents);
    const pendingFixed = cents(row.pending_fixed_cents);
    const pendingVariable = cents(row.pending_variable_cents);
    const isCurrent = index === rows.length - 1;
    const personalOutflow = sumCents([paidFinance, ownCards]);
    const result = sumCents([income, -personalOutflow]);
    // Projecao do mes: despesas ja pagas pela data efetiva mais os compromissos
    // ainda abertos daquele mes. Nao inclui faturas integrais de terceiros.
    // Mantemos result_cents (criterio 8.13.1) para retrocompatibilidade.
    const estimatedExpenses = sumCents([paidFinance, pendingFinance]);
    const estimatedResult = sumCents([income, -ownCards, -estimatedExpenses]);
    const pendingCards = isCurrent ? openCardsCents : 0;
    return {
      ...row,
      income_cents: income,
      paid_finance_cents: paidFinance,
      personal_cards_cents: ownCards,
      paid_cards_cents: paidCards, // Valor efetivamente registrado como pago ao banco.
      received_people_cents: receivedPeople, // Acertos manuais: nunca somar ao resultado.
      total_outflow_cents: personalOutflow,
      result_cents: result,
      estimated_expenses_cents: estimatedExpenses,
      estimated_result_cents: estimatedResult,
      pending_finance_cents: pendingFinance,
      pending_fixed_cents: pendingFixed,
      pending_variable_cents: pendingVariable,
      pending_cards_cents: pendingCards,
      pending_cents: sumCents([pendingFinance, pendingCards])
    };
  });
  return { points, current: points[points.length - 1] || null, mode: 'personal-competence' };
}

module.exports = { combineAnalyticsFlow };
