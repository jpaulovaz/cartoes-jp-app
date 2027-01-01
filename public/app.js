(function () {
  if (typeof window.fetch !== 'function') return;

  const nativeFetch = window.fetch.bind(window);

  function isSameOriginRequest(input) {
    try {
      const rawUrl = typeof input === 'string'
        ? input
        : (input && typeof input.url === 'string' ? input.url : window.location.href);
      const targetUrl = new URL(rawUrl, window.location.href);
      return targetUrl.origin === window.location.origin;
    } catch (error) {
      return false;
    }
  }

  window.fetch = async function (input, init) {
    const nextInit = init ? { ...init } : {};

    if (isSameOriginRequest(input)) {
      const headers = new Headers(nextInit.headers || (input instanceof Request ? input.headers : undefined) || {});
      headers.set('X-Requested-With', 'XMLHttpRequest');
      nextInit.headers = headers;
    }

    const response = await nativeFetch(input, nextInit);
    if (response.headers.get('x-session-expired') === '1') {
      const redirectUrl = response.headers.get('x-session-expired-redirect') || '/login?reason=idle';
      window.location.href = redirectUrl;
      const error = new Error('Sua sessão cochilou por inatividade. Entre de novo para seguir.');
      error.code = 'SESSION_EXPIRED';
      error.response = response;
      throw error;
    }

    return response;
  };
})();

(function () {
  function detectIOS() {
    const ua = navigator.userAgent || '';
    const platform = navigator.platform || '';
    const maxTouchPoints = navigator.maxTouchPoints || 0;
    return /iPad|iPhone|iPod/.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1);
  }

  function detectStandalone() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  }

  function syncPlatformState() {
    const root = document.documentElement;
    const body = document.body;
    const isIOS = detectIOS();
    const isStandalone = detectStandalone();
    const deviceMode = typeof window.OPDetectDeviceMode === 'function'
      ? window.OPDetectDeviceMode()
      : (root.dataset.opDevice || 'large');
    const isPhone = deviceMode === 'phone';
    const isTablet = (window.OPDeviceHardware || root.dataset.opHardware) === 'tablet';
    const layoutLandscape = (window.OPDeviceOrientation || 'portrait') === 'landscape';
    const visualViewport = window.visualViewport;
    const viewportHeight = Math.round((visualViewport && visualViewport.height) || window.innerHeight || document.documentElement.clientHeight || 0);
    const viewportWidth = Math.round((visualViewport && visualViewport.width) || window.innerWidth || document.documentElement.clientWidth || 0);
    const offsetTop = Math.round((visualViewport && visualViewport.offsetTop) || 0);
    const keyboardInset = Math.max(0, Math.round((window.innerHeight || viewportHeight) - viewportHeight - offsetTop));
    const keyboardOpen = keyboardInset > 120;
    const landscapePhoneChrome = isPhone && layoutLandscape;
    const cozyViewport = isPhone && viewportWidth <= 430;
    const compactViewport = isPhone && viewportWidth <= 390;
    const tightViewport = isPhone && viewportWidth <= 360;
    const shortViewport = viewportHeight <= 760;
    const viewportTier = tightViewport ? 'tight' : (compactViewport ? 'compact' : (cozyViewport ? 'cozy' : 'regular'));

    root.classList.toggle('op-ios', isIOS);
    root.classList.toggle('op-standalone', isStandalone);
    root.classList.toggle('op-ios-standalone', isIOS && isStandalone);
    root.classList.toggle('op-device-phone', isPhone);
    root.classList.toggle('op-device-large', !isPhone);
    root.classList.toggle('op-device-tablet', isTablet);
    root.dataset.opHardware = isTablet ? 'tablet' : (isPhone ? 'phone' : 'desktop');
    root.classList.toggle('op-vp-cozy', cozyViewport);
    root.classList.toggle('op-vp-compact', compactViewport);
    root.classList.toggle('op-vp-tight', tightViewport);
    root.classList.toggle('op-vp-short', shortViewport);
    root.classList.toggle('op-force-mobile-chrome', landscapePhoneChrome);
    root.dataset.opPlatform = isIOS ? 'ios' : 'default';
    root.dataset.opDisplayMode = isStandalone ? 'standalone' : 'browser';
    root.dataset.opDevice = deviceMode;
    root.dataset.opOrientation = layoutLandscape ? 'landscape' : 'portrait';
    root.dataset.opViewportTier = viewportTier;
    root.dataset.opViewportWidth = String(Math.max(viewportWidth, 0));
    root.dataset.opViewportHeight = String(Math.max(viewportHeight, 0));
    root.style.setProperty('--op-app-height', `${Math.max(viewportHeight, 1)}px`);
    root.style.setProperty('--op-visual-viewport-height', `${Math.max(viewportHeight, 1)}px`);
    root.style.setProperty('--op-visual-viewport-width', `${Math.max(viewportWidth, 1)}px`);
    root.style.setProperty('--op-keyboard-inset', `${Math.max(keyboardInset, 0)}px`);

    if (body) {
      body.classList.toggle('op-ios', isIOS);
      body.classList.toggle('op-standalone', isStandalone);
      body.classList.toggle('op-ios-standalone', isIOS && isStandalone);
      body.classList.toggle('op-device-phone', isPhone);
      body.classList.toggle('op-device-large', !isPhone);
      body.classList.toggle('op-device-tablet', isTablet);
      body.dataset.opHardware = isTablet ? 'tablet' : (isPhone ? 'phone' : 'desktop');
      body.classList.toggle('op-mobile-pro-v72', isPhone);
      body.classList.toggle('op-vp-cozy', cozyViewport);
      body.classList.toggle('op-vp-compact', compactViewport);
      body.classList.toggle('op-vp-tight', tightViewport);
      body.classList.toggle('op-vp-short', shortViewport);
      body.classList.toggle('op-force-mobile-chrome', landscapePhoneChrome);
      body.classList.toggle('op-virtual-keyboard-open', isIOS && keyboardOpen);
      body.dataset.opDesktopUi = 'v2';
      body.dataset.opViewportTier = viewportTier;
    }
  }

  window.OPSyncPlatformState = syncPlatformState;
  syncPlatformState();
  document.addEventListener('DOMContentLoaded', syncPlatformState);
  window.addEventListener('load', syncPlatformState);
  window.addEventListener('pageshow', syncPlatformState);
  window.addEventListener('resize', syncPlatformState, { passive: true });
  window.addEventListener('orientationchange', () => window.setTimeout(syncPlatformState, 120), { passive: true });

  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncPlatformState, { passive: true });
    window.visualViewport.addEventListener('scroll', syncPlatformState, { passive: true });
  }

  if (window.matchMedia) {
    const standaloneQuery = window.matchMedia('(display-mode: standalone)');
    if (typeof standaloneQuery.addEventListener === 'function') {
      standaloneQuery.addEventListener('change', syncPlatformState);
    } else if (typeof standaloneQuery.addListener === 'function') {
      standaloneQuery.addListener(syncPlatformState);
    }
  }
})();

(function () {
  function hasCoarseTouch() {
    return (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || Number(navigator.maxTouchPoints || 0) > 0;
  }

  function isFormField(target) {
    return !!(target && target.matches && target.matches('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([type=button]):not([type=submit]):not([type=reset]), textarea, select, [contenteditable="true"]'));
  }

  let queuedFrame = 0;

  function syncMobileChromeMetrics() {
    const root = document.documentElement;
    const body = document.body;
    if (!root || !body) return;

    const topbar = document.querySelector('[data-op-topbar]');
    const bottomNav = document.querySelector('[data-op-bottom-nav]');
    const visualViewport = window.visualViewport;
    const viewportHeight = Math.round((visualViewport && visualViewport.height) || window.innerHeight || document.documentElement.clientHeight || 0);
    const offsetTop = Math.round((visualViewport && visualViewport.offsetTop) || 0);
    const keyboardInset = Math.max(0, Math.round((window.innerHeight || viewportHeight) - viewportHeight - offsetTop));
    const coarseTouch = hasCoarseTouch();
    const isPhone = root.dataset.opDevice === 'phone';
    const keyboardOpen = coarseTouch && keyboardInset > 120;
    const topbarHeight = topbar ? Math.round(topbar.getBoundingClientRect().height) : 0;
    const bottomNavHeight = bottomNav ? Math.round(bottomNav.getBoundingClientRect().height) : 0;
    const fallbackBottomNav = isPhone ? 82 : 0;
    const effectiveBottomNav = Math.max(bottomNavHeight, fallbackBottomNav);

    root.style.setProperty('--op-topbar-height', `${Math.max(topbarHeight, 0)}px`);
    root.style.setProperty('--op-bottom-nav-height', `${Math.max(bottomNavHeight, 0)}px`);
    root.style.setProperty('--op-mobile-bottom-clearance', `calc(${Math.max(effectiveBottomNav, 0)}px + var(--op-bottom-safe) + 0.75rem)`);

    body.classList.toggle('op-touch-ui', coarseTouch);
    body.classList.toggle('op-virtual-keyboard-open', keyboardOpen);
    body.classList.toggle('op-keyboard-avoidance', keyboardOpen);
  }

  function queueMobileChromeSync() {
    if (queuedFrame) window.cancelAnimationFrame(queuedFrame);
    queuedFrame = window.requestAnimationFrame(syncMobileChromeMetrics);
  }

  function revealFocusedField(target) {
    if (!isFormField(target) || !hasCoarseTouch()) return;
    window.setTimeout(() => {
      if (document.activeElement !== target || typeof target.scrollIntoView !== 'function') return;
      target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
      queueMobileChromeSync();
    }, 180);
  }

  document.addEventListener('focusin', (event) => {
    if (!isFormField(event.target)) return;
    document.body && document.body.classList.add('op-has-focused-field');
    revealFocusedField(event.target);
  });

  document.addEventListener('focusout', () => {
    window.setTimeout(() => {
      const activeElement = document.activeElement;
      if (isFormField(activeElement)) return;
      document.body && document.body.classList.remove('op-has-focused-field');
      queueMobileChromeSync();
    }, 80);
  });

  document.addEventListener('DOMContentLoaded', queueMobileChromeSync);
  window.addEventListener('load', queueMobileChromeSync);
  window.addEventListener('pageshow', queueMobileChromeSync);
  window.addEventListener('resize', queueMobileChromeSync, { passive: true });
  window.addEventListener('orientationchange', () => window.setTimeout(queueMobileChromeSync, 120), { passive: true });

  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', queueMobileChromeSync, { passive: true });
    window.visualViewport.addEventListener('scroll', queueMobileChromeSync, { passive: true });
  }

  queueMobileChromeSync();
})();

(function () {
  function copyAlloc(btn) {
    // Encontra o widget cinza (o container da distribuição rápida)
    const container = btn.closest('.bg-ap-neutral-50\\/50');

    if (!container) {
      console.error("Não achei a caixinha dessa divisão por aqui.");
      return;
    }

    // Busca apenas os checkboxes marcados dentro DESTE container
    const selected = Array.from(container.querySelectorAll('input[name="person_ids"]:checked'))
      .map(cb => cb.value);

    if (selected.length === 0) {
      const message = 'Escolha pelo menos uma pessoa antes de copiar essa divisão.';
      if (typeof window.showAppToast === 'function') {
        window.showAppToast(message, { tone: 'info' });
      } else {
        console.info('[alloc]', message);
      }
      return;
    }

    // Salva no navegador
    localStorage.setItem('copiedAlloc', JSON.stringify(selected));

    // Feedback visual no botão
    const originalText = btn.innerText;
    btn.innerText = "✅ Levei!";
    setTimeout(() => { btn.innerText = originalText; }, 1000);
  }
  function pasteAlloc(btn) {
    const data = localStorage.getItem('copiedAlloc');

    if (!data) {
      const message = 'Ainda não há nada copiado. Primeiro copie uma divisão e depois cole aqui.';
      if (typeof window.showAppToast === 'function') {
        window.showAppToast(message, { tone: 'info' });
      } else {
        console.info('[alloc]', message);
      }
      return;
    }

    const ids = JSON.parse(data);
    const container = btn.closest('.bg-ap-neutral-50\\/50');

    if (!container) return;

    // 1. Limpa as seleções atuais deste item
    container.querySelectorAll('input[name="person_ids"]').forEach(cb => cb.checked = false);

    // 2. Marca os novos IDs
    ids.forEach(id => {
      const cb = container.querySelector(`input[name="person_ids"][value="${id}"]`);
      if (cb) cb.checked = true;
    });

    // Feedback visual
    const originalText = btn.innerText;
    btn.innerText = "✅ Ficou igual!";
    setTimeout(() => { btn.innerText = originalText; }, 1000);
  }

  window.copyAlloc = copyAlloc;
  window.pasteAlloc = pasteAlloc;
})();


(function () {
  let dialogState = null;
  let appToastState = null;

  function toneClasses(tone) {
    const base = 'w-full rounded-2xl px-4 py-3 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-offset-2 dark:focus:ring-offset-ap-neutral-900';
    if (tone === 'danger') return `${base} bg-red-600 text-white hover:bg-red-700 focus:ring-red-500`;
    if (tone === 'cancel') return `${base} border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 focus:ring-red-400 dark:border-red-800 dark:bg-red-900/20 dark:text-red-200 dark:hover:bg-red-900/35 dark:focus:ring-red-500`;
    if (tone === 'primary') return `${base} bg-ap-neutral-900 text-white hover:bg-ap-neutral-800 focus:ring-ap-neutral-500 dark:bg-ap-neutral-100 dark:text-ap-neutral-900 dark:hover:bg-white dark:focus:ring-ap-neutral-300`;
    return `${base} border border-ap-neutral-200 bg-white text-ap-neutral-700 hover:bg-ap-neutral-50 focus:ring-ap-neutral-400 dark:border-ap-neutral-700 dark:bg-ap-neutral-800 dark:text-ap-neutral-100 dark:hover:bg-ap-neutral-700 dark:focus:ring-ap-neutral-500`;
  }

  function getToastToneClasses(tone) {
    if (tone === 'success') {
      return 'border-ap-positive-200 bg-ap-positive-50 text-ap-positive-900 dark:border-ap-positive-800 dark:bg-ap-positive-900/35 dark:text-ap-positive-100';
    }
    if (tone === 'error') {
      return 'border-red-200 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-900/35 dark:text-red-100';
    }
    if (tone === 'warning') {
      return 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-900/35 dark:text-amber-100';
    }
    return 'border-ap-accent-200 bg-ap-accent-50 text-ap-accent-900 dark:border-ap-accent-800 dark:bg-ap-accent-900/35 dark:text-ap-accent-100';
  }

  function normalizeToastArgs(message, toneOrOptions, maybeOptions) {
    if (typeof toneOrOptions === 'string') {
      return { ...(maybeOptions || {}), tone: toneOrOptions, message };
    }
    return { ...(toneOrOptions || {}), message };
  }

  function hasVisibleMonthSheet() {
    const surface = document.querySelector('[data-month-sheet-surface]');
    if (!surface) return false;
    const root = surface.closest('.fixed.inset-0');
    return !!(root && !root.classList.contains('hidden'));
  }

  function setDialogVisibility(state, visible) {
    state.root.classList.toggle('hidden', !visible);
    state.root.setAttribute('aria-hidden', visible ? 'false' : 'true');

    if (visible) {
      if (state.root.parentElement === document.body) {
        document.body.appendChild(state.root);
      }
      document.body.classList.add('overflow-hidden');
      return;
    }

    if (!hasVisibleMonthSheet()) {
      document.body.classList.remove('overflow-hidden');
    }
  }

  function ensureActionDialog() {
    if (dialogState && dialogState.root && document.body.contains(dialogState.root)) {
      return dialogState;
    }

    const root = document.createElement('div');
    root.className = 'fixed inset-0 z-[10070] hidden';
    root.dataset.appActionDialog = '1';
    root.setAttribute('aria-hidden', 'true');
    root.innerHTML = `
      <div class="absolute inset-0 bg-ap-neutral-950/60 backdrop-blur-sm" data-dialog-backdrop></div>
      <div class="relative z-10 flex min-h-full items-end justify-center p-4 sm:items-center">
        <div class="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-lg ring-1 ring-ap-neutral-200 dark:bg-ap-neutral-900 dark:ring-ap-neutral-700" data-dialog-surface role="dialog" aria-modal="true" aria-labelledby="op-app-dialog-title" aria-describedby="op-app-dialog-message">
          <div class="border-b border-ap-neutral-200 px-5 py-4 dark:border-ap-neutral-800">
            <div class="hidden pb-2" data-dialog-badge-wrap>
              <span class="inline-flex items-center rounded-full px-2.5 py-1 text-[0.68rem] font-semibold uppercase tracking-[0.12em]" data-dialog-badge></span>
            </div>
            <h3 class="text-base font-bold text-ap-neutral-900 dark:text-ap-neutral-100" id="op-app-dialog-title" data-dialog-title></h3>
            <p class="mt-1 hidden text-sm leading-6 text-ap-neutral-500 dark:text-ap-neutral-400" data-dialog-subtitle></p>
          </div>
          <div class="px-5 py-4 space-y-4">
            <p class="text-sm leading-6 text-ap-neutral-600 whitespace-pre-line dark:text-ap-neutral-300" id="op-app-dialog-message" data-dialog-message></p>
            <div class="hidden" data-dialog-body></div>
          </div>
          <div class="flex flex-col gap-2 px-5 pb-5" data-dialog-buttons></div>
        </div>
      </div>
    `;
    document.body.appendChild(root);

    dialogState = {
      root,
      surface: root.querySelector('[data-dialog-surface]'),
      title: root.querySelector('[data-dialog-title]'),
      subtitle: root.querySelector('[data-dialog-subtitle]'),
      badgeWrap: root.querySelector('[data-dialog-badge-wrap]'),
      badge: root.querySelector('[data-dialog-badge]'),
      message: root.querySelector('[data-dialog-message]'),
      body: root.querySelector('[data-dialog-body]'),
      buttons: root.querySelector('[data-dialog-buttons]'),
      activeResolve: null,
      activeConfig: null,
      lastFocus: null
    };

    const closeDialog = (value) => {
      if (!dialogState?.activeResolve) return;
      const resolve = dialogState.activeResolve;
      const focusTarget = dialogState.lastFocus;
      dialogState.activeResolve = null;
      dialogState.activeConfig = null;
      dialogState.lastFocus = null;
      setDialogVisibility(dialogState, false);
      resolve(value);
      if (focusTarget instanceof HTMLElement && document.contains(focusTarget)) {
        window.requestAnimationFrame(() => {
          try {
            focusTarget.focus({ preventScroll: true });
          } catch (_) {
            focusTarget.focus();
          }
        });
      }
    };

    root.querySelector('[data-dialog-backdrop]')?.addEventListener('click', () => {
      if (dialogState?.activeConfig?.closeOnBackdrop === false) return;
      closeDialog(dialogState?.activeConfig?.dismissValue ?? null);
    });
    root.addEventListener('click', (event) => {
      const surface = dialogState?.surface;
      if (!dialogState?.activeResolve || !surface) return;
      if (surface.contains(event.target)) return;
      if (dialogState?.activeConfig?.closeOnBackdrop === false) return;
      closeDialog(dialogState?.activeConfig?.dismissValue ?? null);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !dialogState?.activeResolve) return;
      if (dialogState?.activeConfig?.closeOnEscape === false) return;
      closeDialog(dialogState?.activeConfig?.dismissValue ?? null);
    });

    dialogState.close = closeDialog;
    return dialogState;
  }

  function applyDialogBadge(state, tone) {
    if (!(state?.badge instanceof HTMLElement) || !(state?.badgeWrap instanceof HTMLElement)) return;
    const classes = tone === 'error'
      ? 'bg-red-100 text-red-700 dark:bg-red-900/35 dark:text-red-200'
      : tone === 'success'
        ? 'bg-ap-positive-100 text-ap-positive-700 dark:bg-ap-positive-900/35 dark:text-ap-positive-200'
        : tone === 'warning'
          ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/35 dark:text-amber-200'
          : 'bg-ap-neutral-100 text-ap-neutral-700 dark:bg-ap-neutral-800 dark:text-ap-neutral-200';
    const label = tone === 'error'
      ? 'Atenção'
      : tone === 'success'
        ? 'Concluído'
        : tone === 'warning'
          ? 'Cuidado'
          : 'Aviso';
    state.badge.className = `inline-flex items-center rounded-full px-2.5 py-1 text-[0.68rem] font-semibold uppercase tracking-[0.12em] ${classes}`;
    state.badge.textContent = label;
    state.badgeWrap.classList.remove('hidden');
  }

  function showActionDialog({
    title = 'Confirma essa ação?',
    subtitle = '',
    message = '',
    tone = 'info',
    options = [],
    body = null,
    widthClass = 'max-w-md',
    closeOnBackdrop = true,
    closeOnEscape = true,
    dismissValue = null,
    onOpen = null
  } = {}) {
    const state = ensureActionDialog();

    if (state.activeResolve) {
      const previousResolve = state.activeResolve;
      state.activeResolve = null;
      previousResolve(dismissValue);
    }

    const normalizedOptions = Array.isArray(options) && options.length
      ? options
      : [{ label: 'Entendi', value: true, tone: tone === 'error' ? 'danger' : 'primary' }];

    state.activeConfig = { closeOnBackdrop, closeOnEscape, dismissValue };
    state.lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    state.title.textContent = title;
    state.subtitle.textContent = subtitle || '';
    state.subtitle.classList.toggle('hidden', !subtitle);
    state.message.textContent = message || '';
    state.message.classList.toggle('hidden', !message);
    state.body.innerHTML = '';
    state.body.classList.add('hidden');
    state.buttons.innerHTML = '';
    applyDialogBadge(state, tone);

    if (state.surface instanceof HTMLElement) {
      state.surface.className = state.surface.className.replace(/max-w-[^\s]+/g, '').trim();
      state.surface.classList.add(widthClass || 'max-w-md');
    }

    if (typeof body === 'string' && body.trim()) {
      state.body.innerHTML = body;
      state.body.classList.remove('hidden');
    } else if (body instanceof HTMLElement) {
      state.body.appendChild(body);
      state.body.classList.remove('hidden');
    } else if (typeof body === 'function') {
      body(state.body, state);
      state.body.classList.toggle('hidden', !state.body.childElementCount && !state.body.textContent.trim());
    }

    return new Promise((resolve) => {
      state.activeResolve = resolve;

      normalizedOptions.forEach((option, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = toneClasses(option.tone || 'secondary');
        button.textContent = option.label;
        button.addEventListener('click', () => {
          if (typeof option.onSelect === 'function') option.onSelect(state);
          else state.close(option.value);
        });
        state.buttons.appendChild(button);
        if (option.autofocus || index === 0) {
          window.requestAnimationFrame(() => button.focus());
        }
      });

      setDialogVisibility(state, true);

      if (typeof onOpen === 'function') {
        window.requestAnimationFrame(() => onOpen(state));
      }
    });
  }

  // Fluxo dedicado às confirmações de envio: uma única janela permanece aberta
  // durante a execução e a resposta final. A requisição só começa após Confirmar.
  function showSharingExecutionDialog({ title = 'Confirmar envio', message = '', run,
    processingMessage = 'Enviando…', successTitle = 'Envio concluído',
    successMessage = 'Operação concluída.', summarize = null } = {}) {
    if (typeof run !== 'function') throw new TypeError('SHARING_EXECUTION_RUN_REQUIRED');
    let busy = false;
    const addButton = (state, label, tone, handler) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = toneClasses(tone);
      button.textContent = label;
      button.addEventListener('click', handler);
      state.buttons.appendChild(button);
      window.requestAnimationFrame(() => button.focus());
    };
    const drawSpinner = (state) => {
      state.body.replaceChildren();
      const wrapper = document.createElement('div');
      wrapper.className = 'flex items-center gap-3 py-2 text-sm font-semibold text-ap-neutral-600 dark:text-ap-neutral-300';
      const spinner = document.createElement('span');
      spinner.className = 'inline-block h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-ap-accent-500 border-t-transparent';
      spinner.setAttribute('role', 'status');
      spinner.setAttribute('aria-label', 'Processando');
      wrapper.appendChild(spinner);
      wrapper.appendChild(document.createTextNode(processingMessage));
      state.body.appendChild(wrapper);
      state.body.classList.remove('hidden');
    };
    const execute = async (state) => {
      if (busy) return;
      busy = true;
      state.activeConfig.closeOnBackdrop = false;
      state.activeConfig.closeOnEscape = false;
      state.buttons.replaceChildren();
      state.title.textContent = title;
      state.message.textContent = processingMessage;
      drawSpinner(state);
      try {
        const result = await run();
        state.title.textContent = successTitle;
        const summary = typeof summarize === 'function' ? summarize(result) : successMessage;
        state.message.textContent = String(summary || successMessage);
        state.body.replaceChildren();
        state.body.classList.add('hidden');
        applyDialogBadge(state, 'success');
        busy = false;
        addButton(state, 'OK', 'primary', () => state.close(true));
      } catch (error) {
        state.title.textContent = 'Não foi possível concluir';
        state.message.textContent = error?.message || 'Não consegui concluir a operação.';
        state.body.replaceChildren();
        state.body.classList.add('hidden');
        applyDialogBadge(state, 'error');
        state.activeConfig.closeOnBackdrop = true;
        state.activeConfig.closeOnEscape = true;
        busy = false;
        addButton(state, 'Tentar novamente', 'primary', () => execute(state));
        addButton(state, 'Fechar', 'cancel', () => state.close(false));
      }
    };
    return showActionDialog({ title, message,
      options: [
        { label: 'Confirmar', tone: 'primary', value: true, onSelect: execute },
        { label: 'Cancelar', tone: 'cancel', value: false }
      ]
    });
  }

  async function showAppAlert({ title = 'Aviso', message = '', tone = 'info', buttonLabel = 'Entendi' } = {}) {
    return showActionDialog({
      title,
      message,
      tone,
      options: [
        { label: buttonLabel, value: true, tone: tone === 'error' ? 'danger' : 'primary' }
      ]
    });
  }

  async function copyTextToClipboard(value) {
    const text = String(value || '');
    if (!text) return false;

    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_error) {
        // segue para o fallback local
      }
    }

    try {
      const helper = document.createElement('textarea');
      helper.value = text;
      helper.setAttribute('readonly', 'readonly');
      helper.setAttribute('aria-hidden', 'true');
      helper.style.position = 'fixed';
      helper.style.top = '-9999px';
      helper.style.left = '-9999px';
      helper.style.opacity = '0';
      helper.style.pointerEvents = 'none';
      document.body.appendChild(helper);
      try {
        helper.focus({ preventScroll: true });
      } catch (_error) {
        helper.focus();
      }
      helper.select();
      if (typeof helper.setSelectionRange === 'function') {
        helper.setSelectionRange(0, helper.value.length);
      }
      const copied = typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
      helper.remove();
      return !!copied;
    } catch (_error) {
      return false;
    }
  }

  function focusCopyDialogField(field) {
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
    window.requestAnimationFrame(() => {
      try {
        field.focus({ preventScroll: true });
      } catch (_error) {
        field.focus();
      }
      field.select();
      if (typeof field.setSelectionRange === 'function') {
        field.setSelectionRange(0, field.value.length);
      }
    });
  }

  async function showCopyValueDialog({
    title = 'Copie este link',
    message = 'Não consegui copiar automaticamente neste navegador. Tente outra vez ou copie manualmente pelo campo abaixo.',
    value = '',
    label = 'Conteúdo',
    tone = 'warning',
    copyLabel = 'Copiar',
    copiedLabel = 'Copiado',
    closeLabel = 'Fechar',
    successMessage = 'Conteúdo copiado',
    hintMessage = 'O campo fica pronto para seleção manual caso a cópia automática seja bloqueada.'
  } = {}) {
    const text = String(value || '');
    let field = null;
    let copyButton = null;
    let copied = false;

    await showActionDialog({
      title,
      message,
      tone,
      widthClass: 'max-w-xl',
      body(container) {
        const wrapper = document.createElement('div');
        wrapper.className = 'op-copy-dialog';

        const labelEl = document.createElement('label');
        labelEl.className = 'op-copy-dialog__label';
        labelEl.textContent = label;
        wrapper.appendChild(labelEl);

        field = document.createElement('textarea');
        field.className = 'op-copy-dialog__field';
        field.value = text;
        field.readOnly = true;
        field.spellcheck = false;
        field.rows = Math.min(6, Math.max(3, Math.ceil(Math.max(text.length, 1) / 72)));
        field.setAttribute('aria-label', label);
        wrapper.appendChild(field);

        const hint = document.createElement('p');
        hint.className = 'op-copy-dialog__hint';
        hint.textContent = hintMessage;
        wrapper.appendChild(hint);

        const actions = document.createElement('div');
        actions.className = 'op-copy-dialog__actions';

        copyButton = document.createElement('button');
        copyButton.type = 'button';
        copyButton.className = 'op-btn op-btn-primary op-btn--compact';
        copyButton.textContent = copyLabel;
        copyButton.addEventListener('click', async () => {
          if (copyButton.disabled) return;
          copyButton.disabled = true;
          const didCopy = await copyTextToClipboard(text);
          if (didCopy) {
            copied = true;
            copyButton.textContent = copiedLabel;
            focusCopyDialogField(field);
            showAppToast(successMessage, { tone: 'success' });
            return;
          }
          copyButton.disabled = false;
          focusCopyDialogField(field);
          showAppToast('A cópia automática não está disponível. Selecione o texto e copie manualmente.', {
            tone: 'warning',
            title: 'Cópia manual'
          });
        });
        actions.appendChild(copyButton);
        wrapper.appendChild(actions);

        container.appendChild(wrapper);
      },
      options: [
        { label: closeLabel, value: false, tone: 'secondary' }
      ],
      onOpen() {
        focusCopyDialogField(field);
      }
    });

    return copied;
  }

  function ensureAppToastRoot() {
    if (appToastState?.root && document.body.contains(appToastState.root)) {
      return appToastState;
    }

    const root = document.createElement('div');
    root.dataset.appToastRoot = '1';
    root.className = 'pointer-events-none fixed inset-x-0 top-4 z-[10060] flex flex-col items-center gap-2 px-4';
    document.body.appendChild(root);

    appToastState = { root };
    return appToastState;
  }

  function removeToastLater(toast, delay = 180) {
    window.setTimeout(() => {
      toast.remove();
      if (appToastState?.root && !appToastState.root.childElementCount) {
        appToastState.root.remove();
        appToastState = null;
      }
    }, delay);
  }

  function showAppToast(message, toneOrOptions = 'info', maybeOptions) {
    const config = normalizeToastArgs(message, toneOrOptions, maybeOptions);
    const text = String(config.message || '').trim();
    if (!text) return null;

    const state = ensureAppToastRoot();
    const title = String(config.title || '').trim();
    const tone = String(config.tone || 'info').trim().toLowerCase();
    const duration = Number.isFinite(Number(config.duration)) ? Math.max(1200, Number(config.duration)) : 3200;

    const toast = document.createElement('div');
    toast.dataset.appToast = '1';
    toast.setAttribute('role', tone === 'error' ? 'alert' : 'status');
    toast.className = `op-app-toast pointer-events-auto w-full max-w-md rounded-xl border px-4 py-3 text-sm shadow-lg backdrop-blur ${getToastToneClasses(tone)}`;

    if (title) {
      const titleEl = document.createElement('div');
      titleEl.className = 'font-semibold leading-5';
      titleEl.textContent = title;
      toast.appendChild(titleEl);

      const bodyEl = document.createElement('div');
      bodyEl.className = 'mt-1 text-sm leading-6 opacity-95';
      bodyEl.textContent = text;
      toast.appendChild(bodyEl);
    } else {
      const bodyEl = document.createElement('div');
      bodyEl.className = 'font-semibold leading-6';
      bodyEl.textContent = text;
      toast.appendChild(bodyEl);
    }

    state.root.appendChild(toast);

    const timer = window.setTimeout(() => {
      toast.classList.add('is-leaving');
      removeToastLater(toast);
    }, duration);

    toast.addEventListener('click', () => {
      window.clearTimeout(timer);
      toast.classList.add('is-leaving');
      removeToastLater(toast, 120);
    }, { once: true });

    return toast;
  }

  async function confirmTypedAction(message, phrase = 'Eu confirmo') {
    const result = await showActionDialog({
      title: 'Confirma a exclusão?',
      message,
      tone: 'error',
      options: [
        { label: 'Excluir', value: true, tone: 'danger' },
        { label: 'Cancelar', value: false, tone: 'cancel' }
      ]
    });

    return result === true;
  }

  async function confirmDangerAction({
    title = 'Confirma esta ação?',
    message = '',
    confirmLabel = 'Confirmar'
  } = {}) {
    const result = await showActionDialog({
      title,
      message,
      tone: 'error',
      options: [
        { label: confirmLabel, value: true, tone: 'danger' },
        { label: 'Cancelar', value: false, tone: 'cancel' }
      ]
    });

    return result === true;
  }

  window.showActionDialog = showActionDialog;
  window.showSharingExecutionDialog = showSharingExecutionDialog;
  window.showAppAlert = showAppAlert;
  window.showAppToast = showAppToast;

  function showManualPurchaseSavedToast(data) {
    const toast = showAppToast(data?.message || 'Compra cadastrada.', { tone: 'success', duration: 5800 });
    const competence = data?.competence || {};
    const year = Number(competence.year), month = Number(competence.month);
    const onMonth = /^\/month\/(\d{4})\/(\d{1,2})\/?$/.exec(window.location.pathname);
    const matchInMonth = onMonth && (Array.isArray(data?.competences) ? data.competences : []).find(entry =>
      Number(entry.year) === Number(onMonth[1]) && Number(entry.month) === Number(onMonth[2]));
    const samePeriod = !!matchInMonth || !!(onMonth && Number(onMonth[1]) === year && Number(onMonth[2]) === month);
    const createdId = Number(matchInMonth?.id || (Array.isArray(data?.createdTxnIds) ? data.createdTxnIds[0] : 0));
    const hasFilter = onMonth && Array.from(new URLSearchParams(window.location.search).keys()).some(k => k.startsWith('f_'));
    if (!toast || !Number.isSafeInteger(year) || year < 1900 || year > 2200 || !Number.isInteger(month) || month < 1 || month > 12 || !Number.isSafeInteger(createdId) || createdId <= 0) return;
    if (samePeriod && !hasFilter) return; // /month updates in-place.
    const link = document.createElement('a');
    link.href = `/month/${matchInMonth?.year || year}/${matchInMonth?.month || month}?focus_txn=${createdId}`;
    link.textContent = 'Ver compra';
    link.className = 'block mt-1 font-semibold underline underline-offset-2';
    link.addEventListener('click', (event) => event.stopPropagation());
    toast.appendChild(link);
  }
  window.showManualPurchaseSavedToast = showManualPurchaseSavedToast;
  window.copyTextToClipboard = copyTextToClipboard;
  window.showCopyValueDialog = showCopyValueDialog;
  window.confirmTypedAction = confirmTypedAction;
  window.confirmDangerAction = confirmDangerAction;
})();

