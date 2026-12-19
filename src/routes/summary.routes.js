const express = require('express');
const { createSummaryController } = require('../controllers/summary.controller');

function createSummaryRouter(deps = {}) {
  const router = express.Router();
  const controller = createSummaryController(deps);

  router.get('/analytics/:year/:month', deps.ensureAuthenticated, controller.renderAnalyticsPage);
  router.get('/cards-overview/:year/:month', deps.ensureAuthenticated, controller.renderCardsOverviewPage);
  router.get('/summary/:year/:month', deps.ensureAuthenticated, controller.renderSummaryPage);
  router.post('/summary/:year/:month/cards', deps.ensureAuthenticated, controller.saveCardStatements);
  router.post('/summary/:year/:month/cards/async', deps.ensureAuthenticated, controller.saveCardStatementsAsync);
  router.post('/summary/:year/:month/cards/payment-action', deps.ensureAuthenticated, controller.saveCardPaymentActionAsync);
  router.post('/summary/:year/:month/people', deps.ensureAuthenticated, controller.savePersonPayments);
  router.post('/summary/:year/:month/people/async', deps.ensureAuthenticated, controller.savePersonPaymentsAsync);
  router.post('/summary/:year/:month/people/payment-action', deps.ensureAuthenticated, controller.savePersonPaymentActionAsync);

  return router;
}

module.exports = {
  createSummaryRouter
};
