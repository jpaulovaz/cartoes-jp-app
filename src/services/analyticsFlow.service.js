'use strict';

function integer(value) {
  const n = Number(value || 0);
  if (!Number.isSafeInteger(n)) throw new Error('Valor financeiro invalido na analise.');
  return n;
}

// Pagamentos das faturas sao atribuidos a competencia, nao a data de caixa.
// Somente os pagamentos das faturas sao agregados; nunca somar o total das
// compras ao valor pago (isso duplicaria a saida financeira).
function combineAnalyticsFlow(flow, cardPayments, cardsPanel = []) {
  const rows = Array.isArray(flow?.points) ? flow.points : [];
  const payments = cardPayments instanceof Map ? cardPayments : new Map();
  const cards = Array.isArray(cardsPanel) ? cardsPanel.filter(card => !card.is_synthetic) : [];
  const openCardsCents = cards.reduce((total, card) => {
    const remaining = Math.max(0, integer(card.total_cents) - integer(card.paid_cents));
    return total + remaining;
  }, 0);
  const points = rows.map((row, index) => {
    const income = integer(row.income_cents);
    const paidFinance = integer(row.total_outflow_cents);
    const paidCards = integer(payments.get(String(row.key)) || 0);
    const pendingFinance = integer(row.pending_cents);
    const pendingFixed = integer(row.pending_fixed_cents);
    const pendingVariable = integer(row.pending_variable_cents);
    const paid = paidFinance + paidCards;
    if (![paid, income - paid, openCardsCents + pendingFinance].every(Number.isSafeInteger)) {
      throw new Error('Total financeiro fora do limite de centavos.');
    }
    const isCurrent = index === rows.length - 1;
    return {
      ...row,
      income_cents: income,
      paid_finance_cents: paidFinance,
      paid_cards_cents: paidCards,
      total_outflow_cents: paid,
      result_cents: income - paid,
      pending_finance_cents: pendingFinance,
      pending_fixed_cents: pendingFixed,
      pending_variable_cents: pendingVariable,
      pending_cards_cents: isCurrent ? openCardsCents : 0,
      pending_cents: isCurrent ? pendingFinance + openCardsCents : pendingFinance
    };
  });
  return { points, current: points[points.length - 1] || null, mode: 'competence' };
}

module.exports = { combineAnalyticsFlow };
