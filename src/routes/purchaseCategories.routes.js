'use strict';
const express = require('express');
const { createPurchaseCategoriesController } = require('../controllers/purchaseCategories.controller');

function createPurchaseCategoriesRouter(deps = {}) {
  const router = express.Router();
  const controller = createPurchaseCategoriesController(deps);
  router.post('/purchase-categories', deps.ensureAuthenticated, controller.create);
  router.post('/purchase-categories/:id/rename', deps.ensureAuthenticated, controller.rename);
  router.post('/purchase-categories/:id/remove', deps.ensureAuthenticated, controller.remove);
  router.post('/purchase-categories/:id/archive', deps.ensureAuthenticated, controller.archive);
  router.post('/purchase-categories/:id/restore', deps.ensureAuthenticated, controller.restore);
  return router;
}

module.exports = { createPurchaseCategoriesRouter };
