'use strict';

// Actual existing async financial/purchase/card services, never SQL in views.
const { monthKey, currentMonth, money } = require('../services/mariadbOperationalPresentation.service');
const { positiveId } = require('../repositories/mariadbOperationalAuth.repository');
function createMariaDbOperationalController({ cards, finance, purchases, overview, onInternalFailure } = {}) {
  if (![cards, finance, purchases, overview].every(Boolean)) throw new Error('MARIADB_OPERATIONAL_CONTROLLER_DEPS_REQUIRED');
  const redirect = (res, target) => res.redirect(target);
  function failure(res, error) {
    if (typeof onInternalFailure === 'function') onInternalFailure(error);
    const known = error?.status === 400 || error?.status === 422;
    if (res.headersSent) return;
    // Do not expose raw database errors or details from a business dependency.
    return res.status(known ? error.status : 500).render('mariadb-operational-error',
      { message: known ? 'Verifique os dados e tente novamente.' : 'Não foi possível concluir a operação.' });
  }
  return Object.freeze({
    async home(req,res) {
      try {
        const selected = monthKey(req.query.month || currentMonth());
        const [year,month] = selected.split('-').map(Number);
        const [wallet,monthly,transactions,notifications] = await Promise.all([
          cards.getCardsPageAsync(req.user.id),finance.monthView(req.user.id,year,month),
          overview.recentPurchases(req.user.id),overview.notifications(req.user.id)
        ]);
        return res.render('mariadb-operational-home', { selected, cards:wallet.cards,
          monthly,transactions,notifications,money });
      } catch(error) { return failure(res,error); }
    },
    async cards(req,res) {
      try {
        const response = await cards.getCardsPageAsync(req.user.id);
        return res.render('cards', { cards:response.cards });
      } catch(error) { return failure(res,error); }
    },
    async saveCard(req,res) {
      try {
        const outcome = await cards.saveCardAsync(req.user.id,req.body);
        if (outcome.flash?.type === 'error') { req.session.opFlash='Não foi possível salvar o cartão.'; }
        return redirect(res,'/cards');
      } catch(error) { return failure(res,error); }
    },
    async updateCard(req,res) {
      try {
        const outcome=await cards.updateCardAsync(req.user.id,positiveId(req.params.id),req.body);
        if (outcome.flash?.type === 'error') req.session.opFlash='Não foi possível alterar o cartão.';
        return redirect(res,'/cards');
      } catch(error) { return failure(res,error); }
    },
    async toggleCard(req,res) {
      try {
        const outcome=await cards.toggleCardAsync(req.user.id,positiveId(req.params.id));
        if (outcome.flash?.type === 'error') req.session.opFlash='Operação não autorizada.';
        return redirect(res,'/cards');
      } catch(error) { return failure(res,error); }
    },
    async deleteCard(req,res) {
      try {
        if (req.body?.confirm !== 'remove') return res.sendStatus(400);
        const outcome=await cards.deleteCardAsync(req.user.id,positiveId(req.params.id));
        if (outcome.flash?.type === 'error') req.session.opFlash='O cartão possui vínculos ou histórico protegido.';
        return redirect(res,'/cards');
      } catch(error) { return failure(res,error); }
    },
    async createOneoff(req,res) {
      try {
        const kind=req.params.kind;
        if (!['receipt','variable'].includes(kind)) return res.sendStatus(404);
        await finance.saveOneoff(req.user.id,kind,req.body);
        return redirect(res,`/?month=${encodeURIComponent(monthKey(String(req.body.event_date || '').slice(0,7)))}`);
      } catch(error) { return failure(res,error); }
    },
    async createFixed(req,res) {
      try {
        await finance.createFixed(req.user.id,req.body);
        return redirect(res,`/?month=${encodeURIComponent(monthKey(req.body.start_month))}`);
      } catch(error) { return failure(res,error); }
    },
    async fixedCommand(req,res) {
      try {
        const planId = positiveId(req.params.id);
        const month = monthKey(req.body.month);
        await finance.fixedCommand(req.user.id,planId,month,req.body.action,req.body.paid_at || null);
        return redirect(res,`/?month=${encodeURIComponent(month)}`);
      } catch(error) { return failure(res,error); }
    },
    async createPurchase(req,res) {
      try {
        await purchases.makeManual(req.user.id,req.body);
        return redirect(res,'/');
      } catch(error) { return failure(res,error); }
    },
    async purchaseDetails(req,res) {
      try {
        const purchase = await purchases.inspect(req.user.id,positiveId(req.params.id));
        if (!purchase) return res.sendStatus(404);
        return res.render('mariadb-operational-purchase', { purchase,money });
      } catch(error) { return failure(res,error); }
    }
  });
}
module.exports={createMariaDbOperationalController};
