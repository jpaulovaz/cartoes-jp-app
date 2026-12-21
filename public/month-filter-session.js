/* AcerttaPay 8.0.78 - contexto temporario dos filtros de Compras. */
(function () {
  'use strict';
  if (typeof window === 'undefined' || !window.location || !window.history) return;

  const KEY = 'ap-month-filter-navigation-epoch';
  const STATE_KEY = '__apMonthFilterEpoch';
  const FILTER_KEYS = [
    'f_date', 'f_desc', 'f_card', 'f_number', 'f_amount',
    'f_category', 'f_allocated', 'f_person', 'sort', 'dir', 'order'
  ];
  const path = window.location.pathname;
  // A tela de bloqueio nao e uma saida voluntaria da pagina de Compras.
  const isLock = /^\/lock(?:\/|$)/.test(path);
  const isMonth = /^\/month\/\d{4}\/\d{1,2}\/?$/.test(path);

  function getEpoch() {
    try { return window.sessionStorage.getItem(KEY); } catch (e) { return null; }
  }
  function setEpoch(value) {
    try { window.sessionStorage.setItem(KEY, value); } catch (e) { /* armazenamento indisponivel */ }
  }
  function nextEpoch(current) {
    const number = Number(current || '0');
    return String(Number.isSafeInteger(number) && number >= 0 ? number + 1 : 1);
  }

  // Uma tela diferente encerra o contexto. Nao e necessario carregar filtros
  // para outra area, nem atualizar o banco, nem guardar dados entre abas.
  if (!isMonth) {
    if (isLock) return;
    window.addEventListener('pageshow', function () {
      const current = getEpoch();
      if (current !== null) setEpoch(nextEpoch(current));
    });
    return;
  }

  let epoch = getEpoch();
  if (epoch === null) {
    epoch = '1';
    setEpoch(epoch);
  }

  function syncMonthHistory() {
    const state = window.history.state && typeof window.history.state === 'object'
      ? window.history.state : {};
    const prior = state[STATE_KEY];
    const currentEpoch = getEpoch() || epoch;
    const url = new URL(window.location.href);
    const hasFilters = FILTER_KEYS.some(key => url.searchParams.has(key));
    // Browser Back / BFCache: nao restaura filtros de uma visita encerrada.
    if (prior != null && String(prior) !== String(currentEpoch)) {
      FILTER_KEYS.forEach(key => url.searchParams.delete(key));
      window.history.replaceState({ ...state, [STATE_KEY]: currentEpoch, __apMonthFiltered: false }, '', url.pathname + url.search + url.hash);
      if (hasFilters || state.__apMonthFiltered) {
        window.location.reload();
      }
      return;
    }
    if (prior == null || !!state.__apMonthFiltered !== hasFilters) {
      window.history.replaceState({ ...state, [STATE_KEY]: currentEpoch, __apMonthFiltered: hasFilters }, '', url.pathname + url.search + url.hash);
    }
  }

  syncMonthHistory();
  window.addEventListener('pageshow', function (event) {
    if (event.persisted) syncMonthHistory();
  });
})();
