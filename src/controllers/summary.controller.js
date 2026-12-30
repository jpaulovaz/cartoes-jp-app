const { createSummaryService } = require('../services/summary.service');

function createSummaryController(deps = {}) {
  const service = deps.service || createSummaryService(deps);
  const { safeRenderView, formatBRLFromCents, setFlash } = deps;

  function applyFlash(req, flash) {
    if (flash) setFlash(req, flash.type, flash.message);
  }

  function sendBadRequest(res, message, asJson = false) {
    if (asJson) {
      return res.status(400).json({ ok: false, error: message });
    }
    return res.status(400).send(message);
  }

  return {
    renderAnalyticsPage(req, res) {
      let result;
      try {
        result = service.getAnalyticsPage(req.user.id, req.params, req.query);
      } catch (error) {
        if (error && error.code === 'ANALYTICS_SELECTION_INVALID') return sendBadRequest(res, error.message);
        throw error;
      }
      if (result.badRequest) return sendBadRequest(res, result.badRequest);
      return safeRenderView(res, 'analytics', {
        ...result.viewModel,
        formatBRLFromCents
      });
    },

    renderSummaryPage(req, res) {
      const result = service.getSummaryPage(req.user.id, req.params);
      if (result.badRequest) return sendBadRequest(res, result.badRequest);
      return safeRenderView(res, 'summary', {
        ...result.viewModel,
        isAdmin: typeof deps.isAdminUser === 'function' ? deps.isAdminUser(req.user.id) : false,
        formatBRLFromCents
      });
    },

    renderCardsOverviewPage(req, res) {
      const result = service.getCardsOverviewPage(req.user.id, req.params);
      if (result.badRequest) return sendBadRequest(res, result.badRequest);
      return safeRenderView(res, 'cards-overview', {
        ...result.viewModel,
        formatBRLFromCents
      });
    },

    saveCardStatements(req, res) {
      const result = service.saveCardStatements(req.user.id, req.params, req.body);
      if (result.badRequest) return sendBadRequest(res, result.badRequest);
      applyFlash(req, result.flash);
      return res.redirect(result.redirectTo);
    },

    saveCardPaymentActionAsync(req, res) {
      const result = service.saveCardPaymentActionAsync(req.user.id, req.params, req.body);
      if (result.badRequest) return sendBadRequest(res, result.badRequest, true);
      if (result.status && result.status !== 200) return res.status(result.status).json(result.body);
      return res.json(result.body);
    },

    saveCardStatementsAsync(req, res) {
      const result = service.saveCardStatementsAsync(req.user.id, req.params, req.body);
      if (result.badRequest) return sendBadRequest(res, result.badRequest, true);
      if (result.status && result.status !== 200) {
        return res.status(result.status).json(result.body);
      }
      return res.json(result.body);
    },

    savePersonPayments(req, res) {
      const result = service.savePersonPayments(req.user.id, req.params, req.body);
      if (result.badRequest) return sendBadRequest(res, result.badRequest);
      applyFlash(req, result.flash);
      return res.redirect(result.redirectTo);
    },

    savePersonPaymentActionAsync(req, res) {
      const result = service.savePersonPaymentActionAsync(req.user.id, req.params, req.body);
      if (result.badRequest) return sendBadRequest(res, result.badRequest, true);
      if (result.status && result.status !== 200) return res.status(result.status).json(result.body);
      return res.json(result.body);
    },

    savePersonPaymentsAsync(req, res) {
      const result = service.savePersonPaymentsAsync(req.user.id, req.params, req.body);
      if (result.badRequest) return sendBadRequest(res, result.badRequest, true);
      if (result.status && result.status !== 200) {
        return res.status(result.status).json(result.body);
      }
      return res.json(result.body);
    }
  };
}

module.exports = {
  createSummaryController
};
