const { createSummaryRepository } = require('../repositories/summary.repository');
const { combineAnalyticsFlow } = require('./analyticsFlow.service');

function createSummaryService(deps = {}) {
  const repository = deps.repository || createSummaryRepository(deps);

  function parseParams(params = {}) {
    const parsed = repository.parseMonthYear(params.month, params.year);
    if (!parsed) {
      return { badRequest: 'Informe um mês e ano válidos.' };
    }
    return parsed;
  }

  function getAnalyticsPage(userId, params = {}, filters = {}) {
    const parsed = parseParams(params);
    if (parsed.badRequest) return parsed;
    const viewModel = repository.buildMonthlyReviewViewModel(userId, parsed.month, parsed.year, { includeAnalytics: true, analyticsParticipants: filters.participants });
    // Controle Financeiro: datas efetivas. Cartoes: competencia das faturas.
    const financeFlow = typeof deps.getFinanceCashFlow === 'function'
      ? deps.getFinanceCashFlow(userId, parsed.year, parsed.month) : null;
    const ownCardExpenses = new Map((viewModel.ownCardMonthlyTrend || []).map(row => [String(row.key), Number(row.total_cents || 0)]));
    const cardPayments = financeFlow && typeof repository.getCardPaymentsForMonths === 'function'
      ? repository.getCardPaymentsForMonths(userId, financeFlow.points) : new Map();
    const personReceipts = financeFlow && typeof repository.getOtherPersonPaymentsForMonths === 'function'
      ? repository.getOtherPersonPaymentsForMonths(userId, viewModel.analyticsScope?.selfPersonId, financeFlow.points) : new Map();
    const financeCashFlow = combineAnalyticsFlow(financeFlow, {ownCardExpenses, cardPayments, personReceipts, cardsPanel:viewModel.cardsPanel});
    return { viewModel: { ...viewModel, financeCashFlow, activeAnalyticsTab: filters.tab === 'flow' ? 'flow' : 'overview' } };
  }

  function getSummaryPage(userId, params = {}) {
    const parsed = parseParams(params);
    if (parsed.badRequest) return parsed;
    return {
      viewModel: repository.buildMonthlyReviewViewModel(userId, parsed.month, parsed.year, { includeAnalytics: false })
    };
  }

  function getCardsOverviewPage(userId, params = {}) {
    const parsed = parseParams(params);
    if (parsed.badRequest) return parsed;
    // Esta pagina reutiliza o mesmo cadastro visual de /cards, inclusive
    // a bandeira e o final efetivos de contas Pluggy e cartoes historicos.
    const viewModel = repository.buildMonthlyReviewViewModel(userId, parsed.month, parsed.year, { includeAnalytics: false });
    const visuals = typeof deps.getCardsPage === 'function'
      ? (deps.getCardsPage(userId)?.cards || []) : [];
    const byId = new Map(visuals.map((card) => [Number(card.id), card]));
    const registered = new Map((viewModel.cards || []).map((card) => [Number(card.id), card]));
    const cardsPanel = (viewModel.cardsPanel || []).map((row) => {
      const original = registered.get(Number(row.card_id)) || {};
      const visual = byId.get(Number(row.card_id)) || {};
      const last4 = String(visual.effective_last4 || original.last4 || '').replace(/\D/g, '');
      return {
        ...row,
        display_brand: visual.display_brand || original.brand || '',
        display_last4: last4.length === 4 ? last4 : '',
        is_synthetic: !!(visual.synthetic_card || original.is_synthetic),
        pluggy_linked: !!visual.pluggy_linked
      };
    });
    return { viewModel: { ...viewModel, cardsPanel } };
  }

  function saveCardStatements(userId, params = {}, body = {}) {
    const parsed = parseParams(params);
    if (parsed.badRequest) return parsed;
    const { month, year } = parsed;
    if (repository.isMonthClosed(userId, month, year)) {
      return {
        redirectTo: `/summary/${year}/${month}`,
        flash: { type: 'error', message: repository.getMonthLockMessage(month, year) }
      };
    }

    const cardIds = Array.isArray(body.card_id) ? body.card_id : [body.card_id];
    const paid = Array.isArray(body.paid) ? body.paid : [body.paid];
    const overrideDue = Array.isArray(body.override_due) ? body.override_due : [body.override_due];
    const entries = cardIds.map((card_id, index) => ({ card_id, paid: paid[index], override_due: overrideDue[index] }));

    repository.upsertCardStatementsForMonth(userId, month, year, entries);
    return { redirectTo: `/summary/${year}/${month}` };
  }

  // O pagamento e feito em centavos inteiros; o valor anterior obrigatorio
  // impede reaplicacoes e detecta alteracoes realizadas em outra aba.
  function applyPaymentActionAsync(kind, userId, params = {}, body = {}) {
    const parsed = parseParams(params);
    if (parsed.badRequest) return parsed;
    const { month, year } = parsed;
    if (repository.isMonthClosed(userId, month, year)) {
      return { status: 423, body: { ok: false, error: repository.getMonthLockMessage(month, year) } };
    }

    const action = String(body.payment_action || '').trim();
    const parseCents = (value) => {
      const str = String(value ?? '').trim();
      if (!/^(0|[1-9][0-9]*)$/.test(str)) return null;
      const n = Number(str);
      return Number.isSafeInteger(n) ? n : null;
    };
    const expectedCents = parseCents(body.expected_cents);
    const amountCents = action === 'zero' ? 0 : parseCents(body.amount_cents);
    const entryId = Number(kind === 'card' ? body.card_id : body.person_id);
    if (!['add', 'replace', 'zero'].includes(action)
        || expectedCents === null || amountCents === null
        || !Number.isSafeInteger(entryId) || entryId <= 0
        || (action === 'add' && amountCents <= 0)) {
      return { status: 400, body: { ok: false, error: 'Informe uma operacao e um valor validos.' } };
    }
    const nextCents = action === 'add' ? expectedCents + amountCents
      : (action === 'zero' ? 0 : amountCents);
    if (!Number.isSafeInteger(nextCents) || nextCents < 0) {
      return { status: 400, body: { ok: false, error: 'Valor fora do limite permitido.' } };
    }

    const result = repository.applyPaymentIfUnchanged(userId, month, year, {
      kind, entryId, expectedCents, nextCents
    });
    if (!result.ok) {
      return { status: result.status || 409, body: { ok: false, error: result.error || 'Pagamento nao atualizado.' } };
    }
    return { body: { ok: true, paid_cents: result.paid_cents } };
  }

  function saveCardStatementsAsync(userId, params = {}, body = {}) {
    const parsed = parseParams(params);
    if (parsed.badRequest) return parsed;
    const { month, year } = parsed;
    if (repository.isMonthClosed(userId, month, year)) {
      return {
        status: 423,
        body: { ok: false, error: repository.getMonthLockMessage(month, year) }
      };
    }

    repository.upsertCardStatementsForMonth(userId, month, year, [{
      card_id: body.card_id,
      paid: body.paid,
      override_due: body.override_due
    }]);

    return { body: { ok: true } };
  }

  function savePersonPayments(userId, params = {}, body = {}) {
    const parsed = parseParams(params);
    if (parsed.badRequest) return parsed;
    const { month, year } = parsed;
    if (repository.isMonthClosed(userId, month, year)) {
      return {
        redirectTo: `/summary/${year}/${month}`,
        flash: { type: 'error', message: repository.getMonthLockMessage(month, year) }
      };
    }

    const personIds = Array.isArray(body.person_id) ? body.person_id : [body.person_id];
    const paid = Array.isArray(body.paid) ? body.paid : [body.paid];
    const entries = personIds.map((person_id, index) => ({ person_id, paid: paid[index] }));

    repository.upsertPersonPaymentsForMonth(userId, month, year, entries);
    return { redirectTo: `/summary/${year}/${month}` };
  }

  function savePersonPaymentsAsync(userId, params = {}, body = {}) {
    const parsed = parseParams(params);
    if (parsed.badRequest) return parsed;
    const { month, year } = parsed;
    if (repository.isMonthClosed(userId, month, year)) {
      return {
        status: 423,
        body: { ok: false, error: repository.getMonthLockMessage(month, year) }
      };
    }

    repository.upsertPersonPaymentsForMonth(userId, month, year, [{ person_id: body.person_id, paid: body.paid }]);
    return { body: { ok: true } };
  }

  return {
    getAnalyticsPage,
    getCardsOverviewPage,
    getSummaryPage,
    saveCardStatements,
    saveCardStatementsAsync,
    saveCardPaymentActionAsync: (userId, params, body) => applyPaymentActionAsync('card', userId, params, body),
    savePersonPayments,
    savePersonPaymentsAsync,
    savePersonPaymentActionAsync: (userId, params, body) => applyPaymentActionAsync('person', userId, params, body)
  };
}

module.exports = {
  createSummaryService
};
