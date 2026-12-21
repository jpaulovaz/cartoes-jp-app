/* UI state only. Financial decisions remain bound to per-purchase POST + CSRF.
   Replacement candidates are never preselected in the visible review. */
(function () {
  'use strict';
  const root = document.querySelector('[data-duplicate-root]');
  if (!root) return;
  const items = [...root.querySelectorAll('[data-duplicate-item]')];

  root.querySelectorAll('[data-duplicate-avatar-image]').forEach((image) => {
    image.addEventListener('error', () => { image.hidden = true; });
    if (image.complete && image.naturalWidth === 0) image.hidden = true;
  });

  function replacementOff(item) {
    item.classList.remove('is-replacing');
    const panel = item.querySelector('[data-duplicate-replacement]');
    if (panel) panel.hidden = true;
    item.querySelectorAll('input[type="radio"][name="candidate_txn_id"]').forEach((input) => { input.checked = false; });
    const confirm = item.querySelector('[data-confirm-replacement]');
    if (confirm) confirm.disabled = !!item.querySelector('input[type="radio"][name="candidate_txn_id"]');
  }
  function setOpen(item, opened) {
    item.classList.toggle('is-open', opened);
    const detail = item.querySelector('[data-duplicate-detail]');
    const toggle = item.querySelector('[data-duplicate-toggle]');
    if (detail) detail.hidden = !opened;
    if (!opened) replacementOff(item);
    if (toggle) {
      toggle.setAttribute('aria-expanded', String(opened));
      const purchase = item.querySelector('.ap-duplicate-purchase__info strong')?.textContent || 'a compra';
      const sender = item.querySelector('.ap-duplicate-sender strong')?.textContent || 'um contato';
      toggle.setAttribute('aria-label', `${opened ? 'Recolher' : 'Expandir'} revisão de ${purchase} enviada por ${sender}`);
    }
  }
  function openOnly(target) {
    items.forEach((item) => setOpen(item, item === target));
  }
  root.addEventListener('click', (event) => {
    const toggle = event.target.closest('[data-duplicate-toggle]');
    if (toggle) {
      const item = toggle.closest('[data-duplicate-item]');
      if (!item) return;
      if (item.classList.contains('is-open')) setOpen(item, false);
      else openOnly(item);
      return;
    }
    const start = event.target.closest('[data-open-replacement]');
    if (start) {
      const item = start.closest('[data-duplicate-item]');
      if (!item) return;
      if (!item.classList.contains('is-open')) openOnly(item);
      replacementOff(item);
      item.classList.add('is-replacing');
      const panel = item.querySelector('[data-duplicate-replacement]');
      if (panel) panel.hidden = false;
      const radios = item.querySelectorAll('input[type="radio"][name="candidate_txn_id"]');
      const focus = radios[0] || panel?.querySelector('[data-confirm-replacement]');
      if (focus) focus.focus({ preventScroll: true });
      if (radios.length) radios[0].scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      else if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
    const cancel = event.target.closest('[data-cancel-replacement]');
    if (cancel) {
      const item = cancel.closest('[data-duplicate-item]');
      if (!item) return;
      replacementOff(item);
      item.querySelector('[data-open-replacement]')?.focus({ preventScroll: true });
    }
  });
  root.addEventListener('change', (event) => {
    if (!event.target.matches('input[type="radio"][name="candidate_txn_id"]')) return;
    const item = event.target.closest('[data-duplicate-item]');
    const confirm = item?.querySelector('[data-confirm-replacement]');
    if (confirm) confirm.disabled = !item.querySelector('input[type="radio"][name="candidate_txn_id"]:checked');
  });
  root.addEventListener('submit', (event) => {
    const form = event.target.closest('.ap-duplicate-decision-form');
    if (!form) return;
    const item = form.closest('[data-duplicate-item]');
    if (!item?.classList.contains('is-replacing')) return;
    if (!event.submitter?.matches('[data-confirm-replacement]')) {
      event.preventDefault();
      return;
    }
    const radio = form.querySelector('input[type="radio"][name="candidate_txn_id"]');
    if (radio && !form.querySelector('input[type="radio"][name="candidate_txn_id"]:checked')) {
      event.preventDefault();
      return;
    }
    if (!window.confirm('Confirmar a substituição da compra manual selecionada pela compra recebida? A compra existente será atualizada.')) {
      event.preventDefault();
    }
  });
})();
