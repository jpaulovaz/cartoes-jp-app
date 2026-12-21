/* Contestacoes e reenvios: sanfonas somente visuais.
   Cada POST continua vinculado ao grupo e validado no backend com CSRF. */
(function () {
  'use strict';
  const root = document.querySelector('[data-group-review-root]');
  if (!root) return;
  const cards = [...root.querySelectorAll('[data-group-card]')];

  root.querySelectorAll('[data-group-avatar-image]').forEach((image) => {
    image.addEventListener('error', () => { image.hidden = true; });
    if (image.complete && image.naturalWidth === 0) image.hidden = true;
  });
  function setExpanded(card, expanded) {
    card.classList.toggle('is-open', expanded);
    const button = card.querySelector('[data-group-toggle]');
    const details = card.querySelector('[data-group-detail]');
    if (details) details.hidden = !expanded;
    if (button) {
      button.setAttribute('aria-expanded', String(expanded));
      const person = card.querySelector('.ap-group-contact strong')?.textContent || 'contato';
      button.setAttribute('aria-label', `${expanded ? 'Recolher' : 'Expandir'} grupo de ${person}`);
    }
  }
  root.addEventListener('click', (event) => {
    const toggle = event.target.closest('[data-group-toggle]');
    if (!toggle) return;
    const selected = toggle.closest('[data-group-card]');
    if (!selected) return;
    const expanding = !selected.classList.contains('is-open');
    cards.forEach((card) => setExpanded(card, expanding && card === selected));
  });
})();
