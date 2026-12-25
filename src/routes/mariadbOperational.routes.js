'use strict';

function createMariaDbOperationalRouter({ express, controller, sharingController, pluggyController, bankController, pairingController, ensureAuth, checkCsrf } = {}) {
  if (typeof express?.Router !== 'function' || !controller || !ensureAuth || !checkCsrf)
    throw new Error('MARIADB_OPERATIONAL_ROUTES_DEPS_REQUIRED');
  const router = express.Router();
  const safe = fn => (req,res,next) => Promise.resolve().then(()=>fn(req,res)).catch(next);
  router.get('/', ensureAuth, safe(controller.home));
  router.get('/cards', ensureAuth, safe(controller.cards));
  router.post('/cards', ensureAuth, checkCsrf, safe(controller.saveCard));
  router.post('/cards/:id/update', ensureAuth, checkCsrf, safe(controller.updateCard));
  router.post('/cards/:id/toggle', ensureAuth, checkCsrf, safe(controller.toggleCard));
  router.post('/cards/:id/delete', ensureAuth, checkCsrf, safe(controller.deleteCard));
  router.post('/finance/:kind', ensureAuth, checkCsrf, safe(controller.createOneoff));
  router.post('/finance/fixed/create', ensureAuth, checkCsrf, safe(controller.createFixed));
  router.post('/finance/fixed/:id/command', ensureAuth, checkCsrf, safe(controller.fixedCommand));
  router.post('/purchases', ensureAuth, checkCsrf, safe(controller.createPurchase));
  router.get('/purchases/:id', ensureAuth, safe(controller.purchaseDetails));
  // Sharing is always scoped to req.user, never a user_id from form/body.
  if (sharingController) {
    router.get('/sharing',ensureAuth,safe(sharingController.page));
    router.post('/sharing/one',ensureAuth,checkCsrf,safe(sharingController.one));
    router.post('/sharing/family',ensureAuth,checkCsrf,safe(sharingController.family));
    router.post('/sharing/:id/duplicate',ensureAuth,checkCsrf,safe(sharingController.duplicate));
    router.post('/sharing/:id/contest',ensureAuth,checkCsrf,safe(sharingController.contest));
    router.post('/sharing/:id/respond',ensureAuth,checkCsrf,safe(sharingController.respond));
  }
  // Read-only Pluggy listing: no webhooks, remote API or imports are enabled.
  if (pluggyController) {
    router.get('/pluggy',ensureAuth,safe(pluggyController.page));
    router.get('/pluggy/items/:id',ensureAuth,safe(pluggyController.detail));
  }
  // M5-G: scoped, historical bank view and explicit pause (no remote API).
  if (bankController) {
    router.get('/bank-account',ensureAuth,safe(bankController.page));
    router.get('/bank-account/:year(\\d{4})/:month(\\d{1,2})',ensureAuth,safe(bankController.page));
    router.post('/bank-account/items/:itemId/accounts/:accountId/deactivate',
      ensureAuth,checkCsrf,safe(bankController.deactivate));
  }
  // Disabled by default; only explicit HTTPS/OAuth MariaDB runtime can mount.
  // An administrator must pass authentication AND CSRF for every mutation.
  if (pairingController) {
    router.get('/admin/pairing',ensureAuth,safe(pairingController.status));
    router.get('/admin/pairing/requests',ensureAuth,safe(pairingController.pending));
    router.post('/admin/pairing/window',ensureAuth,checkCsrf,safe(pairingController.window));
    router.post('/admin/pairing/requests/:id/decision',ensureAuth,checkCsrf,safe(pairingController.decide));
  }
  return router;
}
module.exports={createMariaDbOperationalRouter};
