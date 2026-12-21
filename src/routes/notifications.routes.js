const express = require('express');
const { createNotificationsController } = require('../controllers/notifications.controller');
const { csrfCheck } = require('../pluggy/routes');

function createNotificationsRouter(deps = {}) {
  const router = express.Router();
  const controller = createNotificationsController(deps);

  router.post('/push/subscribe', deps.ensureAuthenticated, controller.subscribePush);
  router.post('/push/unsubscribe', deps.ensureAuthenticated, controller.unsubscribePush);
  router.get('/notifications', deps.ensureAuthenticated, controller.notificationsHome);
  router.post('/notifications/read-all', deps.ensureAuthenticated, controller.markAllAsRead);
  router.post('/notifications/clear-read', deps.ensureAuthenticated, controller.clearRead);
  router.post('/notifications/:id/read', deps.ensureAuthenticated, controller.readNotification);
  router.post('/notifications/:id/delete', deps.ensureAuthenticated, csrfCheck, controller.deleteNotification);
  router.get('/notifications/legacy/open', deps.ensureAuthenticated, controller.openLegacyNotification);
  router.get('/notifications/:id/open', deps.ensureAuthenticated, controller.openNotification);

  return router;
}

module.exports = {
  createNotificationsRouter
};
