const { createCardsRepository } = require('../repositories/cards.repository');
const { createCardsAsyncRepository, normalizeSafeId } = require('../repositories/cardsAsync.repository');

function createCardsService(deps = {}) {
  const repository = deps.repository || (deps.db ? createCardsRepository(deps) : null);
  const asyncRepository = deps.asyncRepository || (deps.persistence ? createCardsAsyncRepository(deps) : null);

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
    if (typeof cents === 'bigint' || (typeof cents === 'string' && /^-?\d+$/.test(cents))) {
      const amount = BigInt(cents), negative = amount < 0n, abs = negative ? -amount : amount;
      const integer = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(abs / 100n);
      return `${negative ? '-' : ''}R$\u00a0${integer},${String(abs % 100n).padStart(2, '0')}`;
    }
    const value = Number(cents);
    if (!Number.isSafeInteger(value)) return '';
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
      available_limit_label: card.pluggy_linked ? brl(card.available_credit_limit_cents) : '',
      pluggy_subtitle: card.pluggy_account_name || card.pluggy_level || '',
      holder_name: card.synthetic_card ? (card.name || '') : (card.pluggy_linked ? (card.pluggy_owner_name || '') : ''),
      synthetic_card: !!card.synthetic_card
    };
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

  // E08-F: fluxo opt-in que usa apenas o contrato Promise do repository.
  // Mantem regras do servico legado, inclusive bloqueio de cartao sintetico,
  // protecao de campos Pluggy e notificacao apos desativacao.
  async function getCardsPageAsync(userId) {
    if (!asyncRepository) return getCardsPage(userId);
    const rows = await asyncRepository.getCardsForPage(userId);
    const cards = [];
    for (const row of rows) {
      const card = presentCard(row);
      if (card.synthetic_card && deps.purchaseSharingService) {
        // Projecoes do compartilhamento ainda sao SQLite-only. Nunca misturar
        // uma leitura em MariaDB com uma service ligada ao outro banco.
        if (deps.persistence?.engine === 'mariadb') throw new Error('CARDS_SHARING_ENGINE_UNAVAILABLE');
        const sharing = deps.purchaseSharingService.getSyntheticCardView(userId,card.id);
        const dueDates = (sharing?.ownerCards || []).map(x => String(x.effective_due_date || '')).filter(Boolean).sort();
        const due = dueDates[0] || '';
        cards.push({...card,sharing_details:sharing,display_close:'—',
          display_due:due ? due.slice(0,10).split('-').reverse().join('/') : 'A definir'});
      } else cards.push(card);
    }
    return {cards};
  }

  async function saveCardAsync(userId, body = {}) {
    if (!asyncRepository) return saveCard(userId,body);
    if (body.edit_id) {
      const editId = normalizeSafeId(body.edit_id);
      return editId ? updateCardAsync(userId,editId,body) : {
        redirectTo:'/cards',flash:{type:'error',message:'Cartão inválido.'}};
    }
    const name = String(body.name || '').trim();
    const dueDay = asyncRepository.normalizeDayNumber(body.due_day);
    const closeDay = asyncRepository.normalizeDayNumber(body.close_day);
    const brand = asyncRepository.normalizeCardBrand(body.brand) || null;
    const last4 = normalizeLast4(body.last4);
    if (!name) return {redirectTo:'/cards',flash:{type:'error',message:'Informe o nome do cartão.'}};
    if (last4 === null) return {redirectTo:'/cards',flash:{type:'error',message:'O final do cartão deve ter exatamente 4 dígitos.'}};
    if (await asyncRepository.findCardByNameForUser(userId,name)) {
      return {redirectTo:'/cards',flash:{type:'error',message:'Já existe um cartão com esse nome.'}};
    }
    const result = await asyncRepository.createCard(userId,{name,dueDay,closeDay,brand,last4});
    if (Number(result.changes) !== 1) throw new Error('CARDS_ASYNC_INSERT_UNCONFIRMED');
    return {redirectTo:'/cards',flash:{type:'success',message:`${name} foi cadastrado na carteira.`}};
  }

  async function updateCardAsync(userId,cardIdRaw,body={}) {
    if (!asyncRepository) return updateCard(userId,cardIdRaw,body);
    const cardId = normalizeSafeId(cardIdRaw);
    const currentCard = cardId ? await asyncRepository.findCardForEdit(userId,cardId) : null;
    if (!currentCard) return {redirectTo:'/cards',flash:{type:'error',message:'Cartão não encontrado.'}};
    if (currentCard.synthetic_card || await asyncRepository.isSyntheticCard(userId,cardId)) {
      return {redirectTo:'/cards',flash:{type:'info',message:'Esse cartão é gerenciado pelo AcerttaPay.'}};
    }
    const submittedColor = body.visual_color_changed === '1'
      ? normalizeVisualColor(body.visual_color)
      : normalizeVisualColor(currentCard.visual_color);
    if (submittedColor === undefined) return {redirectTo:'/cards',flash:{type:'error',message:'Escolha uma cor válida para o cartão.'}};
    const name = String(body.name || currentCard.name || '').trim() || currentCard.name;
    if (await asyncRepository.findCardByNameForUser(userId,name,cardId)) {
      return {redirectTo:'/cards',flash:{type:'error',message:'Já existe um cartão com esse nome.'}};
    }
    const manualLast4 = normalizeLast4(body.last4);
    if (!currentCard.pluggy_last4 && manualLast4 === null) {
      return {redirectTo:'/cards',flash:{type:'error',message:'O final do cartão deve ter exatamente 4 dígitos.'}};
    }
    const result = await asyncRepository.updateCard(userId,cardId,{
      name,
      dueDay:currentCard.pluggy_due_date ? currentCard.due_day : asyncRepository.normalizeDayNumber(body.due_day),
      closeDay:currentCard.pluggy_closing_date ? currentCard.close_day : asyncRepository.normalizeDayNumber(body.close_day),
      brand:currentCard.pluggy_brand ? currentCard.brand : asyncRepository.normalizeCardBrand(body.brand) || null,
      last4:currentCard.pluggy_last4 ? currentCard.last4 : manualLast4,
      visualColor:submittedColor
    });
    if (Number(result.changes) !== 1) throw new Error('CARDS_ASYNC_UPDATE_UNCONFIRMED');
    return {redirectTo:'/cards',flash:{type:'success',message:`${name} foi atualizado.`}};
  }

  async function toggleCardAsync(userId,cardIdRaw) {
    if (!asyncRepository) return toggleCard(userId,cardIdRaw);
    const cardId = normalizeSafeId(cardIdRaw);
    const card = cardId ? await asyncRepository.findCardToggleState(userId,cardId) : null;
    if (!card) return {redirectTo:'/cards',flash:{type:'error',message:'Cartão não encontrado.'}};
    if (await asyncRepository.isSyntheticCard(userId,cardId)) {
      return {redirectTo:'/cards',flash:{type:'info',message:'Esse cartão é gerenciado pelo AcerttaPay.'}};
    }
    // Nao efetuar DML MariaDB se houver side effects locais SQLite
    // de compartilhamento ainda nao transacionados no mesmo motor.
    if (deps.persistence?.engine === 'mariadb' && deps.purchaseSharingService) {
      throw new Error('CARDS_SHARING_ENGINE_UNAVAILABLE');
    }
    const result = await asyncRepository.toggleCard(userId,cardId);
    if (Number(result.changes) !== 1) throw new Error('CARDS_ASYNC_TOGGLE_UNCONFIRMED');
    const becameActive = Number(card.active) !== 1;
    if (!becameActive && typeof deps.purchaseSharingService?.handleRecipientCardDeactivated === 'function') {
      deps.purchaseSharingService.handleRecipientCardDeactivated(userId,cardId);
    }
    return {redirectTo:'/cards',flash:{type:'success',message:becameActive
      ? `${card.name} foi reativado.` : `${card.name} foi pausado. O histórico foi preservado.`}};
  }

  async function deleteCardAsync(userId,cardIdRaw) {
    // Nao colocar await dentro de db.transaction() do SQLite. Mantem
    // transacao e chamadas de sharing ja homologadas no caminho legado.
    if (!asyncRepository || deps.persistence?.engine !== 'mariadb') return deleteCard(userId,cardIdRaw);
    const cardId = normalizeSafeId(cardIdRaw);
    const current = cardId ? await asyncRepository.findCardById(userId,cardId) : null;
    if (!current) return {redirectTo:'/cards',flash:{type:'error',message:'Cartão não encontrado.'}};
    // Share/Pluggy ainda nao sao multi-engine: exclusao fail closed.
    if (deps.purchaseSharingService) throw new Error('CARDS_SHARING_ENGINE_UNAVAILABLE');
    const outcome = await asyncRepository.deleteCardTransactional(userId,cardId);
    if (outcome.status === 'synthetic') return {redirectTo:'/cards',flash:{type:'info',message:'Esse cartão é gerenciado pelo AcerttaPay.'}};
    if (outcome.status === 'not_found') return {redirectTo:'/cards',flash:{type:'error',message:'Cartão não encontrado.'}};
    if (outcome.status === 'has_history') return {redirectTo:'/cards',flash:{type:'info',message:`Não foi possível excluir ${current.name} porque existe histórico vinculado. Pause o cartão para preservá-lo.`}};
    return {redirectTo:'/cards',flash:{type:'success',message:`${current.name} foi excluído.`}};
  }

  return { getCardsPage, saveCard, updateCard, toggleCard, deleteCard, presentCard,
    getCardsPageAsync,saveCardAsync,updateCardAsync,toggleCardAsync,deleteCardAsync };

}

module.exports = { createCardsService };
