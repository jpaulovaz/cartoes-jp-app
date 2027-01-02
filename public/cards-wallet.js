/* AcerttaPay /cards v8.1.0: search, standard listboxes and contextual editor. */
(() => {
  'use strict';
  const root = document.querySelector('[data-wallet-root]');
  const overlay = document.querySelector('[data-wallet-overlay]');
  if (!root || !overlay) return;

  const cards = Array.from(root.querySelectorAll('[data-wallet-card]'));
  const grid = root.querySelector('[data-wallet-grid]');
  const search = root.querySelector('[data-wallet-search]');
  const origin = root.querySelector('[data-wallet-origin]');
  const sort = root.querySelector('[data-wallet-sort]');
  const statuses = Array.from(root.querySelectorAll('[data-wallet-status]'));
  const count = root.querySelector('[data-wallet-count]');
  const clear = root.querySelector('[data-wallet-clear]');
  const empty = root.querySelector('[data-wallet-no-results]');
  let status = 'all';
  let opener = null;
  let currentPanel = null;

  function normalize(text) {
    return String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim();
  }
  function drawResults() {
    const phrase = normalize(search?.value);
    const source = origin?.value || 'all';
    const ordering = sort?.value || 'linked';
    const shown = cards.filter((card) => {
      const matches = !phrase || normalize(card.dataset.walletName).includes(phrase);
      const allowedStatus = status === 'all' || card.dataset.walletActive === status;
      const allowedOrigin = source === 'all' || card.dataset.walletOrigin === source;
      return matches && allowedStatus && allowedOrigin;
    });
    const byName = (a, b) => String(a.dataset.walletName || '').localeCompare(String(b.dataset.walletName || ''), 'pt-BR', {sensitivity: 'base'});
    shown.sort((a, b) => {
      const category = node => node.dataset.walletOrigin === 'pluggy' ? 0 : (node.dataset.walletOrigin === 'shared' ? 2 : 1);
      const priority = category(a) - category(b);
      if (priority) return priority;
      if (ordering === 'linked') {
        const active = Number(b.dataset.walletActive === 'active') - Number(a.dataset.walletActive === 'active');
        if (active) return active;
      }
      if (ordering === 'due') {
        const d = Number(a.dataset.walletDue || 999) - Number(b.dataset.walletDue || 999);
        if (d) return d;
      }
      if (ordering === 'status') {
        const d = Number(b.dataset.walletActive === 'active') - Number(a.dataset.walletActive === 'active');
        if (d) return d;
      }
      return byName(a, b);
    });
    for (const card of cards) card.hidden = !shown.includes(card);
    for (const card of shown) grid?.append(card);
    if (count) count.textContent = `${shown.length} ${shown.length === 1 ? 'cartão encontrado' : 'cartões encontrados'}`;
    if (empty) empty.hidden = shown.length !== 0 || cards.length === 0;
    if (clear) clear.hidden = !phrase && status === 'all' && source === 'all' && ordering === 'linked';
  }
  search?.addEventListener('input', drawResults);
  origin?.addEventListener('change', drawResults);
  sort?.addEventListener('change', drawResults);
  statuses.forEach((button) => button.addEventListener('click', () => {
    status = button.dataset.walletStatus || 'all';
    statuses.forEach((candidate) => {
      const on = candidate === button;
      candidate.classList.toggle('is-active', on);
      candidate.setAttribute('aria-pressed', String(on));
    });
    drawResults();
  }));
  clear?.addEventListener('click', () => {
    if (search) search.value = '';
    if (origin) {origin.value = 'all'; origin.dispatchEvent(new Event('change', {bubbles:true})); origin.__opRichSync?.();}
    if (sort) {sort.value = 'linked'; sort.dispatchEvent(new Event('change', {bubbles:true})); sort.__opRichSync?.();}
    statuses.find((button) => button.dataset.walletStatus === 'all')?.click();
  });
  drawResults();

  const drawer = overlay.querySelector('[data-wallet-drawer]');
  const panels = Array.from(overlay.querySelectorAll('[data-wallet-panel]'));
  const title = overlay.querySelector('[data-wallet-drawer-title]');
  const description = overlay.querySelector('[data-wallet-drawer-desc]');
  function closeEditor() {
    if (overlay.hidden) return;
    window.closeOpRichSelectMenus?.();
    overlay.hidden = true;
    panels.forEach((panel) => panel.hidden = true);
    document.body.classList.remove('ap-wallet-modal-open');
    currentPanel = null;
    if (opener instanceof HTMLElement) opener.focus({preventScroll:true});
    opener = null;
  }
  function openEditor(id, source) {
    const panel = panels.find((candidate) => candidate.dataset.walletPanel === String(id));
    if (!panel) return;
    opener = source || document.activeElement;
    panels.forEach((candidate) => candidate.hidden = candidate !== panel);
    currentPanel = panel;
    if (title) title.textContent = id === 'add' ? 'Adicionar cartão' : (panel.querySelector('[data-wallet-map-form]') ? 'Vincular cartões' : 'Editar cartão');
    if (description) description.textContent = id === 'add' ? 'Novo cartão' : (panel.querySelector('[data-wallet-map-form]') ? 'Cartões recebidos' : 'Dados e situação do cartão');
    overlay.hidden = false;
    document.body.classList.add('ap-wallet-modal-open');
    drawer?.focus({preventScroll:true});
  }
  document.querySelectorAll('[data-wallet-add]').forEach((button) => button.addEventListener('click', () => openEditor('add', button)));
  root.querySelectorAll('[data-card-flip-open]').forEach((button) => button.addEventListener('click', () => {
    const card = button.closest('[data-wallet-card]');
    if (card?.dataset.walletId) openEditor(card.dataset.walletId, button);
  }));
  overlay.querySelectorAll('[data-wallet-close]').forEach((button) => button.addEventListener('click', closeEditor));
  document.addEventListener('keydown', (event) => {
    if (overlay.hidden) return;
    if (event.key === 'Escape') {event.preventDefault(); closeEditor(); return;}
    if (event.key !== 'Tab') return;
    const focusables = Array.from(currentPanel?.querySelectorAll('input:not([type="hidden"]):not([disabled]),button:not([disabled]),select:not([disabled]),a[href]') || [])
      .filter((node) => node.getClientRects().length > 0);
    const closeButton = overlay.querySelector('.ap-wallet-close');
    if (closeButton) focusables.unshift(closeButton);
    if (!focusables.length) return;
    const first = focusables[0], last = focusables[focusables.length-1];
    if (event.shiftKey && document.activeElement === first) {event.preventDefault(); last.focus();}
    else if (!event.shiftKey && document.activeElement === last) {event.preventDefault(); first.focus();}
  });

  // The save button belongs to the edit form via its `form` attribute, but
  // lives outside the <form>. The global submit indicator only sees descendants.
  // Keep the normal POST/redirect; change only the immediate visual feedback.
  const editForms = Array.from(overlay.querySelectorAll('[data-wallet-edit-form]'));
  function restoreSaveButton(form) {
    const panel = form.closest('[data-wallet-panel]');
    const button = panel?.querySelector('[data-wallet-save]');
    if (!button) return;
    form.dataset.walletSubmitting = '0';
    button.disabled = false;
    button.classList.remove('is-saving');
    button.removeAttribute('aria-busy');
    button.textContent = button.dataset.walletSaveOriginal || 'Salvar alterações';
    delete button.dataset.walletSaveOriginal;
  }
  editForms.forEach((form) => {
    form.addEventListener('submit', (event) => {
      if (event.defaultPrevented) return;
      if (form.dataset.walletSubmitting === '1') {
        event.preventDefault(); // A second Enter must not send a second POST.
        return;
      }
      const button = form.closest('[data-wallet-panel]')?.querySelector('[data-wallet-save]');
      if (!button) return;
      form.dataset.walletSubmitting = '1';
      button.dataset.walletSaveOriginal = button.textContent;
      button.classList.add('is-saving');
      button.setAttribute('aria-busy', 'true');
      button.innerHTML = '<span class="ap-wallet-save-spinner" aria-hidden="true"></span><span role="status">Salvando alterações…</span>';
      button.disabled = true;
    });
  });
  // Browsers may restore the old DOM through the back-forward cache.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) editForms.forEach(restoreSaveButton);
  });

  // Gradient variables are preview-only until the existing authorized update
  // route persists the validated color. NULL/empty restores auto-assigned tone.
  function gradient(hex) {
    if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return null;
    const rgb = [1,3,5].map((i) => parseInt(hex.slice(i,i+2),16));
    const tint = (amount) => '#' + rgb.map((value) => Math.round(value + (amount > 0 ? 255-value : value)*amount).toString(16).padStart(2,'0')).join('');
    return [tint(-.67),tint(-.33),tint(.04)];
  }
  panels.forEach((panel) => {
    const colors = panel.querySelector('[data-wallet-colors]');
    if (!colors) return;
    const input = panel.querySelector('[data-wallet-color-input]');
    const changed = panel.querySelector('[data-wallet-color-changed]');
    const preview = panel.querySelector('[data-wallet-preview]');
    const face = preview?.querySelector('.op-credit-card-front');
    const defaultStyle = face?.getAttribute('style') || '';
    const swatches = Array.from(panel.querySelectorAll('[data-wallet-color]'));
    function setColor(hex) {
      if (!input || !changed || !face) return;
      const valid = hex === '' || gradient(hex) !== null;
      if (!valid) return;
      changed.value = '1';
      input.value = hex.toUpperCase();
      face.style.removeProperty('--card-a');
      face.style.removeProperty('--card-b');
      face.style.removeProperty('--card-c');
      if (hex === '') face.setAttribute('style', defaultStyle.replace(/--card-[abc]:#[0-9a-fA-F]{6};?/g,''));
      else {
        const [a,b,c] = gradient(hex);
        face.style.setProperty('--card-a',a);
        face.style.setProperty('--card-b',b);
        face.style.setProperty('--card-c',c);
      }
      swatches.forEach((swatch) => swatch.setAttribute('aria-pressed',String(swatch.dataset.walletColor.toUpperCase()===input.value)));
    }
    swatches.forEach((swatch) => swatch.addEventListener('click', () => setColor(swatch.dataset.walletColor || '')));
    panel.querySelector('[data-wallet-color-custom]')?.addEventListener('input', (event) => setColor(event.target.value || ''));
    panel.querySelector('[data-wallet-color-auto]')?.addEventListener('click', () => setColor(''));
  });
})();
