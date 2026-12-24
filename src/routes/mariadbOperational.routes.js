'use strict';

function createMariaDbOperationalRouter({ express, controller, ensureAuth, checkCsrf } = {}) {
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
  return router;
}
module.exports={createMariaDbOperationalRouter};
