// Valores exibidos em /month reutilizam exatamente o consolidado de /summary.
// Nao derive indicadores dos itens filtrados, que podem omitir compras e rateios.
function calculateMonthPageKpis(review = {}) {
  const peopleById = new Map((review.people || []).map((person) => [Number(person.id), person]));
  const isSelf = (person) => String(person?.profile_kind || '').toLowerCase() === 'self'
    || Number(person?.is_owner || 0) !== 0 || !!person?.is_self;
  const toCents = (value) => {
    const cents = Number(value || 0);
    if (!Number.isSafeInteger(cents)) throw new Error('Valor financeiro fora do intervalo seguro de centavos.');
    return cents;
  };
  const totalInvoiceCents = (review.cardsPanel || []).reduce((sum, card) => sum + toCents(card.total_cents), 0);
  const thirdPartyRows = (review.personPanel || []).filter((row) => !isSelf(peopleById.get(Number(row.person_id))));
  const allocatedToOthersCents = thirdPartyRows.reduce((sum, row) => sum + toCents(row.total_cents), 0);
  const toReceiveCents = thirdPartyRows.reduce((sum, row) =>
    sum + Math.max(0, toCents(row.total_cents) - toCents(row.paid_cents)), 0);
  // A parte propria equivale a fatura integral menos rateios de terceiros.
  // Compras sem pessoa continuam no total proprio ate sua distribuicao.
  const myPartCents = totalInvoiceCents - allocatedToOthersCents;
  for (const value of [totalInvoiceCents, allocatedToOthersCents, toReceiveCents, myPartCents]) {
    if (!Number.isSafeInteger(value)) throw new Error('Total financeiro fora do intervalo seguro de centavos.');
  }
  return { totalInvoiceCents, myPartCents, toReceiveCents };
}

module.exports = { calculateMonthPageKpis };
