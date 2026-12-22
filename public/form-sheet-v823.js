/* AcerttaPay 8.2.3 - shared mobile page navigation for approved dialogs.
   DOM-only enhancement: no modification to form submission, persistence or access checks. */
(() => {
  'use strict';
  const route = location.pathname;
  // The unified action dialog is global: only the explicitly approved pages opt in.
  const allowed = /^(?:\/month(?:\/|$)|\/detalhamento(?:\/|$)|\/geral(?:\/|$)|\/people(?:\/|$)|\/settings(?:\/|$)|\/cards(?:\/|$)|\/pluggy(?:\/|$))/.test(route);
  const technical = /^\/pluggy\/items\/[^/]+\/diagnostico(?:\/|$)/.test(route);
  if (allowed && !technical) document.body.classList.add('ap-form-v823-scope');
  if (!allowed || technical) return;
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
  const observed = new WeakSet();
  const mobile = () => window.matchMedia('(max-width: 767px)').matches || document.body.classList.contains('op-device-phone');
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isVisible = (root) => root.isConnected && !root.hidden &&
    !root.classList.contains('hidden') && root.getAttribute('aria-hidden') !== 'true';
  function closeControl(root, nav) {
    // Only original dismiss controls; never fake a save/submit or bypass a busy state.
    const choices = [...root.querySelectorAll(closeSelector)].filter(el =>
      !nav.contains(el) && !el.disabled && !el.hidden &&
      !el.classList.contains('hidden') && getComputedStyle(el).display !== 'none');
    return choices[0] || (root.matches('[data-bank-activation-prompt]') ? root.querySelector('a[href^="/pluggy/items/"]') : null);
  }
  function enhance(root) {
    if (!root || observed.has(root)) return;
    const panel = root.matches('.ap-of-duplicate-dialog')
      ? root.querySelector('.ap-form-sheet__panel')
      : root.querySelector('.ap-form-sheet__panel,.ac-finance-drawer,.ap-wallet-drawer');
    if (!panel) return;
    observed.add(root);
    if (panel.querySelector('.ap-form-sheet__mobile-nav')) return;
    const nav = document.createElement('div');
    nav.className = 'ap-form-sheet__mobile-nav';
    nav.innerHTML = '<button type="button" class="ap-form-sheet__mobile-back" aria-label="Voltar" data-ap-mobile-back><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg><span>Voltar</span></button>';
    panel.insertBefore(nav,panel.firstChild);
    const back = nav.querySelector('button');
    let leaving = false;
    back.addEventListener('click', () => {
      if (leaving || !mobile() || !isVisible(root)) return;
      const closer = closeControl(root,nav);
      if (!closer) return; // Do not silently discard an unclosable step.
      // Reconciliation disables its original Close while a request is processing.
      if (root.matches('[data-reconcile-modal]') && root.querySelector('[data-reconcile-progress]:not(.hidden)')) return;
      if (reduced()) { closer.click(); return; }
      leaving = true;back.disabled = true;panel.classList.add('ap-form-sheet__panel--leaving');
      window.setTimeout(() => {
        panel.classList.remove('ap-form-sheet__panel--leaving');
        closer.click();
        leaving = false;back.disabled = false;
      }, 195);
    });
  }
  const scan = (node) => {
    if (!(node instanceof Element)) return;
    if (node.matches(rootSelector)) enhance(node);
    node.querySelectorAll(rootSelector).forEach(enhance);
  };
  scan(document.body);
  // Settings panels and the purchase editor are created after the page loads.
  const observer = new MutationObserver(mutations => {
    for (const entry of mutations) {
      for (const node of entry.addedNodes) scan(node);
    }
  });
  observer.observe(document.body,{childList:true,subtree:true});
  window.addEventListener('pagehide',()=>observer.disconnect(),{once:true});
})();
