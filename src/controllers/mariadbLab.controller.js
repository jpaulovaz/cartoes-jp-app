'use strict';

// Orquestracao HTTP -> services existentes, sem acesso direto a SQLite.
function createMariaDbLabController({ cards, finance, purchases, shares, repository }) {
  if (![cards, finance, purchases, shares, repository].every(Boolean)) {
    throw new Error('LAB_CONTROLLER_DEPENDENCIES_REQUIRED');
  }
  const result = (status, payload) => ({ status, payload });
  return Object.freeze({
    health: async () => result(200, { lab: true, engine: 'mariadb', temporary: true,
      operationalApplication: false, sql: !!(await repository.ping()) }),
    cards: async user => result(200, await cards.getCardsPageAsync(user)),
    saveCard: async (user, body) => {
      const output = await cards.saveCardAsync(user, body);
      return result(output.flash?.type === 'error' ? 422 : 200, output);
    },
    toggleCard: async (user, cardId) => {
      const output = await cards.toggleCardAsync(user, cardId);
      return result(output.flash?.type === 'error' ? 422 : 200, output);
    },
    createPurchase: async (user, body) => result(201, { result: await purchases.makeManual(user, body) }),
    purchase: async (user, txn) => {
      const output = await purchases.inspect(user, txn);
      return output ? result(200, output) : result(404, { error: 'LAB_NOT_FOUND' });
    },
    allocate: async (user, txn, body) => result(200, await purchases.setAllocation(user, txn, body)),
    oneoff: async (user, kind, body) => result(201, { id: await finance.saveOneoff(user, kind, body) }),
    fixed: async (user, body) => result(201, { id: await finance.createFixed(user, body) }),
    fixedCommand: async (user, id, body) => result(200, { changes: await finance.fixedCommand(
      user, id, body.month, body.action, body.paid_at || null) }),
    month: async (user, year, month) => result(200, await finance.monthView(user, year, month)),
    shareOne: async (user, body) => result(200, await shares.syncOne(user, body.txn_id, body.recipient_user_id)),
    shareFamily: async (user, body) => result(200,
      await shares.syncInstallments(user, body.root_txn_id, body.recipient_user_id,
        { scope: body.scope, startTxnId: body.start_txn_id })),
    contest: async (user, projection) => result(200, await shares.contest(user, projection)),
    respond: async (user, projection, body) => result(200, await shares.respondContest(user, projection, body.decision)),
    notifications: async user => result(200, { notifications: await repository.notifications(user) })
  });
}
module.exports = { createMariaDbLabController };
