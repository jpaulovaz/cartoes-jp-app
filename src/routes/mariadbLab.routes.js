'use strict';

// Roteamento exclusivamente HTTP local. A identidade SEMPRE e a do bearer
// validado no app; nenhum user_id recebido no corpo escolhe titular.
function id(value) {
  const raw = String(value ?? '');
  if (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(Number(raw))) {
    const error = new Error('LAB_ID_INVALID'); error.status = 400; throw error;
  }
  return Number(raw);
}
async function dispatchMariaDbLabRoute({ method, path, actor, body, controller }) {
  if (method === 'GET' && path === '/lab/health') return controller.health();
  // auth e logout sao tratados separadamente pelo servidor de laboratorio.
  if (method === 'GET' && path === '/lab/cards') return controller.cards(actor);
  if (method === 'POST' && path === '/lab/cards') return controller.saveCard(actor, await body());
  if (method === 'POST' && /^\/lab\/cards\/\d+\/toggle$/.test(path))
    return controller.toggleCard(actor, id(path.split('/')[3]));
  if (method === 'POST' && path === '/lab/purchases') return controller.createPurchase(actor, await body());
  if (method === 'GET' && /^\/lab\/purchases\/\d+$/.test(path))
    return controller.purchase(actor, id(path.split('/')[3]));
  if (method === 'POST' && /^\/lab\/purchases\/\d+\/allocations$/.test(path))
    return controller.allocate(actor, id(path.split('/')[3]), await body());
  if (method === 'POST' && /^\/lab\/finance\/(receipt|variable)$/.test(path))
    return controller.oneoff(actor, path.split('/')[3], await body());
  if (method === 'POST' && path === '/lab/finance/fixed') return controller.fixed(actor, await body());
  if (method === 'POST' && /^\/lab\/finance\/fixed\/\d+\/command$/.test(path))
    return controller.fixedCommand(actor, id(path.split('/')[4]), await body());
  if (method === 'GET' && /^\/lab\/finance\/month\/\d{4}\/(0?[1-9]|1[0-2])$/.test(path)) {
    const [, , , , year, month] = path.split('/');
    return controller.month(actor, Number(year), Number(month));
  }
  if (method === 'POST' && path === '/lab/share/one') {
    const data = await body();
    return controller.shareOne(actor, { txn_id: id(data.txn_id), recipient_user_id: id(data.recipient_user_id) });
  }
  if (method === 'POST' && path === '/lab/share/family') {
    const data = await body();
    return controller.shareFamily(actor, { root_txn_id: id(data.root_txn_id),
      recipient_user_id: id(data.recipient_user_id), scope: data.scope, start_txn_id: data.start_txn_id });
  }
  if (method === 'POST' && /^\/lab\/share\/\d+\/contest$/.test(path))
    return controller.contest(actor, id(path.split('/')[3]));
  if (method === 'POST' && /^\/lab\/share\/\d+\/respond$/.test(path))
    return controller.respond(actor, id(path.split('/')[3]), await body());
  if (method === 'GET' && path === '/lab/notifications') return controller.notifications(actor);
  return { status: 404, payload: { error: 'LAB_ROUTE_UNAVAILABLE' } };
}
module.exports = { dispatchMariaDbLabRoute, id };
