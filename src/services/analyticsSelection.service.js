'use strict';

// Somente IDs de pessoas visiveis na conta autenticada podem filtrar as analises.
// 'all' e exclusivo: soma as compras integrais uma unica vez, sem duplicar divisao.
function resolveAnalyticsSelection(value, people, selfPersonId) {
  const options = Array.isArray(people) ? people : [];
  const byId = new Map(options.map(p => [Number(p.id), p]).filter(([id]) => Number.isSafeInteger(id) && id > 0));
  const self = Number(selfPersonId);
  const raw = value == null || String(value).trim() === '' ? String(self) : String(value).trim();
  if (raw === 'all') {
    return { mode: 'all', ids: [], label: 'Todas as compras', selfPersonId: self };
  }
  if (!/^[1-9]\d*(?:,[1-9]\d*){0,99}$/.test(raw)) {
    throw new Error('Selecione participantes validos para a sua conta.');
  }
  const ids = Array.from(new Set(raw.split(',').map(Number)));
  if (!ids.length || ids.length > 100 || ids.some(id => !Number.isSafeInteger(id) || !byId.has(id))) {
    throw new Error('Um dos participantes selecionados nao esta disponivel na sua conta.');
  }
  const names = ids.map(id => id === self ? 'Você' : String(byId.get(id).name || 'Participante'));
  return {
    mode: 'people', ids,
    label: ids.length === 1 ? names[0] : `${ids.length} participantes`,
    selfPersonId: self
  };
}

module.exports = { resolveAnalyticsSelection };
