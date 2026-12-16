'use strict';
const { createPurchaseCategoriesService } = require('../services/purchaseCategories.service');

function createPurchaseCategoriesController(deps = {}) {
  const service = deps.service || createPurchaseCategoriesService(deps);
  const apply = (req, res, action, fallbackMessage) => {
    try {
      const result = action();
      if (result?.flash) deps.setFlash(req, result.flash.type, result.flash.message);
    } catch (error) {
      deps.setFlash(req, 'error', error?.message || fallbackMessage);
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