(function () {
  function normalizeDayNumber(value) {
    const num = Number(value);
    if (!Number.isInteger(num) || num < 1 || num > 31) return null;
    return num;
  }

  function shiftMonth(year, month, amount) {
    let y = year;
    let m = month + amount;

    while (m > 12) {
      m -= 12;
      y += 1;
    }

    while (m < 1) {
      m += 12;
      y -= 1;
    }

    return { year: y, month: m };
  }

  function computeSuggestedFirstDue(dateValue, closeDayValue, dueDayValue) {
    if (!dateValue) return "";

    const parts = String(dateValue).split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return "";

    const [inputYear, inputMonth, inputDay] = parts;
    let year = inputYear;
    let month = inputMonth;
    const closeDay = normalizeDayNumber(closeDayValue);
    const dueDay = normalizeDayNumber(dueDayValue);

    if (closeDay && dueDay && closeDay > dueDay) {
      ({ year, month } = shiftMonth(year, month, 1));
    }

    if (closeDay) {
      const lastDayOfPurchaseMonth = new Date(inputYear, inputMonth, 0).getDate();
      const effectiveCloseDay = Math.min(closeDay, lastDayOfPurchaseMonth);
      if (inputDay >= effectiveCloseDay) {
        ({ year, month } = shiftMonth(year, month, 1));
      }
    }

    return `${year}-${String(month).padStart(2, '0')}`;
  }

  window.OPComputeSuggestedFirstDue = computeSuggestedFirstDue;

  function bindAutoFirstDue(form) {
    const dateInput = form.querySelector('[data-manual-date-input]');
    const cardSelect = form.querySelector('[data-manual-card-select]');
    const firstDueInput = form.querySelector('[data-manual-first-due]');

    if (!(dateInput instanceof HTMLInputElement) || !(cardSelect instanceof HTMLSelectElement) || !(firstDueInput instanceof HTMLInputElement)) {
      return;
    }

    const refreshSuggestion = () => {
      const selectedOption = cardSelect.options[cardSelect.selectedIndex];
      const suggested = computeSuggestedFirstDue(dateInput.value, selectedOption?.dataset.closeDay || '', selectedOption?.dataset.dueDay || '');
      if (suggested) {
        firstDueInput.value = suggested;
      }
    };

    form.__opRefreshFirstDue = refreshSuggestion;

    dateInput.addEventListener('change', refreshSuggestion);
    dateInput.addEventListener('input', refreshSuggestion);
    cardSelect.addEventListener('change', refreshSuggestion);
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-auto-first-due-form]').forEach(bindAutoFirstDue);
  });
})();

(function () {
  const MANUAL_PURCHASE_LAST_CARD_KEY = 'op:last-manual-card-id';
  const MANUAL_PURCHASE_DRAFT_DB_NAME = 'acerttapay-local-drafts-v1';
  const MANUAL_PURCHASE_DRAFT_STORE_NAME = 'drafts';
  const MANUAL_PURCHASE_DRAFT_KEY = 'manual_purchase';
  const MANUAL_PURCHASE_DRAFT_SUMMARY_KEY = 'acerttapay:offline-draft-summary';
  const MANUAL_PURCHASE_DRAFT_PURGE_KEY = 'acerttapay:purge-local-drafts';

  function getLocalTodayISO() {
    const now = new Date();
    const local = new Date(now.getTime() - (now.getTimezoneOffset() * 60000));
    return local.toISOString().slice(0, 10);
  }

  function safeLocalStorageGet(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (error) {
      return null;
    }
  }

  function safeLocalStorageSet(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (error) {
      // Sem drama: se o navegador travar o storage, o app segue normal.
    }
  }

  function safeLocalStorageRemove(key) {
    try {
      window.localStorage.removeItem(key);
    } catch (error) {
      // noop
    }
  }

  function readLastManualCardId() {
    return safeLocalStorageGet(MANUAL_PURCHASE_LAST_CARD_KEY) || '';
  }

  function writeLastManualCardId(cardId) {
    const normalized = String(cardId || '').trim();
    if (!normalized) return;
    safeLocalStorageSet(MANUAL_PURCHASE_LAST_CARD_KEY, normalized);
  }

  function restoreLastManualCard(form) {
    if (!(form instanceof HTMLFormElement)) return;

    const cardSelect = form.querySelector('[data-manual-card-select]');
    if (!(cardSelect instanceof HTMLSelectElement) || !cardSelect.options.length) return;

    const lastCardId = readLastManualCardId();
    if (!lastCardId) return;

    const matchingOption = Array.from(cardSelect.options).find((option) => String(option.value || '') === lastCardId);
    if (!matchingOption) return;

    cardSelect.value = lastCardId;
  }

  function focusManualAmount(input) {
    if (!(input instanceof HTMLInputElement)) return;

    const focusNow = () => {
      try {
        input.focus({ preventScroll: true });
      } catch (error) {
        input.focus();
      }
      try {
        input.select();
      } catch (error) {
        // noop
      }
    };

    focusNow();
    requestAnimationFrame(focusNow);
    window.setTimeout(focusNow, 120);
  }

  function syncManualPurchaseDefaults(modal) {
    if (!(modal instanceof HTMLElement)) return;

    const form = modal.querySelector('[data-local-draft-flow="manual_purchase"]');
    if (!(form instanceof HTMLFormElement)) return;

    const dateInput = form.querySelector('[data-manual-date-input]');
    if (dateInput instanceof HTMLInputElement && !dateInput.value) {
      dateInput.value = getLocalTodayISO();
    }

    restoreLastManualCard(form);

    if (typeof form.__opRefreshFirstDue === 'function') {
      form.__opRefreshFirstDue();
    }
  }

  function moveManualPurchaseModalToBody(modal) {
    if (!(modal instanceof HTMLElement)) return modal;
    if (modal.parentElement === document.body) return modal;
    document.body.appendChild(modal);
    return modal;
  }

  function getDraftDbPromise() {
    if (window.__opManualPurchaseDraftDbPromise) {
      return window.__opManualPurchaseDraftDbPromise;
    }

    if (!('indexedDB' in window)) {
      return Promise.reject(new Error('IndexedDB indisponível neste navegador.'));
    }

    window.__opManualPurchaseDraftDbPromise = new Promise((resolve, reject) => {
      const request = window.indexedDB.open(MANUAL_PURCHASE_DRAFT_DB_NAME, 1);

      request.onerror = () => {
        reject(request.error || new Error('Não consegui abrir a base local de rascunhos.'));
      };

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(MANUAL_PURCHASE_DRAFT_STORE_NAME)) {
          db.createObjectStore(MANUAL_PURCHASE_DRAFT_STORE_NAME, { keyPath: 'key' });
        }
      };

      request.onsuccess = () => {
        resolve(request.result);
      };
    }).catch((error) => {
      delete window.__opManualPurchaseDraftDbPromise;
      throw error;
    });

    return window.__opManualPurchaseDraftDbPromise;
  }

  async function withDraftStore(mode, callback) {
    const db = await getDraftDbPromise();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(MANUAL_PURCHASE_DRAFT_STORE_NAME, mode);
      const store = transaction.objectStore(MANUAL_PURCHASE_DRAFT_STORE_NAME);

      let settled = false;
      function finish(handler) {
        return (value) => {
          if (settled) return;
          settled = true;
          handler(value);
        };
      }

      transaction.oncomplete = finish(resolve);
      transaction.onabort = finish(() => reject(transaction.error || new Error('A operação local foi interrompida.')));
      transaction.onerror = finish(() => reject(transaction.error || new Error('A operação local falhou.')));

      try {
        callback(store, transaction);
      } catch (error) {
        reject(error);
      }
    });
  }

  async function getManualPurchaseDraftRecord() {
    try {
      const db = await getDraftDbPromise();
      return await new Promise((resolve, reject) => {
        const transaction = db.transaction(MANUAL_PURCHASE_DRAFT_STORE_NAME, 'readonly');
        const store = transaction.objectStore(MANUAL_PURCHASE_DRAFT_STORE_NAME);
        const request = store.get(MANUAL_PURCHASE_DRAFT_KEY);
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => reject(request.error || new Error('Não consegui ler o rascunho local.'));
      });
    } catch (error) {
      return null;
    }
  }

  function syncManualPurchaseDraftSummary(summary) {
    if (!summary) {
      safeLocalStorageRemove(MANUAL_PURCHASE_DRAFT_SUMMARY_KEY);
      return;
    }

    safeLocalStorageSet(MANUAL_PURCHASE_DRAFT_SUMMARY_KEY, JSON.stringify(summary));
  }

  async function saveManualPurchaseDraftRecord(record) {
    try {
      await withDraftStore('readwrite', (store) => {
        store.put(record);
      });
      syncManualPurchaseDraftSummary({
        flow: 'manual_purchase',
        updatedAt: record.updatedAt,
        description: record.payload?.description || '',
        amount: record.payload?.amount || '',
        sourceLabel: record.payload?.sourceLabel || '',
        sourcePath: record.payload?.sourcePath || ''
      });
      return true;
    } catch (error) {
      return false;
    }
  }

  async function clearManualPurchaseDraftRecord() {
    try {
      await withDraftStore('readwrite', (store) => {
        store.delete(MANUAL_PURCHASE_DRAFT_KEY);
      });
    } catch (error) {
      // noop
    }
    syncManualPurchaseDraftSummary(null);
  }

  async function clearAllLocalDraftRecords() {
    try {
      await withDraftStore('readwrite', (store) => {
        store.clear();
      });
    } catch (error) {
      // noop
    }
    syncManualPurchaseDraftSummary(null);
  }

  function requestLocalDraftPurge() {
    safeLocalStorageSet(MANUAL_PURCHASE_DRAFT_PURGE_KEY, '1');
    syncManualPurchaseDraftSummary(null);
  }

  async function consumeLocalDraftPurgeRequest() {
    if (safeLocalStorageGet(MANUAL_PURCHASE_DRAFT_PURGE_KEY) !== '1') return;
    safeLocalStorageRemove(MANUAL_PURCHASE_DRAFT_PURGE_KEY);
    await clearAllLocalDraftRecords();
  }

  function formatDraftTimestamp(isoValue) {
    if (!isoValue) return '';
    const parsed = new Date(isoValue);
    if (Number.isNaN(parsed.getTime())) return '';
    return new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'short'
    }).format(parsed);
  }

  function getCurrentRouteLabel() {
    const path = String(window.location.pathname || '/');
    if (path === '/') return 'Painel';
    if (path === '/geral') return 'Visão Mensal';
    if (/^\/month\//.test(path) || path === '/month') return 'Compras';
    if (/^\/summary\//.test(path) || path === '/summary') return 'Resumo';
    if (/^\/analytics\//.test(path) || path === '/analytics') return 'Análises';
    if (/^\/detalhamento\//.test(path) || path === '/detalhamento') return 'Detalhamento';
    return document.title || 'app';
  }

  function buildManualPurchaseDraftPayload(form) {
    const readValue = (selector) => {
      const field = form.querySelector(selector);
      if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement) {
        return String(field.value || '').trim();
      }
      return '';
    };

    const readChecked = (selector) => {
      const field = form.querySelector(selector);
      return field instanceof HTMLInputElement ? field.checked : false;
    };

    return {
      date: readValue('input[name="date"]'),
      card_id: readValue('select[name="card_id"]'),
      amount: readValue('input[name="amount"]'),
      installments: readValue('input[name="installments"]') || '1',
      first_due: readValue('input[name="first_due"]'),
      description: readValue('input[name="description"]'),
      purchase_category_id: readValue('select[name="purchase_category_id"]'),
      purchase_category_custom: readValue('input[name="purchase_category_custom"]'),
      assign_to_owner: readChecked('input[name="assign_to_owner"]'),
      is_recurring: readChecked('input[name="is_recurring"]'),
      sourcePath: `${window.location.pathname || '/'}${window.location.search || ''}${window.location.hash || ''}`,
      sourceLabel: getCurrentRouteLabel()
    };
  }

  function hasMeaningfulManualPurchaseDraft(payload) {
    if (!payload || typeof payload !== 'object') return false;
    if (String(payload.amount || '').trim()) return true;
    if (String(payload.description || '').trim()) return true;
    if (String(payload.purchase_category_id || '').trim()) return true;
    if (String(payload.purchase_category_custom || '').trim()) return true;
    if (payload.assign_to_owner || payload.is_recurring) return true;
    if (String(payload.installments || '1').trim() !== '1') return true;
    const today = getLocalTodayISO();
    if (String(payload.date || '').trim() && String(payload.date).trim() !== today) return true;
    return false;
  }

  function isManualPurchaseDraftPersistenceEnabled(form) {
    if (!(form instanceof HTMLFormElement)) return false;
    return !navigator.onLine || form.dataset.manualDraftMode === 'persisted';
  }

  async function persistManualPurchaseDraftFromForm(form, options = {}) {
    if (!(form instanceof HTMLFormElement)) return;
    const force = !!options.force;
    if (!force && !isManualPurchaseDraftPersistenceEnabled(form)) return;

    const payload = buildManualPurchaseDraftPayload(form);

    if (!hasMeaningfulManualPurchaseDraft(payload)) {
      await clearManualPurchaseDraftRecord();
      delete form.dataset.manualDraftMode;
      return;
    }

    const saved = await saveManualPurchaseDraftRecord({
      key: MANUAL_PURCHASE_DRAFT_KEY,
      flow: 'manual_purchase',
      version: 1,
      updatedAt: new Date().toISOString(),
      payload
    });

    if (saved) {
      form.dataset.manualDraftMode = 'persisted';
    }
  }

  function restoreSubmitButtonsAfterCanceledSubmit(form) {
    if (!(form instanceof HTMLFormElement)) return;

    const submitButtons = Array.from(form.querySelectorAll('button[type="submit"], input[type="submit"]'));
    submitButtons.forEach((button) => {
      if (button instanceof HTMLButtonElement) {
        if (button.dataset.originalHtml) {
          button.innerHTML = button.dataset.originalHtml;
          delete button.dataset.originalHtml;
        }
        button.disabled = false;
        button.classList.remove('op-button-loading');
      } else if (button instanceof HTMLInputElement) {
        if (button.dataset.originalValue) {
          button.value = button.dataset.originalValue;
          delete button.dataset.originalValue;
        }
        button.disabled = false;
        button.classList.remove('op-button-loading');
      }
    });
  }

  function applyManualPurchaseDraftToForm(form, payload) {
    if (!(form instanceof HTMLFormElement) || !payload || typeof payload !== 'object') return;

    const setInputValue = (selector, value) => {
      const field = form.querySelector(selector);
      if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement) {
        field.value = String(value || '');
      }
    };

    const setCheckboxValue = (selector, checked) => {
      const field = form.querySelector(selector);
      if (field instanceof HTMLInputElement) {
        field.checked = !!checked;
      }
    };

    const cardSelect = form.querySelector('select[name="card_id"]');
    if (cardSelect instanceof HTMLSelectElement) {
      const nextCardId = String(payload.card_id || '').trim();
      if (nextCardId && Array.from(cardSelect.options).some((option) => String(option.value || '') === nextCardId)) {
        cardSelect.value = nextCardId;
      }
    }

    setInputValue('input[name="date"]', payload.date || '');
    setInputValue('input[name="amount"]', payload.amount || '');
    setInputValue('input[name="installments"]', payload.installments || '1');
    setInputValue('input[name="description"]', payload.description || '');

    const categorySelect = form.querySelector('select[name="purchase_category_id"]');
    if (categorySelect instanceof HTMLSelectElement) {
      const rawCategoryValue = String(payload.purchase_category_id || '').trim();
      const wantsCustom = rawCategoryValue === '__new__' || (!!payload.purchase_category_custom && !rawCategoryValue);
      const nextValue = wantsCustom
        ? '__new__'
        : (Array.from(categorySelect.options).some((option) => String(option.value || '') === rawCategoryValue) ? rawCategoryValue : '');
      categorySelect.value = nextValue;
      categorySelect.dispatchEvent(new Event('change', { bubbles: true }));
    }

    const customCategoryInput = form.querySelector('input[name="purchase_category_custom"]');
    if (customCategoryInput instanceof HTMLInputElement) {
      customCategoryInput.value = String(payload.purchase_category_custom || '');
    }

    setCheckboxValue('input[name="assign_to_owner"]', payload.assign_to_owner);
    setCheckboxValue('input[name="is_recurring"]', payload.is_recurring);

    const recurringToggle = form.querySelector('[data-recurring-toggle]');
    if (recurringToggle instanceof HTMLInputElement) {
      recurringToggle.dispatchEvent(new Event('change', { bubbles: true }));
    }

    if (payload.first_due) {
      setInputValue('input[name="first_due"]', payload.first_due);
    } else if (typeof form.__opRefreshFirstDue === 'function') {
      form.__opRefreshFirstDue();
    }
  }

  function resetManualPurchaseForm(modal, form) {
    if (!(modal instanceof HTMLElement) || !(form instanceof HTMLFormElement)) return;
    form.reset();
    syncManualPurchaseDefaults(modal);

    const categorySelect = form.querySelector('select[name="purchase_category_id"]');
    if (categorySelect instanceof HTMLSelectElement) {
      categorySelect.dispatchEvent(new Event('change', { bubbles: true }));
    }

    const recurringToggle = form.querySelector('[data-recurring-toggle]');
    if (recurringToggle instanceof HTMLInputElement) {
      recurringToggle.dispatchEvent(new Event('change', { bubbles: true }));
    }

    if (typeof form.__opRefreshFirstDue === 'function') {
      form.__opRefreshFirstDue();
    }
  }

  function formAlreadyHasMeaningfulDraftData(form) {
    if (!(form instanceof HTMLFormElement)) return false;
    return hasMeaningfulManualPurchaseDraft(buildManualPurchaseDraftPayload(form));
  }

  async function maybeRestoreManualPurchaseDraft(modal, form) {
    if (!(modal instanceof HTMLElement) || !(form instanceof HTMLFormElement)) return;
    if (form.dataset.manualDraftPromptOpen === '1') return;
    if (formAlreadyHasMeaningfulDraftData(form)) return;

    const draftRecord = await getManualPurchaseDraftRecord();
    if (!draftRecord || !draftRecord.payload || !hasMeaningfulManualPurchaseDraft(draftRecord.payload)) return;

    form.dataset.manualDraftPromptOpen = '1';

    const updatedLabel = formatDraftTimestamp(draftRecord.updatedAt || draftRecord.payload.capturedAt);
    const sourceLabel = draftRecord.payload.sourceLabel ? `Ele veio de ${draftRecord.payload.sourceLabel}.` : '';
    const message = [
      updatedLabel ? `Tem uma compra guardada neste aparelho desde ${updatedLabel}.` : 'Tem uma compra guardada neste aparelho.',
      sourceLabel,
      'Nada foi enviado para o app ainda. Você pode continuar de onde parou ou começar do zero.'
    ].filter(Boolean).join('\n\n');

    const choice = await window.showActionDialog({
      title: 'Quer retomar esse rascunho?',
      message,
      options: [
        { label: 'Continuar daqui', value: 'resume', tone: 'primary' },
        { label: 'Agora não', value: 'later', tone: 'secondary' },
        { label: 'Descartar rascunho', value: 'discard', tone: 'cancel' }
      ]
    });

    if (choice === 'resume') {
      applyManualPurchaseDraftToForm(form, draftRecord.payload);
      form.dataset.manualDraftMode = 'persisted';
    } else if (choice === 'discard') {
      await clearManualPurchaseDraftRecord();
      delete form.dataset.manualDraftMode;
      resetManualPurchaseForm(modal, form);
    }
  }

  function bindManualPurchaseDraftLifecycle(modal, form) {
    if (!(modal instanceof HTMLElement) || !(form instanceof HTMLFormElement) || form.dataset.manualDraftBound === '1') return;
    form.dataset.manualDraftBound = '1';

    let persistTimer = null;
    const schedulePersist = () => {
      window.clearTimeout(persistTimer);
      persistTimer = window.setTimeout(() => {
        persistManualPurchaseDraftFromForm(form);
      }, 180);
    };

    form.addEventListener('input', schedulePersist, true);
    form.addEventListener('change', schedulePersist, true);
    window.addEventListener('pagehide', () => {
      if (isManualPurchaseDraftPersistenceEnabled(form)) {
        persistManualPurchaseDraftFromForm(form, { force: true });
      }
    });

    form.addEventListener('submit', async (event) => {
      const cardSelect = form.querySelector('[data-manual-card-select]');
      if (cardSelect instanceof HTMLSelectElement) {
        writeLastManualCardId(cardSelect.value);
      }

      if (navigator.onLine) {
        delete form.dataset.manualDraftPromptOpen;
        return;
      }

      event.preventDefault();
      await persistManualPurchaseDraftFromForm(form, { force: true });
      restoreSubmitButtonsAfterCanceledSubmit(form);
      await window.showActionDialog({
        title: 'Sem internet agora',
        message: 'Guardamos essa compra como rascunho só neste aparelho. Quando a conexão voltar, é só abrir Nova compra de novo para revisar e enviar com calma.',
        options: [
          { label: 'Tudo certo', value: 'ok', tone: 'primary' }
        ]
      });
    });
  }

  function bindManualPurchaseDraftCleanup() {
    const requestPurge = () => {
      requestLocalDraftPurge();
    };

    document.querySelectorAll('a[href="/logout"]').forEach((link) => {
      link.addEventListener('click', requestPurge, { capture: true });
    });
  }

  function setupManualPurchaseModal() {
    const modal = moveManualPurchaseModalToBody(document.querySelector('[data-manual-modal]'));
    if (!(modal instanceof HTMLElement)) return;

    const form = modal.querySelector('[data-local-draft-flow="manual_purchase"]');
    const amountInput = modal.querySelector('[data-manual-amount-input]');
    const cardSelect = modal.querySelector('[data-manual-card-select]');
    const openButtons = Array.from(document.querySelectorAll('[data-manual-modal-open]')).filter((element) => element instanceof HTMLElement);
    const closeButtons = Array.from(modal.querySelectorAll('[data-manual-modal-close]')).filter((element) => element instanceof HTMLElement);
    const submitButton = modal.querySelector('.ap-purchase-form__submit');
    let submitting = false;
    const formError = document.createElement('p');
    formError.setAttribute('role', 'alert');
    formError.className = 'op-global-purchase__error';
    formError.hidden = true;
    if (form instanceof HTMLFormElement) form.prepend(formError);
    const setError = (message) => {
      formError.textContent = String(message || '').trim();
      formError.hidden = !message;
    };

    const openModal = async () => {
      document.body.classList.add('op-manual-modal-open');
      setError('');
      modal.classList.remove('hidden');
      modal.setAttribute('aria-hidden', 'false');
      syncManualPurchaseDefaults(modal);
      await maybeRestoreManualPurchaseDraft(modal, form);
      if (amountInput instanceof HTMLInputElement) {
        focusManualAmount(amountInput);
      }
    };

    const closeModal = ({ skipDraft = false } = {}) => {
      if (submitting) return;
      if (typeof window.closeOpRichSelectMenus === 'function') window.closeOpRichSelectMenus();
      if (!skipDraft && form instanceof HTMLFormElement && isManualPurchaseDraftPersistenceEnabled(form)) {
        persistManualPurchaseDraftFromForm(form, { force: true });
      }

      modal.classList.add('hidden');
      modal.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('op-manual-modal-open');
      if (form instanceof HTMLFormElement) {
        delete form.dataset.manualDraftPromptOpen;
        resetManualPurchaseForm(modal, form);
      }
    };

    openButtons.forEach((button) => {
      button.addEventListener('click', () => {
        openModal();
      });
    });

    closeButtons.forEach((button) => {
      button.addEventListener('click', () => closeModal());
    });

    modal.addEventListener('click', (event) => {
      if (event.target === modal) {
        closeModal();
      }
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !modal.classList.contains('hidden')) {
        closeModal();
      }
    });

    if (cardSelect instanceof HTMLSelectElement) {
      cardSelect.addEventListener('change', () => {
        writeLastManualCardId(cardSelect.value);
      });
    }

    if (form instanceof HTMLFormElement) {
      form.dataset.noSubmitState = '1';
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (submitting) return;
        if (!navigator.onLine) { setError('Sem internet. O lançamento não foi enviado.'); return; }
        const returnTo = form.querySelector('[data-manual-return-to]');
        if (returnTo instanceof HTMLInputElement) returnTo.value = window.location.pathname + window.location.search;
        submitting = true;
        setError('');
        if (submitButton instanceof HTMLButtonElement) {
          window.AcPurchaseActionFeedback?.startButton(submitButton, 'Salvando compra…');
          submitButton.disabled = true;
        }
        let committed = false;
        try {
          const response = await fetch(form.action, {
            method: 'POST', credentials: 'same-origin', redirect: 'manual',
            headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
            body: new URLSearchParams(new FormData(form))
          });
          if (response.redirected || response.status >= 300 && response.status < 400) {
            throw new Error('Sua sessão expirou. Entre novamente para continuar.');
          }
          const data = await response.json().catch(() => null);
          if (!response.ok || !data || data.ok !== true) {
            throw new Error(data?.message || 'Não consegui salvar a compra. Confira os campos.');
          }
          committed = true; // A successful response means the DB transaction already committed.
          await clearManualPurchaseDraftRecord();
          delete form.dataset.manualDraftMode;
          submitting = false;
          closeModal({ skipDraft: true });
          window.dispatchEvent(new CustomEvent('op:manual-purchase-created', {
            detail: {
              competence: data.competence || null,
              competences: data.competences || [],
              createdTxnIds: data.createdTxnIds || []
            }
          }));
          window.showManualPurchaseSavedToast?.(data);
        } catch (error) {
          if (committed) {
            submitting = false;
            closeModal({ skipDraft: true });
            window.showAppToast?.('Compra cadastrada. Confira a lista se precisar.', { tone: 'success' });
            return;
          }
          const message = String(error?.message || '').trim();
          const uncertain = error instanceof TypeError || /failed to fetch|networkerror|fetch failed/i.test(message);
          setError(uncertain
            ? 'Não foi possível confirmar o salvamento. Confira suas compras antes de tentar novamente.'
            : (message || 'Não consegui salvar a compra.'));
        } finally {
          submitting = false;
          if (submitButton instanceof HTMLButtonElement) {
            window.AcPurchaseActionFeedback?.stopButton(submitButton);
            submitButton.disabled = false;
          }
        }
      });
    }
    bindManualPurchaseDraftLifecycle(modal, form);
    syncManualPurchaseDefaults(modal);
  }

  // The single Mobile/PWA purchase modal lives in the shared footer, not in each page.
  // All fields and recurrence/due-date validations use the existing manual purchase route.
  function setupGlobalManualPurchaseModal() {
    const modal = document.querySelector('[data-global-purchase-modal]');
    const opener = document.querySelector('[data-global-purchase-open]');
    if (!(modal instanceof HTMLElement) || !(opener instanceof HTMLButtonElement)) return;
    const form = modal.querySelector('[data-global-purchase-form]');
    const sheet = modal.querySelector('.op-global-purchase__sheet');
    const cardSelect = modal.querySelector('[data-manual-card-select]');
    const categorySelect = modal.querySelector('[data-purchase-category-select]');
    const errorNode = modal.querySelector('[data-global-purchase-error]');
    const submitButton = modal.querySelector('[data-global-purchase-submit]');
    const amountInput = modal.querySelector('[data-manual-amount-input]');
    if (!(form instanceof HTMLFormElement) || !(sheet instanceof HTMLElement) ||
        !(cardSelect instanceof HTMLSelectElement) || !(categorySelect instanceof HTMLSelectElement)) return;

    form.dataset.noSubmitState = '1'; // async response manages the button itself
    let loaded = false;
    let opening = false;
    let submitting = false;
    let previousFocus = null;
    const setError = (message) => {
      if (!(errorNode instanceof HTMLElement)) return;
      errorNode.textContent = String(message || '').trim();
      errorNode.hidden = !message;
    };

    const populateOptions = (items, select, emptyLabel, lastValue) => {
      select.replaceChildren();
      if (!items.length && select === cardSelect) {
        select.add(new Option(emptyLabel, ''));
        return;
      }
      items.forEach((item) => {
        const option = new Option(item.name, String(item.id));
        if (select === cardSelect) {
          option.dataset.closeDay = String(item.close_day || '');
          option.dataset.dueDay = String(item.due_day || '');
          option.dataset.richIcon = String(item.brand_asset || '');
          option.dataset.richMeta = item.last4 ? `•••• ${item.last4}` : String(item.brand_label || '');
        }
        select.add(option);
      });
      if (select === categorySelect) {
        const createOption = new Option('+ Nova categoria', '__new__');
        createOption.dataset.richKind = 'create';
        select.add(createOption);
        select.add(new Option('Sem categoria', ''), 0);
      }
      if (lastValue && Array.from(select.options).some(o => o.value === lastValue)) {
        select.value = lastValue;
      } else if (select === categorySelect) {
        select.value = '';
      }
    };

    async function loadOptions() {
      const previousCard = cardSelect.value;
      const previousCategory = categorySelect.value;
      const response = await fetch('/txn/manual/options', {
        credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' }
      });
      if (!response.ok || response.redirected) throw new Error('Não consegui carregar seus cartões. Confira sua conexão.');
      const result = await response.json();
      if (!result || result.ok !== true || !Array.isArray(result.cards) || !Array.isArray(result.categories)) {
        throw new Error('Não consegui carregar as opções de compra.');
      }
      populateOptions(result.cards, cardSelect, 'Nenhum cartão disponível', previousCard);
      populateOptions(result.categories, categorySelect, 'Sem categoria', previousCategory);
      // The existing rich-select widget does not observe option mutations by itself.
      // Rebuild after each API refresh, including when there are no active cards.
      if (typeof window.enhanceOpRichSelects === 'function') window.enhanceOpRichSelects(modal);
      [cardSelect, categorySelect].forEach((select) => {
        if (typeof select.__opRichRebuild === 'function') select.__opRichRebuild();
      });
      // Category changes update the existing free-text category control.
      categorySelect.dispatchEvent(new Event('change', { bubbles: true }));
      cardSelect.dispatchEvent(new Event('change', { bubbles: true }));
      loaded = true;
      if (!result.cards.length) {
        setError('Você precisa cadastrar um cartão ativo antes de adicionar compras.');
        if (submitButton instanceof HTMLButtonElement) submitButton.disabled = true;
      } else if (submitButton instanceof HTMLButtonElement) {
        submitButton.disabled = false;
      }
    }

    const closeModal = () => {
      if (submitting) return;
      // Menus in dialogs float under document.body; close them before hiding the sheet.
      if (typeof window.closeOpRichSelectMenus === 'function') window.closeOpRichSelectMenus();
      if (isManualPurchaseDraftPersistenceEnabled(form)) persistManualPurchaseDraftFromForm(form, { force: true });
      modal.hidden = true;
      modal.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('op-global-purchase-open');
      delete form.dataset.manualDraftPromptOpen;
      resetManualPurchaseForm(modal, form);
      if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true });
    };

    const openModal = async () => {
      if (opening || submitting || !modal.hidden) return;
      opening = true;
      previousFocus = document.activeElement;
      modal.hidden = false;
      modal.setAttribute('aria-hidden', 'false');
      document.body.classList.add('op-global-purchase-open');
      setError('');
      sheet.focus({ preventScroll: true });
      try {
        // Load only on demand; refresh on later opens to honor disabled cards/categories.
        if (navigator.onLine || !loaded) await loadOptions();
        if (!loaded) throw new Error('Conecte-se à internet para carregar os cartões.');
        syncManualPurchaseDefaults(modal);
        await maybeRestoreManualPurchaseDraft(modal, form);
        // Last-used card / recovered draft may change select.value without firing change.
        [cardSelect, categorySelect].forEach((select) => {
          if (typeof select.__opRichSync === 'function') select.__opRichSync();
        });
        // On phones, the sheet opens completely before the user chooses a field.
        // Do not trigger the soft keyboard automatically during the entrance.
        const phoneForm = document.body.classList.contains('op-device-phone') || window.matchMedia('(max-width:767px)').matches;
        if (!phoneForm && amountInput instanceof HTMLInputElement) focusManualAmount(amountInput);
      } catch (error) {
        setError(error?.message || 'Não consegui abrir Nova compra.');
      } finally {
        opening = false;
      }
    };

    opener.addEventListener('click', openModal);
    modal.querySelectorAll('[data-global-purchase-close]').forEach(button => button.addEventListener('click', closeModal));
    document.addEventListener('keydown', (event) => {
      if (modal.hidden) return;
      if (event.key === 'Escape') { event.preventDefault(); closeModal(); }
      if (event.key !== 'Tab') return;
      const focusables = Array.from(modal.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled])'))
        .filter(node => node instanceof HTMLElement && !node.closest('[hidden]') && !node.classList.contains('op-rich-select-native'));
      if (!focusables.length) return;
      const first = focusables[0], last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });

    bindManualPurchaseDraftLifecycle(modal, form);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (submitting) return;
      if (!navigator.onLine) {
        setError('Sem internet. Guarde o lançamento como rascunho e envie quando a conexão voltar.');
        return;
      }
      if (!loaded) {
        setError('Não consegui carregar as opções de cadastro. Abra novamente Nova compra.');
        return;
      }
      submitting = true;
      modal.dataset.apGestureBusy = '1';
      setError('');
      if (submitButton instanceof HTMLButtonElement) {
        window.AcPurchaseActionFeedback?.startButton(submitButton, 'Salvando compra…');
      }
      let committed = false;
      try {
        const response = await fetch(form.action, {
          method: 'POST', credentials: 'same-origin', redirect: 'manual',
          headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
          body: new URLSearchParams(new FormData(form))
        });
        if (response.redirected || response.status >= 300 && response.status < 400) {
          throw new Error('Sua sessão pode ter expirado. Entre novamente para continuar.');
        }
        const data = await response.json().catch(() => null);
        if (!response.ok || !data || data.ok !== true) {
          throw new Error(data?.message || 'Não consegui salvar a compra. Verifique os campos e tente novamente.');
        }
        committed = true; // Never report a save failure after the database committed.
        await clearManualPurchaseDraftRecord();
        delete form.dataset.manualDraftMode;
        window.dispatchEvent(new CustomEvent('op:manual-purchase-created', { detail: { competence: data.competence || null, competences: data.competences || [], createdTxnIds: data.createdTxnIds || [] } }));
        // Never redirect, so the user keeps the same page and scroll position.
        if (typeof window.closeOpRichSelectMenus === 'function') window.closeOpRichSelectMenus();
        modal.hidden = true;
        modal.setAttribute('aria-hidden', 'true');
        document.body.classList.remove('op-global-purchase-open');
        resetManualPurchaseForm(modal, form);
        if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true });
        window.showManualPurchaseSavedToast?.(data);
      } catch (error) {
        if (committed) {
          submitting = false;
          if (typeof window.closeOpRichSelectMenus === 'function') window.closeOpRichSelectMenus();
          modal.hidden = true;
          modal.setAttribute('aria-hidden', 'true');
          document.body.classList.remove('op-global-purchase-open');
          resetManualPurchaseForm(modal, form);
          window.showAppToast?.('Compra cadastrada. Confira a lista se precisar.', { tone: 'success' });
          return;
        }
        const failureMessage = String(error?.message || '').trim();
        const uncertainResponse = error instanceof TypeError || /failed to fetch|networkerror|fetch failed/i.test(failureMessage);
        setError(uncertainResponse
          ? 'Não foi possível confirmar o salvamento. Consulte Compras antes de tentar novamente.'
          : (failureMessage || 'Não consegui salvar a compra. Confira os campos e tente novamente.'));
        // A lost response might mean the server already committed. Never auto-retry.
      } finally {
        submitting = false;
        delete modal.dataset.apGestureBusy;
        if (submitButton instanceof HTMLButtonElement) {
          window.AcPurchaseActionFeedback?.stopButton(submitButton);
          submitButton.disabled = !cardSelect.value;
        }
      }
    });
  }

  document.addEventListener('DOMContentLoaded', async () => {
    await consumeLocalDraftPurgeRequest();
    if (window.__OP_MANUAL_PURCHASE_CLEAR_LOCAL_DRAFT) {
      await clearManualPurchaseDraftRecord();
    }
    bindManualPurchaseDraftCleanup();
    setupManualPurchaseModal();
    setupGlobalManualPurchaseModal();
  });
})();

