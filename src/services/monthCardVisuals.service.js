'use strict';

// Reaproveita a bandeira efetiva apresentada em /cards, associada pelo ID local
// do cartao (incluindo cartoes inativos, sinteticos e contas Pluggy vinculadas).
// Apenas decora o modelo de visualizacao: nao modifica dados financeiros.
function applyMonthCardVisuals(txns = [], cardVisuals = []) {
  const brandByCardId = new Map(
    (Array.isArray(cardVisuals) ? cardVisuals : [])
      .filter(card => Number(card?.id) > 0)
      .map(card => [Number(card.id), String(card.display_brand || '')])
  );
  for (const txn of (Array.isArray(txns) ? txns : [])) {
    txn.card_brand = brandByCardId.get(Number(txn?.card_id || 0)) || '';
  }
  return txns;
}

module.exports = { applyMonthCardVisuals };
