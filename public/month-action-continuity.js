/* AcerttaPay 8.1.3: feedback entre a confirmacao da compra e a proxima tela /month.
 * Nao reenviar operacoes e nao interpretar um redirect nativo como sucesso. */
(function () {
  'use strict';
  if (!/^\/month\/\d{4}\/\d{1,2}\/?$/.test(window.location.pathname)) return;

  const KEY = 'acerttapay:month-action-transition:v1';
  const MAX_AGE_MS = 120000;
  let panel = null;
  let active = false;
  let warningTimer = null;

  function readState() {
    try {
      const data = JSON.parse(window.sessionStorage.getItem(KEY) || 'null');
      if (!data || !['pending', 'confirmed'].includes(data.phase) ||
          !Number.isFinite(data.at) || Date.now() - data.at < 0 || Date.now() - data.at > MAX_AGE_MS) {
        window.sessionStorage.removeItem(KEY);
        return null;
      }
      return data;
    } catch (_) { return null; }
  }

  function saveState(phase) {
    try { window.sessionStorage.setItem(KEY, JSON.stringify({ phase, at: Date.now() })); }
    catch (_) { /* O feedback da tela atual continua funcionando sem storage. */ }
  }

  function clearState() {
    try { window.sessionStorage.removeItem(KEY); } catch (_) { /* storage indisponivel */ }
  }

  function ensurePanel() {
    if (panel) return panel;
    if (!document.body) return null;
    panel = document.createElement('div');
    panel.className = 'ap-month-action-transition';
    panel.setAttribute('data-month-action-transition', '');
    panel.setAttribute('role', 'status');
    panel.setAttribute('aria-live', 'polite');
    panel.setAttribute('aria-atomic', 'true');
    panel.innerHTML = '<div class="ap-month-action-transition__card">' +
      '<span class="ap-month-action-transition__spinner" aria-hidden="true"></span>' +
      '<div class="ap-month-action-transition__content">' +
      '<strong data-month-action-transition-title></strong>' +
      '<span data-month-action-transition-detail></span>' +
      '</div></div>';
    document.body.appendChild(panel);
    return panel;
  }

  function show(title, detail) {
    const element = ensurePanel();
    if (!element) return;
    element.querySelector('[data-month-action-transition-title]').textContent = title;
    element.querySelector('[data-month-action-transition-detail]').textContent = detail;
    element.hidden = false;
    element.classList.add('is-active');
    document.querySelector('.op-month-concept')?.setAttribute('aria-busy', 'true');
    if (warningTimer) window.clearTimeout(warningTimer);
    warningTimer = window.setTimeout(() => {
      if (!panel || panel.hidden) return;
      panel.querySelector('[data-month-action-transition-detail]').textContent =
        'Está demorando mais que o esperado. Verifique o resultado antes de tentar novamente.';
    }, 25000);
  }

  function hide() {
    if (warningTimer) window.clearTimeout(warningTimer);
    warningTimer = null;
    if (panel) { panel.hidden = true; panel.classList.remove('is-active'); }
    document.querySelector('.op-month-concept')?.removeAttribute('aria-busy');
  }

  // Para formularios POST tradicionais, nao sabemos se a resposta foi aceita.
  // Manter texto neutro na proxima pagina ate ela terminar de carregar.
  function beginSubmission(label = 'Salvando alterações…') {
    if (active) return false;
    active = true;
    saveState('pending');
    show(label, 'Aguardando resposta do servidor…');
    return true;
  }

  function cancel() {
    active = false;
    clearState();
    hide();
  }

  // Somente os POSTs AJAX que retornaram sucesso podem declarar 'salvo'.
  function confirmAndNavigate(url) {
    if (active) return false;
    active = true;
    saveState('confirmed');
    show('Alterações salvas', 'Atualizando compras…');
    const destination = url || null;
    // Um ciclo de pintura para exibir o segundo estado; sem espera artificial.
    window.setTimeout(() => {
      if (destination) window.location.assign(destination);
      else window.location.reload();
    }, 16);
    return true;
  }

  window.AcMonthActionContinuity = Object.freeze({ beginSubmission, confirmAndNavigate, cancel });

  // Um POST com redirect pode conter validacao/erro: nao declarar sucesso.
  const restoring = readState();
  if (restoring) {
    show(restoring.phase === 'confirmed' ? 'Alterações salvas' : 'Atualizando compras…',
      restoring.phase === 'confirmed' ? 'Carregando a lista atualizada…' : 'Carregando a lista de compras…');
    // Concluir apos o DOM e uma pintura; imagens externas nao bloqueiam o uso da pagina.
    const finishRestore = () => {
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
        clearState();
        active = false;
        hide();
      }));
    };
    if (document.readyState !== 'loading') finishRestore();
    else window.addEventListener('DOMContentLoaded', finishRestore, { once: true });
  }

  window.addEventListener('pageshow', (event) => {
    // O navegador pode restaurar a aba anterior via BFCache, sem novo envio.
    if (event.persisted) cancel();
  });
})();