(function () {
  function moveMonthlyEmailModalToBody(modal) {
    if (!(modal instanceof HTMLElement)) return null;
    if (modal.parentElement !== document.body) document.body.appendChild(modal);
    return modal;
  }

  function setMonthlyEmailStatus(node, message, tone = 'info') {
    if (!(node instanceof HTMLElement)) return;
    const nextMessage = String(message || '').trim();
    node.textContent = nextMessage;
    node.classList.toggle('hidden', !nextMessage);
    if (nextMessage) {
      node.dataset.tone = tone;
    } else {
      delete node.dataset.tone;
    }
  }

  function setMonthlyEmailLoading(form, loading) {
    if (!(form instanceof HTMLFormElement)) return;
    const submit = form.querySelector('[data-monthly-email-submit]');
    const label = form.querySelector('[data-monthly-email-submit-label]');
    const spinner = form.querySelector('[data-monthly-email-submit-spinner]');
    form.dataset.loading = loading ? 'true' : 'false';
    if (submit instanceof HTMLButtonElement) submit.disabled = !!loading;
    if (label instanceof HTMLElement) label.classList.toggle('hidden', !!loading);
    if (spinner instanceof HTMLElement) spinner.classList.toggle('hidden', !loading);
  }

  function resetMonthlyEmailForm(form) {
    if (!(form instanceof HTMLFormElement)) return;
    form.querySelectorAll('input[type="checkbox"]').forEach((input) => {
      if (input instanceof HTMLInputElement) input.checked = input.defaultChecked;
    });
  }

  function readMonthlyEmailOptions(form) {
    const sections = {};
    const attachments = {};
    form.querySelectorAll('[data-monthly-email-section]').forEach((input) => {
      if (!(input instanceof HTMLInputElement)) return;
      const key = input.getAttribute('data-monthly-email-section');
      if (key) sections[key] = input.checked;
    });
    form.querySelectorAll('[data-monthly-email-attachment]').forEach((input) => {
      if (!(input instanceof HTMLInputElement)) return;
      const key = input.getAttribute('data-monthly-email-attachment');
      if (key) attachments[key] = input.checked;
    });
    return { sections, attachments, recipientMode: 'self' };
  }

  function setupMonthlyEmailSummaryModal() {
    const modal = moveMonthlyEmailModalToBody(document.querySelector('[data-monthly-email-modal]'));
    if (!(modal instanceof HTMLElement)) return;

    const form = modal.querySelector('[data-monthly-email-form]');
    if (!(form instanceof HTMLFormElement)) return;

    const periodLabel = modal.querySelector('[data-monthly-email-period-label]');
    const statusNode = modal.querySelector('[data-monthly-email-status]');
    const closeButtons = Array.from(modal.querySelectorAll('[data-monthly-email-close]')).filter((element) => element instanceof HTMLElement);

    function openModal(button) {
      const year = Number(button.getAttribute('data-monthly-year') || 0);
      const month = Number(button.getAttribute('data-monthly-month') || 0);
      const label = String(button.getAttribute('data-monthly-label') || `${String(month).padStart(2, '0')}/${year}`).trim();
      if (!year || !month) return;

      form.dataset.year = String(year);
      form.dataset.month = String(month);
      resetMonthlyEmailForm(form);
      setMonthlyEmailLoading(form, false);
      if (periodLabel instanceof HTMLElement) periodLabel.textContent = label;
      setMonthlyEmailStatus(statusNode, '', 'info');
      document.body.classList.add('op-monthly-email-modal-open');
      modal.classList.remove('hidden');
      modal.setAttribute('aria-hidden', 'false');
      const firstInput = modal.querySelector('input[type="checkbox"]');
      window.setTimeout(() => {
        if (firstInput instanceof HTMLElement) firstInput.focus({ preventScroll: true });
      }, 40);
    }

    function closeModal() {
      modal.classList.add('hidden');
      modal.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('op-monthly-email-modal-open');
      setMonthlyEmailLoading(form, false);
    }

    // Delegation is essential: /geral can append five more monthly cards after load.
    document.addEventListener('click', (event) => {
      const button = event.target instanceof Element
        ? event.target.closest('[data-monthly-summary-email-open]') : null;
      if (!(button instanceof HTMLElement)) return;
      event.preventDefault();
      event.stopPropagation();
      openModal(button);
    });

    closeButtons.forEach((button) => {
      button.addEventListener('click', closeModal);
    });

    modal.addEventListener('click', (event) => {
      if (event.target === modal) closeModal();
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !modal.classList.contains('hidden')) closeModal();
    });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (form.dataset.loading === 'true') return;
      const year = Number(form.dataset.year || 0);
      const month = Number(form.dataset.month || 0);
      if (!year || !month) {
        setMonthlyEmailStatus(statusNode, 'Nao consegui identificar o mes desse resumo. Fecha e tenta abrir de novo.', 'error');
        return;
      }

      setMonthlyEmailLoading(form, true);
      setMonthlyEmailStatus(statusNode, 'Iniciando envio...', 'info');

      try {
        const response = await fetch(`/monthly-summary-email/${year}/${month}/send`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json'
          },
          body: JSON.stringify(readMonthlyEmailOptions(form))
        });
        let payload = null;
        try {
          payload = await response.json();
        } catch (jsonError) {
          payload = null;
        }
        if (!response.ok || !payload || payload.ok === false || payload.success === false) {
          throw new Error(payload?.message || payload?.error || 'Nao consegui mandar esse resumo agora.');
        }
        if (payload.accepted && payload.jobId) {
          setMonthlyEmailStatus(statusNode, 'Envio iniciado.', 'info');
          const tracked = await window.AcerttaPayBackground.waitFor(payload.jobId, 30000);
          if (tracked.status === 'error' || tracked.status === 'interrupted') {
            throw new Error(tracked.message || 'Não foi possível concluir o envio.');
          }
          if (tracked.status === 'pending') {
            setMonthlyEmailStatus(statusNode, 'O envio continua. Você será avisado ao concluir.', 'info');
            return;
          }
          payload.message = tracked.message || 'Resumo enviado por e-mail.';
        }
        const message = payload.message || 'Resumo enviado por e-mail.';
        setMonthlyEmailStatus(statusNode, message, 'success');
        if (typeof window.showAppToast === 'function') {
          window.showAppToast(message, { tone: 'success', title: 'Resumo enviado', duration: 5200 });
        }
        window.setTimeout(closeModal, 900);
      } catch (error) {
        const message = error?.message || 'Nao consegui mandar esse resumo agora.';
        setMonthlyEmailStatus(statusNode, message, 'error');
        if (typeof window.showAppToast === 'function') {
          window.showAppToast(message, { tone: 'error', title: 'Email nao saiu' });
        }
      } finally {
        setMonthlyEmailLoading(form, false);
      }
    });
  }

  document.addEventListener('DOMContentLoaded', setupMonthlyEmailSummaryModal);
})();

(function () {
  function bindRecurringToggle(form) {
    const recurringToggle = form.querySelector('[data-recurring-toggle]');
    const installmentsInput = form.querySelector('[data-installments-input]');

    if (!(recurringToggle instanceof HTMLInputElement) || !(installmentsInput instanceof HTMLInputElement)) {
      return;
    }

    const syncState = () => {
      if (recurringToggle.checked) {
        installmentsInput.value = '1';
        installmentsInput.setAttribute('readonly', 'readonly');
        installmentsInput.classList.add('opacity-60', 'cursor-not-allowed');
      } else {
        installmentsInput.removeAttribute('readonly');
        installmentsInput.classList.remove('opacity-60', 'cursor-not-allowed');
      }
    };

    recurringToggle.addEventListener('change', syncState);
    installmentsInput.addEventListener('input', () => {
      if (recurringToggle.checked) {
        installmentsInput.value = '1';
      }
    });
    syncState();
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-auto-first-due-form]').forEach(bindRecurringToggle);
  });
})();


(function () {
  const brlFormatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

  function hasMathSyntax(value) {
    return /[+\-*/()]/.test(String(value || ''));
  }

  function extractMoneyDigits(value) {
    return String(value || '').replace(/\D/g, '');
  }

  function formatMoneyDigits(digits) {
    if (!digits) return '';
    return brlFormatter.format(Number(digits) / 100);
  }

  function placeCaretToEnd(input) {
    const len = input.value.length;
    try { input.setSelectionRange(len, len); } catch (e) { }
  }

  function renderMoneyInput(input, force) {
    const raw = input.value || '';
    if (!force && hasMathSyntax(raw)) return;
    const digits = extractMoneyDigits(raw);
    input.dataset.moneyDigits = digits;
    input.value = digits ? formatMoneyDigits(digits) : '';
  }

  function isPasteLikeInput(event) {
    const inputType = String(event && event.inputType || '');
    return inputType === 'insertFromPaste' || inputType === 'insertFromDrop' || inputType === 'insertReplacementText';
  }

  function getClipboardText(event) {
    const data = event && (event.clipboardData || window.clipboardData);
    if (!data || typeof data.getData !== 'function') return '';
    return data.getData('text/plain') || data.getData('text') || '';
  }

  function applyMoneyTextToInput(input, text) {
    const digits = extractMoneyDigits(text);
    if (!digits) return false;
    input.dataset.moneyDigits = digits;
    input.value = formatMoneyDigits(digits);
    placeCaretToEnd(input);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }

  function bindMoneyMask(input) {
    if (!(input instanceof HTMLInputElement) || input.dataset.moneyMaskBound === '1') return;
    input.dataset.moneyMaskBound = '1';
    input.setAttribute('inputmode', 'numeric');
    input.setAttribute('autocomplete', 'off');

    if (!hasMathSyntax(input.value)) {
      renderMoneyInput(input, true);
    }

    input.addEventListener('beforeinput', (event) => {
      if (event.inputType && event.inputType.startsWith('delete')) return;
      if (isPasteLikeInput(event)) return;
      if (!event.data) return;
      if (/\D/.test(event.data)) {
        event.preventDefault();
      }
    });

    input.addEventListener('input', () => {
      renderMoneyInput(input, true);
      placeCaretToEnd(input);
    });

    input.addEventListener('paste', (event) => {
      const pastedText = getClipboardText(event);
      if (!pastedText) {
        requestAnimationFrame(() => {
          renderMoneyInput(input, true);
          placeCaretToEnd(input);
        });
        return;
      }

      event.preventDefault();
      if (!applyMoneyTextToInput(input, pastedText)) {
        renderMoneyInput(input, true);
        placeCaretToEnd(input);
      }
    });

    input.addEventListener('focus', () => {
      if (!hasMathSyntax(input.value)) {
        placeCaretToEnd(input);
      }
    });
  }

  window.OPMoneyMask = {
    bind: bindMoneyMask,
    toCents(value) {
      const digits = extractMoneyDigits(value);
      return digits ? Number(digits) : 0;
    },
    formatFromCents(cents) {
      const numeric = Number(cents);
      if (!Number.isFinite(numeric)) return '';
      return formatMoneyDigits(String(Math.max(0, Math.round(numeric))));
    }
  };

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-money-mask]').forEach(bindMoneyMask);
  });
})();


(function () {
  const brlFormatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

  function centsFromValue(value) {
    const digits = String(value || '').replace(/\D/g, '');
    return digits ? Number(digits) : 0;
  }

  function formatCents(cents) {
    return brlFormatter.format(Number(cents || 0) / 100);
  }

  function formatDueDate(iso) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    return match ? `${match[3]}/${match[2]}/${match[1]}` : '—';
  }

  function setFinancialTone(node, cents, positiveIsOutstanding = false) {
    if (!node) return;
    node.classList.toggle('op-summary-negative', cents < 0);
    node.classList.toggle('op-summary-outstanding', cents > 0 && positiveIsOutstanding);
    node.classList.toggle('op-summary-positive', cents > 0 && !positiveIsOutstanding);
    node.classList.toggle('op-summary-settled', cents === 0);
  }

  function syncRemainingCell(cell, remainingCents) {
    if (!cell) return;
    cell.textContent = formatCents(remainingCents);
    setFinancialTone(cell, remainingCents, true);
  }

  function syncCardsSummary(root) {
    let ownTotal = 0;
    let ownPaid = 0;
    let ownRemaining = 0;
    root.querySelectorAll('[data-summary-card-row]').forEach((row) => {
      const totalCents = Number(row.getAttribute('data-total-cents') || 0);
      const cardId = row.getAttribute('data-card-id');
      const paidInput = row.querySelector('[data-summary-card-paid]');
      const paidCents = centsFromValue(paidInput ? paidInput.value : '');
      const remainingCents = totalCents - paidCents;
      ownTotal += totalCents;
      ownPaid += paidCents;
      ownRemaining += remainingCents;
      syncRemainingCell(root.querySelector(`[data-summary-card-remaining][data-card-id="${cardId}"]`), remainingCents);
    });
    const paidCell = root.querySelector('[data-summary-cards-total-paid]');
    if (paidCell) paidCell.textContent = formatCents(ownPaid);
    syncRemainingCell(root.querySelector('[data-summary-cards-total-remaining]'), ownRemaining);
    return { ownTotal, ownPaid, ownRemaining };
  }

  function syncPeopleSummary(root) {
    let totalTotal = 0;
    let paidTotal = 0;
    let remainingTotal = 0;
    let overpaidTotal = 0;
    root.querySelectorAll('[data-summary-person-row]').forEach((row) => {
      const totalCents = Number(row.getAttribute('data-total-cents') || 0);
      const paidInput = row.querySelector('[data-summary-person-paid]');
      const paidCents = centsFromValue(paidInput ? paidInput.value : '');
      const remainingCents = Math.max(0, totalCents - paidCents);
      const overpaidCents = Math.max(0, paidCents - totalCents);
      totalTotal += totalCents;
      paidTotal += paidCents;
      remainingTotal += remainingCents;
      overpaidTotal += overpaidCents;
      const remainingCell = row.querySelector('[data-summary-person-remaining]');
      syncRemainingCell(remainingCell, remainingCents);
    });
    const paidCell = root.querySelector('[data-summary-people-total-paid]');
    if (paidCell) paidCell.textContent = formatCents(paidTotal);
    syncRemainingCell(root.querySelector('[data-summary-people-total-remaining]'), remainingTotal);
    return { totalTotal, paidTotal, remainingTotal, overpaidTotal };
  }

  function syncConsolidatedSummary(root, cardsState, peopleState) {
    const paid = Number(cardsState.ownPaid || 0);
    const total = Number(cardsState.ownTotal || 0);
    const remaining = Number(cardsState.ownRemaining || 0);
    const incoming = Number(peopleState.paidTotal || 0);
    const balance = incoming - paid;
    const percentage = total > 0 ? Math.max(0, Math.min(100, Math.round(paid / total * 100))) : 0;
    const paidCell = root.querySelector('[data-summary-consolidated-paid]');
    const remainingCell = root.querySelector('[data-summary-consolidated-remaining]');
    const incomingCell = root.querySelector('[data-summary-cash-inflow]');
    const pendingCell = root.querySelector('[data-summary-cash-pending]');
    const balanceCell = root.querySelector('[data-summary-cash-balance-value]');
    const progressBar = root.querySelector('[data-summary-progress-bar]');
    const progressCaption = root.querySelector('[data-summary-progress-caption]');
    if (paidCell) paidCell.textContent = formatCents(paid);
    if (remainingCell) {
      remainingCell.textContent = formatCents(remaining);
      setFinancialTone(remainingCell, remaining, true);
    }
    if (incomingCell) incomingCell.textContent = formatCents(incoming);
    // Mesmo total já exibido na tabela Acertos por pessoa; não compensar saldos entre pessoas.
    syncRemainingCell(pendingCell, Number(peopleState.remainingTotal || 0));
    if (balanceCell) {
      balanceCell.textContent = formatCents(balance);
      setFinancialTone(balanceCell, balance);
    }
    if (progressBar) progressBar.style.width = `${percentage}%`;
    const progressTrack = root.querySelector('[data-summary-progress-track]');
    if (progressTrack && typeof progressTrack.setAttribute === 'function') progressTrack.setAttribute('aria-valuenow', String(percentage));
    if (progressCaption) progressCaption.textContent = `${percentage}% pago`;
    const desktopProgressCaption = root.querySelector('[data-summary-progress-caption-desktop]');
    const desktopPaid = root.querySelector('[data-summary-desktop-paid]');
    const desktopRemaining = root.querySelector('[data-summary-desktop-remaining]');
    if (desktopProgressCaption) desktopProgressCaption.textContent = `${percentage}% pago`;
    if (desktopPaid) desktopPaid.textContent = formatCents(paid);
    if (desktopRemaining) {
      desktopRemaining.textContent = formatCents(remaining);
      setFinancialTone(desktopRemaining, remaining, true);
    }
    const overpaidNote = root.querySelector('[data-summary-people-overpaid-note]');
    const overpaidCell = root.querySelector('[data-summary-people-overpaid]');
    if (overpaidCell) overpaidCell.textContent = formatCents(peopleState.overpaidTotal || 0);
    if (overpaidNote) overpaidNote.hidden = Number(peopleState.overpaidTotal || 0) <= 0;
  }

  function syncSummaryPanels(root) {
    const cardsState = syncCardsSummary(root);
    const peopleState = syncPeopleSummary(root);
    syncConsolidatedSummary(root, cardsState, peopleState);
  }

  async function postForm(url, data) {
    const body = new URLSearchParams();
    Object.entries(data).forEach(([key, value]) => {
      body.append(key, value == null ? '' : String(value));
    });
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest'
      },
      credentials: 'same-origin',
      body: body.toString()
    });
    if (!response.ok) {
      const result = await response.json().catch(() => null);
      const error = new Error(result?.error || (response.status === 423 ? 'Mês fechado.' : 'Não foi possível salvar.'));
      error.status = response.status;
      throw error;
    }
    const result = await response.json().catch(() => null);
    if (!result || result.ok !== true) throw new Error('O servidor não confirmou a gravação.');
    return result;
  }

  document.addEventListener('DOMContentLoaded', () => {
    const root = document.querySelector('[data-summary-autosave-root]');
    if (!root) return;
    const { year, month } = root.dataset;
    if (!year || !month) return;

    root.querySelectorAll('[data-summary-card-logo]').forEach((image) => {
      image.addEventListener('error', () => {
        if (!image.src.endsWith('/brand-mark.svg')) image.src = '/brand-mark.svg';
      });
    });

    const editors = Array.from(root.querySelectorAll('[data-summary-editor]'));
    let activeEditor = null;
    let saving = false;

    function inputOf(editor) {
      return editor.querySelector('input[data-summary-card-due],input[data-summary-card-paid],input[data-summary-person-paid]');
    }

    function feedback(editor, message) {
      const node = editor.querySelector('[data-summary-edit-feedback]');
      if (!node) return;
      node.textContent = message || '';
      node.hidden = !message;
      node.classList.toggle('is-error', !!message && message !== 'Salvando…');
    }

    function syncButtons() {
      editors.forEach((editor) => {
        const input = inputOf(editor);
        const isPayment = editor.dataset.summaryKind !== 'card-due';
        const digits = isPayment ? String(input?.value || '').replace(/\D/g, '') : '';
        const amountCents = digits ? Number(digits) : null;
        const validAmount = amountCents !== null && Number.isSafeInteger(amountCents);
        const pencil = editor.querySelector('[data-summary-edit-trigger]');
        if (pencil) pencil.disabled = saving || (activeEditor && activeEditor !== editor);
        editor.querySelectorAll('[data-summary-edit-save],[data-summary-edit-cancel],[data-summary-edit-reset],[data-summary-payment-action]').forEach((button) => {
          const action = button.dataset.summaryPaymentAction;
          button.disabled = saving || (action === 'replace' && !validAmount)
            || (action === 'add' && (!validAmount || amountCents === 0));
        });
        if (input) input.readOnly = saving;
      });
    }

    function finish(editor) {
      const input = inputOf(editor);
      if (input) input.value = editor.dataset.committedValue || '';
      editor.querySelector('[data-summary-edit-display]').hidden = false;
      editor.querySelector('[data-summary-edit-controls]').hidden = true;
      editor.dataset.resetAutomatic = '';
      feedback(editor, '');
      activeEditor = null;
      syncButtons();
    }

    function open(editor) {
      if (activeEditor || saving) return;
      const input = inputOf(editor);
      if (!input || input.disabled) return;
      activeEditor = editor;
      // O campo de pagamento e um novo lancamento: nunca preenche automaticamente
      // o valor registrado, evitando a soma acidental do valor anterior.
      input.value = editor.dataset.summaryKind === 'card-due' ? (editor.dataset.committedValue || '') : '';
      editor.dataset.resetAutomatic = '';
      editor.querySelector('[data-summary-edit-display]').hidden = true;
      editor.querySelector('[data-summary-edit-controls]').hidden = false;
      feedback(editor, '');
      syncButtons();
      input.focus();
    }

    function cardDuePayload(editor, input) {
      const row = editor.closest('[data-summary-card-row]');
      const paidEditor = row.querySelector('[data-summary-kind="card-paid"]');
      return {
        url: `/summary/${year}/${month}/cards/async`,
        payload: {
          card_id: row.dataset.cardId,
          paid: paidEditor.dataset.committedValue || 'R$ 0,00',
          override_due: editor.dataset.resetAutomatic === '1' ? '' : input.value
        }
      };
    }

    async function save(editor, action = 'replace') {
      if (activeEditor !== editor || saving) return;
      const input = inputOf(editor);
      const kind = editor.dataset.summaryKind;
      const isDue = kind === 'card-due';
      if (isDue && editor.dataset.resetAutomatic !== '1' && !/^\d{4}-\d{2}-\d{2}$/.test(input.value)) {
        feedback(editor, 'Informe uma data válida.');
        return;
      }
      const previous = editor.dataset.committedValue || '';
      const resetAutomatic = isDue && editor.dataset.resetAutomatic === '1';
      let submission;
      if (isDue) {
        const changed = resetAutomatic ? !!editor.dataset.overrideDue : input.value !== previous;
        if (!changed) { finish(editor); return; }
        submission = cardDuePayload(editor, input);
      } else {
        const raw = String(input.value || '').trim();
        const digits = raw.replace(/\D/g, '');
        const amountCents = action === 'zero' ? 0 : (digits ? Number(digits) : null);
        if (!['add', 'replace', 'zero'].includes(action)
            || amountCents === null || !Number.isSafeInteger(amountCents)
            || (action === 'add' && amountCents <= 0)) {
          feedback(editor, 'Informe um valor antes de somar ou substituir.');
          return;
        }
        const expectedCents = centsFromValue(previous);
        const nextCents = action === 'add' ? expectedCents + amountCents
          : (action === 'zero' ? 0 : amountCents);
        if (!Number.isSafeInteger(nextCents)) {
          feedback(editor, 'Valor fora do limite permitido.');
          return;
        }
        const isCard = kind === 'card-paid';
        submission = {
          url: `/summary/${year}/${month}/${isCard ? 'cards' : 'people'}/payment-action`,
          payload: {
            ...(isCard
              ? { card_id: editor.closest('[data-summary-card-row]').dataset.cardId }
              : { person_id: editor.closest('[data-summary-person-row]').dataset.personId }),
            payment_action: action,
            amount_cents: amountCents,
            expected_cents: expectedCents
          }
        };
      }

      saving = true;
      feedback(editor, 'Salvando…');
      syncButtons();
      try {
        const result = await postForm(submission.url, submission.payload);
        if (isDue) {
          editor.dataset.overrideDue = resetAutomatic ? '' : input.value;
          input.value = resetAutomatic ? (editor.dataset.computedDue || '') : input.value;
          editor.querySelector('[data-summary-edit-value]').textContent = formatDueDate(input.value);
          editor.dataset.committedValue = input.value;
        } else {
          const numeric = Number(result.paid_cents);
          if (!Number.isSafeInteger(numeric) || numeric < 0) {
            throw new Error('O servidor não devolveu o valor atualizado. Recarregue para conferir.');
          }
          const formatted = formatCents(numeric);
          editor.querySelector('[data-summary-edit-value]').textContent = formatted;
          editor.querySelector('[data-summary-current-value]').textContent = formatted;
          editor.dataset.committedValue = formatted;
          input.value = formatted;
        }
        syncSummaryPanels(root);
        finish(editor);
      } catch (error) {
        feedback(editor, error?.status === 409
          ? (error.message || 'O valor mudou. Atualize a página antes de tentar novamente.')
          : (error instanceof TypeError
            ? 'Sem confirmação da gravação. Recarregue antes de repetir o lançamento.'
            : (error.message || 'Não foi possível salvar.')));
      } finally {
        saving = false;
        syncButtons();
      }
    }

    editors.forEach((editor) => {
      const input = inputOf(editor);
      if (!input) return;
      editor.dataset.committedValue = input.value;
      editor.querySelector('[data-summary-edit-trigger]')?.addEventListener('click', () => open(editor));
      editor.querySelector('[data-summary-edit-save]')?.addEventListener('click', () => save(editor));
      editor.querySelectorAll('[data-summary-payment-action]').forEach((button) => {
        button.addEventListener('click', () => save(editor, button.dataset.summaryPaymentAction));
      });
      editor.querySelector('[data-summary-edit-cancel]')?.addEventListener('click', () => {
        if (!saving) finish(editor);
      });
      editor.querySelector('[data-summary-edit-reset]')?.addEventListener('click', () => {
        if (!saving) {
          editor.dataset.resetAutomatic = '1';
          input.value = editor.dataset.computedDue || '';
          feedback(editor, '');
        }
      });
      input.addEventListener('input', () => {
        if (editor.dataset.summaryKind === 'card-due') editor.dataset.resetAutomatic = '';
        feedback(editor, '');
        syncButtons();
      });
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && !saving) {
          event.preventDefault();
          finish(editor);
        } else if (event.key === 'Enter' && !saving) {
          event.preventDefault();
          save(editor, 'replace');
        }
      });
    });
    syncSummaryPanels(root);
  });
})();

