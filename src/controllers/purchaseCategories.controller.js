'use strict';
const { createPurchaseCategoriesService } = require('../services/purchaseCategories.service');

function createPurchaseCategoriesController(deps = {}) {
  const service = deps.service || createPurchaseCategoriesService(deps);
  const wantsJson = (req) => {
    const accept = String(req.get?.('accept') || '').toLowerCase();
    const requestedWith = String(req.get?.('x-requested-with') || '').toLowerCase();
    return accept.includes('application/json') || requestedWith === 'acerttapay';
  };

  const apply = (req, res, action, fallbackMessage) => {
    const asJson = wantsJson(req);
    try {
      const result = action();
      const flash = result?.flash || null;
      if (asJson) {
        return res.json({ ok: true, message: flash?.message || 'Alteração salva.' });
      }
      if (flash) deps.setFlash(req, flash.type, flash.message);
    } catch (error) {
      const message = error?.message || fallbackMessage;
      if (asJson) {
        return res.status(400).json({ ok: false, message });
      }
      deps.setFlash(req, 'error', message);
    }
    return res.redirect('/settings#categories');
  };

  return {
    create(req, res) {
      return apply(req, res, () => service.create({ userId: req.user.id, name: req.body?.name }), 'Não consegui criar essa categoria agora.');
    },
    rename(req, res) {
      return apply(req, res, () => service.rename({ userId: req.user.id, categoryId: req.params.id, name: req.body?.name }), 'Não consegui renomear essa categoria agora.');
    },
    remove(req, res) {
      return apply(req, res, () => service.remove({ userId: req.user.id, categoryId: req.params.id }), 'Não consegui remover essa categoria agora.');
    },
    archive(req, res) {
      return apply(req, res, () => service.remove({ userId: req.user.id, categoryId: req.params.id }), 'Não consegui remover essa categoria agora.');
    },
    restore(req, res) {
      return apply(req, res, () => service.restore({ userId: req.user.id, categoryId: req.params.id }), 'Não consegui reativar essa categoria agora.');
    }
  };
}

module.exports = { createPurchaseCategoriesController };
