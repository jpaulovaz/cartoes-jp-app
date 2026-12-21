/* Accordions use only read-only UI state. Financial decisions are submitted to
   the existing authenticated + CSRF-validated controller. */
(function () {
  'use strict';
  const root = document.querySelector('[data-duplicate-root]');
  if (!root) return;
  const items = [...root.querySelectorAll('[data-duplicate-item]')];
  root.querySelectorAll('[data-duplicate-avatar-image]').forEach((image) => {
    image.addEventListener('error', () => { image.hidden = true; });
    if (image.complete && image.naturalWidth === 0) image.hidden = true;
  });
  function expand(target, focusCandidate) {
    items.forEach((item) => {
      const opened = item === target;
      item.classList.toggle('is-open', opened);
      const detail = item.querySelector('[data-duplicate-detail]');
      const toggle = item.querySelector('[data-duplicate-toggle]');
      if (detail) detail.hidden = !opened;
      if (toggle) {
        toggle.setAttribute('aria-expanded', opened ? 'true' : 'false');
        const purchase = item.querySelector('.ap-duplicate-purchase__info strong')?.textContent || 'a compra';
        const sender = item.querySelector('.ap-duplicate-sender strong')?.textContent || 'um contato';
        toggle.setAttribute('aria-label', `${opened ? 'Recolher' : 'Expandir'} revisão de ${purchase} enviada por ${sender}`);
      }
    });
    if (focusCandidate) {
      const candidate = target.querySelector('input[name="candidate_txn_id"]:checked')
        || target.querySelector('input[name="candidate_txn_id"]');
      if (candidate) candidate.focus({ preventScroll: true });
      target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }
  root.addEventListener('click', (event) => {
    const toggle = event.target.closest('[data-duplicate-toggle]');
    if (toggle) {
      const item = toggle.closest('[data-duplicate-item]');
      if (!item) return;
      // The active purchase is never replaced by a different purchase without
      // an explicit click in its own row.
      if (item.classList.contains('is-open')) {
        item.classList.remove('is-open');
        const detail = item.querySelector('[data-duplicate-detail]');
        if (detail) detail.hidden = true;
        toggle.setAttribute('aria-expanded', 'false');
        const purchase = item.querySelector('.ap-duplicate-purchase__info strong')?.textContent || 'a compra';
        const sender = item.querySelector('.ap-duplicate-sender strong')?.textContent || 'um contato';
        toggle.setAttribute('aria-label', `Expandir revisão de ${purchase} enviada por ${sender}`);
      } else expand(item, false);
      return;
    }
    const replace = event.target.closest('[data-open-replacement]');
    if (replace) {
      const item = replace.closest('[data-duplicate-item]');
      if (item) expand(item, true);
    }
  });
  root.addEventListener('click', (event) => {
    const replaceSubmit = event.target.closest('button[data-confirm-replacement]');
    if (!replaceSubmit) return;
    const form = replaceSubmit.form;
    const candidate = form?.querySelector('input[name="candidate_txn_id"]:checked');
    if (!candidate) { event.preventDefault(); return; }
    if (!window.confirm('Substituir a compra manual selecionada pela compra recebida? Os dados da compra existente serão atualizados.')) {
      event.preventDefault();
    }
  });
})();
