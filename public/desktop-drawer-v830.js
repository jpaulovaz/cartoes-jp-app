/* 8.3.0: Desktop exit animation before delegating to the existing close action.
   Does not change mobile sheets, submit handlers, or modal state ownership. */
(() => {
  'use strict';
  const roots = '[data-ap-form-sheet],.ap-settings-prototype .modal-overlay.ap-form-sheet,.op-month-recurring-modal.ap-form-sheet,.ap-of-duplicate-dialog.ap-form-sheet,#ac-finance-drawer,[data-wallet-overlay]';
  const closes = '[data-contact-modal-close],[data-profile-photo-modal-close],[data-manual-modal-close],[data-month-sheet-close],[data-month-recurring-close],[data-monthly-email-close],[data-pluggy-add-close],[data-institution-name-close],[data-reconcile-close],[data-action="close-modal"],[data-finance-dismiss],[data-wallet-close],[aria-label="Fechar revisão"]';
  const backdrops = '[data-month-sheet-backdrop],[data-month-recurring-backdrop],[data-wallet-close].ap-wallet-shade,[data-finance-dismiss].ac-finance-shade';
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const desktop = () => matchMedia('(min-width:768px)').matches && !document.body.classList.contains('op-device-phone');
  const visible = root => root && root.isConnected && !root.hidden && !root.classList.contains('hidden') && root.getAttribute('aria-hidden') !== 'true' && getComputedStyle(root).display !== 'none';
  const releasing = new WeakSet();
  function closeWithMotion(root, action) {
    if (!desktop() || reduced() || !visible(root) || releasing.has(root) || root.classList.contains('ap-desktop-drawer-leaving')) return false;
    root.classList.add('ap-desktop-drawer-leaving');
    window.setTimeout(() => {
      releasing.add(root);
      root.classList.remove('ap-desktop-drawer-leaving');
      try { action(); } finally { releasing.delete(root); }
    }, 230);
    return true;
  }
  document.addEventListener('click', event => {
    if (!desktop() || reduced() || !(event.target instanceof Element)) return;
    const target = event.target.closest(`${closes},${backdrops}`);
    if (!target || target.disabled) return;
    const root = target.closest(roots);
    if (!root || releasing.has(root)) return;
    if (closeWithMotion(root, () => target.click()) || root.classList.contains('ap-desktop-drawer-leaving')) {
      event.preventDefault(); event.stopImmediatePropagation();
    }
  }, true);
  document.addEventListener('keydown', event => {
    if (!desktop() || reduced() || event.key !== 'Escape' || event.defaultPrevented) return;
    // Let select popovers, confirmation dialogs and nested picklists own Escape.
    if (document.querySelector('#ac-finance-confirm:not([hidden]),[role="listbox"][aria-expanded="true"]')) return;
    const root = [...document.querySelectorAll(roots)].reverse().find(visible);
    if (!root || releasing.has(root)) return;
    const close = root.querySelector(closes);
    if (!close) return;
    if (closeWithMotion(root, () => close.click()) || root.classList.contains('ap-desktop-drawer-leaving')) {
      event.preventDefault();event.stopImmediatePropagation();
    }
  }, true);
})();
