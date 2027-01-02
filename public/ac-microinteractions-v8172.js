/* AcerttaPay 8.17.2: presentation-only UI feedback; no requests or form interception. */
(() => {
  'use strict';
  const buttonSelector = [
    'button', 'input[type="submit"]', 'input[type="button"]', 'input[type="reset"]', 'a.btn', 'a[class*="-btn"]', 'a[class*="btn-"]',
    'a[class*="-button"]', 'a[class*="-action"]', 'a[role="button"]', 'a.ap-access-google', 'a.af-button'
  ].join(',');
  const exclusion = '[disabled], [aria-disabled="true"], .disabled, .is-disabled, [data-ap-no-micro], [class*="shade"], [class*="backdrop"]';
  const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true;
  function pressTarget(node) {
    const target = node?.closest?.(buttonSelector);
    return target && !target.matches(exclusion) ? target : null;
  }
  function release(button) {
    if (reducedMotion() || !button?.isConnected || typeof button.animate !== 'function') return;
    // Animate `scale`, not `transform`: preserve existing hover, menu and drawer motion.
    button.animate([
      { scale: '.978', offset: 0 },
      { scale: '1.012', offset: .58 },
      { scale: '1', offset: 1 }
    ], { duration: 205, easing: 'cubic-bezier(.22,.76,.28,1)' });
  }
  const starts = new Map();
  document.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const target = pressTarget(event.target);
    if (target) starts.set(event.pointerId, { target, x: event.clientX, y: event.clientY });
  }, { passive: true, capture: true });
  document.addEventListener('pointerup', (event) => {
    const start = starts.get(event.pointerId);
    starts.delete(event.pointerId);
    if (!start || pressTarget(event.target) !== start.target ||
        Math.hypot(event.clientX - start.x, event.clientY - start.y) > 14) return;
    release(start.target);
  }, { passive: true, capture: true });
  document.addEventListener('pointercancel', (event) => starts.delete(event.pointerId), { passive: true, capture: true });
  document.addEventListener('keyup', (event) => {
    if (event.key === 'Enter' || event.key === ' ') release(pressTarget(event.target));
  }, true);

  const groups = [
    { selector: '.ap-wallet-segmented', items: ':scope > button', active: '.is-active', type: 'pill' },
    { selector: '.op-analytics-v7__range', items: ':scope > button', active: '.is-active', type: 'pill' },
    { selector: '.ap-analytics-flow__chart-range', items: ':scope > button', active: '.is-active', type: 'pill' },
    { selector: '.ap-bank-segmented', items: ':scope > label', active: 'input:checked', type: 'radio' },
    { selector: '.op-analytics-v7__tabs', items: ':scope > button', active: '.is-active', type: 'underline' },
    { selector: '.ap-of-page-nav', items: ':scope > a', active: '.is-active', type: 'underline' }
  ];
  const observers = new WeakMap();
  function configureGroup(group, spec) {
    if (observers.has(group)) return;
    const state = { raf: 0, observer: null, resizeObserver: null };
    observers.set(group, state);
    group.classList.add('ap-micro-segment');
    function update() {
      if (!group.isConnected) return;
      const items = Array.from(group.querySelectorAll(spec.items));
      const selected = items.find(item => spec.type === 'radio' ? !!item.querySelector('input:checked') : item.matches(spec.active));
      if (!selected) { group.style.setProperty('--ap-micro-visible', '0'); return; }
      const bounds = group.getBoundingClientRect();
      const active = selected.getBoundingClientRect();
      const x = active.left - bounds.left + group.scrollLeft - group.clientLeft;
      const y = active.top - bounds.top + group.scrollTop - group.clientTop;
      const inset = spec.type === 'underline' ? 9 : 0;
      const width = Math.max(0, active.width - inset * 2);
      const height = spec.type === 'underline' ? 2 : active.height;
      const top = spec.type === 'underline' ? y + active.height - height : y;
      for (const [key, value] of Object.entries({
        '--ap-micro-x': `${Math.round(x + inset)}px`,
        '--ap-micro-y': `${Math.round(top)}px`,
        '--ap-micro-w': `${Math.round(width)}px`,
        '--ap-micro-h': `${Math.round(height)}px`,
        '--ap-micro-visible': '1'
      })) group.style.setProperty(key, value);
    }
    function schedule() {
      if (state.raf) return;
      state.raf = window.requestAnimationFrame(() => { state.raf = 0; update(); });
    }
    update();
    window.requestAnimationFrame(() => { if (group.isConnected) group.dataset.apMicroAnimated = '1'; });
    group.addEventListener('click', schedule);
    group.addEventListener('change', schedule);
    group.addEventListener('scroll', schedule, { passive: true });
    state.observer = new MutationObserver(schedule);
    state.observer.observe(group, { subtree: true, attributes: true, attributeFilter: ['class', 'aria-selected', 'aria-pressed'] });
    if (typeof ResizeObserver !== 'undefined') {
      state.resizeObserver = new ResizeObserver(schedule);
      state.resizeObserver.observe(group);
      Array.from(group.querySelectorAll(spec.items)).forEach(item => state.resizeObserver.observe(item));
    }
    window.addEventListener('resize', schedule, { passive: true });
  }
  function initSegments(root = document) {
    for (const spec of groups) {
      root.querySelectorAll(spec.selector).forEach(group => configureGroup(group, spec));
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => initSegments(), { once: true });
  else initSegments();
  window.AcMicroSegments = Object.freeze({ refresh: initSegments });

  // Only a server-confirmed async result may show "Salvo". POST/redirect pages
  // already use AcPurchaseActionFeedback and must never claim early success.
  const states = new WeakMap();
  function setState(button, phase, label) {
    if (!(button instanceof HTMLButtonElement)) return;
    if (!states.has(button)) states.set(button, {
      html: button.innerHTML, ariaLabel: button.getAttribute('aria-label'),
      ariaBusy: button.getAttribute('aria-busy'), title: button.getAttribute('title')
    });
    const iconOnly = button.hasAttribute('aria-label') && !button.textContent.trim();
    button.classList.toggle('ap-micro-feedback--busy', phase === 'busy');
    button.classList.toggle('ap-micro-feedback--success', phase === 'success');
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-busy', phase === 'busy' ? 'true' : 'false');
    const icon = document.createElement('span');
    if (phase === 'busy') { icon.className = 'ap-micro-feedback__spinner'; icon.setAttribute('aria-hidden', 'true'); }
    else {
      icon.className = 'ap-micro-feedback__check'; icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="m4 12 5 5 11-11"/></svg>';
    }
    if (iconOnly) button.replaceChildren(icon);
    else { const text = document.createElement('span'); text.textContent = label; button.replaceChildren(icon, text); }
  }
  function reset(button) {
    const saved = states.get(button);
    if (!saved) return;
    button.innerHTML = saved.html;
    if (saved.ariaLabel === null) button.removeAttribute('aria-label');
    else button.setAttribute('aria-label', saved.ariaLabel);
    if (saved.title === null) button.removeAttribute('title');
    else button.setAttribute('title', saved.title);
    if (saved.ariaBusy === null) button.removeAttribute('aria-busy');
    else button.setAttribute('aria-busy', saved.ariaBusy);
    button.classList.remove('ap-micro-feedback--busy', 'ap-micro-feedback--success');
    states.delete(button);
  }
  window.AcMicroFeedback = Object.freeze({
    busy: (button, label = 'Salvando...') => setState(button, 'busy', label),
    success: (button, label = 'Salvo') => setState(button, 'success', label), reset
  });
})();
