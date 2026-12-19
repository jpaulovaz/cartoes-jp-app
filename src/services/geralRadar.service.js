'use strict';

const { createGeralRadarRepository } = require('../repositories/geralRadar.repository');

const GERAL_BATCH_SIZE = 5;
const SECTION_DEFINITIONS = Object.freeze({
  past: { kind: 'past', title: 'Meses anteriores em aberto', description: 'Competências anteriores que ainda precisam de revisão.' },
  future: { kind: 'future', title: 'Próximos meses em aberto', description: 'Planejamento financeiro das próximas competências.' },
  closed: { kind: 'closed', title: 'Meses fechados', description: 'Histórico das competências encerradas.' }
});

function comparePeriod(a, b) {
  return a.year === b.year ? a.month - b.month : a.year - b.year;
}

function periodIdentity(row) { return `${row.year}-${row.month}`; }

function createGeralRadarService({ db, getClosedMonthsSet, getPreferredDashboardMonth,
  monthKey, getCardsPage, applyCardDisplayNames }) {
  const repository = createGeralRadarRepository(db);

  function indexForUser(userId, currentYear, currentMonth) {
    const all = repository.listPeriods(userId);
    const closedMonths = getClosedMonthsSet(userId);
    const open = all.filter(row => !closedMonths.has(monthKey(row.month, row.year)));
    const preferred = getPreferredDashboardMonth(userId, currentYear, currentMonth);
    const featured = open.find(row => comparePeriod(row, preferred) === 0) || open[0] || null;

    const past = featured ? open.filter(row => comparePeriod(row, featured) < 0).sort((a, b) => comparePeriod(b, a)) : [];
    const future = featured ? open.filter(row => comparePeriod(row, featured) > 0).sort(comparePeriod) : [];
    const closed = all.filter(row => closedMonths.has(monthKey(row.month, row.year)))
      .sort((a, b) => comparePeriod(b, a));

    return { all, featured, past, future, closed, closedMonths };
  }

  function loadPeriodCards(userId, periods, closedMonths) {
    if (!periods.length) return [];
    const groupedMap = new Map(periods.map(row => [periodIdentity(row), {
      year: row.year, month: row.month, label: `${String(row.month).padStart(2, '0')}/${row.year}`,
      cards: [], total_cents: 0, paid_cents: 0, remaining_cents: 0,
      own_total_cents: 0, own_paid_cents: 0, own_remaining_cents: 0,
      isClosed: closedMonths.has(monthKey(row.month, row.year))
    }]));
    const cardVisualsById = new Map(getCardsPage(userId).cards.map(card => [Number(card.id), card]));
    const cardTotals = repository.listCardTotals(userId, periods);
    applyCardDisplayNames(userId, cardTotals);
    for (const card of cardTotals) {
      const group = groupedMap.get(periodIdentity(card));
      if (!group) continue;
      const visual = cardVisualsById.get(Number(card.card_id)) || {};
      group.total_cents += Number(card.import_total || 0);
      group.cards.push({
        ...visual,
        card_id: card.card_id, card_name: visual.name || card.card_name,
        card_brand: visual.brand || card.card_brand || '',
        month: card.month, year: card.year,
        txn_count: Number(card.txn_count || 0), import_total: Number(card.import_total || 0),
        name: visual.name || card.card_name, display_brand: visual.display_brand || card.card_brand || ''
      });
    }
    const payments = new Map(repository.listPayments(userId, periods)
      .map(row => [`${row.year}-${row.month}-${row.card_id}`, Number(row.paid_cents || 0)]));
    const sharesByPeriod = new Map();
    for (const row of repository.listPersonShares(userId, periods)) {
      const key = `${row.year}-${row.month}`;
      if (!sharesByPeriod.has(key)) sharesByPeriod.set(key, new Map());
      sharesByPeriod.get(key).set(Number(row.person_id), Number(row.total_cents || 0));
    }
    // /summary includes payments even when the person has no allocations in
    // that competency (including deleted contacts with historical receipts).
    const paymentsByPeriod = new Map();
    for (const row of repository.listPersonPayments(userId, periods)) {
      const key = `${row.year}-${row.month}`;
      if (!paymentsByPeriod.has(key)) paymentsByPeriod.set(key, new Map());
      paymentsByPeriod.get(key).set(Number(row.person_id), Math.max(0, Number(row.paid_cents || 0)));
    }

    for (const group of groupedMap.values()) {
      group.cards.sort((a, b) => a.card_name.localeCompare(b.card_name, 'pt-BR', { sensitivity: 'base' }));
      group.paid_cents = group.cards.reduce((sum, card) => sum + (payments.get(`${group.year}-${group.month}-${card.card_id}`) || 0), 0);
      group.remaining_cents = Math.max(0, group.total_cents - group.paid_cents);
      group.own_total_cents = group.total_cents;
      group.own_paid_cents = group.paid_cents;
      group.own_remaining_cents = group.remaining_cents;

      // Match the visible /summary consolidated card: only cards with positive
      // invoice totals and people with positive allocations enter the totals.
      // Keep the legacy group totals untouched for other /geral consumers.
      const visibleCards = group.cards.filter(card => Number(card.import_total || 0) > 0);
      const cardsTotal = visibleCards.reduce((sum, card) => sum + Number(card.import_total || 0), 0);
      const cardsPaid = visibleCards.reduce((sum, card) => sum +
        (payments.get(`${group.year}-${group.month}-${card.card_id}`) || 0), 0);
      const periodKey = `${group.year}-${group.month}`;
      const shares = sharesByPeriod.get(periodKey) || new Map();
      const received = paymentsByPeriod.get(periodKey) || new Map();
      let gathered = 0;
      let toReceive = 0;
      let participantCount = 0;
      // Same inclusion criteria as /summary's visiblePersonPanel: nonzero
      // allocations OR a positive receipt, regardless of deleted/inactive status.
      for (const personId of new Set([...shares.keys(), ...received.keys()])) {
        const total = shares.get(personId) || 0;
        const paid = received.get(personId) || 0;
        if (total === 0 && paid <= 0) continue;
        participantCount += 1;
        gathered += paid;
        toReceive += Math.max(0, total - paid);
      }
      group.summaryMetrics = {
        total_cents: cardsTotal,
        paid_cents: cardsPaid,
        remaining_cents: cardsTotal - cardsPaid,
        gathered_cents: gathered,
        receivable_cents: toReceive,
        cash_cents: gathered - cardsPaid,
        percent_paid: cardsTotal > 0
          ? Math.max(0, Math.min(100, Math.round(cardsPaid / cardsTotal * 100))) : 0,
        participant_count: participantCount,
        card_count: group.cards.length
      };
    }
    return periods.map(row => groupedMap.get(periodIdentity(row)));
  }

  function getPage(userId, currentYear, currentMonth) {
    const index = indexForUser(userId, currentYear, currentMonth);
    const sections = Object.entries(SECTION_DEFINITIONS).map(([kind, definition]) => ({
      ...definition,
      total: index[kind].length,
      hasMore: index[kind].length > GERAL_BATCH_SIZE,
      periods: index[kind].slice(0, GERAL_BATCH_SIZE)
    }));
    const periods = [index.featured, ...sections.flatMap(section => section.periods)].filter(Boolean);
    const populated = loadPeriodCards(userId, periods, index.closedMonths);
    const indexed = new Map(populated.map(group => [periodIdentity(group), group]));
    return {
      totalPeriods: index.all.length,
      featured: index.featured ? indexed.get(periodIdentity(index.featured)) : null,
      sections: sections.map(section => ({ ...section, groups: section.periods.map(row => indexed.get(periodIdentity(row))) }))
    };
  }

  function getBatch(userId, currentYear, currentMonth, kind, offset) {
    if (!Object.hasOwn(SECTION_DEFINITIONS, kind)) return null;
    if (!Number.isSafeInteger(offset) || offset < GERAL_BATCH_SIZE || offset > 100000) return null;
    const index = indexForUser(userId, currentYear, currentMonth);
    const selected = index[kind].slice(offset, offset + GERAL_BATCH_SIZE);
    return {
      groups: loadPeriodCards(userId, selected, index.closedMonths),
      total: index[kind].length,
      nextOffset: offset + selected.length,
      hasMore: offset + selected.length < index[kind].length
    };
  }

  return { getPage, getBatch };
}

module.exports = { createGeralRadarService, GERAL_BATCH_SIZE, SECTION_DEFINITIONS, comparePeriod };
