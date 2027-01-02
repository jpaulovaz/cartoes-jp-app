/* AcerttaPay 8.0.43 — abas Pluggy: fragmentos autenticados, retorno nativo,
 * indicador discreto e limite de espera. Nenhum POST ou dado financeiro é alterado. */
(() => {
  'use strict';
  const workspace = document.querySelector('[data-ap-of-workspace]');
  if (!workspace) return;
  const nav = workspace.querySelector('[data-ap-of-navigation]');
  const content = workspace.querySelector('[data-ap-of-tab-content]');
  const itemId = workspace.getAttribute('data-ap-of-item-id') || '';
  if (!nav || !content || !itemId) return;
  const base = '/pluggy/items/' + encodeURIComponent(itemId);
  const permitted = new Set(['overview', 'links', 'import', 'transactions', 'history']);
  const names = {
    overview: 'Conexão Pluggy', links: 'Cartões e vínculos', import: 'Política de importação',
    transactions: 'Transações Pluggy', history: 'Histórico de consultas'
  };
  const shortNames = { overview:'Visão geral', links:'Cartões e vínculos', import:'Importação', transactions:'Transações', history:'Histórico' };
  const sectionMenu = nav.querySelector('[data-ap-of-mobile-section-menu]');
  const currentSection = nav.querySelector('[data-ap-of-current-label]');
  const LOAD_TIMEOUT_MS = 12000;
  const feedback = nav.querySelector('[data-ap-of-tab-status]');
  let inFlight = null;
  let sequence = 0;
  let feedbackTimer = null;

  const tabFromUrl = (url) => {
    if (url.origin !== window.location.origin) return null;
    if (url.pathname === base) {
      const name = url.searchParams.get('tab') || 'overview';
      return ['overview', 'links', 'history'].includes(name) ? name : 'overview';
    }
    if (url.pathname === base + '/importacao') return 'import';
    if (url.pathname === base + '/transacoes') return 'transactions';
    return null;
  };
  const setActive = (tab) => {
    if (!permitted.has(tab)) return;
    nav.querySelectorAll('[data-ap-of-tab-link]').forEach((link) => {
      const active = link.dataset.tab === tab;
      link.classList.toggle('is-active', active);
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    if (currentSection) currentSection.textContent = shortNames[tab];
    if (sectionMenu) sectionMenu.open = false;
  };
  const stopLoading = () => {
    if (feedbackTimer !== null) { clearTimeout(feedbackTimer); feedbackTimer = null; }
    workspace.dataset.apOfLoading = 'false';
    content.removeAttribute('data-ap-micro-loading');
    content.querySelector('[data-ap-micro-skeleton]')?.remove();
    content.removeAttribute('aria-busy');
    nav.querySelectorAll('[data-ap-of-tab-link]').forEach(link => link.classList.remove('is-loading'));
    if (feedback) feedback.textContent = '';
  };
  const startLoading = (tab) => {
    content.setAttribute('aria-busy', 'true');
    if (feedbackTimer !== null) clearTimeout(feedbackTimer);
    // Avoid a flash for responses that arrive immediately.
    feedbackTimer = setTimeout(() => {
      feedbackTimer = null;
      workspace.dataset.apOfLoading = 'true';
      content.dataset.apMicroLoading = '1';
      const placeholder = document.createElement('div');
      placeholder.className = 'ap-micro-skeleton';
      placeholder.setAttribute('data-ap-micro-skeleton', '');
      placeholder.setAttribute('aria-hidden', 'true');
      placeholder.innerHTML = '<span class="ap-micro-skeleton__bar is-heading"></span>' +
        Array.from({length: 3}, (_, i) => '<span class="ap-micro-skeleton__row"><span class="ap-micro-skeleton__bar"></span><span class="ap-micro-skeleton__bar' + (i === 2 ? ' is-short' : '') + '"></span></span>').join('');
      content.appendChild(placeholder);
      nav.querySelectorAll('[data-ap-of-tab-link]').forEach(link => link.classList.toggle('is-loading', link.dataset.tab === tab));
      if (feedback) feedback.textContent = 'Carregando ' + names[tab] + '…';
    }, 120);
  };
  const runInline = (source, root) => {
    if (!source || !source.textContent) return;
    const script = document.createElement('script');
    script.textContent = source.textContent;
    root.appendChild(script);
    script.remove();
  };
  const switchLocal = (tab, target, historyMode) => {
    const panels = content.querySelectorAll('[data-ap-of-tab-panel]');
    if (!panels.length) return false;
    panels.forEach((panel) => { panel.hidden = panel.dataset.apOfTabPanel !== tab; });
    content.dataset.apOfView = tab;
    setActive(tab);
    if (historyMode === 'push') history.pushState({ apOfTab: tab }, '', target.href);
    if (historyMode !== 'none') document.title = 'AcerttaPay | ' + names[tab];
    return true;
  };
  const navigate = async (target, historyMode = 'push') => {
    const tab = tabFromUrl(target);
    if (!tab) { window.location.assign(target.href); return; }
    if (inFlight) { inFlight.abort(); inFlight = null; ++sequence; }
    stopLoading();
    // All three local panels are included in the institution's overview response.
    if (['overview', 'links', 'history'].includes(tab) && switchLocal(tab, target, historyMode)) return;

    const controller = new AbortController();
    const requestNumber = ++sequence;
    let timedOut = false;
    inFlight = controller;
    startLoading(tab);
    const timeoutId = setTimeout(() => { timedOut = true; controller.abort(); }, LOAD_TIMEOUT_MS);
    try {
      const response = await fetch(target.href, {
        method: 'GET', credentials: 'same-origin', cache: 'no-store',
        headers: { 'X-Requested-With': 'AcerttaPay-Pluggy-Tabs' }, signal: controller.signal
      });
      const responseUrl = new URL(response.url);
      if (!response.ok || response.redirected || tabFromUrl(responseUrl) !== tab) throw new Error('Resposta fora da instituição');
      const isFragment = response.headers.get('X-AcerttaPay-Tab-Fragment') === tab;
      const html = await response.text();
      if (controller.signal.aborted || requestNumber !== sequence) return;
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const incomingWorkspace = doc.querySelector('[data-ap-of-workspace][data-ap-of-item-id]');
      const incoming = doc.querySelector('[data-ap-of-tab-content]');
      if (!incoming || incoming.dataset.apOfItemId !== itemId ||
          (!isFragment && (!incomingWorkspace || incomingWorkspace.dataset.apOfItemId !== itemId))) {
        throw new Error('Painel de outra instituição ou sem identificação');
      }
      if (incoming.dataset.apOfView !== tab) throw new Error('Aba diferente da solicitada');
      // Only replace the tab panel. Keep nav, header, editor and other page controls.
      const copy = document.importNode(incoming, true);
      content.replaceChildren(...Array.from(copy.childNodes));
      content.className = copy.className;
      content.dataset.apOfView = copy.dataset.apOfView || tab;
      if (!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
        content.classList.add('ap-micro-reveal');
        content.addEventListener('animationend', () => content.classList.remove('ap-micro-reveal'), { once: true });
      }
      setActive(content.dataset.apOfView);
      // EJS scripts for filters and picklists are reinitialized after rendering.
      Array.from(content.querySelectorAll('script')).forEach((source) => { runInline(source, content); source.remove(); });
      doc.querySelectorAll('script[data-ap-of-tab-init]').forEach((script) => runInline(script, content));
      if (historyMode === 'push') history.pushState({ apOfTab: tab }, '', target.href);
      document.title = isFragment ? 'AcerttaPay | ' + names[tab] : (doc.title || document.title);
      if (nav.getBoundingClientRect().top < -10) nav.scrollIntoView({ block: 'start', behavior: 'instant' });
    } catch (error) {
      // User navigation aborts must not trigger an unwanted redirect.
      // A timeout or a bad/unavailable fragment falls back to its normal GET page.
      if (timedOut || error.name !== 'AbortError') window.location.assign(target.href);
    } finally {
      clearTimeout(timeoutId);
      if (inFlight === controller) {
        inFlight = null;
        stopLoading();
      }
    }
  };
  nav.addEventListener('click', (event) => {
    const link = event.target.closest('a[data-ap-of-tab-link]');
    if (!link || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const target = new URL(link.href);
    if (!tabFromUrl(target)) return;
    event.preventDefault();
    if (sectionMenu) sectionMenu.open = false;
    if (target.href === window.location.href && content.dataset.apOfView === link.dataset.tab) return;
    navigate(target);
  });
  // Close the mobile picker when focus is moved outside, including Escape.
  document.addEventListener('click', (event) => {
    if (sectionMenu && sectionMenu.open && !sectionMenu.contains(event.target)) sectionMenu.open = false;
  });
  nav.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && sectionMenu && sectionMenu.open) {
      sectionMenu.open = false;
      sectionMenu.querySelector('summary')?.focus();
    }
  });
  window.addEventListener('popstate', () => {
    const target = new URL(window.location.href);
    if (tabFromUrl(target)) navigate(target, 'none');
  });
})();
