/* AcerttaPay 8.0.81 - /geral section navigation; month cards use native details. */
(() => {
  'use strict';
  const root = document.querySelector('[data-geral-radar]');
  if (!root) return;
  root.addEventListener('click', (event) => {
    const link = event.target instanceof Element ? event.target.closest('[data-geral-jump]') : null;
    if (!(link instanceof HTMLAnchorElement)) return;
    const targetId = link.getAttribute('href')?.slice(1);
    if (!targetId) return;
    const section = document.getElementById(targetId);
    if (!section) return;
    event.preventDefault();
    root.querySelectorAll('[data-geral-jump]').forEach((el) => {
      const active = el === link;
      el.classList.toggle('selected', active);
      if (active) el.setAttribute('aria-current', 'location');
      else el.removeAttribute('aria-current');
    });
    section.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  });
})();
