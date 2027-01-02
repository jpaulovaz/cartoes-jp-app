const { createCardsRepository } = require('../repositories/cards.repository');

function createCardsService(deps = {}) {
  const repository = deps.repository || createCardsRepository(deps);

  function normalizeLast4(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    const digits = raw.replace(/\D/g, '');
    if (digits.length !== 4) return null;
    return digits;
  }

  function dayFromDate(value) {
    const match = String(value || '').match(/^\d{4}-\d{2}-(\d{2})/);
    const day = match ? Number(match[1]) : 0;
    return day >= 1 && day <= 31 ? day : null;
  }

  function brl(cents) {
    if (cents === null || cents === undefined || cents === '') return '';
    const value = Number(cents);
    if (!Number.isFinite(value)) return '';
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value / 100);
  }

  function palette(seed) {
    const n = Math.abs(Number(seed || 0));
    return ((n * 7 + 3) % 8) + 1;
  }

  // Do not derive a color from the institution logo. Users may override the
  // automatically assigned tone with a strictly validated HEX preference.
  function normalizeVisualColor(value) {
    const text = String(value == null ? '' : value).trim();
    if (!text) return null;
    return /^#[0-9a-fA-F]{6}$/.test(text) ? text.toUpperCase() : undefined;
  }

  function gradientStyle(value) {
    const color = normalizeVisualColor(value);
    if (!color) return '';
    const rgb = [1,3,5].map((i) => parseInt(color.slice(i,i+2), 16));
    const tint = (amount) => '#' + rgb.map((channel) => Math.round(channel + (amount > 0 ? 255 - channel : channel) * amount).toString(16).padStart(2, '0')).join('');
    return `--card-a:${tint(-.67)};--card-b:${tint(-.33)};--card-c:${tint(.04)}`;
  }

  function presentCard(card) {
    const last4 = card.effective_last4 || '';
    const creditTotal = Number(card.credit_limit_cents);
    const creditAvailable = Number(card.available_credit_limit_cents);
    const totalKnown = card.pluggy_linked && card.credit_limit_cents != null && Number.isSafeInteger(creditTotal) && creditTotal >= 0;
    // The institution can report a negative available limit when the card has
    // exceeded its credit line. Keep that value; absence is not zero.
    const availableKnown = card.pluggy_linked && card.available_credit_limit_cents != null && Number.isSafeInteger(creditAvailable);
    const availableNegative = availableKnown && creditAvailable < 0;
    const comparable = totalKnown && availableKnown && creditAvailable <= creditTotal;
    const calculatedUsed = comparable ? creditTotal - creditAvailable : null;
    const limitsConsistent = comparable && Number.isSafeInteger(calculatedUsed) && calculatedUsed >= 0;
    const used = limitsConsistent ? calculatedUsed : null;
    const limitExceeded = limitsConsistent && availableNegative;
    // A percentage is undefined for a zero limit with outstanding usage.
    // Keep the actual percentage in the label, but cap the visual bar at 100%.
    const usedPercent = limitsConsistent && creditTotal > 0
      ? Math.round((used / creditTotal) * 10000) / 100
      : (limitsConsistent && used === 0 ? 0 : null);
    const usedBarPercent = limitsConsistent
      ? (creditTotal === 0 && limitExceeded ? 100 : Math.min(100, Math.max(0, usedPercent)))
      : null;
    const dynamicDue = !!card.pluggy_due_date;
    const dynamicClose = !!card.pluggy_closing_date;
    return {
      ...card,
      visual_tone: palette(card.palette_seed || card.id),
      visual_color: normalizeVisualColor(card.visual_color) || '',
      visual_color_style: gradientStyle(card.visual_color),
      masked_number: `XXXX XXXX XXXX ${last4 || 'XXXX'}`,
      display_brand: card.effective_brand || '',
      display_close: (card.close_day || dayFromDate(card.pluggy_closing_date)) ? `Dia ${card.close_day || dayFromDate(card.pluggy_closing_date)}` : 'A definir',
      display_due: (card.due_day || dayFromDate(card.pluggy_due_date)) ? `Dia ${card.due_day || dayFromDate(card.pluggy_due_date)}` : 'A definir',
      close_is_dynamic: dynamicClose,
      due_is_dynamic: dynamicDue,
      available_limit_label: availableKnown ? brl(creditAvailable) : '',
      credit_total_label: totalKnown ? brl(creditTotal) : '',
      credit_used_label: limitsConsistent ? brl(used) : '',
      credit_used_percent: usedPercent,
      credit_used_bar_percent: usedBarPercent,
      credit_available_negative: availableNegative,
      credit_limit_exceeded: limitExceeded,
      credit_limit_overage_label: limitExceeded ? brl(-creditAvailable) : '',
      credit_limit_complete: limitsConsistent,
      credit_limit_inconsistent: totalKnown && availableKnown && !limitsConsistent,
      pluggy_subtitle: card.pluggy_account_name || card.pluggy_level || '',
      holder_name: card.synthetic_card ? (card.name || '') : (card.pluggy_linked ? (card.pluggy_owner_name || '') : ''),
      synthetic_card: !!card.synthetic_card
    };
  }

  // A tabela mensal precisa somente da bandeira efetiva de cada cartao.
  // Nao calcula os detalhes de compartilhamento dos cartoes sinteticos.
  function getMonthCardBrands(userId) {
    return repository.getCardsForPage(userId).map(card => ({
      id: card.id, display_brand: card.effective_brand || ''
    }));
  }

  function getCardsPage(userId) {
    const cards = repository.getCardsForPage(userId).map(presentCard).map((card) => {
      if (!card.synthetic_card || !deps.purchaseSharingService) return card;
      const sharing = deps.purchaseSharingService.getSyntheticCardView(userId, card.id);
      const dueDates = (sharing?.ownerCards || []).map((row) => String(row.effective_due_date || '')).filter(Boolean).sort();
      const due = dueDates[0] || '';
      return { ...card, sharing_details: sharing, display_close: '—', display_due: due ? due.slice(0,10).split('-').reverse().join('/') : 'A definir' };
    });
    return { cards };
  }

  function saveCard(userId, body = {}) {
    const editId = Number(body.edit_id || 0) || null;
    const name = String(body.name || '').trim();
    const dueDay = repository.normalizeDayNumber(body.due_day);
    const closeDay = repository.normalizeDayNumber(body.close_day);
    const brand = repository.normalizeCardBrand(body.brand) || null;
    const last4 = normalizeLast4(body.last4);

    if (!name) {
      return { redirectTo: '/cards', flash: { type: 'error', message: 'Informe o nome do cartão.' } };
    }
    if (last4 === null) {
      return { redirectTo: '/cards', flash: { type: 'error', message: 'O final do cartão deve ter exatamente 4 dígitos.' } };
    }

    if (editId) return updateCard(userId, editId, body);

    if (repository.findCardByNameForUser(userId, name)) {
      return { redirectTo: '/cards', flash: { type: 'error', message: 'Já existe um cartão com esse nome.' } };
    }

    repository.createCard(userId, { name, dueDay, closeDay, brand, last4 });
    return { redirectTo: '/cards', flash: { type: 'success', message: `${name} foi cadastrado na carteira.` } };
  }

  function updateCard(userId, cardIdRaw, body = {}) {
    const cardId = Number(cardIdRaw);
    const currentCard = repository.findCardForEdit(userId, cardId);

    if (!currentCard) {
      return { redirectTo: '/cards', flash: { type: 'error', message: 'Cartão não encontrado.' } };
    }
    if (currentCard.synthetic_card || repository.isSyntheticCard(userId, cardId)) {
      return { redirectTo: '/cards', flash: { type: 'info', message: 'Esse cartão é gerenciado pelo AcerttaPay.' } };
    }

    const submittedColor = body.visual_color_changed === '1'
      ? normalizeVisualColor(body.visual_color)
      : normalizeVisualColor(currentCard.visual_color);
    if (submittedColor === undefined) {
      return { redirectTo: '/cards', flash: { type: 'error', message: 'Escolha uma cor válida para o cartão.' } };
    }
    const name = String(body.name || currentCard.name || '').trim() || currentCard.name;
    if (repository.findCardByNameForUser(userId, name, cardId)) {
      return { redirectTo: '/cards', flash: { type: 'error', message: 'Já existe um cartão com esse nome.' } };
    }

    const manualLast4 = normalizeLast4(body.last4);
    if (!currentCard.pluggy_last4 && manualLast4 === null) {
      return { redirectTo: '/cards', flash: { type: 'error', message: 'O final do cartão deve ter exatamente 4 dígitos.' } };
    }

    repository.updateCard(userId, cardId, {
      name,
      dueDay: currentCard.pluggy_due_date ? currentCard.due_day : repository.normalizeDayNumber(body.due_day),
      closeDay: currentCard.pluggy_closing_date ? currentCard.close_day : repository.normalizeDayNumber(body.close_day),
      brand: currentCard.pluggy_brand ? currentCard.brand : (repository.normalizeCardBrand(body.brand) || null),
      last4: currentCard.pluggy_last4 ? currentCard.last4 : manualLast4,
      visualColor: submittedColor
    });

    return { redirectTo: '/cards', flash: { type: 'success', message: `${name} foi atualizado.` } };
  }

  function toggleCard(userId, cardIdRaw) {
    const cardId = Number(cardIdRaw);
    const card = repository.findCardToggleState(userId, cardId);
    if (!card) return { redirectTo: '/cards', flash: { type: 'error', message: 'Cartão não encontrado.' } };
    if (repository.isSyntheticCard(userId, cardId)) return { redirectTo: '/cards', flash: { type: 'info', message: 'Esse cartão é gerenciado pelo AcerttaPay.' } };

    repository.toggleCard(userId, cardId);
    const becameActive = card.active !== 1;
    if (!becameActive && deps.purchaseSharingService && typeof deps.purchaseSharingService.handleRecipientCardDeactivated === 'function') {
      deps.purchaseSharingService.handleRecipientCardDeactivated(userId, cardId);
    }
    return {
      redirectTo: '/cards',
      flash: {
        type: 'success',
        message: becameActive
          ? `${card.name} foi reativado.`
          : `${card.name} foi pausado. O histórico foi preservado.`
      }
    };
  }

  function deleteCard(userId, cardIdRaw) {
    const cardId = Number(cardIdRaw);
    const card = repository.findCardById(userId, cardId);
    if (!card) return { redirectTo: '/cards', flash: { type: 'error', message: 'Cartão não encontrado.' } };
    if (repository.isSyntheticCard(userId, cardId)) return { redirectTo: '/cards', flash: { type: 'info', message: 'Esse cartão é gerenciado pelo AcerttaPay.' } };

    const usage = repository.getCardUsage(userId, cardId);
    if (usage.has_transactions || usage.has_statements) {
      return {
        redirectTo: '/cards',
        flash: { type: 'info', message: `Não foi possível excluir ${card.name} porque existe histórico vinculado. Pause o cartão para preservá-lo.` }
      };
    }

    if (deps.purchaseSharingService && typeof deps.purchaseSharingService.handleRecipientCardDeactivated === 'function') {
      deps.purchaseSharingService.handleRecipientCardDeactivated(userId, cardId);
    }
    repository.deleteCard(userId, cardId);
    return { redirectTo: '/cards', flash: { type: 'success', message: `${card.name} foi excluído.` } };
  }

  return { getCardsPage, getMonthCardBrands, saveCard, updateCard, toggleCard, deleteCard, presentCard };
}

module.exports = { createCardsService };
