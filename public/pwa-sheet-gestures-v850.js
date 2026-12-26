/* AcerttaPay 8.5.1: progressive Mobile/PWA bottom-sheet gestures.
   Presentation only: existing close handlers retain draft, CSRF, mutation and
   financial transaction authority. No API calls, form submission or DB writes. */
(function () {
  'use strict';

  const MATH = {
    clamp: (value, low, high) => Math.max(low, Math.min(high, value)),
    snaps(viewport, natural, kind) {
      const maximum = Math.max(180, viewport - 12);
      const base = MATH.clamp(natural || maximum * .77, 160, maximum);
      // A small dialog needs no artificial empty space just to be draggable.
      if (base < viewport * .57 && kind !== 'global') return [base];
      const compact = MATH.clamp(viewport * .46, Math.min(240, maximum), maximum);
      const middle = MATH.clamp(viewport * .75, compact, maximum);
      return [...new Set([compact, middle, maximum].map(n => Math.round(n)))];
    },
    release(snaps, startHeight, delta, velocity, viewport) {
      if (!snaps.length) return { action: 'restore', height: startHeight };
      const minimum = snaps[0];
      const atMinimum = startHeight <= minimum + 12;
      // Closing a long sheet needs a deliberate drag past its bottom stop.
      const dismiss = delta > 0 && (
        (atMinimum && (delta > 110 || delta > 65 && velocity > 0.85)) ||
        (delta > viewport * .48 && velocity > .35) ||
        (delta > 110 && velocity > 1.25));
      if (dismiss) return { action: 'close' };
      const apparent = MATH.clamp(startHeight - delta, minimum, snaps[snaps.length - 1]);
      let next = snaps.reduce((best, value) => Math.abs(value - apparent) < Math.abs(best - apparent) ? value : best, snaps[0]);
      if (Math.abs(velocity) > .6 && Math.abs(delta) > 24) {
        const index = snaps.reduce((best, value, i) => Math.abs(value - startHeight) < Math.abs(snaps[best] - startHeight) ? i : best, 0);
        next = snaps[MATH.clamp(index + (velocity < 0 ? 1 : -1), 0, snaps.length - 1)];
      }
      return { action: 'snap', height: next };
    }
  };
  if (typeof module === 'object' && module.exports) module.exports = MATH;
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const standardRoots = '[data-ap-form-sheet],.ap-settings-prototype .modal-overlay.ap-form-sheet,.op-month-recurring-modal.ap-form-sheet,.ap-of-duplicate-dialog.ap-form-sheet,#ac-finance-drawer,[data-wallet-overlay]';
  const rootSelector = `${standardRoots},[data-global-purchase-modal],[data-notification-center],[data-ap-gesture-root]`;
  const closeSelector = '[data-contact-modal-close],[data-profile-photo-modal-close],[data-manual-modal-close],[data-month-sheet-close],[data-month-recurring-close],[data-monthly-email-close],[data-pluggy-add-close],[data-institution-name-close],[data-reconcile-close],[data-action="close-modal"],[data-finance-dismiss],[data-wallet-close],[aria-label="Fechar revisão"]';
  const controllers = new WeakMap();
  const installed = new Set();
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mobile = () => window.matchMedia('(max-width: 767px)').matches || document.body.classList.contains('op-device-phone') || document.documentElement.classList.contains('op-device-phone');
  const present = root => root.isConnected && !root.hidden && !root.classList.contains('hidden') && root.getAttribute('aria-hidden') !== 'true' && getComputedStyle(root).display !== 'none' && root.getClientRects().length > 0;
  const ownerClosing = root => root.classList.contains('is-closing') || root.classList.contains('is-leaving');
  const exiting = root => ownerClosing(root) || root.dataset.apGestureExiting === '1';
  const visible = root => present(root) && !exiting(root);
  const readHeight = panel => panel.getBoundingClientRect().height || panel.offsetHeight;
  const viewportHeight = () => Math.round(window.visualViewport?.height || window.innerHeight || 700);
  const isEditable = element => element instanceof HTMLElement && element.matches('input,select,textarea,[contenteditable="true"]');

  function kindOf(root) {
    return root.matches('[data-global-purchase-modal]') ? 'global' : root.matches('[data-notification-center]') ? 'notifications'
      : root.matches('[data-ap-gesture-root]') ? 'special' : 'standard';
  }
  function panelOf(root, kind) {
    return kind === 'global' ? root.querySelector('.op-global-purchase__sheet')
      : kind === 'notifications' ? root.querySelector('.ap-alert-center')
        : kind === 'special' ? root.querySelector('[data-ap-gesture-panel]')
          : root.querySelector('.ap-form-sheet__panel,.ac-finance-drawer,.ap-wallet-drawer');
  }
  function closeOf(root, kind) {
    return kind === 'global' ? root.querySelector('.op-global-purchase__close')
      : kind === 'notifications' ? root.querySelector('[data-notification-center-close]')
        : kind === 'special' ? root.querySelector('[data-ap-gesture-close]')
          : root.querySelector(closeSelector);
  }
  function snapshot(root) {
    const values = [];
    root.querySelectorAll('input:not([type="hidden"]),select,textarea,[contenteditable="true"]').forEach(field => {
      // Search and rich-select shells are nonfinancial view state, not user edits.
      if (field.closest('[role="listbox"],.op-rich-select-menu')) return;
      const key = field.name || field.id || values.length;
      const value = field.type === 'checkbox' || field.type === 'radio' ? field.checked
        : field.isContentEditable ? field.textContent : field.value;
      values.push([key, value]);
    });
    return JSON.stringify(values);
  }
  function hasUncommittedChanges(state) {
    if (state.kind === 'global' || state.kind === 'notifications') return false;
    if (!state.baseline) return false;
    return snapshot(state.root) !== state.baseline;
  }
  function isBusy(state) {
    const root = state.root;
    if (root.dataset.apGestureBusy === '1') return true;
    if (state.kind === 'global') return root.querySelector('[data-global-purchase-submit][disabled]')?.getAttribute('aria-busy') === 'true';
    if (root.matches('[data-reconcile-modal]') && root.querySelector('[data-reconcile-progress]:not(.hidden)')) return true;
    return false;
  }
  function clearMotion(state) {
    state.pointer = null;
    state.panel.classList.remove('ap-gesture-sheet--dragging');
    state.panel.style.removeProperty('--ap-gesture-translate');
  }
  function applyHeight(state, height) {
    state.height = Math.round(height);
    state.panel.style.setProperty('--ap-gesture-height', `${state.height}px`);
    state.manualSized = true;
    state.handle.setAttribute('aria-label', state.snaps.length > 1
      ? 'Arrastar para expandir, recolher ou fechar painel. Setas para ajustar.'
      : 'Arrastar para fechar painel.');
  }
  function reset(state) {
    clearMotion(state);
    window.clearTimeout(state.settleTimer);
    state.panel.classList.remove('ap-gesture-sheet--active','ap-gesture-sheet--settled','ap-gesture-sheet--dismissing');
    state.dismissing = false;
    state.closeRequested = false;
    state.panel.style.removeProperty('--ap-gesture-height');
    delete state.root.dataset.apGestureExiting;
    state.active = false;
    state.snaps = [];
    state.baseline = '';
    state.lastViewport = 0;
    state.manualSized = false;
    state.handle.removeAttribute('title');
  }
  function activate(state) {
    if (!mobile() || !visible(state.root) || state.active) return;
    state.active = true;
    state.panel.classList.add('ap-gesture-sheet--active');
    // Natural sizing is read before an explicit snap height is assigned.
    state.panel.style.removeProperty('--ap-gesture-height');
    const natural = readHeight(state.panel);
    state.lastViewport = viewportHeight();
    state.snaps = MATH.snaps(state.lastViewport, natural, state.kind);
    // Keep the baseline's natural height until the first actual drag.
    // Dynamic forms (e.g. rateio participants) may grow while editing.
    state.height = natural;
    state.manualSized = false;
    state.baseline = snapshot(state.root);
    window.clearTimeout(state.settleTimer);
    state.settleTimer = window.setTimeout(() => {
      if (state.active) state.panel.classList.add('ap-gesture-sheet--settled');
    }, 430);
  }
  function refresh(state) {
    // The owner may cancel its exit when the modal is reopened before hiding.
    // Restore the dragged sheet in that case instead of leaving it offscreen.
    if (state.dismissing && state.closeRequested && !ownerClosing(state.root) && present(state.root)) {
      state.panel.classList.remove('ap-gesture-sheet--dismissing');
      delete state.root.dataset.apGestureExiting;
      state.dismissing = false;
      state.closeRequested = false;
      applyHeight(state, state.height);
    }
    // Existing controllers animate 'is-closing' / 'is-leaving' before hiding.
    // Never release snap height in that interval: the panel would jump to the
    // top of the screen just before disappearing (visible in the 8.5.0 bug).
    if (exiting(state.root) && present(state.root)) return;
    if (!mobile() || !present(state.root)) { if (state.active) reset(state); return; }
    if (!state.active) activate(state);
  }
  function resizeActive(state) {
    if (!state.active || !state.manualSized || state.pointer || !visible(state.root)) return;
    // Android/iOS soft keyboards resize visualViewport; avoid snapping or
    // jumping while an editable field owns focus. CSS max-height still applies.
    const focus = document.activeElement;
    if (isEditable(focus) && state.panel.contains(focus)) return;
    const nextViewport = viewportHeight();
    if (Math.abs(nextViewport - state.lastViewport) < 15) return;
    const previous = state.lastViewport || nextViewport;
    const relative = state.height / previous;
    state.snaps = MATH.snaps(nextViewport, relative * nextViewport, state.kind);
    state.lastViewport = nextViewport;
    const target = MATH.clamp(Math.round(relative * nextViewport), state.snaps[0], state.snaps[state.snaps.length-1]);
    applyHeight(state, target);
  }
  function requestClose(state) {
    if (isBusy(state)) { applyHeight(state, state.height); return; }
    if (hasUncommittedChanges(state)) {
      state.handle.setAttribute('title', 'Há alterações no formulário. Use o X para fechar com segurança.');
      state.handle.setAttribute('aria-label', 'Há alterações no formulário. Use o botão Fechar.');
      return;
    }
    const close = closeOf(state.root, state.kind);
    if (!(close instanceof HTMLElement) || close.disabled) return;
    // The owner retains the authority to dismiss: preserve drafts, focus,
    // confirmations and any existing asynchronous close checks.
    state.closeRequested = true;
    state.root.dataset.apGestureClosing = '1';
    try { close.click(); } finally { delete state.root.dataset.apGestureClosing; }
    window.setTimeout(() => {
      if (!present(state.root)) { reset(state); return; }
      if (ownerClosing(state.root)) return; // keep geometry through native exit
      if (state.dismissing && !isBusy(state)) {
        state.panel.classList.remove('ap-gesture-sheet--dismissing');
        delete state.root.dataset.apGestureExiting;
        state.dismissing = false;
        state.closeRequested = false;
        applyHeight(state, state.height);
      }
    }, 300);
  }
  function dismissByGesture(state) {
    state.dismissing = true;
    // Keep the measured height and the last transform all the way offscreen.
    // Do not reset and reapply the old natural size before the owner hides it.
    state.root.dataset.apGestureExiting = '1';
    state.pointer = null;
    state.panel.classList.remove('ap-gesture-sheet--dragging');
    state.panel.classList.add('ap-gesture-sheet--dismissing');
    window.setTimeout(() => {
      if (!present(state.root)) { reset(state); return; }
      requestClose(state);
    }, reduced() ? 0 : 240);
  }
  function pointerDown(state, event) {
    if (!mobile() || !visible(state.root) || isBusy(state) || state.dismissing || !event.isPrimary || event.button !== 0) return;
    if (!state.active) activate(state);
    if (!state.active) return;
    if (document.activeElement && isEditable(document.activeElement) && state.panel.contains(document.activeElement)) {
      // Do not move the viewport while the soft keyboard is editing a field.
      return;
    }
    if (!state.manualSized) {
      state.height = readHeight(state.panel);
      state.snaps = MATH.snaps(viewportHeight(), state.height, state.kind);
    }
    state.pointer = { id:event.pointerId, y:event.clientY, start:state.height, wasNatural:!state.manualSized, t:performance.now(), lastY:event.clientY, lastT:performance.now() };
    state.panel.classList.add('ap-gesture-sheet--dragging');
    try { state.handle.setPointerCapture?.(event.pointerId); } catch (_error) {}
  }
  function pointerMove(state, event) {
    const p = state.pointer;
    if (!p || p.id !== event.pointerId) return;
    const delta = event.clientY - p.y;
    const min = state.snaps[0], max = state.snaps[state.snaps.length - 1];
    const height = MATH.clamp(p.start - delta, min, max);
    state.panel.style.setProperty('--ap-gesture-height', `${Math.round(height)}px`);
    const overflow = Math.max(0, delta - (p.start - min));
    state.panel.style.setProperty('--ap-gesture-translate', `${Math.min(overflow * .8, viewportHeight())}px`);
    p.lastY = event.clientY;p.lastT = performance.now();
    if (event.cancelable) event.preventDefault();
  }
  function pointerEnd(state, event, cancelled) {
    const p = state.pointer;
    if (!p || p.id !== event.pointerId) return;
    const delta = event.clientY - p.y;
    const elapsed = Math.max(1, performance.now() - p.t);
    const velocity = delta / elapsed;
    // Preserve the physical position until the destination has been selected.
    state.pointer = null;
    if (!visible(state.root)) { clearMotion(state); return; }
    if (cancelled || Math.abs(delta) < 14) {
      clearMotion(state);
      if (p.wasNatural) {state.panel.style.removeProperty('--ap-gesture-height');state.manualSized=false;}
      else applyHeight(state, p.start);
      return;
    }
    const result = MATH.release(state.snaps, p.start, delta, velocity, viewportHeight());
    if (result.action === 'close') {
      const close = closeOf(state.root, state.kind);
      if (isBusy(state) || hasUncommittedChanges(state) || !close || close.disabled) {
        clearMotion(state);
        if (p.wasNatural) state.panel.style.removeProperty('--ap-gesture-height');
        else applyHeight(state,p.start);
        requestClose(state); // asks the user to use X when unsaved
      } else {
        // One exit animation, including the Central. The native close runs
        // only after the panel is outside the viewport, avoiding the jump.
        dismissByGesture(state);
      }
    } else {
      clearMotion(state);
      applyHeight(state, result.height || p.start);
    }
  }
  function install(root) {
    if (!(root instanceof HTMLElement)) return;
    const kind = kindOf(root);
    const panel = panelOf(root, kind);
    if (!(panel instanceof HTMLElement)) return;
    const prior = controllers.get(root);
    if (prior && prior.panel === panel) return;
    if (prior) { reset(prior);installed.delete(prior); }
    const handle = document.createElement('button');
    handle.type = 'button';
    handle.className = 'ap-gesture-grip';
    handle.dataset.apGestureGrip = '1';
    handle.setAttribute('aria-label', 'Arrastar painel para cima ou para baixo');
    handle.innerHTML = '<span aria-hidden="true"></span>';
    panel.insertBefore(handle, panel.firstChild);
    panel.classList.add('ap-gesture-sheet');
    const state = { root, panel, handle, kind, pointer:null, active:false, height:0, snaps:[], baseline:'', lastViewport:0,settleTimer:null,manualSized:false,dismissing:false,closeRequested:false };
    controllers.set(root, state);installed.add(state);
    handle.addEventListener('pointerdown', event => pointerDown(state,event));
    handle.addEventListener('pointermove', event => pointerMove(state,event));
    handle.addEventListener('pointerup', event => pointerEnd(state,event,false));
    handle.addEventListener('pointercancel', event => pointerEnd(state,event,true));
    handle.addEventListener('lostpointercapture', event => {
      if (state.pointer && state.pointer.id === event.pointerId) pointerEnd(state,event,true);
    });
    handle.addEventListener('keydown', event => {
      if (!mobile() || !visible(root)) return;
      if (event.key === 'Escape') { event.preventDefault();requestClose(state); }
      else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        event.preventDefault();
        const i = state.snaps.reduce((best, value, idx) => Math.abs(value - state.height) < Math.abs(state.snaps[best] - state.height) ? idx : best,0);
        applyHeight(state,state.snaps[MATH.clamp(i + (event.key === 'ArrowUp' ? 1 : -1),0,state.snaps.length-1)]);
      }
    });
    refresh(state);
  }
  function scan(node) {
    if (!(node instanceof Element)) return;
    if (node.matches(rootSelector)) install(node);
    const parent = node.closest(rootSelector);
    if (parent) install(parent);
    node.querySelectorAll(rootSelector).forEach(install);
  }
  function updateMode() {
    document.documentElement.classList.toggle('ap-gesture-mobile',mobile());
    installed.forEach(state => {refresh(state);resizeActive(state);});
  }
  scan(document.body);
  updateMode();
  const observer = new MutationObserver(changes => {
    const changesToRefresh = new Set();
    for (const change of changes) {
      if (change.type === 'childList') {
        for (const node of change.addedNodes) if (node instanceof Element) scan(node);
      } else if (change.target instanceof Element && change.target.matches(rootSelector)) {
        const state = controllers.get(change.target);
        if (state) changesToRefresh.add(state);
      }
    }
    changesToRefresh.forEach(refresh);
  });
  observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','hidden','aria-hidden']});
  window.addEventListener('resize',updateMode,{passive:true});
  window.visualViewport?.addEventListener('resize',updateMode,{passive:true});
  document.addEventListener('visibilitychange',()=> {if (!document.hidden) updateMode();});
  window.addEventListener('pagehide',()=>{observer.disconnect();installed.clear();},{once:true});
})();
