/* AcerttaPay 8.2.5 — presentation only.
   Reuses the original form, its validation, submission and close controls.
   On Mobile/PWA, approved dialogs use the native Nova compra bottom-sheet look. */
(() => {
  'use strict';
  const route = location.pathname;
  const approved = /^(?:\/month(?:\/|$)|\/detalhamento(?:\/|$)|\/geral(?:\/|$)|\/people(?:\/|$)|\/settings(?:\/|$)|\/cards(?:\/|$)|\/pluggy(?:\/|$))/.test(route);
  const technical = /^\/pluggy\/items\/[^/]+\/diagnostico(?:\/|$)/.test(route);
  if (!approved || technical) return;
  document.body.classList.add('ap-form-v823-scope');

  const rootSelector = '[data-ap-form-sheet],.ap-settings-prototype .modal-overlay.ap-form-sheet,.op-month-recurring-modal.ap-form-sheet,.ap-of-duplicate-dialog.ap-form-sheet,#ac-finance-drawer,[data-wallet-overlay]';
  const closeSelector = [
    '[data-contact-modal-close]','[data-profile-photo-modal-close]',
    '[data-manual-modal-close]','[data-month-sheet-close]',
    '[data-month-recurring-close]','[data-monthly-email-close]',
    '[data-pluggy-add-close]','[data-institution-name-close]',
    '[data-reconcile-close]','[data-action="close-modal"]',
    '[data-finance-dismiss]','[data-wallet-close]',
    '[aria-label="Fechar revisão"]'
  ].join(',');
  const tracked = new WeakMap();
  const addClass = (node,name) => {if(!node.classList.contains(name)) node.classList.add(name);};
  const mobile = () => window.matchMedia('(max-width: 767px)').matches ||
    document.body.classList.contains('op-device-phone') || document.documentElement.classList.contains('op-device-phone');
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const visible = root => root.isConnected && !root.hidden &&
    !root.classList.contains('hidden') && root.getAttribute('aria-hidden') !== 'true';
  const kindOf = root => {
    if (root.matches('[data-month-sheet-root]')) return 'month';
    if (root.matches('[data-manual-modal]')) return 'purchase';
    if (root.matches('#contactModal')) return 'contact';
    if (root.matches('#profilePhotoCropModal')) return 'photo';
    if (root.matches('[data-reconcile-modal]')) return 'reconcile';
    if (root.matches('.ap-settings-prototype .modal-overlay.ap-form-sheet')) return 'settings';
    if (root.matches('[data-pluggy-add-modal]')) return 'institution';
    if (root.matches('.ap-of-duplicate-dialog')) return 'duplicate';
    if (root.matches('#ac-finance-drawer')) return 'finance';
    if (root.matches('[data-wallet-overlay]')) return 'cards';
    if (root.matches('[data-bank-activation-prompt]')) return 'bank';
    return 'form';
  };
  const panelOf = root => root.querySelector('.ap-form-sheet__panel,.ac-finance-drawer,.ap-wallet-drawer');
  function prepareHeader(panel) {
    const existing = panel.querySelector(':scope > header,:scope > .dialog-top,:scope > [data-month-sheet-header],:scope > .ap-wallet-drawer-head,:scope > .ap-of-dialog-heading');
    const first = panel.firstElementChild;
    const header = existing || (first && first.querySelector('h2,h3,h4') &&
      first.querySelector(closeSelector) ? first : null);
    if (header) addClass(header,'ap-pwa-heading');
    const close = panel.querySelector(closeSelector);
    if (close) {
      addClass(close,'ap-pwa-close');
      if (!close.querySelector('svg') && !/[×✕✖x]/.test(close.textContent.trim())) {
        addClass(close,'ap-pwa-close--text');
      }
      // Existing accessible name remains in place, even if the visual label is X.
    }
    return close;
  }
  function markActions(panel, canClose) {
    if (!panel) return;
    // Never remove actions or listeners; only give buttons their Mobile presentation.
    const actionContainers = panel.querySelectorAll(
      '[data-month-sheet-actions],.ac-finance-dialog-actions,.ap-wallet-sticky-actions,.dialog-actions,.ap-of-dialog-actions');
    actionContainers.forEach(container => {
      container.querySelectorAll('button').forEach(button => {
        const label = (button.textContent || '').trim().replace(/\s+/g,' ');
        const isCancel = button.type === 'button' && /^cancelar$/i.test(label);
        if (isCancel && canClose) addClass(button,'ap-pwa-secondary-cancel');
        else if (button.classList.contains('ap-pwa-secondary-cancel')) button.classList.remove('ap-pwa-secondary-cancel');
        const danger = /(^|\s)(?:bg-red-600|danger|destructive)(\s|$)/.test(button.className) ||
          /^(?:excluir|remover|apagar)/i.test(label);
        if (danger) addClass(button,'ap-pwa-danger-action');
        if (!isCancel && !button.matches(closeSelector) &&
            (button.type === 'submit' || /(?:primary|success|confirm)/.test(button.className) ||
             container.matches('[data-month-sheet-actions]') && container.querySelectorAll('button:not(.ap-pwa-secondary-cancel)').length === 1)) {
          addClass(button,'ap-pwa-primary-action');
        }
      });
    });
  }
  function enhance(root) {
    if (!root) return;
    const panel = panelOf(root);
    if (!panel) return;
    const prior = tracked.get(root);
    // Month editor recreates its className on every open: restore presentation.
    if (prior?.panel === panel) {
      addClass(panel,'ap-pwa-sheet');
      const close = prepareHeader(panel);
      markActions(panel,!!close);
      return;
    }
    panel.classList.add('ap-pwa-sheet');
    panel.dataset.apPwaKind = kindOf(root);
    // Remove the extra Voltar bar from the old 8.2.3 migration, if present.
    panel.querySelector(':scope > .ap-form-sheet__mobile-nav')?.remove();
    const closer = prepareHeader(panel);
    markActions(panel,!!closer);
    const state = {panel,leaving:false,releasing:false};
    tracked.set(root,state);
    root.addEventListener('click',event => {
      if (state.releasing || state.leaving || !mobile() || reduced() || !visible(root)) return;
      const target = event.target instanceof Element && event.target.closest(closeSelector);
      if (!target || !root.contains(target) || target.disabled) return;
      if (root.matches('[data-reconcile-modal]') && root.querySelector('[data-reconcile-progress]:not(.hidden)')) return;
      // Exit first; then run the exact original handler. Never simulate submit/save.
      event.preventDefault();event.stopImmediatePropagation();
      state.leaving = true;
      panel.classList.add('ap-form-sheet__panel--leaving');
      window.setTimeout(() => {
        panel.classList.remove('ap-form-sheet__panel--leaving');
        state.releasing = true;
        try { target.click(); } finally { state.releasing = false;state.leaving = false; }
      },195);
    },true);
  }
  const scan = node => {
    if (!(node instanceof Element)) return;
    if (node.matches(rootSelector)) enhance(node);
    node.querySelectorAll(rootSelector).forEach(enhance);
  };
  scan(document.body);
  const observer = new MutationObserver(changes => {
    const roots = new Set();
    for (const change of changes) {
      if (change.type === 'attributes') {
        // Only /month recreates panel/header classes while opening. Ignore all
        // other UI class changes to avoid observing unrelated page animations.
        if (!change.target.matches('[data-month-sheet-surface],[data-month-sheet-header]')) continue;
        const root = change.target.closest(rootSelector);
        if (root) roots.add(root);
      } else {
        for (const node of change.addedNodes) {
          if (!(node instanceof Element)) continue;
          if (node.matches(rootSelector)) roots.add(node);
          node.querySelectorAll(rootSelector).forEach(root => roots.add(root));
          const root = node.closest(rootSelector);
          if (root) roots.add(root);
        }
      }
    }
    roots.forEach(enhance);
  });
  observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});
  window.addEventListener('pagehide',()=>observer.disconnect(),{once:true});
})();