(function () {
  const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const donutPalette = ['#0891b2', '#0891b2', '#10b981', '#f59e0b', '#ef4444', '#0891b2', '#14b8a6', '#d97706'];
  const prefersReducedMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  function formatMoney(cents) {
    return currency.format(Number(cents || 0) / 100);
  }

  function formatCompactMonthSummary(point) {
    return `${point.label} · ${formatMoney(point.total_cents)}`;
  }

  function buildMonthUrl(year, month, extra = {}) {
    const params = new URLSearchParams();
    Object.entries(extra || {}).forEach(([key, value]) => {
      if (value !== null && value !== undefined && value !== '') params.set(key, String(value));
    });
    const qs = params.toString();
    return `/month/${year}/${month}${qs ? `?${qs}` : ''}`;
  }

  function buildSummaryUrl(year, month, base = 'summary') {
    const cleanBase = String(base || 'summary').replace(/[^a-z-]/gi, '') || 'summary';
    return `/${cleanBase}/${year}/${month}`;
  }

  function setInteractionHint(root, message) {
    const node = root.querySelector('[data-summary-interaction-hint]');
    if (node && message) node.textContent = message;
    const status = root.querySelector('[data-summary-graphs-status]');
    if (status && message) status.textContent = message;
  }

  function setGraphsReady(root, ready) {
    if (root) root.setAttribute('data-summary-graphs-ready', ready ? 'true' : 'false');
  }

  function readSummaryGraphs(root) {
    if (root.__summaryGraphsPayload) return root.__summaryGraphsPayload;
    const node = root.querySelector('[data-summary-graphs-json]');
    if (!node) return null;
    try {
      root.__summaryGraphsPayload = JSON.parse(node.textContent || '{}');
      return root.__summaryGraphsPayload;
    } catch (error) {
      console.error('Nao consegui ler os dados dos gráficos do summary.', error);
      return null;
    }
  }

  function bindSummaryDisclosure({ button, panel, label, openLabel, closeLabel, onOpen = null }) {
    if (!button || !panel || !label) return;

    function applyState(expanded) {
      button.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      panel.hidden = !expanded;
      label.textContent = expanded ? closeLabel : openLabel;
      if (expanded && typeof onOpen === 'function') {
        window.requestAnimationFrame(() => onOpen());
      }
    }

    button.addEventListener('click', () => {
      const expanded = button.getAttribute('aria-expanded') === 'true';
      applyState(!expanded);
    });

    applyState(button.getAttribute('aria-expanded') === 'true');
  }

  function buildPageScrollStorageKey(prefix) {
    return `${prefix}:${window.location.pathname}${window.location.search}`;
  }

  function storePageScrollState(prefix, state) {
    try {
      window.sessionStorage.setItem(buildPageScrollStorageKey(prefix), JSON.stringify({ ...state, savedAt: Date.now() }));
    } catch (_) {}
  }

  function restorePageScrollState(prefix, beforeRestore = null) {
    try {
      const key = buildPageScrollStorageKey(prefix);
      const raw = window.sessionStorage.getItem(key);
      if (!raw) return null;
      window.sessionStorage.removeItem(key);
      const state = JSON.parse(raw || '{}');
      if (typeof beforeRestore === 'function') beforeRestore(state);
      const attemptRestore = () => {
        if (state && state.selector) {
          const target = document.querySelector(state.selector);
          if (target) {
            target.scrollIntoView({ block: 'center', behavior: 'auto' });
            return;
          }
        }
        if (state && Number.isFinite(Number(state.y))) {
          window.scrollTo({ top: Math.max(0, Number(state.y)), behavior: 'auto' });
        }
      };
      window.requestAnimationFrame(() => {
        attemptRestore();
        window.setTimeout(attemptRestore, 180);
      });
      return state;
    } catch (_) {
      return null;
    }
  }

  function foldCategoryItems(items) {
    const filtered = Array.isArray(items)
      ? items.filter((item) => Number(item && item.total_cents || 0) > 0)
      : [];

    if (filtered.length <= 5) return filtered;

    const visible = filtered.slice(0, 5);
    const others = filtered.slice(5).reduce((acc, item) => {
      acc.total_cents += Number(item.total_cents || 0);
      acc.txn_count += Number(item.txn_count || 0);
      acc.shared_total_cents += Number(item.shared_total_cents || 0);
      acc.shared_txn_count += Number(item.shared_txn_count || 0);
      acc.has_shared_origin = Boolean(acc.has_shared_origin || item.has_shared_origin);
      return acc;
    }, {
      id: null,
      label: 'Outras categorias',
      total_cents: 0,
      txn_count: 0,
      shared_total_cents: 0,
      shared_txn_count: 0,
      has_shared_origin: false,
      is_uncategorized: false,
      is_aggregate: true
    });

    if (others.total_cents > 0) visible.push(others);
    return visible;
  }


  function renderDonutChart(root, items) {
    const chartNode = root.querySelector('[data-summary-donut-chart]');
    const legendNode = root.querySelector('[data-summary-donut-legend]');
    const summaryNode = root.querySelector('[data-summary-donut-summary]');
    if (!chartNode || !legendNode || !summaryNode) return;

    const filtered = foldCategoryItems(items);
    const total = filtered.reduce((acc, item) => acc + Number(item.total_cents || 0), 0);

    if (!filtered.length || total <= 0) {
      chartNode.innerHTML = '<div class="ap-ui-empty-state flex min-h-[260px] items-center justify-center px-6 py-10 text-center font-semibold leading-6">Ainda não há categorias suficientes para montar este gráfico.</div>';
      legendNode.innerHTML = '';
      summaryNode.innerHTML = '';
      return;
    }

    const isNarrowScreen = window.matchMedia('(max-width: 767px)').matches;
    const radius = isNarrowScreen ? 82 : 92;
    const strokeWidth = isNarrowScreen ? 28 : 30;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;
    const segments = filtered.map((item, index) => {
      const ratio = Number(item.total_cents || 0) / total;
      const segmentLength = Math.max(ratio * circumference, 0);
      const dashOffset = circumference - offset;
      offset += segmentLength;
      const color = donutPalette[index % donutPalette.length];
      const share = Math.max(1, Math.round(ratio * 100));
      return {
        ...item,
        color,
        share,
        dashArray: `${segmentLength.toFixed(2)} ${(circumference - segmentLength).toFixed(2)}`,
        dashOffset: dashOffset.toFixed(2)
      };
    });

    const topCategory = segments[0] || null;
    const totalPurchases = segments.reduce((acc, item) => acc + Number(item.txn_count || 0), 0);

    chartNode.innerHTML = `
      <div class="op-analytics-donut-shell">
        <div class="op-analytics-donut-figure">
          <svg viewBox="0 0 220 220" class="op-analytics-donut-svg" role="img" aria-label="Distribuição por categoria">
            <circle cx="110" cy="110" r="${radius}" fill="none" stroke="rgba(148,163,184,0.16)" stroke-width="${strokeWidth}"></circle>
            ${segments.map((segment, index) => `
              <circle
                cx="110"
                cy="110"
                r="${radius}"
                fill="none"
                stroke="${segment.color}"
                stroke-width="${strokeWidth}"
                stroke-linecap="round"
                class="transition-all duration-300"
                data-summary-donut-segment
                data-segment-index="${index}"
                data-segment-focus="false"
                stroke-dasharray="${segment.dashArray}"
                stroke-dashoffset="${segment.dashOffset}"></circle>
            `).join('')}
          </svg>
          <div class="op-analytics-donut-center">
            <span class="op-analytics-donut-center__eyebrow">Total</span>
            <span class="op-analytics-donut-center__value">${formatMoney(total)}</span>
            <span class="op-analytics-donut-center__copy" data-summary-donut-center-copy>${filtered.length} categorias no mapa</span>
          </div>
        </div>
      </div>`;

    legendNode.innerHTML = `
      <div class="op-analytics-category-list">
        ${segments.map((segment, index) => {
          const canOpen = !segment.is_aggregate && !segment.is_uncategorized && Number(segment.id || 0) > 0;
          const sharedCents = Number(segment.shared_total_cents || 0);
          const sharedMeta = sharedCents > 0
            ? `<span class="op-analytics-category-item__meta text-ap-accent-700 dark:text-ap-accent-300">inclui ${formatMoney(sharedCents)} compartilhado</span>`
            : '';
          return `
            <button type="button" class="op-analytics-category-item group" data-summary-category-link data-category-id="${Number(segment.id || 0)}" data-category-label="${String(segment.label || 'Sem nome').replace(/"/g, '&quot;')}" data-segment-index="${index}" ${canOpen ? '' : 'data-category-disabled="true"'}>
              <span class="op-analytics-category-item__body">
                <span class="op-analytics-category-item__top">
                  <span class="op-analytics-category-item__title">
                    <span class="op-analytics-category-item__swatch" style="background:${segment.color}"></span>
                    <span class="op-analytics-category-item__label">${segment.label || 'Sem nome'}</span>
                  </span>
                  <span class="op-analytics-category-item__share">${segment.share}%</span>
                </span>
                <span class="op-analytics-category-item__meta-row">
                  <span class="op-analytics-category-item__meta">${segment.txn_count || 0} compra(s)</span>
                  <span class="op-analytics-category-item__amount">${formatMoney(segment.total_cents)}</span>
                  ${sharedMeta}
                </span>
                <span class="op-analytics-category-item__bar"><span style="width:${Math.max(8, Number(segment.share || 0))}%;background:${segment.color}"></span></span>
              </span>
            </button>`;
        }).join('')}
      </div>`;

    summaryNode.innerHTML = `
      <div class="op-analytics-donut-summary op-analytics-donut-summary--below">
        <div class="op-analytics-donut-summary-card">
          <span class="op-analytics-donut-summary-card__label">Campeã</span>
          <strong class="op-analytics-donut-summary-card__value">${topCategory ? topCategory.label : 'Ainda sem líder'}</strong>
          <span class="op-analytics-donut-summary-card__sub">${topCategory ? `${topCategory.share}% do total` : 'A maior categoria aparece aqui.'}</span>
        </div>
        <div class="op-analytics-donut-summary-card">
          <span class="op-analytics-donut-summary-card__label">Compras lidas</span>
          <strong class="op-analytics-donut-summary-card__value">${totalPurchases}</strong>
          <span class="op-analytics-donut-summary-card__sub">só no que entrou no mapa</span>
        </div>
        <div class="op-analytics-donut-summary-card">
          <span class="op-analytics-donut-summary-card__label">Categorias</span>
          <strong class="op-analytics-donut-summary-card__value">${filtered.length}</strong>
          <span class="op-analytics-donut-summary-card__sub">em exibição</span>
        </div>
      </div>`;

    const centerCopy = chartNode.querySelector('[data-summary-donut-center-copy]');
    const segmentNodes = Array.from(chartNode.querySelectorAll('[data-summary-donut-segment]'));
    const legendButtons = Array.from(legendNode.querySelectorAll('[data-summary-category-link]'));

    function highlightSegment(index = null) {
      segmentNodes.forEach((segmentNode, segmentIndex) => {
        const active = index !== null && Number(index) === segmentIndex;
        segmentNode.style.opacity = active || index === null ? '1' : '0.28';
        segmentNode.style.transformOrigin = '110px 110px';
        segmentNode.style.transform = active && !(prefersReducedMotion && prefersReducedMotion.matches) ? 'scale(1.03)' : 'scale(1)';
      });
      if (!centerCopy) return;
      if (index === null) {
        centerCopy.textContent = `${filtered.length} categorias no mapa`;
        return;
      }
      const activeSegment = segments[Number(index)];
      if (!activeSegment) return;
      centerCopy.textContent = `${activeSegment.label} · ${activeSegment.share}% do total`;
    }

    legendButtons.forEach((button) => {
      const index = Number(button.getAttribute('data-segment-index') || -1);
      const disabled = button.hasAttribute('data-category-disabled');
      const handleEnter = () => highlightSegment(index);
      const handleLeave = () => highlightSegment(null);
      button.addEventListener('mouseenter', handleEnter);
      button.addEventListener('focus', handleEnter);
      button.addEventListener('mouseleave', handleLeave);
      button.addEventListener('blur', handleLeave);
      button.addEventListener('click', () => {
        const categoryId = Number(button.getAttribute('data-category-id') || 0);
        const categoryLabel = button.getAttribute('data-category-label') || 'essa categoria';
        const year = Number(root.getAttribute('data-summary-year') || 0);
        const month = Number(root.getAttribute('data-summary-month') || 0);
        if (disabled || !categoryId) {
          setInteractionHint(root, `${categoryLabel} ficou só na vitrine por enquanto, porque esse pedaço é um agrupado rápido.`);
          return;
        }
        setInteractionHint(root, `Abrindo ${categoryLabel} para você ver onde essa grana apareceu.`);
        window.location.href = buildMonthUrl(year, month, { f_category: categoryId });
      });
    });
  }



  function renderLineChart(root, points) {
    const chartNode = root.querySelector('[data-summary-line-chart]');
    if (!chartNode) return;

    const filtered = Array.isArray(points) ? points : [];
    if (!filtered.length) {
      chartNode.innerHTML = '<div class="ap-ui-empty-state flex min-h-[260px] items-center justify-center px-6 py-10 text-center font-semibold leading-6">Ainda não há dados suficientes para este gráfico.</div>';
      return;
    }

    const isNarrowScreen = window.matchMedia('(max-width: 767px)').matches;
    const pointSpacing = isNarrowScreen ? 110 : 88;
    const width = Math.max((filtered.length - 1) * pointSpacing + 96, isNarrowScreen ? 560 : 520);
    const height = isNarrowScreen ? 240 : 250;
    const padding = isNarrowScreen ? { top: 24, right: 24, bottom: 42, left: 24 } : { top: 24, right: 18, bottom: 38, left: 18 };
    const values = filtered.map((point) => Number(point.total_cents || 0));
    const maxValue = Math.max(...values, 0);
    const safeMax = maxValue <= 0 ? 1 : maxValue;
    const stepX = filtered.length === 1 ? 0 : (width - padding.left - padding.right) / (filtered.length - 1);

    const coords = filtered.map((point, index) => {
      const x = padding.left + (stepX * index);
      const y = padding.top + ((safeMax - Number(point.total_cents || 0)) / safeMax) * (height - padding.top - padding.bottom);
      return {
        ...point,
        x: Number(x.toFixed(2)),
        y: Number(y.toFixed(2))
      };
    });

    const polyline = coords.map((point) => `${point.x},${point.y}`).join(' ');
    const areaPolyline = `${padding.left},${height - padding.bottom} ${polyline} ${coords[coords.length - 1].x},${height - padding.bottom}`;
    const pointCardsMarkup = coords.map((point, index) => {
      const sharedCents = Number(point.shared_cents || 0);
      const sharedLine = sharedCents > 0
        ? `<div class="mt-1 text-[11px] font-bold text-ap-accent-700 dark:text-ap-accent-300">+ ${formatMoney(sharedCents)} compartilhado</div>`
        : '';
      return `
          <button type="button" class="rounded-2xl border ${point.is_current ? 'border-ap-accent-300 bg-ap-accent-50/70 dark:border-ap-accent-800 dark:bg-ap-accent-900/20' : 'border-ap-neutral-200 bg-ap-neutral-50/70 dark:border-ap-neutral-700 dark:bg-ap-neutral-800/70'} px-3 py-2.5 text-left transition duration-200 hover:-translate-y-0.5 hover:border-ap-accent-300 hover:bg-ap-accent-50/80 focus:outline-none focus:ring-2 focus:ring-ap-accent-400 dark:hover:border-ap-accent-700 dark:hover:bg-ap-accent-900/20" data-summary-month-point data-point-index="${index}" data-point-year="${point.year}" data-point-month="${point.month}" data-point-label="${point.label}">
            <div class="text-[11px] font-bold uppercase tracking-[0.12em] ${point.is_current ? 'text-ap-accent-700 dark:text-ap-accent-300' : 'text-ap-neutral-500 dark:text-ap-neutral-400'}">${point.label}</div>
            <div class="mt-1 text-sm font-bold ${point.is_current ? 'text-ap-accent-700 dark:text-ap-accent-200' : 'text-ap-neutral-900 dark:text-white'}">${formatMoney(point.total_cents)}</div>
            ${sharedLine}
          </button>
        `;
    }).join('');

    chartNode.innerHTML = `
      <div class="op-analytics-line-layout${isNarrowScreen ? '' : ' op-analytics-line-layout--desktop'}">
        <div class="op-analytics-line-shell">
          <div class="op-analytics-line-scroller" data-summary-chart-scroller>
            <div class="op-analytics-line-stage" style="--chart-natural-width:${width}px">
              <svg viewBox="0 0 ${width} ${height}" class="op-analytics-line-svg" role="img" aria-label="Seu pedaço no cartão, mês a mês">
                <defs>
                  <linearGradient id="summaryLineFill" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stop-color="#0891b2" stop-opacity="0.30"></stop>
                    <stop offset="100%" stop-color="#0891b2" stop-opacity="0.02"></stop>
                  </linearGradient>
                </defs>
                ${[0.25, 0.5, 0.75, 1].map((step) => {
                  const y = padding.top + ((height - padding.top - padding.bottom) * step);
                  return `<line x1="${padding.left}" y1="${y}" x2="${width - padding.right}" y2="${y}" stroke="rgba(148,163,184,0.22)" stroke-dasharray="4 6"></line>`;
                }).join('')}
                <polygon points="${areaPolyline}" fill="url(#summaryLineFill)"></polygon>
                <polyline points="${polyline}" fill="none" stroke="#0891b2" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"></polyline>
                ${coords.map((point) => `
                  <g>
                    <circle cx="${point.x}" cy="${point.y}" r="${point.is_current ? 6.5 : 5}" fill="#ffffff" stroke="#0891b2" stroke-width="${point.is_current ? 4 : 3}"></circle>
                    <text x="${point.x}" y="${height - 12}" text-anchor="middle" class="fill-ap-neutral-500 text-[11px] font-bold">${point.label}</text>
                  </g>
                `).join('')}
              </svg>
              ${isNarrowScreen ? '' : coords.map((point, index) => `
                <button
                  type="button"
                  class="absolute h-11 w-11 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-transparent bg-transparent outline-none transition focus:border-ap-accent-400"
                  style="left:${((point.x / width) * 100).toFixed(3)}%;top:${((point.y / height) * 100).toFixed(3)}%"
                  aria-label="Abrir detalhes de ${point.label}"
                  data-summary-month-hotspot
                  data-point-index="${index}"
                  data-point-year="${point.year}"
                  data-point-month="${point.month}"
                  data-point-label="${point.label}"></button>
              `).join('')}
            </div>
          </div>
          ${isNarrowScreen ? '<div class="op-analytics-line-hint">Arraste para os lados para passear pelos meses.</div>' : ''}
        </div>
        <div class="op-analytics-line-points grid grid-cols-2 gap-3 sm:grid-cols-3">
          ${pointCardsMarkup}
        </div>
      </div>`;

    const scroller = chartNode.querySelector('[data-summary-chart-scroller]');
    if (scroller && isNarrowScreen) {
      const activePoint = coords.find((point) => point.is_current) || coords[coords.length - 1];
      if (activePoint) {
        window.requestAnimationFrame(() => {
          const targetLeft = Math.max(0, activePoint.x - (scroller.clientWidth / 2));
          scroller.scrollLeft = targetLeft;
        });
      }
    }

    const hotspots = Array.from(chartNode.querySelectorAll('[data-summary-month-hotspot]'));
    const pointButtons = Array.from(chartNode.querySelectorAll('[data-summary-month-point]'));

    function handlePreview(index) {
      const point = coords[Number(index)];
      if (!point) return;
      setInteractionHint(root, `${formatCompactMonthSummary(point)}. Toque de novo para abrir esse mês.`);
    }

    function bindNavigation(button) {
      button.addEventListener('mouseenter', () => handlePreview(button.getAttribute('data-point-index')));
      button.addEventListener('focus', () => handlePreview(button.getAttribute('data-point-index')));
      button.addEventListener('click', () => {
        const year = Number(button.getAttribute('data-point-year') || 0);
        const month = Number(button.getAttribute('data-point-month') || 0);
        const label = button.getAttribute('data-point-label') || 'esse mês';
        setInteractionHint(root, `Indo para ${label}. `);
        const detailBase = root.getAttribute('data-summary-detail-base') || 'summary';
        window.location.href = buildSummaryUrl(year, month, detailBase);
      });
    }

    hotspots.forEach(bindNavigation);
    pointButtons.forEach(bindNavigation);
  }


  function scheduleRender(callback) {
    if ('requestIdleCallback' in window) {
      window.requestIdleCallback(callback, { timeout: 400 });
      return;
    }
    window.setTimeout(callback, 30);
  }

  document.addEventListener('DOMContentLoaded', () => {
    const summaryRoot = document.querySelector('[data-summary-graphs-root]');
    if (summaryRoot) {
      const payload = readSummaryGraphs(summaryRoot);
      let hasRendered = false;
      let graphPanelSeen = false;

      const renderCharts = () => {
        if (!payload || hasRendered) return;
        hasRendered = true;
        scheduleRender(() => {
          renderDonutChart(summaryRoot, payload.categories || []);
          renderLineChart(summaryRoot, payload.monthlyTrend || []);
          setGraphsReady(summaryRoot, true);
          setInteractionHint(summaryRoot, 'Gráficos disponíveis. Selecione um item para ver os detalhes.');
        });
      };

      const graphButton = summaryRoot.querySelector('[data-summary-graphs-toggle]');
      const graphPanel = summaryRoot.querySelector('[data-summary-graphs-panel]');
      const graphLabel = summaryRoot.querySelector('[data-summary-graphs-toggle-label]');
      if (graphButton && graphPanel && graphLabel) {
        bindSummaryDisclosure({
          button: graphButton,
          panel: graphPanel,
          label: graphLabel,
          openLabel: 'Mostrar gráficos',
          closeLabel: 'Esconder gráficos',
          onOpen: () => {
            if (graphPanelSeen) return renderCharts();
            graphPanelSeen = true;
            if ('IntersectionObserver' in window && graphPanel) {
              const observer = new IntersectionObserver((entries) => {
                entries.forEach((entry) => {
                  if (!entry.isIntersecting) return;
                  renderCharts();
                  observer.disconnect();
                });
              }, { rootMargin: '140px 0px' });
              observer.observe(graphPanel);
            } else {
              renderCharts();
            }
          }
        });
      } else {
        graphPanelSeen = true;
        renderCharts();
      }

      const intelRoot = document.querySelector('[data-summary-intel-root]');
      if (intelRoot) {
        bindSummaryDisclosure({
          button: intelRoot.querySelector('[data-summary-intel-toggle]'),
          panel: intelRoot.querySelector('[data-summary-intel-panel]'),
          label: intelRoot.querySelector('[data-summary-intel-toggle-label]'),
          openLabel: 'Mostrar inteligência',
          closeLabel: 'Esconder inteligência'
        });
      }

      const rankingRoot = document.querySelector('[data-summary-ranking-root]');
      if (rankingRoot) {
        bindSummaryDisclosure({
          button: rankingRoot.querySelector('[data-summary-ranking-toggle]'),
          panel: rankingRoot.querySelector('[data-summary-ranking-panel]'),
          label: rankingRoot.querySelector('[data-summary-ranking-toggle-label]'),
          openLabel: 'Mostrar ranking',
          closeLabel: 'Esconder ranking'
        });
      }

      restorePageScrollState('op-summary-scroll', (state) => {
        if (!state) return;
        if (state.expandIntel) {
          const btn = document.querySelector('[data-summary-intel-toggle]');
          if (btn && btn.getAttribute('aria-expanded') !== 'true') btn.click();
        }
        if (state.expandRanking) {
          const rankBtn = document.querySelector('[data-summary-ranking-toggle]');
          if (rankBtn && rankBtn.getAttribute('aria-expanded') !== 'true') rankBtn.click();
        }
      });
      document.querySelectorAll('[data-scroll-preserve-form]').forEach((form) => {
        form.addEventListener('submit', () => {
          const preferredSelector = form.getAttribute('data-scroll-restore-target');
          const selector = preferredSelector || '[data-summary-intel-root]';
          storePageScrollState('op-summary-scroll', {
            selector,
            y: window.scrollY || 0,
            expandIntel: Boolean(form.closest('[data-summary-intel-root]')),
            expandRanking: Boolean(form.closest('[data-summary-ranking-root]'))
          });
        });
      });
    }

    const monthRoot = document.querySelector('.op-screen--month');
    if (monthRoot) {
      const restoredMonthPosition = restorePageScrollState('op-month-scroll');
      // A stored purchase can be in a later chunk. Finish restoring after it appears.
      if (restoredMonthPosition && restoredMonthPosition.selector) {
        let targetAlreadyPresent = false;
        try { targetAlreadyPresent = Boolean(document.querySelector(restoredMonthPosition.selector)); }
        catch (_error) { /* An invalid stored selector must never block navigation. */ }
        if (!targetAlreadyPresent) window.__apMonthPendingScrollTarget = restoredMonthPosition.selector;
      }
      let activeTxnSelector = '';

      // Event delegation also covers purchases loaded progressively.
      monthRoot.addEventListener('click', (event) => {
        const target = event.target;
        const row = target instanceof Element ? target.closest('[data-month-row][data-txn-id]') : null;
        if (!row || !monthRoot.contains(row)) return;
        const txnId = String(row.getAttribute('data-txn-id') || '').trim();
        if (!txnId) return;
        activeTxnSelector = `[data-month-row][data-txn-id="${txnId.replace(/"/g, '\"')}"]`;
        storePageScrollState('op-month-scroll', { selector: activeTxnSelector, y: window.scrollY || 0 });
      }, true);

      document.addEventListener('submit', (event) => {
        const form = event.target;
        if (!(form instanceof HTMLFormElement)) return;
        if (!form.closest('.op-screen--month')) return;
        storePageScrollState('op-month-scroll', { selector: activeTxnSelector, y: window.scrollY || 0 });
      }, true);

      const nativeAssign = window.location.assign.bind(window.location);
      window.location.assign = (url) => {
        if (document.querySelector('.op-screen--month')) {
          storePageScrollState('op-month-scroll', { selector: activeTxnSelector, y: window.scrollY || 0 });
        }
        return nativeAssign(url);
      };
    }
  });
})();

