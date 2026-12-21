/* AcerttaPay 8.0.41 - abas de instituicao Pluggy: melhoria progressiva,
 * rotas GET originais permanecem acessiveis e operacoes financeiras intactas. */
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
  let inFlight = null;
  let sequence = 0;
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
    if (historyMode !== 'none') document.title = 'AcerttaPay | ' + (tab === 'links' ? 'Cartões e vínculos' : tab === 'history' ? 'Histórico' : 'Conexão Pluggy');
    return true;
  };
  const navigate = async (target, historyMode = 'push') => {
    const tab = tabFromUrl(target);
    if (!tab) { window.location.assign(target.href); return; }
    // Anular a solicitação anterior antes de qualquer transição, inclusive local.
    if (inFlight) { inFlight.abort(); inFlight = null; ++sequence; workspace.dataset.apOfLoading = 'false'; }
    // A primeira tela tem todos os tres paineis locais: alternar e imediato.
    if (['overview','links','history'].includes(tab) && switchLocal(tab,target,historyMode)) return;
    if (inFlight) inFlight.abort();
    const controller = new AbortController();
    const requestNumber = ++sequence;
    inFlight = controller;
    workspace.dataset.apOfLoading = 'true';
    try {
      const response = await fetch(target.href, {
        method: 'GET', credentials: 'same-origin', cache: 'no-store',
        headers: { 'X-Requested-With': 'AcerttaPay-Pluggy-Tabs' }, signal: controller.signal
      });
      const responseUrl = new URL(response.url);
      if (!response.ok || !tabFromUrl(responseUrl)) throw new Error('Resposta fora da instituição');
      const html = await response.text();
      if (controller.signal.aborted || requestNumber !== sequence) return;
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const incoming = doc.querySelector('[data-ap-of-workspace][data-ap-of-item-id]');
      const incomingPanel = incoming?.querySelector('[data-ap-of-tab-content]');
      if (!incoming || incoming.dataset.apOfItemId !== itemId || !incomingPanel) throw new Error('Painel não encontrado');
      // Preservar toda a carcaça e os controles superiores, substituindo
      // somente os dados específicos da aba selecionada.
      const copy = document.importNode(incomingPanel, true);
      content.replaceChildren(...Array.from(copy.childNodes));
      content.className = copy.className;
      content.dataset.apOfView = copy.dataset.apOfView || tab;
      setActive(content.dataset.apOfView);
      // Scripts EJS originais de filtros, busca e listboxes são inicializados
      // novamente após a substituição, sem tocar em POSTs ou permissões.
      const scripts = Array.from(content.querySelectorAll('script'));
      scripts.forEach((source) => { runInline(source, content); source.remove(); });
      doc.querySelectorAll('script[data-ap-of-tab-init]').forEach((script) => runInline(script, content));
      if (historyMode === 'push') history.pushState({ apOfTab: tab }, '', target.href);
      document.title = doc.title || document.title;
      const navTop = nav.getBoundingClientRect().top;
      if (navTop < -10) nav.scrollIntoView({ block: 'start', behavior: 'instant' });
    } catch (error) {
      if (error.name !== 'AbortError') window.location.assign(target.href);
    } finally {
      if (inFlight === controller) {
        inFlight = null;
        workspace.dataset.apOfLoading = 'false';
      }
    }
  };
  nav.addEventListener('click', (event) => {
    const link = event.target.closest('a[data-ap-of-tab-link]');
    if (!link || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const target = new URL(link.href);
    if (!tabFromUrl(target)) return;
    event.preventDefault();
    if (target.href === window.location.href && content.dataset.apOfView === link.dataset.tab) return;
    navigate(target);
  });
  window.addEventListener('popstate', () => {
    const target = new URL(window.location.href);
    if (tabFromUrl(target)) navigate(target, 'none');
  });
})();
