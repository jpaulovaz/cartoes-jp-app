const { createCardsService } = require('../services/cards.service');

function createCardsController(deps = {}) {
  const service = deps.service || createCardsService(deps);
  const { safeRenderView, setFlash } = deps;

  function handleFailure(req,res,error,renderPage=false) {
    console.error('[cards] Falha na persistencia:',error?.code || 'CARDS_PERSISTENCE_FAILED');
    if (res.headersSent || res.writableEnded) return;
    if (renderPage) return res.status(500).send('Nao foi possivel carregar os cartoes.');
    if (setFlash) setFlash(req,'error','Não foi possível salvar. Tente novamente.');
    return res.redirect('/cards');
  }
  async function redirectResult(req,res,operation) {
    try {
      const result = await operation();
      if (res.headersSent || res.writableEnded) return;
      if (result.flash) setFlash(req,result.flash.type,result.flash.message);
      return res.redirect(result.redirectTo || '/cards');
    } catch(error) {return handleFailure(req,res,error);}
  }
  return {
    async renderCardsPage(req,res) {
      try {
        const result = await (service.getCardsPageAsync?.(req.user.id) ?? service.getCardsPage(req.user.id));
        if (res.headersSent || res.writableEnded) return;
        return safeRenderView(res,'cards',{cards:result.cards});
      } catch(error) {return handleFailure(req,res,error,true);}
    },
    saveCard(req,res) {return redirectResult(req,res,() =>
      service.saveCardAsync ? service.saveCardAsync(req.user.id,req.body) : service.saveCard(req.user.id,req.body));},
    updateCard(req,res) {return redirectResult(req,res,() =>
      service.updateCardAsync ? service.updateCardAsync(req.user.id,req.params.id,req.body) : service.updateCard(req.user.id,req.params.id,req.body));},
    toggleCard(req,res) {return redirectResult(req,res,() =>
      service.toggleCardAsync ? service.toggleCardAsync(req.user.id,req.params.id) : service.toggleCard(req.user.id,req.params.id));},
    deleteCard(req,res) {return redirectResult(req,res,() =>
      service.deleteCardAsync ? service.deleteCardAsync(req.user.id,req.params.id) : service.deleteCard(req.user.id,req.params.id));}
  };
}

module.exports = {
  createCardsController
};