(function () {
  const iconBell = '<svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.389 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0a3 3 0 11-6 0m6 0H9"></path></svg>';
  const iconBellOff = '<svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M18.364 18.364L4.636 4.636m13.728 13.728A9.953 9.953 0 0112 20a9.953 9.953 0 01-5.895-1.93M6.343 6.343A5.97 5.97 0 006 8v3.159c0 .538-.214 1.055-.595 1.436L4 14h16l-1.405-1.405A2.032 2.032 0 0118 11.159V8a6 6 0 00-9.33-4.958M9 17a3 3 0 006 0"></path></svg>';
  const iconSpinner = '<svg class="h-5 w-5 animate-spin" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"></path></svg>';
  const iconBlocked = '<svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M18.364 5.636A9 9 0 115.636 18.364M19 19L5 5"></path></svg>';

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);

    for (let i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i);
    }

    return outputArray;
  }

  function supportsPushNotifications() {
    return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  }

  function getPushPublicKey(button) {
    const buttonKey = String(button?.dataset?.pushPublicKey || '').trim();
    if (buttonKey) return buttonKey;
    return String(document.body?.dataset?.pushPublicKey || '').trim();
  }

  function getPushStatusMessage(state) {
    if (state === 'enabled') return 'Este aparelho já recebe alertas.';
    if (state === 'blocked') return 'Os alertas estão bloqueados neste navegador. Libere a permissão para voltar a receber.';
    if (state === 'unsupported') return 'Este navegador não oferece suporte a notificações.';
    if (state === 'loading') return 'Preparando os alertas deste aparelho...';
    return 'Ligue os alertas deste aparelho para receber novidades.';
  }

  function getPushToggleVariant(button) {
    const variant = String(button?.dataset?.pushToggleVariant || '').trim().toLowerCase();
    return variant === 'compact' || variant === 'inline' ? 'compact' : 'block';
  }

  function getToggleStateConfig(state, variant = 'block') {
    const sizeClass = variant === 'compact' ? 'op-btn--compact' : 'op-btn--block';
    const states = {
      idle: {
        html: `${iconBell}Ativar alertas`,
        disabled: false,
        className: `op-btn op-btn-warning-soft ${sizeClass}`
      },
      blocked: {
        html: `${iconBlocked}Alertas bloqueados`,
        disabled: true,
        className: `op-btn op-btn-danger-soft ${sizeClass}`
      },
      enabled: {
        html: `${iconBellOff}Desligar alertas`,
        disabled: false,
        className: `op-btn op-btn-success ${sizeClass}`
      },
      loading: {
        html: `${iconSpinner}Preparando...`,
        disabled: true,
        className: `op-btn op-btn-muted ${sizeClass}`
      },
      unsupported: {
        html: `${iconBlocked}Alertas indisponíveis`,
        disabled: true,
        className: `op-btn op-btn-muted ${sizeClass}`
      }
    };

    return states[state] || states.idle;
  }

  function getCenterTriggerConfig(state, variant) {
    if (variant === 'cta') {
      if (state === 'enabled') {
        return {
          html: `${iconBell}<span>Alertas ligados</span>`,
          helper: 'Tudo pronto: este aparelho já pode receber avisos de vencimento, respostas e confirmações.',
          ariaLabel: 'Gerenciar alertas deste aparelho'
        };
      }

      if (state === 'blocked') {
        return {
          html: `${iconBlocked}<span>Alertas bloqueados</span>`,
          helper: 'Os alertas foram barrados pelo navegador. Toque aqui para ver como está e ajustar quando quiser.',
          ariaLabel: 'Ver status dos alertas deste aparelho'
        };
      }

      if (state === 'unsupported') {
        return {
          html: `${iconBell}<span>Ver alertas</span>`,
          helper: 'Neste navegador o push não rola, mas o sininho segue guardando seus avisos recentes.',
          ariaLabel: 'Abrir central de alertas'
        };
      }

      if (state === 'loading') {
        return {
          html: `${iconSpinner}<span>Checando alertas...</span>`,
          helper: 'Só um confere rápido para descobrir como este aparelho está com os alertas.',
          ariaLabel: 'Abrir central de alertas'
        };
      }

      return {
        html: `${iconBellOff}<span>Ativar alertas</span>`,
        helper: 'Receba avisos de vencimento, respostas e confirmações neste aparelho — sem precisar caçar novidade no app.',
        ariaLabel: 'Ativar alertas deste aparelho'
      };
    }

    if (state === 'enabled') {
      return {
        icon: iconBell,
        ariaLabel: 'Abrir central de alertas'
      };
    }

    if (state === 'blocked') {
      return {
        icon: iconBlocked,
        ariaLabel: 'Abrir central de alertas. Os alertas deste aparelho estão bloqueados.'
      };
    }

    if (state === 'unsupported') {
      return {
        icon: iconBell,
        ariaLabel: 'Abrir central de alertas'
      };
    }

    if (state === 'loading') {
      return {
        icon: iconSpinner,
        ariaLabel: 'Abrir central de alertas'
      };
    }

    return {
      icon: iconBellOff,
      ariaLabel: 'Abrir central de alertas e ativar alertas neste aparelho'
    };
  }

  function showPushToast(message, tone = 'info') {
    if (typeof window.showAppToast === 'function') {
      return window.showAppToast(message, { tone });
    }
    if (!message) return null;
    return null;
  }

  function setPushToggleState(button, statusEl, state) {
    if (!(button instanceof HTMLButtonElement)) return;
    if (button.dataset.pushToggleVariant === 'switch') {
      const enabled = state === 'enabled';
      button.dataset.pushState = state;
      button.disabled = state === 'loading' || state === 'unsupported' || state === 'blocked';
      button.setAttribute('aria-checked', enabled ? 'true' : 'false');
      button.setAttribute('aria-label', enabled ? 'Desativar alertas neste aparelho' : state === 'blocked' ? 'Alertas bloqueados pelo navegador' : 'Ativar alertas neste aparelho');
      if (statusEl instanceof HTMLElement) {
        statusEl.textContent = enabled ? 'Ativados neste navegador.' : state === 'blocked' ? 'Bloqueados no navegador.' : state === 'unsupported' ? 'Indisponíveis neste navegador.' : state === 'loading' ? 'Verificando permissão...' : 'Desativados neste navegador.';
      }
      return;
    }

    const chosen = getToggleStateConfig(state, getPushToggleVariant(button));
    button.innerHTML = chosen.html;
    button.disabled = chosen.disabled;
    button.className = chosen.className;

    if (statusEl instanceof HTMLElement) {
      statusEl.textContent = getPushStatusMessage(state);
    }
  }

  function setPushCenterTriggerState(trigger, state) {
    if (!(trigger instanceof HTMLElement)) return;

    const variant = String(trigger.dataset.pushCenterOpenVariant || 'icon').trim();
    const chosen = getCenterTriggerConfig(state, variant);
    trigger.dataset.pushVisualState = state;

    if (variant === 'cta') {
      const labelHost = trigger.querySelector('[data-push-center-label]');
      if (labelHost) labelHost.innerHTML = chosen.html;
      trigger.setAttribute('aria-label', chosen.ariaLabel);
      trigger.setAttribute('title', chosen.ariaLabel);
      const copySelector = String(trigger.dataset.pushCopyTarget || '').trim();
      const copyTarget = copySelector ? document.querySelector(copySelector) : null;
      if (copyTarget instanceof HTMLElement && chosen.helper) {
        copyTarget.textContent = chosen.helper;
      }
      return;
    }

    const iconHost = trigger.querySelector('[data-push-center-icon]');
    if (iconHost) {
      const badge = iconHost.querySelector('.op-utility-btn__badge');
      const badgeMarkup = badge ? badge.outerHTML : '';
      iconHost.innerHTML = `${chosen.icon}${badgeMarkup}`;
    }

    const badgeText = trigger.querySelector('.op-utility-btn__badge')?.textContent?.trim();
    const badgeSuffix = badgeText ? `. ${badgeText} aviso${badgeText === '1' ? '' : 's'} sem abrir.` : '';
    trigger.setAttribute('aria-label', `${chosen.ariaLabel}${badgeSuffix}`.trim());
    trigger.setAttribute('title', 'Abrir central de alertas');
  }

  function syncPushCenterTriggers(state) {
    document.querySelectorAll('[data-push-center-open]').forEach((trigger) => {
      setPushCenterTriggerState(trigger, state);
    });
    document.dispatchEvent(new CustomEvent('acerttapay:push-state', { detail: { state } }));
  }

  async function resolvePushState(publicKey) {
    if (!supportsPushNotifications() || !publicKey) {
      return 'unsupported';
    }

    const registration = await navigator.serviceWorker.ready;
    const existingSubscription = await registration.pushManager.getSubscription();
    if (existingSubscription) return 'enabled';
    if (Notification.permission === 'denied') return 'blocked';
    return 'idle';
  }

  async function sendSubscriptionToServer(subscription) {
    const response = await fetch('/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscription })
    });

    if (!response.ok) {
      throw new Error('Não consegui guardar este aparelho para receber os alertas agora.');
    }
  }

  async function removeSubscriptionFromServer(endpoint) {
    const response = await fetch('/push/unsubscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint })
    });

    if (!response.ok) {
      throw new Error('Não consegui desligar os alertas deste aparelho agora. Tenta mais uma vez em instantes.');
    }
  }

  async function syncPushUi() {
    const sampleButton = document.querySelector('[data-push-toggle]');
    const publicKey = getPushPublicKey(sampleButton);
    const nextState = await resolvePushState(publicKey);

    document.querySelectorAll('[data-push-toggle]').forEach((button) => {
      if (!(button instanceof HTMLButtonElement)) return;
      const statusSelector = String(button.dataset.pushStatusTarget || '').trim();
      const statusEl = statusSelector ? document.querySelector(statusSelector) : null;
      setPushToggleState(button, statusEl, nextState);
    });

    syncPushCenterTriggers(nextState);
    return nextState;
  }

  async function togglePush(button, statusEl) {
    const notificationCenter = button.closest('[data-notification-center]');
    const insideCenter = notificationCenter instanceof HTMLElement;
    const inlineError = insideCenter ? notificationCenter.querySelector('[data-notification-error]') : null;
    if (inlineError instanceof HTMLElement) { inlineError.hidden = true; inlineError.textContent = ''; }
    const publicKey = getPushPublicKey(button);
    if (!publicKey) {
      setPushToggleState(button, statusEl, 'unsupported');
      syncPushCenterTriggers('unsupported');
      return;
    }

    document.querySelectorAll('[data-push-toggle]').forEach((item) => {
      if (!(item instanceof HTMLButtonElement)) return;
      const selector = String(item.dataset.pushStatusTarget || '').trim();
      const itemStatusEl = selector ? document.querySelector(selector) : null;
      setPushToggleState(item, itemStatusEl, 'loading');
    });
    syncPushCenterTriggers('loading');

    try {
      const registration = await navigator.serviceWorker.ready;
      const existingSubscription = await registration.pushManager.getSubscription();

      if (existingSubscription) {
        await removeSubscriptionFromServer(existingSubscription.endpoint);
        await existingSubscription.unsubscribe();
        const nextState = await syncPushUi();
        if (!insideCenter) showPushToast(nextState === 'blocked'
          ? 'Os alertas ficaram bloqueados neste navegador.'
          : 'Alertas desativados neste aparelho.', 'info');
        return;
      }

      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        await syncPushUi();
        throw new Error(permission === 'denied'
          ? 'O navegador bloqueou os alertas. Para liberar, ajuste a permissão nas configurações dele.'
          : 'Sem permissão para alertas. Se quiser, é só liberar no navegador.');
      }

      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey)
      });

      await sendSubscriptionToServer(subscription);
      await syncPushUi();
      if (!insideCenter) showPushToast('Alertas ativados neste aparelho.', 'success');
    } catch (error) {
      console.error(error);
      await syncPushUi().catch((syncError) => console.error(syncError));
      const message = error?.message || 'Não deu para configurar os alertas neste aparelho agora.';
      if (insideCenter) {
        if (inlineError instanceof HTMLElement) { inlineError.textContent = message; inlineError.hidden = false; }
      } else if (typeof window.showAppAlert === 'function') {
        await window.showAppAlert({ title: 'Alertas neste aparelho', message, tone: 'error' });
      } else if (typeof window.showAppToast === 'function') {
        window.showAppToast(message, { tone: 'error', title: 'Alertas neste aparelho' });
      } else {
        console.error('[push]', message);
      }
    }
  }

  function setupNotificationCenter() {
    const center = document.querySelector('[data-notification-center]');
    if (!(center instanceof HTMLElement)) return;

    const panel = center.querySelector('.ap-alert-center');
    const openButtons = Array.from(document.querySelectorAll('[data-push-center-open]')).filter((element) => element instanceof HTMLElement);
    const closeButtons = Array.from(center.querySelectorAll('[data-notification-center-close]')).filter((element) => element instanceof HTMLElement);
    const backdrop = center.querySelector('[data-notification-center-backdrop]');
    const filters = Array.from(center.querySelectorAll('[data-notification-filter]'));
    const entries = () => Array.from(center.querySelectorAll('[data-notification-entry]'));
    const groups = Array.from(center.querySelectorAll('[data-notification-group]'));
    let opener = null;
    let activeFilter = 'all';
    let closeTimer = null;
    const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    function isPhone() {
      return document.documentElement.dataset.opDevice === 'phone';
    }

    // No PWA, a Central usa o mesmo painel inferior dos formularios,
    // mantendo filtros, gestos e acoes sem redirecionar a navegacao.

    function setExpanded(expanded) {
      openButtons.forEach((button) => button.setAttribute('aria-expanded', expanded ? 'true' : 'false'));
    }

    function applyFilter(filter) {
      activeFilter = isPhone() && filter === 'actions' ? 'all' : (['all', 'unread', 'actions'].includes(filter) ? filter : 'all');
      filters.forEach((button) => {
        const selected = button.dataset.notificationFilter === activeFilter;
        button.classList.toggle('is-active', selected);
        button.setAttribute('aria-pressed', selected ? 'true' : 'false');
      });
      let visibleTotal = 0;
      entries().forEach((entry) => {
        const visible = activeFilter === 'all'
          || (activeFilter === 'unread' && entry.dataset.notificationRead === '0')
          || (activeFilter === 'actions' && entry.dataset.notificationAction === '1');
        entry.hidden = !visible;
        const shell = entry.closest('[data-notification-swipe-shell]');
        if (shell instanceof HTMLElement) shell.hidden = !visible;
        if (visible) visibleTotal++;
      });
      groups.forEach((group) => {
        group.hidden = !Array.from(group.querySelectorAll('[data-notification-entry]')).some((entry) => !entry.hidden);
      });
      const emptyFilter = center.querySelector('[data-notification-empty-filter]');
      if (emptyFilter instanceof HTMLElement) {
        emptyFilter.hidden = visibleTotal > 0;
        emptyFilter.textContent = entries().length
          ? 'Nenhuma notifica\u00e7\u00e3o corresponde a este filtro.'
          : 'Nenhuma notifica\u00e7\u00e3o nesta lista.';
      }
      const note = center.querySelector('[data-notification-preview-note]');
      if (note instanceof HTMLElement) note.hidden = entries().length === 0;
    }

    function openCenter(button) {
      if (!center.classList.contains('hidden') && !center.classList.contains('is-closing')) return;
      if (closeTimer !== null) {
        window.clearTimeout(closeTimer);
        closeTimer = null;
      }
      if (center.classList.contains('hidden')) opener = button instanceof HTMLElement ? button : document.activeElement;
      center.classList.remove('is-closing', 'hidden');
      if (panel instanceof HTMLElement) panel.setAttribute('aria-modal', 'true');
      center.setAttribute('aria-hidden', 'false');
      document.body.classList.add('op-notification-center-open');
      applyFilter('all');
      hideClearConfirmation();
      setExpanded(true);
      void refreshPreview().catch(() => {});
      window.requestAnimationFrame(() => {
        const first = center.querySelector('.ap-alert-close');
        if (!center.classList.contains('is-closing') && first instanceof HTMLElement) first.focus({ preventScroll: true });
      });
    }

    function finishClose() {
      closeTimer = null;
      center.classList.add('hidden');
      center.classList.remove('is-closing');
      center.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('op-notification-center-open');
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
      opener = null;
    }

    function closeCenter() {
      if (center.classList.contains('hidden') || center.classList.contains('is-closing')) return;
      hideClearConfirmation();
      if (openSwipeShell) setSwipeRevealed(openSwipeShell, false);
      setExpanded(false);
      if (!isPhone() || reduceMotion()) {
        finishClose();
        return;
      }
      center.classList.add('is-closing');
      closeTimer = window.setTimeout(finishClose, 230);
    }

    // Mutacoes internas nao recarregam a pagina nem exibem toasts globais.
    const list = center.querySelector('[data-notification-list]');
    const inlineError = center.querySelector('[data-notification-error]');
    const clearConfirm = center.querySelector('[data-notification-clear-confirm]');
    const clearAccept = center.querySelector('[data-notification-clear-accept]');
    const clearCancel = center.querySelector('[data-notification-clear-cancel]');
    let openSwipeShell = null;
    let suppressSwipeClickUntil = 0;
    let busy = false;
    let pendingClearForm = null;
    let previewSequence = 0;

    function showInlineError(message = '', canRefresh = false) {
      if (!(inlineError instanceof HTMLElement)) return;
      const text = inlineError.querySelector('[data-notification-error-text]');
      const retry = inlineError.querySelector('[data-notification-refresh]');
      if (text instanceof HTMLElement) text.textContent = message;
      if (retry instanceof HTMLElement) retry.hidden = !canRefresh;
      inlineError.hidden = !message;
    }

    function setCounts(counts) {
      if (!counts || !Number.isFinite(Number(counts.unread)) || !Number.isFinite(Number(counts.read))) return;
      const unread = Math.max(0, Number(counts.unread));
      const read = Math.max(0, Number(counts.read));
      center.dataset.notificationUnreadCount = String(unread);
      center.dataset.notificationReadCount = String(read);
      const heading = center.querySelector('.ap-alert-heading p');
      if (heading instanceof HTMLElement) heading.textContent = unread
        ? `${unread} ${unread === 1 ? 'não lida' : 'não lidas'}`
        : 'Seus avisos em um só lugar';
      document.querySelectorAll('[data-push-center-icon]').forEach((icon) => {
        if (!(icon instanceof HTMLElement)) return;
        let badge = icon.querySelector('.op-utility-btn__badge');
        if (!unread) { badge?.remove(); return; }
        if (!badge) {
          badge = document.createElement('span');
          badge.className = 'op-utility-btn__badge';
          icon.appendChild(badge);
        }
        badge.textContent = unread > 99 ? '99+' : String(unread);
      });
      const markForm = center.querySelector('[data-notification-mark-all-form]');
      const clearForm = center.querySelector('[data-notification-clear-read-form]');
      if (markForm instanceof HTMLElement) markForm.hidden = unread === 0;
      if (clearForm instanceof HTMLElement) {
        clearForm.hidden = read === 0;
        // Em celular, Limpar todos so aparece quando nao existem avisos nao lidos.
        clearForm.dataset.hideOnMobile = unread > 0 ? '1' : '0';
      }
    }

    function hideClearConfirmation() {
      pendingClearForm = null;
      if (clearConfirm instanceof HTMLElement) clearConfirm.hidden = true;
    }

    function setSwipeRevealed(shell, revealed) {
      if (!(shell instanceof HTMLElement)) return;
      const open = Boolean(revealed) && isPhone();
      if (open && openSwipeShell && openSwipeShell !== shell) setSwipeRevealed(openSwipeShell, false);
      shell.classList.toggle('is-revealed', open);
      const button = shell.querySelector('.ap-alert-swipe-delete');
      if (button instanceof HTMLButtonElement) button.disabled = !open;
      if (open) openSwipeShell = shell;
      else if (openSwipeShell === shell) openSwipeShell = null;
    }

    function bindSwipeShells() {
      center.querySelectorAll('[data-notification-swipe-shell]').forEach((shell) => {
      if (shell.dataset.notificationSwipeBound === '1') return;
      shell.dataset.notificationSwipeBound = '1';
      if (!(shell instanceof HTMLElement)) return;
      const entry = shell.querySelector('[data-notification-entry]');
      let start = null;
      let tracking = null;
      let shifted = false;
      shell.addEventListener('touchstart', (event) => {
        if (!isPhone() || event.touches.length !== 1 || event.target.closest('.ap-alert-swipe-delete')) return;
        const touch = event.touches[0];
        start = { x: touch.clientX, y: touch.clientY };
        tracking = null;
        shifted = false;
      }, { passive: true });
      shell.addEventListener('touchmove', (event) => {
        if (!start || !isPhone() || event.touches.length !== 1) return;
        const touch = event.touches[0];
        const dx = touch.clientX - start.x;
        const dy = touch.clientY - start.y;
        if (!tracking && Math.max(Math.abs(dx), Math.abs(dy)) > 8) {
          tracking = Math.abs(dx) > Math.abs(dy) * 1.3 ? 'horizontal' : 'vertical';
        }
        if (tracking !== 'horizontal') return;
        shifted = Math.abs(dx) > 15;
        event.preventDefault();
      }, { passive: false });
      shell.addEventListener('touchend', (event) => {
        if (!start || tracking !== 'horizontal') { start = null; tracking = null; return; }
        const end = event.changedTouches[0];
        const dx = end ? end.clientX - start.x : 0;
        start = null;
        tracking = null;
        if (shifted) suppressSwipeClickUntil = Date.now() + 400;
        if (dx < -38) setSwipeRevealed(shell, true);
        else if (dx > 38) setSwipeRevealed(shell, false);
      }, { passive: true });
      shell.addEventListener('touchcancel', () => { start = null; tracking = null; });
      // Keyboard alternative without showing destructive controls on Desktop.
      if (entry instanceof HTMLElement) {
        entry.addEventListener('keydown', (event) => {
          if (!isPhone() || event.target !== entry) return;
          if (event.key === 'ArrowLeft' || event.key === 'Delete') {
            event.preventDefault();
            setSwipeRevealed(shell, true);
            const button = shell.querySelector('.ap-alert-swipe-delete');
            if (button instanceof HTMLElement) button.focus();
          } else if (event.key === 'ArrowRight' || event.key === 'Escape') {
            event.preventDefault();
            setSwipeRevealed(shell, false);
          }
        });
      }
      });
    }

    async function refreshPreview() {
      const currentPreview = ++previewSequence;
      const response = await fetch('/notifications/preview', {
        method: 'GET', credentials: 'same-origin', cache: 'no-store',
        headers: { 'Accept': 'application/json', 'X-Requested-With': 'XMLHttpRequest' }
      });
      const data = response.ok ? await response.json() : null;
      if (!data?.ok || typeof data.html !== 'string' || !data.counts) throw new Error('refresh-failed');
      if (currentPreview !== previewSequence || !(list instanceof HTMLElement)) return;
      const scrollTop = list.scrollTop;
      if (openSwipeShell) setSwipeRevealed(openSwipeShell, false);
      // HTML provem do EJS autenticado, com escape dos titulos e mensagens.
      list.innerHTML = data.html;
      setCounts(data.counts);
      bindSwipeShells();
      applyFilter(activeFilter);
      list.scrollTop = Math.min(scrollTop, list.scrollHeight);
    }

    async function submitNotificationAction(form) {
      if (busy || !(form instanceof HTMLFormElement)) return;
      busy = true;
      center.dataset.apGestureBusy = '1';
      ++previewSequence; // Uma leitura antiga nao substitui o resultado da alteracao.
      showInlineError();
      const button = form.querySelector('button[type="submit"]');
      if (button instanceof HTMLButtonElement) button.disabled = true;
      try {
        const response = await fetch(form.action, {
          method: 'POST', credentials: 'same-origin',
          headers: { 'Accept': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
          body: new URLSearchParams(new FormData(form))
        });
        const result = String(response.headers.get('content-type') || '').includes('application/json')
          ? await response.json() : null;
        if (!response.ok || !result?.ok) throw new Error('Não foi possível concluir a ação. Tente novamente.');
        // O POST ja foi confirmado: uma falha so na lista nao invalida a operacao.
        setCounts(result.counts);
        hideClearConfirmation();
        try { await refreshPreview(); }
        catch (_error) { showInlineError('Alteração concluída. Não foi possível atualizar a lista.', true); }
      } catch (error) {
        showInlineError(error?.message || 'Não foi possível concluir a ação.');
      } finally {
        busy = false;
        delete center.dataset.apGestureBusy;
        if (button instanceof HTMLButtonElement && button.isConnected) button.disabled = false;
      }
    }

    center.addEventListener('submit', (event) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement)) return;
      if (!form.matches('[data-notification-mark-all-form], [data-notification-clear-read-form], [data-notification-read-form], [data-notification-delete-form]')) return;
      event.preventDefault();
      if (busy) return;
      if (form.matches('[data-notification-clear-read-form]')) {
        pendingClearForm = form;
        showInlineError();
        if (clearConfirm instanceof HTMLElement) clearConfirm.hidden = false;
        return;
      }
      hideClearConfirmation();
      void submitNotificationAction(form);
    });
    clearCancel?.addEventListener('click', hideClearConfirmation);
    clearAccept?.addEventListener('click', () => {
      if (pendingClearForm) void submitNotificationAction(pendingClearForm);
    });
    center.querySelector('[data-notification-refresh]')?.addEventListener('click', () => {
      showInlineError();
      void refreshPreview().catch(() => showInlineError('Não foi possível atualizar a lista.', true));
    });
    bindSwipeShells();
    setCounts({ unread: center.dataset.notificationUnreadCount, read: center.dataset.notificationReadCount });
    center.addEventListener('click', (event) => {
      if (Date.now() < suppressSwipeClickUntil && event.target.closest('.ap-alert-entry')) {
        event.preventDefault(); event.stopPropagation();
      }
    }, true);

    openButtons.forEach((button) => button.addEventListener('click', () => openCenter(button)));
    closeButtons.forEach((button) => button.addEventListener('click', closeCenter));
    if (backdrop instanceof HTMLElement) backdrop.addEventListener('click', closeCenter);
    filters.forEach((button) => button.addEventListener('click', () => {
      hideClearConfirmation();
      if (openSwipeShell) setSwipeRevealed(openSwipeShell, false);
      applyFilter(button.dataset.notificationFilter);
    }));
    window.addEventListener('resize', () => {
      if (!center.classList.contains('hidden') && isPhone() && activeFilter === 'actions') applyFilter('all');
      setCounts({ unread: center.dataset.notificationUnreadCount, read: center.dataset.notificationReadCount });
    });
    document.addEventListener('keydown', (event) => {
      if (center.classList.contains('hidden')) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        closeCenter();
        return;
      }
      if (event.key !== 'Tab') return;
      const candidates = Array.from(center.querySelectorAll('button:not([disabled]), a[href], [tabindex="0"]'))
        .filter((el) => el instanceof HTMLElement && el.getAttribute('tabindex') !== '-1' && !el.closest('[hidden]') && el.getClientRects().length);
      if (!candidates.length) return;
      const first = candidates[0], last = candidates[candidates.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    setupNotificationCenter();

    document.querySelectorAll('[data-push-toggle]').forEach((button) => {
      if (!(button instanceof HTMLButtonElement)) return;

      button.addEventListener('click', () => {
        const statusSelector = String(button.dataset.pushStatusTarget || '').trim();
        const statusEl = statusSelector ? document.querySelector(statusSelector) : null;
        togglePush(button, statusEl).catch((error) => {
          console.error(error);
        });
      });
    });

    syncPushUi().catch((error) => {
      console.error(error);
      document.querySelectorAll('[data-push-toggle]').forEach((button) => {
        if (!(button instanceof HTMLButtonElement)) return;
        const statusSelector = String(button.dataset.pushStatusTarget || '').trim();
        const statusEl = statusSelector ? document.querySelector(statusSelector) : null;
        setPushToggleState(button, statusEl, 'unsupported');
      });
      syncPushCenterTriggers('unsupported');
    });
  });
})();


(function () {
  function ensureHiddenScopeField(form) {
    let field = form.querySelector('input[name="apply_scope"]');
    if (!(field instanceof HTMLInputElement)) {
      field = document.createElement('input');
      field.type = 'hidden';
      field.name = 'apply_scope';
      form.appendChild(field);
    }
    return field;
  }

  async function resolveInstallmentScope(form, { actionLabel = 'ajustar a divisão', destructive = false } = {}) {
    const scopeKind = String(form?.dataset?.futureScopeKind || 'installment').trim().toLowerCase();
    const hasFuture = String(form?.dataset?.hasFutureCategoryScope || form?.dataset?.hasFutureInstallments || '') === '1';
    const field = ensureHiddenScopeField(form);

    if (!hasFuture) {
      if (destructive) {
        const confirmed = await window.confirmTypedAction(
          form?.dataset?.confirmPrompt || 'Quer mesmo apagar este item? Isso remove a compra e a divisão dela.'
        );
        if (!confirmed) return null;
      }
      field.value = 'single';
      return 'single';
    }

    const label = String(form?.dataset?.installmentLabel || '').trim();
    const isRecurring = scopeKind === 'recurring';
    const entityLabel = isRecurring ? 'compra recorrente' : 'compra parcelada';
    const message = [
      destructive
        ? `Este item faz parte de uma ${entityLabel}. Escolha o alcance da exclusão.`
        : isRecurring
          ? `Este item faz parte de uma ${entityLabel}. Escolha se deseja ${actionLabel} só nesta compra ou também nas próximas recorrências.`
          : `Este item faz parte de uma ${entityLabel}. Escolha se deseja ${actionLabel} só nesta parcela ou também nas próximas.`,
      label ? `Compra: ${label}` : ''
    ].filter(Boolean).join('\n\n');

    const result = await window.showActionDialog({
      title: destructive ? `Apagar ${entityLabel}` : `Aplicar em ${entityLabel}`,
      message,
      options: destructive
        ? [
            { label: `Apagar Só ${isRecurring ? 'esta compra' : 'esta parcela'}`, value: 'single', tone: 'danger' },
            { label: `Apagar ${isRecurring ? 'esta compra e as próximas recorrências' : 'esta e as próximas'}`, value: 'future', tone: 'danger' },
            { label: 'Cancelar', value: null, tone: 'cancel' }
          ]
        : [
            { label: `Aplicar Só ${isRecurring ? 'Nesta Compra' : 'Nesta Parcela'}`, value: 'single', tone: 'primary' },
            { label: `Aplicar ${isRecurring ? 'Nesta Compra e nas próximas recorrências' : 'Nesta e nas Próximas'}`, value: 'future', tone: 'primary' },
            { label: 'Cancelar', value: null, tone: 'cancel' }
          ]
    });

    if (!result) {
      return null;
    }

    field.value = result;
    return result;
  }

  document.addEventListener('submit', (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    if (form.dataset.allocForm) return;
    if (form.dataset.scopeFlowHandled === '1') return;

    const formType = String(form.dataset.installmentScopeForm || '').trim().toLowerCase();
    const needsScope = !!formType;
    const needsConfirm = !!form.dataset.confirmPrompt && formType !== 'delete';
    if (!needsScope && !needsConfirm) return;

    event.preventDefault();
    const selectedSubmitter = event.submitter || null;

    (async () => {
      if (needsScope) {
        const actionLabel = formType === 'delete'
          ? 'excluir esta compra'
          : formType === 'category'
            ? 'mudar a categoria'
            : formType === 'edit'
              ? 'salvar essa edição'
              : 'ajustar a divisão';
        const chosenScope = await resolveInstallmentScope(form, {
          actionLabel,
          destructive: formType === 'delete'
        });
        if (!chosenScope) return;
      }

      if (needsConfirm) {
        const confirmTitle = String(form.dataset.confirmTitle || '').trim();
        const confirmLabel = String(form.dataset.confirmActionLabel || '').trim();
        const confirmed = (confirmTitle || confirmLabel) && typeof window.confirmDangerAction === 'function'
          ? await window.confirmDangerAction({
              title: confirmTitle || 'Confirma esta ação?',
              message: form.dataset.confirmPrompt,
              confirmLabel: confirmLabel || 'Confirmar'
            })
          : await window.confirmTypedAction(form.dataset.confirmPrompt);
        if (!confirmed) return;
      }

      form.dataset.scopeFlowHandled = '1';
      if (form.dataset.monthLiveRecurring === '1' && typeof window.AcMonthLiveRecurring === 'function') {
        await window.AcMonthLiveRecurring(form);
      } else {
        window.AcPurchaseActionFeedback?.beginForm(form, selectedSubmitter);
        HTMLFormElement.prototype.submit.call(form);
      }
      delete form.dataset.scopeFlowHandled;
    })().catch((error) => {
      console.error(error);
      window.AcPurchaseActionFeedback?.stopForm(form);
      delete form.dataset.scopeFlowHandled;
    });
  }, true);

  window.resolveInstallmentScope = resolveInstallmentScope;
})();

