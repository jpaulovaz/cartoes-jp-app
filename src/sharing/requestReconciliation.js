'use strict';

// O escopo e definido SOMENTE pelo backend, depois de uma mutacao confirmada.
// Sem marcação, a rota continua usando a reconciliação global legada.
const REQUEST_SCOPE = Symbol('acerttapay.purchaseShareRequestScope');

function idsFrom(values) {
  return [...new Set((Array.isArray(values) ? values : [values])
    .map((v) => Number(typeof v === 'object' && v !== null ? v.id : v))
    .filter((id) => Number.isSafeInteger(id) && id > 0))];
}

function recordTouchedPurchases(req, values) {
  const ids = idsFrom(values);
  if (!ids.length) return false;
  const state = req[REQUEST_SCOPE] || { ids: new Set(), alreadySynced: false };
  for (const id of ids) state.ids.add(id);
  state.alreadySynced = false;
  req[REQUEST_SCOPE] = state;
  return true;
}

function recordSharingAlreadySynced(req) {
  req[REQUEST_SCOPE] = { ids: new Set(), alreadySynced: true };
}

// Só para rotas cujo backend comprova que nenhuma compra financeira local foi
// criada, alterada ou removida (ex.: apenas enfileirar uma consulta Pluggy).
// Não aceitar indicação de ausência de mutação do body/params do cliente.
function recordNoPurchaseMutation(req) {
  req[REQUEST_SCOPE] = { ids: new Set(), alreadySynced: true };
}

function getRequestReconciliation(req) {
  const state = req[REQUEST_SCOPE];
  if (state?.alreadySynced) return { mode: 'handled' };
  if (state?.ids?.size) return { mode: 'targeted', txnIds: [...state.ids] };
  return { mode: 'global' };
}

module.exports = { recordTouchedPurchases, recordSharingAlreadySynced, recordNoPurchaseMutation, getRequestReconciliation };
