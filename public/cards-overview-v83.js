'use strict';
// Interações apenas visuais. Valores, status, permissões e links vêm do backend.
(() => {
  const page = document.querySelector('[data-c83-page]');
  if (!page) return;
  const grid = page.querySelector('[data-c83-grid]');
  const empty = page.querySelector('[data-c83-empty]');
  const order = page.querySelector('[data-c83-order]');
  const filters = [...page.querySelectorAll('[data-c83-filter]')];
  const cards = [...page.querySelectorAll('[data-c83-card]')];
  const overlay = page.querySelector('[data-c83-overlay]');
  const sheet = overlay?.querySelector('.sheet');
  const sheetTitle = overlay?.querySelector('[data-c83-sheet-title]');
  const body = overlay?.querySelector('[data-c83-sheet-body]');
  const foot = overlay?.querySelector('[data-c83-sheet-foot]');
  const close = overlay?.querySelector('[data-c83-close]');
  let filter = 'all';
  let lastFocus = null;
  let previousOverflow = '';

  function updateView() {
    const field = order?.value || 'due';
    const sorted = [...cards].sort((a, b) => {
      if (field === 'amount') {
        return Number(b.dataset.c83Amount || 0) - Number(a.dataset.c83Amount || 0);
      }
      if (field === 'name') {
        return String(a.dataset.c83Name || '').localeCompare(String(b.dataset.c83Name || ''), 'pt-BR', { sensitivity: 'base' });
      }
      const left = String(a.dataset.c83Due || '9999-12-31');
      const right = String(b.dataset.c83Due || '9999-12-31');
      return left.localeCompare(right) || String(a.dataset.c83Name || '').localeCompare(String(b.dataset.c83Name || ''), 'pt-BR');
    });
    // Reordenar os elementos existentes mantém handlers e dados no DOM.
    const fragment = document.createDocumentFragment();
    sorted.forEach(card => {
      const isPaid = card.dataset.c83Status === 'paid';
      card.hidden = (filter === 'paid' && !isPaid) || (filter === 'pending' && isPaid);
      fragment.appendChild(card);
    });
    grid?.appendChild(fragment);
    filters.forEach(button => button.setAttribute('aria-pressed', button.dataset.c83Filter === filter ? 'true' : 'false'));
    if (empty) empty.hidden = cards.some(card => !card.hidden);
  }

  function openCard(cardId, trigger) {
    if (!overlay || !body || !foot || !sheetTitle || !sheet) return;
    const row = cards.find(card => card.dataset.c83Card === cardId);
    const detail = [...page.querySelectorAll('template[data-c83-template]')].find(template => template.dataset.c83Template === cardId);
    const actions = [...page.querySelectorAll('template[data-c83-actions]')].find(template => template.dataset.c83Actions === cardId);
    if (!row || !detail || !actions) return;
    lastFocus = trigger || document.activeElement;
    body.replaceChildren(detail.content.cloneNode(true));
    foot.replaceChildren(actions.content.cloneNode(true));
    sheetTitle.textContent = row.dataset.c83Name || 'Detalhes do cartão';
    previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    overlay.hidden = false;
    close?.focus();
  }

  function closeCard() {
    if (!overlay || overlay.hidden) return;
    overlay.hidden = true;
    document.body.style.overflow = previousOverflow;
    body?.replaceChildren();
    foot?.replaceChildren();
    if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
    lastFocus = null;
  }

  page.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const filterButton = target.closest('[data-c83-filter]');
    if (filterButton) {
      filter = filterButton.dataset.c83Filter || 'all';
      updateView();
      return;
    }
    if (target.closest('[data-c83-reset]')) {
      filter = 'all';
      updateView();
      return;
    }
    const openButton = target.closest('[data-c83-open]');
    if (openButton) {
      openCard(openButton.dataset.c83Open, openButton);
      return;
    }
    if (target.closest('[data-c83-close]') || target === overlay) closeCard();
  });

  page.addEventListener('keydown', event => {
    if (!overlay || overlay.hidden) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeCard();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusables = [...sheet.querySelectorAll('a[href],button:not([disabled]),select:not([disabled]),[tabindex="0"]')].filter(el => !el.hidden && el.getClientRects().length);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
  order?.addEventListener('change', updateView);
  updateView();
})();