(function () {
  function detectNavKey(pathname) {
    const desktopV2 = document.body && document.body.dataset && document.body.dataset.opDesktopUi === 'v2';
    if (desktopV2) {
      if (/^\/geral(?:\/|$)/.test(pathname)) return 'geral';
      if (/^\/month(?:\/|$)/.test(pathname)) return 'month';
      if (/^\/cards-overview(?:\/|$)/.test(pathname)) return 'cards-overview';
      if (/^\/bank-account(?:\/|$)/.test(pathname)) return 'bank-account';
      if (/^\/summary(?:\/|$)/.test(pathname)) return 'summary';
      if (/^\/analytics(?:\/|$)/.test(pathname)) return 'analytics';
      if (/^\/acertta(?:\/|$)/.test(pathname)) return 'acertta';
    }
    if (/^\/geral(?:\/|$)/.test(pathname) || /^\/month(?:\/|$)/.test(pathname) || /^\/summary(?:\/|$)/.test(pathname) || /^\/analytics(?:\/|$)/.test(pathname)) return 'geral';
    if (/^\/notifications(?:\/|$)/.test(pathname)) return 'notifications';
    if (/^\/people(?:\/|$)/.test(pathname)) return 'people';
    if (/^\/cards(?:\/|$)/.test(pathname)) return 'cards';
    if (/^\/bank-account(?:\/|$)/.test(pathname)) return 'bank-account';
    if (/^\/pluggy(?:\/|$)/.test(pathname)) return 'pluggy';
    if (/^\/settings(?:\/|$)/.test(pathname)) return 'settings';
    if (/^\/import(?:\/|$)/.test(pathname)) return 'import';
    if (/^\/admin(?:\/|$)/.test(pathname)) return 'admin';
    if (/^\/detalhamento(?:\/|$)/.test(pathname) || /^\/txn(?:\/|$)/.test(pathname) || pathname === '/') return 'painel';
    return '';
  }

  function applyActiveNavState() {
    const pathname = window.location.pathname || '/';
    const activeKey = detectNavKey(pathname);
    // Bottom PWA shortcuts are independently highlighted; Desktop keeps its own keys.
    const bottomKey = /^\/summary(?:\/|$)/.test(pathname) ? 'summary'
      : /^\/geral(?:\/|$)/.test(pathname) ? 'geral'
      : /^\/month(?:\/|$)/.test(pathname) ? 'month'
      : /^\/cards-overview(?:\/|$)/.test(pathname) ? 'cards-overview'
      : (/^\/detalhamento(?:\/|$)/.test(pathname) || /^\/txn(?:\/|$)/.test(pathname) || pathname === '/') ? 'painel' : '';
    if (!activeKey && !bottomKey) return;

    document.querySelectorAll('[data-nav-key]').forEach((link) => {
      const selected = link.closest('[data-op-bottom-nav]') ? bottomKey : activeKey;
      link.classList.toggle('is-active', !!selected && link.dataset.navKey === selected);
    });

    const activeBottomLink = document.querySelector('.op-bottom-nav__link.is-active');
    if (activeBottomLink instanceof HTMLElement) {
      window.requestAnimationFrame(() => {
        activeBottomLink.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'auto' });
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', applyActiveNavState);
  } else {
    applyActiveNavState();
  }
})();


(function () {
  function initMobileBottomNavAutoHide() {
    const nav = document.querySelector('.op-bottom-nav');
    if (!(nav instanceof HTMLElement)) return;
    if (document.body?.classList.contains('op-mobile-pro-v72')) {
      nav.classList.remove('is-idle-hidden');
      const root = document.documentElement;
      const mainShell = document.querySelector('.op-app-main');
      const applyPersistentClearance = () => {
        const navHeight = Math.ceil(nav.offsetHeight || nav.getBoundingClientRect().height || 0);
        const clearance = Math.max(86, navHeight + 8);
        root.style.setProperty('--op-mobile-bottom-clearance', `${clearance}px`);
        if (mainShell instanceof HTMLElement) {
          mainShell.style.setProperty('padding-bottom', `${clearance}px`, 'important');
          mainShell.style.setProperty('scroll-padding-bottom', `${clearance}px`);
        }
      };
      applyPersistentClearance();
      window.addEventListener('resize', () => window.requestAnimationFrame(applyPersistentClearance), { passive: true });
      return;
    }

    const root = document.documentElement;
    const mainShell = document.querySelector('.op-app-main');
    let hideTimer = null;

    const isMobileViewport = () => !window.matchMedia('(min-width: 768px)').matches || root.classList.contains('op-force-mobile-chrome');
    const showNav = () => nav.classList.remove('is-idle-hidden');
    const hideNav = () => nav.classList.add('is-idle-hidden');
    const scheduleHide = (delay = 1900) => {
      window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(hideNav, delay);
    };
    const registerActivity = (delay = 1900) => {
      if (!isMobileViewport()) return;
      showNav();
      scheduleHide(delay);
    };

    const applyBottomClearance = () => {
      if (!isMobileViewport()) {
        root.style.removeProperty('--op-mobile-bottom-clearance');
        if (mainShell instanceof HTMLElement) {
          mainShell.style.removeProperty('padding-bottom');
          mainShell.style.removeProperty('scroll-padding-bottom');
        }
        return;
      }

      const navHeight = Math.ceil(nav.offsetHeight || nav.getBoundingClientRect().height || 0);
      const extraBreathingRoom = 4;
      const fallbackClearance = 96;
      const clearance = Math.max(fallbackClearance, navHeight + extraBreathingRoom);
      root.style.setProperty('--op-mobile-bottom-clearance', `${clearance}px`);
      if (mainShell instanceof HTMLElement) {
        mainShell.style.setProperty('padding-bottom', `${clearance}px`, 'important');
        mainShell.style.setProperty('scroll-padding-bottom', `${clearance}px`);
      }
    };

    const syncBottomClearance = () => window.requestAnimationFrame(applyBottomClearance);

    applyBottomClearance();

    if ('ResizeObserver' in window) {
      const resizeObserver = new ResizeObserver(() => syncBottomClearance());
      resizeObserver.observe(nav);
    }

    if (isMobileViewport()) {
      registerActivity(2400);
    }

    window.addEventListener('scroll', () => registerActivity(1900), { passive: true });
    window.addEventListener('touchstart', () => registerActivity(2400), { passive: true });
    window.addEventListener('pointerdown', () => registerActivity(2400), { passive: true });
    window.addEventListener('focusin', () => registerActivity(2400));
    window.addEventListener('load', syncBottomClearance, { once: true });
    window.addEventListener('pageshow', syncBottomClearance);
    window.addEventListener('orientationchange', syncBottomClearance, { passive: true });
    window.addEventListener('resize', () => {
      syncBottomClearance();
      if (!isMobileViewport()) {
        window.clearTimeout(hideTimer);
        showNav();
        return;
      }
      registerActivity(2400);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initMobileBottomNavAutoHide);
  } else {
    initMobileBottomNavAutoHide();
  }
})();

(function () {
  function initMonthSwipeNavigation() {
    const swipeAreas = Array.from(document.querySelectorAll('[data-month-swipe-area]'));
    if (!swipeAreas.length) return;

    const supportsTouchMonthSwipe = () => {
      const hasCoarsePointer = window.matchMedia('(pointer: coarse)').matches || Number(navigator.maxTouchPoints || 0) > 0;
      return hasCoarsePointer && window.matchMedia('(max-width: 1023px)').matches;
    };

    const isIgnoredTarget = (target) => {
      if (!(target instanceof Element)) return false;
      return !!target.closest('a, button, input, select, textarea, label, summary, [role="button"], [contenteditable=""], [contenteditable="true"], [data-no-month-swipe], .overflow-x-auto, [data-allow-horizontal-scroll], .fixed');
    };

    swipeAreas.forEach((area) => {
      if (!(area instanceof HTMLElement)) return;

      let gesture = null;
      let navigationLocked = false;

      const resetGesture = () => {
        gesture = null;
      };

      area.addEventListener('touchstart', (event) => {
        if (!supportsTouchMonthSwipe()) return;
        if (navigationLocked) return;
        if (!event.touches || event.touches.length !== 1) {
          resetGesture();
          return;
        }

        const touch = event.touches[0];
        const edgeGuard = Math.max(24, Math.round(window.innerWidth * 0.06));
        if (touch.clientX <= edgeGuard || touch.clientX >= (window.innerWidth - edgeGuard)) {
          resetGesture();
          return;
        }

        if (isIgnoredTarget(event.target)) {
          resetGesture();
          return;
        }

        gesture = {
          startX: touch.clientX,
          startY: touch.clientY,
          lastX: touch.clientX,
          lastY: touch.clientY,
          startTime: Date.now(),
          axis: '',
          cancelled: false
        };
      }, { passive: true });

      area.addEventListener('touchmove', (event) => {
        if (!gesture || gesture.cancelled) return;
        if (!event.touches || event.touches.length !== 1) {
          gesture.cancelled = true;
          return;
        }

        const touch = event.touches[0];
        gesture.lastX = touch.clientX;
        gesture.lastY = touch.clientY;

        const deltaX = gesture.lastX - gesture.startX;
        const deltaY = gesture.lastY - gesture.startY;
        const absX = Math.abs(deltaX);
        const absY = Math.abs(deltaY);

        if (!gesture.axis) {
          if (absY >= 14 && absY > absX * 1.1) {
            gesture.cancelled = true;
            return;
          }

          if (absX >= 14 && absX > absY * 1.25) {
            gesture.axis = 'x';
          }
        }
      }, { passive: true });

      area.addEventListener('touchend', () => {
        if (!gesture || gesture.cancelled || navigationLocked) {
          resetGesture();
          return;
        }

        const deltaX = gesture.lastX - gesture.startX;
        const deltaY = gesture.lastY - gesture.startY;
        const absX = Math.abs(deltaX);
        const absY = Math.abs(deltaY);
        const elapsed = Date.now() - gesture.startTime;

        resetGesture();

        if (elapsed > 700) return;
        if (absX < 72) return;
        if (absX <= absY * 1.35) return;

        const destination = deltaX < 0 ? area.dataset.monthSwipeNext : area.dataset.monthSwipePrev;
        if (!destination) return;

        navigationLocked = true;
        window.location.assign(destination);
      }, { passive: true });

      area.addEventListener('touchcancel', resetGesture, { passive: true });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initMonthSwipeNavigation);
  } else {
    initMonthSwipeNavigation();
  }
})();

(function () {
  function initBottomNavCarouselSnap() {
    const scroller = document.querySelector('.op-bottom-nav__inner');
    if (!(scroller instanceof HTMLElement)) return;
    if (document.body?.classList.contains('op-mobile-pro-v72')) return;

    const getLinks = () => Array.from(scroller.querySelectorAll('.op-bottom-nav__link')).filter((link) => link instanceof HTMLElement);
    if (getLinks().length < 2) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const root = document.documentElement;
    const isMobileViewport = () => window.matchMedia('(max-width: 767px)').matches || root.classList.contains('op-force-mobile-chrome');

    let snapTimer = null;
    let isPointerDown = false;
    let programmaticScrollLock = false;

    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

    const releaseProgrammaticLock = (delay = 0) => {
      window.setTimeout(() => {
        programmaticScrollLock = false;
      }, delay);
    };

    const snapToNearestItem = (behavior = 'smooth') => {
      if (!isMobileViewport() || programmaticScrollLock) return;

      const links = getLinks();
      if (!links.length) return;

      const viewportCenter = scroller.scrollLeft + (scroller.clientWidth / 2);
      let closestLink = links[0];
      let smallestDistance = Number.POSITIVE_INFINITY;

      links.forEach((link) => {
        const linkCenter = link.offsetLeft + (link.offsetWidth / 2);
        const distance = Math.abs(linkCenter - viewportCenter);
        if (distance < smallestDistance) {
          smallestDistance = distance;
          closestLink = link;
        }
      });

      const maxScrollLeft = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
      const targetScrollLeft = clamp(
        closestLink.offsetLeft - ((scroller.clientWidth - closestLink.offsetWidth) / 2),
        0,
        maxScrollLeft
      );

      if (Math.abs(scroller.scrollLeft - targetScrollLeft) < 1) return;

      programmaticScrollLock = true;
      const resolvedBehavior = behavior === 'instant' || prefersReducedMotion.matches ? 'auto' : behavior;
      scroller.scrollTo({ left: targetScrollLeft, behavior: resolvedBehavior });
      releaseProgrammaticLock(resolvedBehavior === 'auto' ? 0 : 280);
    };

    const scheduleSnap = (delay = 90, behavior = 'smooth') => {
      window.clearTimeout(snapTimer);
      snapTimer = window.setTimeout(() => snapToNearestItem(behavior), delay);
    };

    scroller.addEventListener('scroll', () => {
      if (!isMobileViewport() || isPointerDown || programmaticScrollLock) return;
      scheduleSnap(80);
    }, { passive: true });

    const handlePointerStart = () => {
      isPointerDown = true;
      window.clearTimeout(snapTimer);
    };

    const handlePointerEnd = () => {
      if (!isMobileViewport()) return;
      isPointerDown = false;
      scheduleSnap(70);
    };

    scroller.addEventListener('touchstart', handlePointerStart, { passive: true });
    scroller.addEventListener('pointerdown', handlePointerStart, { passive: true });
    scroller.addEventListener('mousedown', handlePointerStart, { passive: true });

    scroller.addEventListener('touchend', handlePointerEnd, { passive: true });
    scroller.addEventListener('touchcancel', handlePointerEnd, { passive: true });
    scroller.addEventListener('pointerup', handlePointerEnd, { passive: true });
    scroller.addEventListener('pointercancel', handlePointerEnd, { passive: true });
    scroller.addEventListener('mouseup', handlePointerEnd, { passive: true });
    scroller.addEventListener('mouseleave', () => {
      if (isPointerDown) {
        handlePointerEnd();
      }
    }, { passive: true });

    window.addEventListener('resize', () => scheduleSnap(0, 'instant'), { passive: true });
    window.addEventListener('orientationchange', () => scheduleSnap(120, 'instant'), { passive: true });
    window.addEventListener('pageshow', () => scheduleSnap(0, 'instant'));
    window.addEventListener('load', () => scheduleSnap(0, 'instant'), { once: true });

    window.requestAnimationFrame(() => scheduleSnap(0, 'instant'));
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initBottomNavCarouselSnap);
  } else {
    initBottomNavCarouselSnap();
  }
})();

/* Se a navegacao terminar fora de Compras, descartar o estado transitorio da aba.
 * Nenhuma compra e reenviada ou considerada salva por esta rotina. */
(function () {
  if (/^\/month\/\d{4}\/\d{1,2}\/?$/.test(window.location.pathname)) return;
  try { window.sessionStorage.removeItem('acerttapay:month-action-transition:v1'); }
  catch (_) { /* sessionStorage pode estar indisponivel */ }
})();

/* Feedback de ações financeiras: não modifica payload, destino nem regras de negócio. */
(function () {
  const activeButtons = new Map();
  const activeForms = new Map();
  let progressNode = null;

  function inferLabel(form, submitter) {
    const explicit = String(submitter?.dataset?.loadingLabel || form?.dataset?.loadingLabel || '').trim();
    if (explicit) return explicit;
    const action = String(form?.getAttribute?.('action') || '').toLowerCase();
    if (/\/txn\/manual(?:\/|$)/.test(action)) return 'Salvando compra…';
    if (/\/bulk\/alloc|\/txn\/[^/]+\/alloc/.test(action)) return 'Salvando divisão…';
    if (/\/bulk\/category|\/txn\/[^/]+\/category/.test(action)) return 'Salvando categoria…';
    if (/\/bulk\/move/.test(action)) return 'Movendo compras…';
    if (/\/bulk\/delete|\/txn\/[^/]+\/delete|\/card\/[^/]+\/delete/.test(action)) return 'Excluindo compras…';
    if (/\/txn\/[^/]+\/edit/.test(action)) return 'Salvando alterações…';
    if (/\/pluggy\/duplicidades|\/sharing\/duplicates/.test(action)) return 'Resolvendo duplicidade…';
    if (/\/sharing\/contests\/[^/]+\/resend/.test(action)) return 'Reenviando compra…';
    if (/\/sharing\/projections\/[^/]+\/contest/.test(action)) return 'Registrando contestação…';
    if (/\/sharing\/(contests|resends)\/[^/]+\/respond/.test(action)) return 'Registrando decisão…';
    if (/\/sharing\//.test(action)) return 'Enviando compras…';
    if (/\/recurring\//.test(action)) return 'Atualizando recorrência…';
    if (/\/pluggy\/items\/.+\/(endings|create-person|link)/.test(action)) return 'Salvando associação…';
    if (/\/import\/pdf/.test(action)) return 'Enviando fatura…';
    if (/\/import|\/importacao\//.test(action)) return 'Importando compras…';
    const text = String(submitter?.textContent || submitter?.value || '').trim().toLowerCase();
    if (/exclu|apagar|remover/.test(text)) return 'Excluindo…';
    if (/salvar|guardar|gravar/.test(text)) return 'Salvando alterações…';
    return 'Processando…';
  }

  function startButton(button, label = 'Processando…') {
    if (!(button instanceof HTMLButtonElement) && !(button instanceof HTMLInputElement)) return false;
    if (activeButtons.has(button)) return false;
    const original = {
      disabled: button.disabled,
      html: button instanceof HTMLButtonElement ? button.innerHTML : null,
      value: button instanceof HTMLInputElement ? button.value : null,
      ariaBusy: button.getAttribute('aria-busy'),
      ariaLabel: button.getAttribute('aria-label'),
      title: button.getAttribute('title')
    };
    activeButtons.set(button, original);
    button.disabled = true;
    button.classList.add('op-button-loading');
    button.setAttribute('aria-busy', 'true');
    if (button instanceof HTMLButtonElement) {
      const spinner = document.createElement('span');
      spinner.className = 'op-submit-spinner';
      spinner.setAttribute('aria-hidden', 'true');
      if (button.getAttribute('data-submit-icon-only') !== null) {
        button.replaceChildren(spinner);
        button.setAttribute('aria-label', String(label || 'Processando…'));
        button.setAttribute('title', String(label || 'Processando…'));
      } else {
        const text = document.createElement('span');
        text.textContent = String(label || 'Processando…');
        button.replaceChildren(spinner, text);
      }
    } else {
      button.value = String(label || 'Processando…');
    }
    return true;
  }

  function stopButton(button) {
    const state = activeButtons.get(button);
    if (!state) return;
    activeButtons.delete(button);
    if (button instanceof HTMLButtonElement) button.innerHTML = state.html;
    else if (button instanceof HTMLInputElement) button.value = state.value;
    button.disabled = state.disabled;
    button.classList.remove('op-button-loading');
    if (state.ariaBusy === null) button.removeAttribute('aria-busy');
    else button.setAttribute('aria-busy', state.ariaBusy);
    if (state.ariaLabel === null) button.removeAttribute('aria-label');
    else button.setAttribute('aria-label', state.ariaLabel);
    if (state.title === null) button.removeAttribute('title');
    else button.setAttribute('title', state.title);
  }

  function showProgress(label = 'Processando…') {
    if (!progressNode) {
      progressNode = document.createElement('div');
      progressNode.className = 'op-action-progress';
      progressNode.setAttribute('role', 'status');
      progressNode.setAttribute('aria-live', 'polite');
      const spinner = document.createElement('span');
      spinner.className = 'op-submit-spinner';
      spinner.setAttribute('aria-hidden', 'true');
      const text = document.createElement('span');
      text.setAttribute('data-action-progress-label', '');
      progressNode.append(spinner, text);
    }
    progressNode.querySelector('[data-action-progress-label]').textContent = String(label || 'Processando…');
    if (!progressNode.isConnected) document.body.appendChild(progressNode);
  }

  function hideProgress() {
    if (progressNode?.isConnected) progressNode.remove();
  }

  function submitButtonsOf(form) {
    return Array.from(form.elements || []).filter((element) =>
      (element instanceof HTMLButtonElement || element instanceof HTMLInputElement) &&
      (element.type === 'submit' || element.type === 'image'));
  }

  function beginForm(form, submitter = null, label = null) {
    if (!(form instanceof HTMLFormElement) || activeForms.has(form)) return false;
    const buttons = submitButtonsOf(form);
    const selected = buttons.includes(submitter) ? submitter : buttons.find((button) => !button.disabled);
    const disabledOthers = [];
    buttons.forEach((button) => {
      if (button === selected) return;
      disabledOthers.push({ button, disabled: button.disabled });
      button.disabled = true;
    });
    activeForms.set(form, { selected, disabledOthers, ariaBusy: form.getAttribute('aria-busy') });
    form.setAttribute('aria-busy', 'true');
    if (selected) startButton(selected, label || inferLabel(form, selected));
    else showProgress(label || inferLabel(form, submitter));
    // /month: manter o aviso durante a navegacao POST, sem presumir sucesso.
    if (String(form.method || 'POST').toUpperCase() !== 'GET') {
      window.AcMonthActionContinuity?.beginSubmission(label || inferLabel(form, selected || submitter));
    }
    return true;
  }

  function stopForm(form) {
    const state = activeForms.get(form);
    if (!state) return;
    activeForms.delete(form);
    if (state.selected) stopButton(state.selected);
    else hideProgress();
    state.disabledOthers.forEach(({ button, disabled }) => { button.disabled = disabled; });
    if (state.ariaBusy === null) form.removeAttribute('aria-busy');
    else form.setAttribute('aria-busy', state.ariaBusy);
    window.AcMonthActionContinuity?.cancel();
  }

  // Chamadas programáticas a form.submit() não disparam submit: nesses fluxos,
  // beginForm deve ser invocado apenas após a confirmação do usuário.
  window.AcPurchaseActionFeedback = Object.freeze({
    startButton, stopButton, beginForm, stopForm, showProgress, hideProgress, inferLabel
  });

  function bindSubmitLoadingStates() {
    document.addEventListener('submit', (event) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement)) return;
      if (form.dataset.noSubmitState === '1' || form.matches('[data-wallet-edit-form]')) return;
      if (form.method?.toUpperCase() === 'GET' && form.dataset.submitState !== 'force') return;
      if (activeForms.has(form)) {
        event.preventDefault();
        return;
      }
      const submitter = event.submitter || null;
      // Avaliar defaultPrevented DEPOIS dos handlers de confirmação/validação.
      // Nunca mostrar busy quando outro handler cancela um envio (ex.: MFA, offline).
      window.setTimeout(() => {
        if (!event.defaultPrevented && !activeForms.has(form)) beginForm(form, submitter);
      }, 0);
    }, true);
  }

  window.addEventListener('pageshow', () => {
    Array.from(activeForms.keys()).forEach(stopForm);
    Array.from(activeButtons.keys()).forEach(stopButton);
    hideProgress();
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindSubmitLoadingStates);
  else bindSubmitLoadingStates();
})();

(function () {
  const LAST_VISIT_STORAGE_KEY = 'acerttapay:last-visit';
  const STATUS_STYLE_ID = 'acerttapay-network-pill-style';

  function rememberLastVisit() {
    if (window.location.pathname === '/offline.html') return;

    const payload = {
      title: document.title || 'AcerttaPay',
      path: `${window.location.pathname}${window.location.search}${window.location.hash}`,
      timestamp: new Date().toISOString()
    };

    try {
      localStorage.setItem(LAST_VISIT_STORAGE_KEY, JSON.stringify(payload));
    } catch (error) {
      // Sem drama: se o navegador bloquear storage, o app segue o baile.
    }
  }

  function initLastVisitMemory() {
    rememberLastVisit();
    window.addEventListener('pageshow', rememberLastVisit);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        rememberLastVisit();
      }
    });
  }

  function injectStatusStyles() {
    if (document.getElementById(STATUS_STYLE_ID)) return;

    const style = document.createElement('style');
    style.id = STATUS_STYLE_ID;
    style.textContent = `
      .op-network-pill {
        position: fixed;
        left: 50%;
        bottom: calc(env(safe-area-inset-bottom, 0px) + 5.75rem);
        transform: translate(-50%, 1rem);
        z-index: 70;
        display: flex;
        align-items: center;
        gap: 0.65rem;
        min-width: min(92vw, 320px);
        max-width: min(92vw, 420px);
        padding: 0.9rem 1rem;
        border-radius: 999px;
        border: 1px solid rgba(15, 23, 42, 0.08);
        background: rgba(15, 23, 42, 0.94);
        box-shadow: 0 18px 40px rgba(15, 23, 42, 0.24);
        color: #f8fafc;
        font-size: 0.92rem;
        line-height: 1.3;
        opacity: 0;
        pointer-events: none;
        transition: opacity 180ms ease, transform 180ms ease;
      }

      .op-network-pill--visible {
        opacity: 1;
        transform: translate(-50%, 0);
      }

      .op-network-pill__dot {
        flex: 0 0 auto;
        width: 0.7rem;
        height: 0.7rem;
        border-radius: 999px;
        background: #f59e0b;
        box-shadow: 0 0 0 6px rgba(245, 158, 11, 0.14);
      }

      .op-network-pill[data-state="online"] .op-network-pill__dot {
        background: #22c55e;
        box-shadow: 0 0 0 6px rgba(34, 197, 94, 0.14);
      }

      @media (min-width: 768px) {
        .op-network-pill {
          bottom: 1.5rem;
        }
      }
    `;

    document.head.appendChild(style);
  }

  function createStatusPill() {
    injectStatusStyles();

    const pill = document.createElement('div');
    pill.className = 'op-network-pill';
    pill.setAttribute('role', 'status');
    pill.setAttribute('aria-live', 'polite');
    pill.innerHTML = '<span class="op-network-pill__dot" aria-hidden="true"></span><span data-network-pill-message></span>';
    document.body.appendChild(pill);
    return pill;
  }

  function initConnectivityFeedback() {
    if (window.location.pathname === '/offline.html') return;

    const pill = createStatusPill();
    const messageNode = pill.querySelector('[data-network-pill-message]');
    let hideTimer = null;
    let hasShownOffline = false;

    function show(message, state, autoHideMs) {
      if (!(messageNode instanceof HTMLElement)) return;
      window.clearTimeout(hideTimer);
      pill.dataset.state = state;
      messageNode.textContent = message;
      pill.classList.add('op-network-pill--visible');

      if (autoHideMs) {
        hideTimer = window.setTimeout(() => {
          pill.classList.remove('op-network-pill--visible');
        }, autoHideMs);
      }
    }

    function handleOffline() {
      hasShownOffline = true;
      show('Sem internet. Entramos no modo sobrevivência até a conexão voltar.', 'offline');
    }

    function handleOnline() {
      if (!hasShownOffline) return;
      show('Conexão restabelecida.', 'online', 2600);
    }

    if (!navigator.onLine) {
      handleOffline();
    }

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      initLastVisitMemory();
      initConnectivityFeedback();
    });
  } else {
    initLastVisitMemory();
    initConnectivityFeedback();
  }
})();


(function () {
  function sortPurchaseCategoryOptions(select) {
    if (!(select instanceof HTMLSelectElement)) return;

    const options = Array.from(select.options || []);
    if (!options.length) return;

    const firstOption = options.find((option) => String(option.value || '') === '') || null;
    const customOption = options.find((option) => String(option.value || '') === '__new__') || null;
    const sortableOptions = options.filter((option) => option !== firstOption && option !== customOption);

    sortableOptions.sort((a, b) => String(a.textContent || '').localeCompare(String(b.textContent || ''), 'pt-BR', { sensitivity: 'base' }));

    const orderedOptions = [];
    if (firstOption) orderedOptions.push(firstOption);
    orderedOptions.push(...sortableOptions);
    if (customOption) orderedOptions.push(customOption);

    orderedOptions.forEach((option) => {
      select.appendChild(option);
    });
  }

  function bindPurchaseCategoryControl(root) {
    if (!(root instanceof HTMLElement)) return;
    const select = root.querySelector('[data-purchase-category-select]');
    const customShell = root.querySelector('[data-purchase-category-custom-shell]');
    const customInput = root.querySelector('[data-purchase-category-custom-input]');
    if (!(select instanceof HTMLSelectElement)) return;

    sortPurchaseCategoryOptions(select);

    const sync = () => {
      const wantsCustom = String(select.value || '') === '__new__';
      if (customShell instanceof HTMLElement) {
        customShell.hidden = !wantsCustom;
      }
      if (customInput instanceof HTMLInputElement) {
        customInput.disabled = !wantsCustom;
        if (!wantsCustom) {
          customInput.value = '';
        } else {
          window.requestAnimationFrame(() => customInput.focus());
        }
      }
    };

    select.addEventListener('change', sync);
    sync();
  }

  function initPurchaseCategoryControls(scope = document) {
    if (!(scope instanceof Document) && !(scope instanceof HTMLElement) && !(scope instanceof DocumentFragment)) {
      scope = document;
    }
    scope.querySelectorAll('[data-purchase-category-control]').forEach((root) => {
      bindPurchaseCategoryControl(root);
    });
  }

  window.OPInitPurchaseCategoryControls = initPurchaseCategoryControls;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => initPurchaseCategoryControls(document));
  } else {
    initPurchaseCategoryControls(document);
  }
})();

(function () {
  const root = document.documentElement;

  function getCurrentAppearance() {
    return root.classList.contains('dark') ? 'dark' : 'light';
  }

  function getThemeColor(appearance) {
    // Solicitar barra nativa preta apenas no Android/PWA instalado, sem alterar o Chrome comum.
    if (/Android/i.test(navigator.userAgent || '') && root.dataset.opDisplayMode === 'standalone') {
      return '#000000';
    }
    return appearance === 'dark' ? '#101a1e' : '#ffffff';
  }

  function syncThemeChrome() {
    const appearance = getCurrentAppearance();
    root.dataset.themeStyle = 'classic';

    try {
      localStorage.removeItem('op-theme-style');
    } catch (error) {
      // ignore storage issues
    }

    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', getThemeColor(appearance));
    }

    const nextAppearanceLabel = appearance === 'dark' ? 'Modo claro' : 'Modo escuro';
    const nextAppearanceHelper = appearance === 'dark'
      ? 'Mostra a interface com fundo claro e contraste mais aberto.'
      : 'Alterna para o tema escuro.';

    document.querySelectorAll('[data-mobile-appearance-mode-label]').forEach((node) => {
      node.textContent = nextAppearanceLabel;
    });
    document.querySelectorAll('[data-mobile-appearance-mode-helper]').forEach((node) => {
      node.textContent = nextAppearanceHelper;
    });
    document.querySelectorAll('[data-mobile-appearance-mode-button]').forEach((button) => {
      button.setAttribute('title', nextAppearanceLabel);
      button.setAttribute('aria-label', nextAppearanceLabel);
    });
  }

  window.OPSyncThemeChrome = syncThemeChrome;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      syncThemeChrome();
    });
  } else {
    syncThemeChrome();
  }
})();


