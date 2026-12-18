'use strict';
const crypto = require('crypto');
const express = require('express');
const { createPurchaseSharingController } = require('../controllers/purchaseSharing.controller');

function createPurchaseSharingRouter(deps = {}) {
  const router = express.Router();
  const controller = createPurchaseSharingController(deps);
  const json = express.json();

  function token(req) {
    if (!req.session.purchaseSharingCsrfToken) req.session.purchaseSharingCsrfToken = crypto.randomBytes(32).toString('hex');
    return req.session.purchaseSharingCsrfToken;
  }
  function exposeToken(req, res, next) {
    if (req.session) res.locals.purchaseSharingCSRF = token(req);
    next();
  }
  function csrf(req, res, next) {
    const expected = Buffer.from(String(req.session?.purchaseSharingCsrfToken || ''), 'utf8');
    const received = Buffer.from(String(req.body?._csrf || req.get?.('x-acerttapay-csrf') || ''), 'utf8');
    if (expected.length !== 64 || received.length !== expected.length || !crypto.timingSafeEqual(expected, received)) {
      if (req.is?.('application/json')) return res.status(403).json({ ok: false, error: 'Sessão expirada. Recarregue a página.' });
      return res.status(403).send('Sessão expirada. Recarregue a página.');
    }
    next();
  }

  // O router fica montado na raiz e expõe o token também para /month, /txn, /cards e /pluggy.
  router.use(exposeToken);
  router.get('/sharing/duplicates/:id', deps.ensureAuthenticated, controller.duplicatePage);
  router.post('/sharing/duplicates/:id', deps.ensureAuthenticated, csrf, controller.resolveDuplicate);
  router.get('/sharing/contests/:groupId', deps.ensureAuthenticated, controller.contestPage);
  router.post('/sharing/contests/:groupId/respond', deps.ensureAuthenticated, csrf, controller.respondContest);
  router.post('/sharing/contests/:groupId/resend', deps.ensureAuthenticated, csrf, controller.requestResend);
  router.get('/sharing/resends/:groupId', deps.ensureAuthenticated, controller.resendPage);
  router.post('/sharing/resends/:groupId/respond', deps.ensureAuthenticated, csrf, controller.respondResend);
  router.post('/sharing/projections/:id/contest', deps.ensureAuthenticated, csrf, controller.contest);
  router.post('/sharing/history/preview', deps.ensureAuthenticated, json, csrf, controller.historicalPreview);
  router.post('/sharing/history/execute', deps.ensureAuthenticated, json, csrf, controller.historicalExecute);
  router.post('/sharing/cards/mapping', deps.ensureAuthenticated, csrf, controller.mapping);
  router.post('/sharing/pluggy/rules/:ruleId/reconcile/preview', deps.ensureAuthenticated, json, csrf, controller.reconcilePreview);
  router.post('/sharing/pluggy/rules/:ruleId/reconcile/execute', deps.ensureAuthenticated, json, csrf, controller.reconcileExecute);
  return router;
}
module.exports = { createPurchaseSharingRouter };