(function () {
  function initAnalyticsTabs() {
    document.querySelectorAll('[data-op-tabs]').forEach((root) => {
      const buttons = Array.from(root.querySelectorAll('[data-op-tab-target]'));
      const panels = Array.from(root.querySelectorAll('[data-op-tab-panel]'));
      if (!buttons.length || !panels.length) return;

      const tabStrip = root.querySelector('.op-tab-strip');

      const activate = (targetId, { focus = false } = {}) => {
        buttons.forEach((button) => {
          const isActive = button.getAttribute('data-op-tab-target') === targetId;
          button.classList.toggle('is-active', isActive);
          button.setAttribute('aria-selected', isActive ? 'true' : 'false');
          button.setAttribute('tabindex', isActive ? '0' : '-1');
          if (isActive && focus) button.focus();
          if (isActive && tabStrip && tabStrip.scrollWidth > tabStrip.clientWidth + 4) {
            button.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: focus ? 'smooth' : 'auto' });
          }
        });

        const analyticsRoot = root.closest('[data-analytics-v7]');
        const filter = analyticsRoot?.querySelector('[data-analytics-participant-filter]');
        if (filter) {
          filter.hidden = targetId === 'flow';
          const popup = filter.querySelector('[data-analytics-participant-panel]');
          if (popup) popup.hidden = true;
          const toggle = filter.querySelector('[data-analytics-participant-toggle]');
          if (toggle) toggle.setAttribute('aria-expanded', 'false');
        }
        root.querySelectorAll('[data-op-tab-panel]').forEach((panel) => {
          const isActive = panel.getAttribute('data-op-tab-panel') === targetId;
          panel.hidden = !isActive;
          if (isActive && panel.closest('[data-analytics-v7]') && window.matchMedia('(max-width: 640px)').matches) {
            window.requestAnimationFrame(() => {
              panel.querySelectorAll('.op-analytics-v7__graph-scroll').forEach((scroller) => {
                scroller.scrollLeft = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
              });
            });
          }
        });
      };

      buttons.forEach((button, index) => {
        button.addEventListener('click', () => activate(button.getAttribute('data-op-tab-target') || ''));
        button.addEventListener('keydown', (event) => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
          event.preventDefault();
          let nextIndex = index;
          if (event.key === 'ArrowRight') nextIndex = (index + 1) % buttons.length;
          if (event.key === 'ArrowLeft') nextIndex = (index - 1 + buttons.length) % buttons.length;
          if (event.key === 'Home') nextIndex = 0;
          if (event.key === 'End') nextIndex = buttons.length - 1;
          const nextButton = buttons[nextIndex];
          if (!nextButton) return;
          activate(nextButton.getAttribute('data-op-tab-target') || '', { focus: true });
        });
      });

      const initialButton = buttons.find((button) => button.getAttribute('aria-selected') === 'true') || buttons[0];
      activate(initialButton.getAttribute('data-op-tab-target') || '');
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAnalyticsTabs);
  } else {
    initAnalyticsTabs();
  }
})();


(function () {
  const body = document.body;
  if (!(body instanceof HTMLElement)) return;

  const appPinEnabled = body.dataset.appPinEnabled === '1';
  const appPinScreen = String(body.dataset.appPinScreen || 'app').toLowerCase();
  if (!appPinEnabled || appPinScreen === 'lock') return;

  const lockUrl = body.dataset.appPinLockUrl || '/lock/engage';
  const touchUrl = body.dataset.appPinTouchUrl || '/lock/touch';
  const idleSeconds = Math.max(0, Number(body.dataset.appPinIdleSeconds || 0) || 0);
  const idleMs = idleSeconds > 0 ? idleSeconds * 1000 : 0;
  const hiddenAtKey = 'op-app-pin-hidden-at';
  const syncStorageKey = 'op-app-pin-sync';

  function clearHiddenAtMarker() {
    try {
      window.sessionStorage.removeItem(hiddenAtKey);
    } catch (_error) {}
  }
  const syncChannelName = 'op-app-pin';
  const sourceId = `tab-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const heartbeatGapMs = Math.min(30000, Math.max(10000, idleMs > 0 ? Math.floor(idleMs / 2) : 15000));
  let idleTimer = null;
  let touchTimer = null;
  let lastTouchAt = 0;
  let lastActivityAt = Date.now();
  let lockInFlight = false;
  let navigatingToLock = false;
  let syncChannel = null;

  function currentRelativeUrl() {
    return `${window.location.pathname || '/'}${window.location.search || ''}${window.location.hash || ''}`;
  }

  function buildFallbackLockUrl(reason = 'locked') {
    const params = new URLSearchParams();
    params.set('reason', reason || 'locked');
    params.set('next', currentRelativeUrl());
    return `/lock?${params.toString()}`;
  }

  function buildTabLockUrl(serverRedirect, fallbackReason = 'locked') {
    const params = new URLSearchParams();
    let reason = fallbackReason;
    try {
      const parsed = new URL(serverRedirect || '/lock', window.location.origin);
      if (parsed.origin === window.location.origin && parsed.pathname === '/lock') {
        if (parsed.searchParams.get('reason')) reason = parsed.searchParams.get('reason');
        if (parsed.searchParams.get('mode') === 'recover') params.set('mode', 'recover');
      }
    } catch (_error) {}
    params.set('reason', reason);
    // O servidor possui uma unica sessao para varias abas, mas cada aba tem
    // uma pagina e filtros proprios. Nunca usar o `next` de outra aba ou API.
    params.set('next', currentRelativeUrl());
    return `/lock?${params.toString()}`;
  }

  function redirectToLock(url, reason = 'locked') {
    if (navigatingToLock) return;
    navigatingToLock = true;
    lockInFlight = true;
    clearIdleTimer();
    clearTouchTimer();
    window.location.assign(buildTabLockUrl(url, reason));
  }

  function openSyncChannel() {
    try {
      if (typeof window.BroadcastChannel === 'function') {
        syncChannel = new window.BroadcastChannel(syncChannelName);
        syncChannel.addEventListener('message', (event) => {
          handleSyncPayload(event?.data || null);
        });
      }
    } catch (_error) {
      syncChannel = null;
    }
  }

  function readStorageKey() {
    try {
      return window.localStorage;
    } catch (_error) {
      return null;
    }
  }

  function broadcastPinState(type, extra = {}) {
    const payload = {
      type,
      at: Date.now(),
      sourceId,
      url: currentRelativeUrl(),
      ...extra
    };

    if (syncChannel) {
      try {
        syncChannel.postMessage(payload);
      } catch (_error) {}
    }

    const storage = readStorageKey();
    if (!storage) return;
    try {
      storage.setItem(syncStorageKey, JSON.stringify(payload));
    } catch (_error) {}
  }

  function handleSyncPayload(payload) {
    if (!payload || payload.sourceId === sourceId) return;
    const type = String(payload.type || '').trim().toLowerCase();
    if (!type) return;

    if (type === 'locked') {
      if (lockInFlight) return;
      const redirect = String(payload.redirect || '').trim();
      redirectToLock(redirect, payload.reason || 'locked');
      return;
    }

    if (type === 'unlocked') {
      if (lockInFlight) return;
      clearHiddenAtMarker();
      lastActivityAt = Date.now();
      scheduleIdleLock();
      scheduleTouchTimer();
      touchServer(true);
    }
  }

  window.addEventListener('storage', (event) => {
    if (event.key !== syncStorageKey || !event.newValue) return;
    try {
      handleSyncPayload(JSON.parse(event.newValue));
    } catch (_error) {}
  });

  openSyncChannel();

  async function resolveLockRedirect(response, fallbackReason) {
    let redirectUrl = response?.headers?.get('x-app-lock-redirect') || '';
    if (!redirectUrl && response && typeof response.clone === 'function') {
      try {
        const payload = await response.clone().json();
        redirectUrl = String(payload?.redirect || '').trim();
      } catch (_error) {}
    }
    if (!redirectUrl) {
      redirectUrl = buildFallbackLockUrl(fallbackReason || 'locked');
    }
    return redirectUrl;
  }

  async function handleLockedResponse(response, fallbackReason) {
    if (!response) return false;
    const locked = Number(response.status || 0) === 423 || response.headers.get('x-app-locked') === '1';
    if (!locked) return false;
    const redirectUrl = await resolveLockRedirect(response, fallbackReason);
    broadcastPinState('locked', { reason: fallbackReason || 'locked', redirect: redirectUrl });
    redirectToLock(redirectUrl, fallbackReason);
    return true;
  }

  function isSameOriginRequest(input) {
    try {
      const rawUrl = typeof input === 'string'
        ? input
        : input && typeof input === 'object' && 'url' in input
          ? input.url
          : '';
      if (!rawUrl) return true;
      return new URL(rawUrl, window.location.origin).origin === window.location.origin;
    } catch (_error) {
      return true;
    }
  }

  const previousFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;
  if (previousFetch) {
    window.fetch = async function (input, init = {}) {
      const sameOrigin = isSameOriginRequest(input);
      const requestHeaders = typeof Request !== 'undefined' && input instanceof Request ? input.headers : null;
      const headers = sameOrigin ? new Headers(init?.headers || requestHeaders || {}) : null;
      if (sameOrigin) {
        if (!headers.has('X-AcerttaPay-Async')) {
          headers.set('X-AcerttaPay-Async', '1');
        }
        if (!headers.has('X-Requested-With')) {
          headers.set('X-Requested-With', 'fetch');
        }
        if (!headers.has('X-App-Return-To')) {
          headers.set('X-App-Return-To', currentRelativeUrl());
        }
      }
      const response = await previousFetch(input, sameOrigin ? { ...init, headers } : init);
      if (sameOrigin && await handleLockedResponse(response, 'locked')) {
        const error = new Error('O app foi travado pelo PIN.');
        error.code = 'APP_PIN_LOCKED';
        error.response = response;
        throw error;
      }
      return response;
    };
  }

  if (typeof window.XMLHttpRequest === 'function') {
    const XHR = window.XMLHttpRequest;
    const originalOpen = XHR.prototype.open;
    const originalSend = XHR.prototype.send;

    XHR.prototype.open = function (method, url, ...rest) {
      this.__opPinWatchBound = false;
      this.__opPinSameOrigin = isSameOriginRequest(url);
      return originalOpen.call(this, method, url, ...rest);
    };

    XHR.prototype.send = function (...args) {
      if (!this.__opPinWatchBound) {
        this.__opPinWatchBound = true;
        this.addEventListener('readystatechange', () => {
          if (!this.__opPinSameOrigin || this.readyState !== 4) return;
          const locked = Number(this.status || 0) === 423 || this.getResponseHeader('X-App-Locked') === '1';
          if (!locked) return;
          const redirectUrl = this.getResponseHeader('X-App-Lock-Redirect') || buildFallbackLockUrl('locked');
          broadcastPinState('locked', { reason: 'locked', redirect: redirectUrl });
          redirectToLock(redirectUrl);
        });
      }

      if (this.__opPinSameOrigin) {
        try {
          this.setRequestHeader('X-AcerttaPay-Async', '1');
          this.setRequestHeader('X-Requested-With', 'XMLHttpRequest');
          this.setRequestHeader('X-App-Return-To', currentRelativeUrl());
        } catch (_error) {}
      }

      return originalSend.apply(this, args);
    };
  }

  function clearIdleTimer() {
    if (idleTimer) {
      window.clearTimeout(idleTimer);
      idleTimer = null;
    }
  }

  function clearTouchTimer() {
    if (touchTimer) {
      window.clearTimeout(touchTimer);
      touchTimer = null;
    }
  }

  async function touchServer(force = false) {
    if (lockInFlight) return;
    const now = Date.now();
    if (!force && now - lastTouchAt < heartbeatGapMs) return;
    lastTouchAt = now;

    try {
      const response = await fetch(touchUrl, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'X-Requested-With': 'XMLHttpRequest',
          'X-AcerttaPay-Async': '1'
        }
      });
      await handleLockedResponse(response, 'locked');
    } catch (error) {
      if (error?.code !== 'APP_PIN_LOCKED') {
        console.warn('Não consegui atualizar o bloqueio por PIN agora.', error);
      }
    }
  }

  function scheduleTouchTimer() {
    clearTouchTimer();
    touchTimer = window.setTimeout(() => {
      touchServer(true).finally(() => {
        if (!lockInFlight) {
          scheduleTouchTimer();
        }
      });
    }, heartbeatGapMs);
  }

  async function lockNow(reason = 'manual', { keepalive = false } = {}) {
    if (lockInFlight) return;
    lockInFlight = true;
    clearIdleTimer();
    clearTouchTimer();

    const payload = new URLSearchParams();
    payload.set('reason', reason);
    payload.set('return_to', currentRelativeUrl());

    try {
      const response = await fetch(lockUrl, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'X-Requested-With': 'XMLHttpRequest',
          'X-AcerttaPay-Async': '1'
        },
        body: payload.toString(),
        keepalive
      });
      const redirectUrl = await resolveLockRedirect(response, reason);
      broadcastPinState('locked', { reason, redirect: redirectUrl });
      redirectToLock(redirectUrl);
    } catch (_error) {
      redirectToLock(buildFallbackLockUrl(reason), reason);
    }
  }

  function scheduleIdleLock() {
    clearIdleTimer();
    if (lockInFlight || idleMs <= 0) return;
    const elapsedMs = Math.max(0, Date.now() - lastActivityAt);
    const remainingMs = Math.max(0, idleMs - elapsedMs);
    if (remainingMs <= 0) {
      lockNow('idle');
      return;
    }
    idleTimer = window.setTimeout(() => {
      lockNow('idle');
    }, remainingMs);
  }

  function markActivity() {
    if (lockInFlight) return;
    lastActivityAt = Date.now();
    scheduleIdleLock();
    scheduleTouchTimer();
    touchServer(false);
  }

  function handleVisibilityReturn() {
    const hiddenAt = Number(sessionStorage.getItem(hiddenAtKey) || 0);
    sessionStorage.removeItem(hiddenAtKey);
    if (lockInFlight) return;

    if (idleSeconds === 0) {
      if (hiddenAt) {
        lockNow('background');
        return;
      }
      scheduleTouchTimer();
      touchServer(true);
      return;
    }

    if ((hiddenAt && idleMs > 0 && (Date.now() - hiddenAt) >= idleMs) || (idleMs > 0 && (Date.now() - lastActivityAt) >= idleMs)) {
      lockNow('background');
      return;
    }

    scheduleIdleLock();
    scheduleTouchTimer();
    touchServer(true);
  }

  ['pointerdown', 'touchstart', 'mousedown'].forEach((eventName) => {
    document.addEventListener(eventName, markActivity, { passive: true });
  });
  document.addEventListener('keydown', markActivity);

  window.addEventListener('focus', handleVisibilityReturn, { passive: true });
  window.addEventListener('pageshow', handleVisibilityReturn, { passive: true });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      sessionStorage.setItem(hiddenAtKey, String(Date.now()));
      clearIdleTimer();
      clearTouchTimer();
      if (idleSeconds === 0) {
        lockNow('background', { keepalive: true });
      }
      return;
    }
    handleVisibilityReturn();
  });

  clearHiddenAtMarker();
  scheduleIdleLock();
  scheduleTouchTimer();
  broadcastPinState('unlocked');
  touchServer(true);
})();

(function () {
  const body = document.body;
  if (!(body instanceof HTMLElement)) return;
  if (body.dataset.presenceEnabled !== '1') return;
  if (String(body.dataset.appPinScreen || 'app').toLowerCase() === 'lock') return;
  if (body.dataset.appPinEnabled === '1') return;

  const touchUrl = body.dataset.presenceTouchUrl || '/presence/touch';
  const heartbeatMs = 60 * 1000;
  let timer = null;
  let lastTouchAt = 0;

  function clearTimer() {
    if (timer) {
      window.clearTimeout(timer);
      timer = null;
    }
  }

  async function touchServer(force = false) {
    if (document.visibilityState === 'hidden' && !force) return;
    const now = Date.now();
    if (!force && now - lastTouchAt < heartbeatMs) return;
    lastTouchAt = now;

    try {
      await fetch(touchUrl, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'X-Requested-With': 'XMLHttpRequest',
          'X-AcerttaPay-Async': '1'
        },
        keepalive: force
      });
    } catch (_error) {}
  }

  function schedule() {
    clearTimer();
    timer = window.setTimeout(() => {
      touchServer(true).finally(schedule);
    }, heartbeatMs);
  }

  function markPresence() {
    schedule();
    touchServer(false);
  }

  ['pointerdown', 'touchstart', 'mousedown'].forEach((eventName) => {
    document.addEventListener(eventName, markPresence, { passive: true });
  });
  document.addEventListener('keydown', markPresence);
  window.addEventListener('focus', () => {
    touchServer(true);
    schedule();
  }, { passive: true });
  window.addEventListener('pageshow', () => {
    touchServer(true);
    schedule();
  }, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      clearTimer();
      return;
    }
    touchServer(true);
    schedule();
  });

  schedule();
  touchServer(true);
})();

(function () {
  function onReady(callback) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', callback, { once: true });
      return;
    }
    callback();
  }

  function bindDraftPreviewToggles() {
    document.querySelectorAll('[data-draft-preview-toggle]').forEach((button) => {
      if (!(button instanceof HTMLButtonElement) || button.dataset.draftPreviewBound === '1') return;
      button.dataset.draftPreviewBound = '1';
      button.addEventListener('click', () => {
        const preview = button.closest('[data-draft-preview]');
        if (!preview) return;
        const shouldExpand = button.getAttribute('aria-expanded') !== 'true';
        preview.querySelectorAll('[data-draft-preview-extra]').forEach((item) => {
          item.classList.toggle('hidden', !shouldExpand);
        });
        button.setAttribute('aria-expanded', shouldExpand ? 'true' : 'false');
        const label = button.querySelector('[data-draft-preview-toggle-label]');
        if (label) label.textContent = shouldExpand ? 'Ocultar' : 'Exibir todos';
      });
    });
  }

  onReady(bindDraftPreviewToggles);
})();

/* ========================================================================== */
/* UI-07B/C/D - acessibilidade, foco modal e acoes avancadas                 */
/* ========================================================================== */
(function () {
  function onReady(callback) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', callback, { once: true });
      return;
    }
    callback();
  }

  function isVisible(element) {
    if (!(element instanceof HTMLElement)) return false;
    if (element.closest('[aria-hidden="true"]')) return false;
    if (element.closest('.hidden')) return false;
    const style = window.getComputedStyle(element);
    return style.display !== 'none' && style.visibility !== 'hidden' && element.getClientRects().length > 0;
  }

  function activeModal() {
    const dialogs = Array.from(document.querySelectorAll('[role="dialog"][aria-modal="true"]')).filter(isVisible);
    return dialogs.length ? dialogs[dialogs.length - 1] : null;
  }

  function focusables(dialog) {
    if (!dialog) return [];
    return Array.from(dialog.querySelectorAll([
      'a[href]', 'button:not([disabled])', 'input:not([disabled]):not([type="hidden"])',
      'select:not([disabled])', 'textarea:not([disabled])', '[tabindex]:not([tabindex="-1"])'
    ].join(','))).filter(isVisible);
  }

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return;
    const dialog = activeModal();
    if (!dialog) return;
    const items = focusables(dialog);
    if (!items.length) {
      event.preventDefault();
      if (!dialog.hasAttribute('tabindex')) dialog.setAttribute('tabindex', '-1');
      dialog.focus();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    } else if (!dialog.contains(document.activeElement)) {
      event.preventDefault();
      first.focus();
    }
  });

  function bindPluggyCredentialRemoval() {
    const button = document.querySelector('[data-pluggy-remove-credentials]');
    const form = document.querySelector('[data-pluggy-remove-credentials-form]');
    if (!(button instanceof HTMLButtonElement) || !(form instanceof HTMLFormElement) || button.dataset.bound === '1') return;
    button.dataset.bound = '1';
    button.addEventListener('click', async () => {
      const fallback = () => window.confirm('Remover as credenciais Pluggy? As consultas serão interrompidas, mas conexões e histórico financeiro serão preservados.');
      let confirmed = false;
      if (typeof window.showActionDialog === 'function') {
        const result = await window.showActionDialog({
          title: 'Remover credenciais Pluggy?',
          subtitle: 'As consultas param até você cadastrar novas credenciais.',
          message: 'Instituições já cadastradas, compras importadas, compartilhamentos e histórico financeiro permanecem no AcerttaPay. Client ID e Client Secret serão removidos desta conta.',
          tone: 'warning',
          closeOnBackdrop: false,
          options: [
            { label: 'Cancelar', value: false, tone: 'secondary', autofocus: true },
            { label: 'Remover credenciais', value: true, tone: 'danger' }
          ]
        });
        confirmed = result === true;
      } else {
        confirmed = fallback();
      }
      if (!confirmed) return;
      button.disabled = true;
      form.submit();
    });
  }

  onReady(bindPluggyCredentialRemoval);
})();

/* AcerttaPay 8.0.25 - Analytics compact layout and comparison. Server owns all financial values. */
(function () {
  const money = cents => new Intl.NumberFormat('pt-BR', { style:'currency', currency:'BRL' }).format((Number(cents) || 0) / 100);
  const compactMoney = cents => new Intl.NumberFormat('pt-BR', { notation:'compact', maximumFractionDigits:1 }).format((Number(cents) || 0) / 100);
  const monthShort = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  const monthLabel = point => `${monthShort[Number(point?.month || 0) - 1] || '--'}/${String(point?.year || '').slice(-2)}`;
  const numericValue = (point,key) => Math.max(0,Number(point?.[key] || 0));

  function emptyChart(node, message) {
    if (node) { node.replaceChildren(); const block=document.createElement('div'); block.className='op-analytics-v7__graph-empty'; block.textContent=message; node.append(block); }
  }

  function renderAnalyticsLine(node, points, options = {}) {
    if (!node) return;
    const rows = Array.isArray(points) ? points.filter(Boolean) : [];
    if (!rows.length) return emptyChart(node, 'Ainda não há histórico suficiente para este gráfico.');
    const key = options.valueKey || 'total_cents';
    const values = rows.map(point => numericValue(point,key));
    const max = Math.max(1,...values) * 1.12;
    const width = options.compact ? Math.max(500,Math.min(710,rows.length*56)) : Math.max(465,Math.min(980,rows.length*72));
    const height = options.compact ? 195 : 240;
    const margin = {left:57,right:25,top:14,bottom:33};
    const w = width-margin.left-margin.right,h=height-margin.top-margin.bottom;
    const xy = rows.map((point,i) => ({point,x:margin.left+(i*(w/Math.max(1,rows.length-1))),y:margin.top+h-(values[i]/max)*h,value:values[i]}));
    const line = xy.map(p=>`${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const area=`M ${margin.left} ${margin.top+h} L ${xy.map(p=>`${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' L ')} L ${xy.at(-1).x.toFixed(1)} ${margin.top+h} Z`;
    const grid=Array.from({length:4},(_,i)=>{const ratio=i/3,y=margin.top+h*ratio;return `<line class="op-analytics-v7__graph-grid" x1="${margin.left}" y1="${y}" x2="${width-margin.right}" y2="${y}"/><text class="op-analytics-v7__graph-axis" text-anchor="end" x="${margin.left-10}" y="${y+4}">${compactMoney(max*(1-ratio))}</text>`}).join('');
    const dots=xy.map((p,i)=>`<g class="op-analytics-v7__graph-point" data-analytics-point="${i}" tabindex="0" role="link" aria-label="${monthLabel(p.point)}: ${money(p.value)}. Abrir compras do mês"><title>${monthLabel(p.point)} · ${money(p.value)}</title><circle class="op-analytics-v7__graph-dot" cx="${p.x}" cy="${p.y}" r="${i===xy.length-1?5:4}"/><text class="op-analytics-v7__graph-axis" text-anchor="middle" x="${p.x}" y="${height-11}">${monthLabel(p.point)}</text></g>`).join('');
    node.innerHTML=`<div class="op-analytics-v7__graph-scroll" role="region" aria-label="${options.ariaLabel||'Evolução mensal'}" tabindex="0"><div class="op-analytics-v7__graph-stage" style="--chart-natural-width:${width}px"><svg class="op-analytics-v7__graph-svg" role="img" viewBox="0 0 ${width} ${height}" aria-label="${options.ariaLabel||'Evolução mensal'}">${grid}<path class="op-analytics-v7__graph-area" d="${area}"/><polyline class="op-analytics-v7__graph-line" points="${line}"/>${dots}</svg></div></div>`;
    function openPoint(i) {
      const p=rows[i]; if (!p) return;
      const year=Number(p.year),month=Number(p.month);
      if (!Number.isInteger(year)||!Number.isInteger(month)||year<2000||month<1||month>12) return;
      const href=`/month/${year}/${month}`;
      const cardId=options.cardId;
      // /month filters by card name (c.name LIKE), not by numeric ID.
      window.location.assign(cardId ? `${href}?f_card=${encodeURIComponent(cardId)}` : href);
    }
    node.querySelectorAll('[data-analytics-point]').forEach(point=>{
      const i=Number(point.getAttribute('data-analytics-point'));
      point.addEventListener('click',()=>openPoint(i));
      point.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();openPoint(i);}});
    });
    const scroller=node.querySelector('.op-analytics-v7__graph-scroll');
    if(scroller && window.matchMedia('(max-width: 480px)').matches){
      requestAnimationFrame(()=>{scroller.scrollLeft=Math.max(0,scroller.scrollWidth-scroller.clientWidth);});
    }
  }

  function renderFlow(node, points, range = 6) {
    if (!node) return;
    const count=Number(range)===12?12:6;
    const rows=Array.isArray(points)?points.filter(Boolean).slice(-count):[];
    if (!rows.length) return emptyChart(node,'Ainda não há dados para a evolução pessoal.');
    // Valor estimado e calculado no backend; a renderizacao nao refaz totais.
    const values=rows.map(p=>{
      const value=Number(p?.estimated_result_cents ?? p?.result_cents ?? 0);
      return Number.isFinite(value)?value:0;
    });
    const positive=Math.max(0,...values),negative=Math.max(0,...values.map(v=>-v));
    const span=Math.max(100,positive+negative),padding=span*.13;
    const width=count===6?900:1040,height=328,left=77,right=22,top=42,bottom=47;
    const usableH=height-top-bottom;
    const maxValue=positive+padding,minValue=-negative-padding;
    const yVal=value=>top+(maxValue-value)/(maxValue-minValue)*usableH;
    const zero=yVal(0),step=(width-left-right)/rows.length,barWidth=Math.min(count===6?76:53,step*.62);
    const shortValue=value=>{
      const amount=Math.abs(Number(value)||0)/100;
      const shown=amount>=1000000?`${(amount/1000000).toLocaleString('pt-BR',{maximumFractionDigits:1})} mi`:
        amount>=1000?`${(amount/1000).toLocaleString('pt-BR',{maximumFractionDigits:1})} mil`:
        amount.toLocaleString('pt-BR',{maximumFractionDigits:0});
      return `${value<0?'−':value>0?'+':''}${shown}`;
    };
    const ticks=[maxValue,maxValue/2,0,minValue/2,minValue];
    const grid=ticks.map(v=>{
      const y=yVal(v);
      return `<line class="op-analytics-v7__graph-grid ${v===0?'op-analytics-v7__flow-zero':''}" x1="${left}" y1="${y}" x2="${width-right}" y2="${y}"/><text class="op-analytics-v7__graph-axis" text-anchor="end" x="${left-9}" y="${y+4}">${compactMoney(v)}</text>`;
    }).join('');
    const bars=rows.map((point,index)=>{
      const value=values[index],center=left+(index+.5)*step;
      const y=Math.min(zero,yVal(value)),heightBar=Math.abs(yVal(value)-zero);
      const cls=value>=0?'op-analytics-v7__flow-positive':'op-analytics-v7__flow-negative';
      const received=numericValue(point,'income_cents');
      const expenses=numericValue(point,'estimated_expenses_cents');
      const cards=Number(point?.personal_cards_cents||0);
      const title=`${monthLabel(point)} · Resultado pessoal ${money(value)} · Recebido ${money(received)} · Despesas previstas ${money(expenses)} · Seus gastos nos cartões ${money(cards)}`;
      const isCurrent=index===rows.length-1;
      const labelY=value>0?Math.max(top-7,y-10):value<0?Math.min(height-bottom-7,y+heightBar+17):zero-9;
      return `<g class="op-analytics-v7__flow-group${isCurrent?' is-current':''}" data-analytics-flow-year="${Number(point.year)}" data-analytics-flow-month="${Number(point.month)}" tabindex="0" role="link" aria-label="${title}. Abrir mês">`+
        (isCurrent?`<rect class="op-analytics-v7__flow-current" x="${center-step*.4}" y="${top-15}" width="${step*.8}" height="${height-bottom-top+28}" rx="9"/>`:'')+
        `<title>${title}</title>`+
        (value!==0?`<rect class="${cls}" x="${center-barWidth/2}" y="${y}" width="${barWidth}" height="${heightBar}" rx="4"/>`:'')+
        `<text class="op-analytics-v7__flow-value ${value<0?'is-negative':''}" text-anchor="middle" x="${center}" y="${labelY}">${shortValue(value)}</text>`+
        `<text class="op-analytics-v7__graph-axis op-analytics-v7__flow-month" text-anchor="middle" x="${center}" y="${height-12}">${monthLabel(point)}</text></g>`;
    }).join('');
    node.innerHTML=`<div class="op-analytics-v7__graph-scroll" role="region" aria-label="Evolução mensal do resultado pessoal" tabindex="0"><div class="op-analytics-v7__graph-stage" style="--chart-natural-width:${width}px"><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Resultado pessoal por mês, valores positivos e negativos" class="op-analytics-v7__graph-svg">${grid}${bars}</svg></div></div>`;
    const scroller=node.querySelector('.op-analytics-v7__graph-scroll');
    if (scroller && window.matchMedia('(max-width: 640px)').matches) {
      requestAnimationFrame(()=>{scroller.scrollLeft=Math.max(0,scroller.scrollWidth-scroller.clientWidth);});
    }
    node.querySelectorAll('[data-analytics-flow-year]').forEach(group=>{
      const go=()=>{const y=Number(group.dataset.analyticsFlowYear),m=Number(group.dataset.analyticsFlowMonth);if(Number.isInteger(y)&&Number.isInteger(m)&&m>=1&&m<=12)window.location.assign(`/detalhamento/${y}/${m}`)};
      group.addEventListener('click',go);group.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();go();}});
    });
  }

  // Only the selected card series are compared. Without a selection, the existing
  // consolidated chart remains the default (it never double-counts a selection).
  function renderAnalyticsCardComparison(node, selectedCards, allCards) {
    if (!node) return;
    const cards=Array.isArray(selectedCards)?selectedCards:[];
    const refs=cards[0]?.series?.filter(Boolean)||[];
    if(!cards.length||!refs.length)return emptyChart(node,'Nenhuma fatura disponível para comparar.');
    const width=Math.max(590,Math.min(720,refs.length*53+68)),height=202;
    const margin={left:57,right:25,top:15,bottom:34};
    const usableW=width-margin.left-margin.right,usableH=height-margin.top-margin.bottom;
    const key=p=>`${Number(p.year)}-${String(Number(p.month)).padStart(2,'0')}`;
    const series=cards.map(card=>({card,byRef:new Map((card.series||[]).map(point=>[key(point),Math.max(0,Number(point.total_cents||0))]))}));
    const max=Math.max(1,...series.flatMap(entry=>refs.map(ref=>entry.byRef.get(key(ref))||0)))*1.13;
    const yVal=value=>margin.top+usableH-(value/max)*usableH;
    const xVal=index=>margin.left+index*usableW/Math.max(1,refs.length-1);
    const ns='http://www.w3.org/2000/svg';
    const make=(tag,parent,attrs={},content)=>{const el=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([name,value])=>el.setAttribute(name,String(value)));if(content!==undefined)el.textContent=String(content);parent.append(el);return el;};
    node.replaceChildren();
    const scroller=document.createElement('div');scroller.className='op-analytics-v7__graph-scroll';scroller.setAttribute('role','region');scroller.setAttribute('aria-label','Comparação mensal dos cartões selecionados');scroller.tabIndex=0;
    const stage=document.createElement('div');stage.className='op-analytics-v7__graph-stage';stage.style.setProperty('--chart-natural-width',`${width}px`);
    const svg=make('svg',stage,{viewBox:`0 0 ${width} ${height}`,class:'op-analytics-v7__graph-svg',role:'img','aria-label':`Comparação mensal de ${cards.length} cartão${cards.length===1?'':'ões'} nos últimos 12 meses`});
    for(let i=0;i<4;i++){const ratio=i/3,y=margin.top+usableH*ratio;make('line',svg,{class:'op-analytics-v7__graph-grid',x1:margin.left,y1:y,x2:width-margin.right,y2:y});make('text',svg,{class:'op-analytics-v7__graph-axis','text-anchor':'end',x:margin.left-8,y:y+4},compactMoney(max*(1-ratio)));}
    refs.forEach((point,i)=>make('text',svg,{class:'op-analytics-v7__graph-axis','text-anchor':'middle',x:xVal(i),y:height-9},monthLabel(point)));
    series.forEach(({card,byRef},cardIndex)=>{
      const colorIndex=Math.max(0,(Array.isArray(allCards)?allCards:[]).indexOf(card));
      const color=`var(--ap-analytics-series-${colorIndex%8+1})`;
      const vertices=refs.map((ref,i)=>({ref,i,x:xVal(i),y:yVal(byRef.get(key(ref))||0),value:byRef.get(key(ref))||0}));
      make('polyline',svg,{points:vertices.map(v=>`${v.x.toFixed(1)},${v.y.toFixed(1)}`).join(' '),fill:'none',stroke:color,'stroke-width':'2.6','stroke-linecap':'round','stroke-linejoin':'round'});
      vertices.forEach(v=>{
        const group=make('g',svg,{class:'op-analytics-v7__graph-point',role:'link',tabindex:'0','aria-label':`${card.label}, ${monthLabel(v.ref)}: ${money(v.value)}. Abrir compras`});
        make('title',group,{},`${card.label} · ${monthLabel(v.ref)} · ${money(v.value)}`);
        make('circle',group,{cx:v.x,cy:v.y,r:3.35,fill:'var(--ap-surface)',stroke:color,'stroke-width':'2.1'});
        const go=()=>{const year=Number(v.ref.year),month=Number(v.ref.month);if(year>=2000&&month>=1&&month<=12)window.location.assign(`/month/${year}/${month}?f_card=${encodeURIComponent(String(card.label||''))}`);};
        group.addEventListener('click',go);
        group.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();go();}});
      });
    });
    scroller.append(stage);node.append(scroller);
    if(window.matchMedia('(max-width:480px)').matches){requestAnimationFrame(()=>{scroller.scrollLeft=Math.max(0,scroller.scrollWidth-scroller.clientWidth);});}
  }

  function aggregateCardSeries(cards){
    const data=new Map();
    (Array.isArray(cards)?cards:[]).forEach(card=>(Array.isArray(card.series)?card.series:[]).forEach(point=>{
      const k=`${point.year}-${String(point.month).padStart(2,'0')}`;
      const p=data.get(k)||{month:point.month,year:point.year,total_cents:0,is_current:!!point.is_current};
      p.total_cents+=Number(point.total_cents||0);p.is_current=p.is_current||!!point.is_current;data.set(k,p);
    }));
    return [...data.values()].sort((a,b)=>Number(a.year)-Number(b.year)||Number(a.month)-Number(b.month));
  }

  function initAnalytics(){
    const root=document.querySelector('[data-analytics-v7]');if(!root)return;
    const payloadNode=root.querySelector('[data-analytics-payload]');
    let payload={};try{payload=JSON.parse(payloadNode?.textContent||'{}');}catch(_){payload={};}
    let range = 12; const drawSpend = () => renderAnalyticsLine(root.querySelector('[data-analytics-spend-chart]'),(payload.monthlyTrend||[]).slice(-range),{ariaLabel:'Evolução dos gastos mês a mês',compact:true});
    root.querySelectorAll('[data-analytics-range]').forEach(button=>button.addEventListener('click',()=>{
      range=Number(button.dataset.analyticsRange)||12;
      root.querySelectorAll('[data-analytics-range]').forEach(b=>{const active=b===button;b.classList.toggle('is-active',active);b.setAttribute('aria-pressed',String(active));});
      drawSpend();
    }));
    drawSpend();
    let flowRange=6;
    const drawFlow=()=>renderFlow(root.querySelector('[data-analytics-flow-chart]'),payload.flowTrend||[],flowRange);
    root.querySelectorAll('[data-analytics-flow-range]').forEach(button=>button.addEventListener('click',()=>{
      flowRange=Number(button.dataset.analyticsFlowRange)===12?12:6;
      root.querySelectorAll('[data-analytics-flow-range]').forEach(b=>{
        const active=b===button;b.classList.toggle('is-active',active);b.setAttribute('aria-pressed',String(active));
      });
      drawFlow();
    }));
    drawFlow();
    root.querySelectorAll('[data-analytics-go]').forEach(button=>button.addEventListener('click',()=>{
      const tab=root.querySelector(`[data-op-tab-target="${button.dataset.analyticsGo}"]`); if(tab){tab.click();tab.scrollIntoView({block:'nearest',behavior:'smooth'});}
    }));
    const search=root.querySelector('[data-analytics-category-search]');
    const sort=root.querySelector('[data-analytics-category-sort]');
    const empty=root.querySelector('[data-analytics-category-empty]');
    const catContainers=[root.querySelector('[data-analytics-category-rows]'),root.querySelector('[data-analytics-category-mobile]')].filter(Boolean);
    function filterCategories(){
      const query=String(search?.value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
      let shown=0;
      catContainers.forEach((container,j)=>{
        const rows=[...container.querySelectorAll('[data-analytics-category-item]')];
        rows.sort((a,b)=>{
          const order=sort?.value||'amount';
          if(order==='name')return a.dataset.categoryName.localeCompare(b.dataset.categoryName,'pt-BR');
          if(order==='increase')return Number(b.dataset.categoryDelta)-Number(a.dataset.categoryDelta);
          return Number(b.dataset.categoryAmount)-Number(a.dataset.categoryAmount);
        });
        rows.forEach(row=>{const normalized=String(row.dataset.categoryName||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'');const yes=normalized.includes(query);row.hidden=!yes;if(yes&&j===0)shown++;container.append(row);});
      });
      if(empty)empty.hidden=shown!==0;
    }
    search?.addEventListener('input',filterCategories);sort?.addEventListener('change',filterCategories);filterCategories();

    const cards=Array.isArray(payload.cardTrendByCard)?payload.cardTrendByCard:[];
    const cardList=root.querySelector('[data-analytics-card-list]');
    const stats=root.querySelector('[data-analytics-card-stats]'),chart=root.querySelector('[data-analytics-card-chart]'),heading=root.querySelector('[data-analytics-card-heading]');
    const clear=root.querySelector('[data-analytics-card-clear]'),selectionNote=root.querySelector('[data-analytics-card-selection]');
    const selectedCardIds=new Set();
    const latestPoint=card=>{const series=Array.isArray(card.series)?card.series:[];return series.find(p=>p.is_current)||series.at(-1)||null;};
    const totals=cards.map(card=>({card,value:Number(latestPoint(card)?.total_cents||0)})).sort((a,b)=>b.value-a.value);
    const total=totals.reduce((sum,p)=>sum+p.value,0);
    const seriesColors=['var(--ap-analytics-series-1)','var(--ap-analytics-series-2)','var(--ap-analytics-series-3)','var(--ap-analytics-series-4)','var(--ap-analytics-series-5)','var(--ap-analytics-series-6)','var(--ap-analytics-series-7)','var(--ap-analytics-series-8)'];
    const cardButtons=new Map();
    function drawCardReport(){
      const chosen=cards.filter(card=>selectedCardIds.has(String(card.card_id)));
      // Aggregation retains the preexisting monthly total semantics, including zero months.
      const series=chosen.length===1?(chosen[0].series||[]):aggregateCardSeries(chosen.length?chosen:cards);
      const latest=series.find(p=>p.is_current)||series.at(-1)||null;
      const current=Number(latest?.total_cents||0),lastSix=series.slice(-6);
      const average=lastSix.length?Math.round(lastSix.reduce((sum,p)=>sum+Number(p.total_cents||0),0)/lastSix.length):0;
      const peak=series.reduce((acc,p)=>Math.max(acc,Number(p.total_cents||0)),0);
      if(heading)heading.textContent=chosen.length>1?'Comparativo de cartões':chosen.length===1?`Evolução · ${chosen[0].label}`:'Evolução das faturas';
      if(selectionNote)selectionNote.textContent=chosen.length===0?'Todos os cartões':chosen.length===1?'1 cartão selecionado':`${chosen.length} cartões selecionados`;
      if(clear)clear.hidden=chosen.length===0;
      if(stats){stats.replaceChildren();[['Fatura atual',current,'card'],['Média 6 meses',average,'forecast'],['Maior fatura',peak,'expense']].forEach(([label,value,tone])=>{const tile=document.createElement('div'),caption=document.createElement('span'),amount=document.createElement('strong'),decor=document.createElement('span');tile.className='ap-indicator ap-indicator--'+tone;decor.className='ap-indicator__icon';decor.setAttribute('aria-hidden','true');decor.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/></svg>';caption.textContent=label;amount.textContent=money(value);tile.append(decor,caption,amount);stats.append(tile);});}
      if(chosen.length)renderAnalyticsCardComparison(chart,chosen,cards);
      else renderAnalyticsLine(chart,series,{ariaLabel:'Evolução mensal de faturas',compact:true});
      cardButtons.forEach((button,id)=>{const on=selectedCardIds.has(id);button.classList.toggle('is-active',on);button.setAttribute('aria-pressed',String(on));const check=button.querySelector('[data-analytics-card-check]');if(check)check.textContent=on?'✓':'';});
    }
    totals.forEach(({card,value})=>{
      if(!cardList)return;
      const button=document.createElement('button');button.type='button';button.className='op-analytics-v7__card-choice';button.dataset.analyticsCardChoice=String(card.card_id);button.setAttribute('aria-pressed','false');
      const check=document.createElement('span');check.className='op-analytics-v7__card-checkbox';check.dataset.analyticsCardCheck='';check.setAttribute('aria-hidden','true');
      const labels=document.createElement('span');const name=document.createElement('strong');name.textContent=String(card.label||'Cartão');
      const share=document.createElement('small');share.textContent=total>0?`${(value*100/total).toLocaleString('pt-BR',{maximumFractionDigits:1})}% das faturas`:'0% das faturas';
      const amount=document.createElement('b');amount.textContent=money(value);
      const swatch=document.createElement('span');swatch.className='op-analytics-v7__card-swatch';swatch.style.background=seriesColors[cards.indexOf(card)%seriesColors.length];swatch.setAttribute('aria-hidden','true');
      labels.append(name,share);button.append(check,swatch,labels,amount);
      button.addEventListener('click',()=>{const id=String(card.card_id);if(selectedCardIds.has(id))selectedCardIds.delete(id);else selectedCardIds.add(id);drawCardReport();});
      cardList.append(button);cardButtons.set(String(card.card_id),button);
    });
    if(!totals.length&&cardList){const p=document.createElement('div');p.className='op-analytics-v7__empty';p.textContent='Nenhum cartão com histórico neste período.';cardList.append(p);}
    clear?.addEventListener('click',()=>{selectedCardIds.clear();drawCardReport();});
    drawCardReport();
  }
  function initAnalyticsParticipantPicker(){
    const root=document.querySelector('[data-analytics-v7]');
    const box=root?.querySelector('[data-analytics-participant-filter]');
    if (!box || box.dataset.analyticsBound === '1') return;
    box.dataset.analyticsBound='1';
    const toggle=box.querySelector('[data-analytics-participant-toggle]');
    const popup=box.querySelector('[data-analytics-participant-panel]');
    const all=popup?.querySelector('[data-analytics-participant-option][value="all"]');
    const options=[...(popup?.querySelectorAll('[data-analytics-participant-option]:not([value="all"])')||[])];
    const apply=box.querySelector('[data-analytics-participant-apply]');
    const cancel=box.querySelector('[data-analytics-participant-cancel]');
    const error=box.querySelector('[data-analytics-participant-error]');
    if(!toggle||!popup||!all||!apply)return;
    const committedAll=all.checked;
    const committedIds=new Set(options.filter(option=>option.checked).map(option=>option.value));
    const restore=()=>{all.checked=committedAll;options.forEach(option=>{option.checked=committedIds.has(option.value);});};
    const hide=()=>{restore();popup.hidden=true;toggle.setAttribute('aria-expanded','false');};
    const setError=text=>{if(!error)return;error.textContent=text;error.hidden=!text;};
    toggle.addEventListener('click',()=>{
      if (!popup.hidden) {hide();return;}
      popup.hidden=false;toggle.setAttribute('aria-expanded','true');setError('');
    });
    all.addEventListener('change',()=>{if(all.checked)options.forEach(option=>{option.checked=false;});});
    options.forEach(option=>option.addEventListener('change',()=>{if(option.checked)all.checked=false;}));
    cancel?.addEventListener('click',hide);
    box.addEventListener('keydown',event=>{if(event.key==='Escape'){hide();toggle.focus();}});
    const outside=event=>{if(!box.isConnected){document.removeEventListener('pointerdown',outside);return;}if(!box.contains(event.target))hide();};
    document.addEventListener('pointerdown',outside);
    apply.addEventListener('click',async()=>{
      const chosen=options.filter(option=>option.checked).map(option=>option.value);
      if(!all.checked&&!chosen.length){setError('Selecione ao menos uma pessoa ou Todas as compras.');return;}
      const selected=all.checked?'all':chosen.join(',');
      const url=new URL(window.location.href);url.searchParams.set('participants',selected);
      apply.disabled=true;apply.textContent='Atualizando…';setError('');
      try {
        const response=await fetch(url.toString(),{credentials:'same-origin',cache:'no-store',headers:{'Accept':'text/html','X-Requested-With':'XMLHttpRequest'}});
        if(!response.ok)throw new Error('Não foi possível consultar os gastos selecionados.');
        const documentNext=new DOMParser().parseFromString(await response.text(),'text/html');
        const nextRoot=documentNext.querySelector('[data-analytics-v7]');
        if(!nextRoot)throw new Error('Sessão expirada ou resposta inválida. Atualize a página e tente novamente.');
        const currentRoot=document.querySelector('[data-analytics-v7]');
        const active=currentRoot.querySelector('[data-op-tab-target][aria-selected="true"]')?.dataset.opTabTarget||'overview';
        const y=window.scrollY;
        const search=currentRoot.querySelector('[data-analytics-category-search]')?.value||'';
        const sort=currentRoot.querySelector('[data-analytics-category-sort]')?.value||'amount';
        const range=currentRoot.querySelector('[data-analytics-range].is-active')?.dataset.analyticsRange||'12';
        // Validar a resposta completa ANTES de tocar no DOM; falhas de rede
        // nao podem deixar tres paineis representando escopos diferentes.
        const keys=['overview','spending','cards'];
        const pairs=keys.map(key=>({key,old:currentRoot.querySelector(`[data-op-tab-panel="${key}"]`),fresh:nextRoot.querySelector(`[data-op-tab-panel="${key}"]`)}));
        const payload=currentRoot.querySelector('[data-analytics-payload]');
        const incoming=nextRoot.querySelector('[data-analytics-payload]');
        const incomingBox=nextRoot.querySelector('[data-analytics-participant-filter]');
        if(pairs.some(pair=>!pair.old||!pair.fresh)||!payload||!incoming||!incomingBox)
          throw new Error('A resposta não contém todas as análises.');
        // Trocar apenas as tres visoes afetadas; Fluxo permanece pessoal.
        pairs.forEach(({key,old,fresh})=>{fresh.hidden=key!==active;old.replaceWith(document.importNode(fresh,true));});
        payload.textContent=incoming.textContent;
        box.replaceWith(document.importNode(incomingBox,true));
        const newSearch=currentRoot.querySelector('[data-analytics-category-search]');if(newSearch)newSearch.value=search;
        const newSort=currentRoot.querySelector('[data-analytics-category-sort]');if(newSort)newSort.value=sort;
        initAnalytics();
        const rangeButton=currentRoot.querySelector(`[data-analytics-range="${range}"]`);
        if(rangeButton&&range!=='12')rangeButton.click();
        initAnalyticsParticipantPicker();
        window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
        window.scrollTo({top:y,behavior:'instant'});
        currentRoot.querySelector('[data-analytics-participant-toggle]')?.focus({preventScroll:true});
      }catch(err){setError(err?.message||'Não foi possível atualizar os dados.');}
      finally{apply.disabled=false;apply.textContent='Aplicar';}
    });
  }
  function initPageAnalytics(){initAnalytics();initAnalyticsParticipantPicker();}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initPageAnalytics,{once:true});else initPageAnalytics();
})();

(function bindAcerttaPayRichSelects(){
  function escapeHtml(value){
    return String(value == null ? '' : value)
      .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
      .replace(/"/g,'&quot;').replace(/'/g,'&#039;');
  }

  function optionMeta(option){
    return {
      value:String(option?.value ?? ''),
      label:String(option?.dataset?.richLabel || option?.textContent || '').replace(/\s+/g,' ').trim(),
      meta:String(option?.dataset?.richMeta || '').trim(),
      icon:String(option?.dataset?.richIcon || '').trim(),
      kind:String(option?.dataset?.richKind || '').trim()
    };
  }

  function visualHtml(meta){
    const icon=meta.icon
      ? `<span class="op-rich-select-icon"><img src="${escapeHtml(meta.icon)}" alt="" loading="lazy"></span>`
      : '';
    const copy=`<span class="op-rich-select-display__text"><span class="op-rich-select-display__label">${escapeHtml(meta.label || 'Selecione')}</span>${meta.meta?`<span class="op-rich-select-display__meta">${escapeHtml(meta.meta)}</span>`:''}</span>`;
    return `${icon}${copy}`;
  }

  function enhance(select){
    if(!(select instanceof HTMLSelectElement)||select.dataset.opRichEnhanced==='1')return;
    select.dataset.opRichEnhanced='1';

    const field=document.createElement('div');
    field.className='op-rich-select-field';
    select.parentNode.insertBefore(field,select);
    field.appendChild(select);
    select.classList.add('op-rich-select-native');

    const toggle=document.createElement('button');
    toggle.type='button';
    toggle.className='op-rich-select-toggle';
    toggle.setAttribute('aria-haspopup','listbox');
    toggle.setAttribute('aria-expanded','false');
    toggle.disabled=!!select.disabled;
    toggle.innerHTML='<span class="op-rich-select-display"></span><span class="op-rich-select-chevron" aria-hidden="true">⌄</span>';

    const menu=document.createElement('div');
    menu.className='op-rich-select-menu hidden';
    menu.dataset.opRichMenu='1';
    menu.setAttribute('role','listbox');
    menu.setAttribute('aria-label',select.getAttribute('aria-label')||select.closest('div')?.querySelector('label')?.textContent?.trim()||select.name||'Opções');

    field.appendChild(toggle);
    field.appendChild(menu);

    const display=toggle.querySelector('.op-rich-select-display');
    let searchInput=null;
    let floating=false;

    const shouldFloat=()=>!!select.closest('[data-month-sheet-surface],[data-manual-modal],[aria-modal="true"],[role="dialog"],.asp-pix-panel');

    function positionFloating(){
      if(!floating||menu.classList.contains('hidden'))return;
      const rect=toggle.getBoundingClientRect();
      const margin=10;
      const gap=6;
      const visualViewport=window.visualViewport||null;
      const viewportOffsetTop=visualViewport?Number(visualViewport.offsetTop||0):0;
      const viewportWidth=visualViewport?Number(visualViewport.width||0):Math.max(document.documentElement.clientWidth||0,window.innerWidth||0);
      const viewportHeight=visualViewport?Number(visualViewport.height||0):Math.max(document.documentElement.clientHeight||0,window.innerHeight||0);
      const viewportBottom=viewportOffsetTop+viewportHeight;
      const modalSurface=select.closest('[data-month-sheet-surface],[data-manual-modal],[aria-modal="true"],[role="dialog"]');
      const modalRect=modalSurface?.getBoundingClientRect?.()||null;
      const modalActions=modalSurface?.querySelector?.('[data-month-sheet-actions],[data-modal-actions],.op-modal-actions')||null;
      const actionsRect=modalActions?.getBoundingClientRect?.()||null;
      const topBoundary=Math.max(viewportOffsetTop+margin,modalRect?modalRect.top+margin:viewportOffsetTop+margin);
      let bottomBoundary=Math.min(viewportBottom-margin,modalRect?modalRect.bottom-margin:viewportBottom-margin);
      if(actionsRect&&actionsRect.height>0)bottomBoundary=Math.min(bottomBoundary,actionsRect.top-gap);
      const width=Math.max(180,Math.min(rect.width,viewportWidth-(margin*2)));
      const viewportLeft=visualViewport?Number(visualViewport.offsetLeft||0):0;
      const left=Math.max(viewportLeft+margin,Math.min(rect.left,viewportLeft+viewportWidth-width-margin));
      const below=Math.max(0,bottomBoundary-rect.bottom-gap);
      const above=Math.max(0,rect.top-gap-topBoundary);
      const openAbove=below<180&&above>below;
      const available=Math.max(0,openAbove?above:below);
      const maxHeight=Math.min(352,available);

      menu.style.position='fixed';
      menu.style.left=`${Math.round(left)}px`;
      menu.style.right='auto';
      menu.style.width=`${Math.round(width)}px`;
      menu.style.maxHeight=`${Math.max(0,Math.round(maxHeight))}px`;
      // Finance selects are portaled to body: match the drawer layer so their
      // options remain clickable, but stay underneath its confirmation dialog.
      const financeOverlay=select.closest('#ac-finance-drawer');
      const financeLayer=financeOverlay?Number.parseInt(window.getComputedStyle(financeOverlay).zIndex,10):NaN;
      menu.style.zIndex=select.closest('.asp-pix-panel') ? '120000'
        : financeOverlay ? String(Number.isFinite(financeLayer)?financeLayer:10110)
        : '10080';
      if(openAbove){
        menu.style.top='auto';
        menu.style.bottom=`${Math.round(viewportBottom-rect.top+gap)}px`;
      }else{
        menu.style.top=`${Math.round(rect.bottom+gap)}px`;
        menu.style.bottom='auto';
      }
    }

    function startFloating(){
      if(floating||!shouldFloat())return;
      floating=true;
      menu.classList.add('op-rich-select-menu--floating');
      document.body.appendChild(menu);
      positionFloating();
      window.addEventListener('resize',positionFloating,{passive:true});
      window.visualViewport?.addEventListener('resize',positionFloating,{passive:true});
      window.visualViewport?.addEventListener('scroll',positionFloating,{passive:true});
      window.addEventListener('scroll',positionFloating,true);
    }

    function stopFloating(){
      if(!floating)return;
      floating=false;
      window.removeEventListener('resize',positionFloating);
      window.visualViewport?.removeEventListener('resize',positionFloating);
      window.visualViewport?.removeEventListener('scroll',positionFloating);
      window.removeEventListener('scroll',positionFloating,true);
      menu.classList.remove('op-rich-select-menu--floating');
      menu.removeAttribute('style');
      field.appendChild(menu);
    }

    function close(){
      menu.classList.add('hidden');
      toggle.setAttribute('aria-expanded','false');
      stopFloating();
      if(searchInput){searchInput.value='';filter('');}
    }
    menu.__opRichClose=close;

    function filter(raw){
      const query=String(raw||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
      menu.querySelectorAll('[data-op-rich-option]').forEach((button)=>{
        const hay=String(button.dataset.searchText||'');
        button.hidden=!!query&&!hay.includes(query);
      });
    }

    function syncDisplay(){
      toggle.disabled=!!select.disabled;
      const selected=select.options[select.selectedIndex]||select.options[0];
      const meta=optionMeta(selected);
      display.innerHTML=visualHtml(meta);
      menu.querySelectorAll('[data-op-rich-option]').forEach((button)=>{
        const active=String(button.dataset.value||'')===String(select.value||'');
        button.setAttribute('aria-selected',active?'true':'false');
      });
    }

    function rebuild(){
      menu.innerHTML='';
      searchInput=null;
      const options=Array.from(select.options||[]);
      const searchable=select.dataset.richSearchable==='1'&&options.length>6;
      menu.classList.toggle('op-rich-select-menu--searchable', searchable);
      if(searchable){
        const search=document.createElement('div');
        search.className='op-rich-select-search';
        search.innerHTML='<input type="search" autocomplete="off" placeholder="Buscar opção" aria-label="Buscar opção">';
        searchInput=search.querySelector('input');
        searchInput.placeholder=String(select.dataset.richSearchPlaceholder || 'Buscar opção');
        searchInput.addEventListener('input',()=>filter(searchInput.value));
        searchInput.addEventListener('click',(event)=>event.stopPropagation());
        menu.appendChild(search);
      }
      // Search and options use separate surfaces: entries must never scroll
      // behind the search input (not even inside floating purchase dialogs).
      const optionsHost = searchable ? document.createElement('div') : menu;
      if(searchable){
        optionsHost.className='op-rich-select-options';
        optionsHost.setAttribute('role','group');
        optionsHost.setAttribute('aria-label','Opções');
        menu.appendChild(optionsHost);
      }
      options.forEach((option)=>{
        const meta=optionMeta(option);
        const button=document.createElement('button');
        button.type='button';
        button.className=`op-rich-select-option${meta.kind==='create'?' op-rich-select-option--create':''}`;
        button.dataset.opRichOption='1';
        button.dataset.value=meta.value;
        button.dataset.searchText=`${meta.label} ${meta.meta}`.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
        button.setAttribute('role','option');
        const icon=meta.icon?`<span class="op-rich-select-icon"><img src="${escapeHtml(meta.icon)}" alt="" loading="lazy"></span>`:'';
        button.innerHTML=`${icon}<span class="op-rich-select-option__copy"><span class="op-rich-select-option__label">${escapeHtml(meta.label)}</span>${meta.meta?`<span class="op-rich-select-option__meta">${escapeHtml(meta.meta)}</span>`:''}</span>`;
        button.addEventListener('click',()=>{
          select.value=meta.value;
          select.dispatchEvent(new Event('change',{bubbles:true}));
          syncDisplay();
          close();
        });
        optionsHost.appendChild(button);
      });
      syncDisplay();
    }

    toggle.addEventListener('click',(event)=>{
      event.stopPropagation();
      if(toggle.disabled)return;
      const willOpen=menu.classList.contains('hidden');
      if(typeof window.closeOpRichSelectMenus==='function')window.closeOpRichSelectMenus(menu);
      if(!willOpen){close();return;}
      menu.classList.remove('hidden');
      startFloating();
      toggle.setAttribute('aria-expanded','true');
      if(willOpen&&searchInput)window.setTimeout(()=>searchInput.focus(),0);
    });
    menu.addEventListener('click',(event)=>event.stopPropagation());
    select.addEventListener('change',syncDisplay);
    select.form?.addEventListener('reset',()=>window.setTimeout(syncDisplay,0));
    select.__opRichRebuild=rebuild;
    select.__opRichSync=syncDisplay;
    select.__opRichClose=close;
    rebuild();
  }

  function enhanceAll(root=document){
    if(root instanceof HTMLSelectElement&&root.matches('select[data-op-rich-select]'))enhance(root);
    root.querySelectorAll?.('select[data-op-rich-select]').forEach(enhance);
  }

  window.closeOpRichSelectMenus=(except=null)=>{
    document.querySelectorAll('[data-op-rich-menu]').forEach((menu)=>{
      if(menu===except)return;
      if(typeof menu.__opRichClose==='function')menu.__opRichClose();
      else menu.classList.add('hidden');
    });
  };

  document.addEventListener('click',()=>window.closeOpRichSelectMenus());

  const start=()=>{
    enhanceAll(document);
    const observer=new MutationObserver((records)=>{
      records.forEach((record)=>record.addedNodes.forEach((node)=>{if(node instanceof Element)enhanceAll(node);}));
    });
    observer.observe(document.documentElement,{childList:true,subtree:true});
  };
  window.enhanceOpRichSelects=enhanceAll;
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();


// /geral: the month list is rendered in bounded server-side batches.
// Existing cards and their action controls stay mounted when more periods load.
(function () {
  document.addEventListener('click', async (event) => {
    const button = event.target instanceof Element ? event.target.closest('[data-geral-load-more]') : null;
    if (!(button instanceof HTMLButtonElement) || button.disabled) return;
    const section = button.closest('[data-geral-section]');
    if (!(section instanceof HTMLElement)) return;
    const target = section.querySelector('[data-geral-periods]');
    const end = section.querySelector('[data-geral-end]');
    const errorNode = section.querySelector('[data-geral-error]');
    if (!(target instanceof HTMLElement) || !(end instanceof HTMLElement)) return;

    const kind = button.dataset.kind || '';
    const offset = Number(button.dataset.offset || 0);
    if (!['past', 'future', 'closed'].includes(kind) || !Number.isSafeInteger(offset) || offset < 5) return;

    const label = button.querySelector('span');
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    if (label) label.textContent = 'Carregando...';
    if (errorNode instanceof HTMLElement) {
      errorNode.hidden = true;
      errorNode.textContent = '';
    }

    try {
      const response = await fetch(`/geral/more?kind=${encodeURIComponent(kind)}&offset=${offset}`, {
        method: 'GET', credentials: 'same-origin', cache: 'no-store',
        headers: { Accept: 'application/json' }
      });
      if (!response.ok) throw new Error('Não foi possível carregar mais meses.');
      const payload = await response.json();
      if (payload?.ok !== true || typeof payload.html !== 'string' || !Number.isSafeInteger(payload.nextOffset)
        || payload.nextOffset < offset || typeof payload.hasMore !== 'boolean') {
        throw new Error('Resposta inválida. Tente novamente.');
      }

      const fragment = document.createElement('template');
      fragment.innerHTML = payload.html;
      // A retry or concurrent data update must never create duplicate cards.
      const existing = new Set(Array.from(target.querySelectorAll('[data-radar-period]'))
        .map(node => node.getAttribute('data-radar-period')));
      for (const node of Array.from(fragment.content.children)) {
        const identity = node.getAttribute('data-radar-period');
        if (identity && existing.has(identity)) continue;
        if (identity) existing.add(identity);
        target.appendChild(node);
      }
      button.dataset.offset = String(payload.nextOffset);
      if (!payload.hasMore) {
        end.replaceChildren();
        // O protótipo aprovado encerra a lista sem etiqueta redundante.
      }
    } catch (error) {
      if (errorNode instanceof HTMLElement) {
        errorNode.textContent = error?.message || 'Falha ao carregar. Tente novamente.';
        errorNode.hidden = false;
      }
    } finally {
      if (button.isConnected) {
        button.disabled = false;
        button.removeAttribute('aria-busy');
        if (label) label.textContent = 'Carregar mais';
      }
    }
  });
})();

// Durable operations can finish after the user leaves the current page.
// This helper only checks status while the page is open; the server records the outcome.
(function () {
  async function waitFor(jobId, maxMs = 30000) {
    const id = Number(jobId);
    if (!Number.isSafeInteger(id) || id < 1) throw new Error('Operação inválida.');
    const deadline = Date.now() + maxMs;
    while (Date.now() < deadline) {
      await new Promise(resolve => window.setTimeout(resolve, 1800));
      if (document.hidden) continue;
      const response = await fetch(`/background-jobs/${id}`, {
        credentials: 'same-origin', headers:{Accept:'application/json'}, cache:'no-store'
      });
      if (!response.ok) throw new Error('Não foi possível consultar a operação.');
      const state = await response.json();
      if (['done','error','interrupted'].includes(state.status)) return state;
    }
    return { status:'pending' };
  }
  window.AcerttaPayBackground = { waitFor };
})();
