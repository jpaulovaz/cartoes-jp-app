'use strict';

const express = require('express');
const { createPluggyWebhookConfigController } = require('../controllers/pluggyWebhookConfig.controller');

function createPluggyWebhookConfigRouter(deps = {}) {
  const router = express.Router();
  const controller = createPluggyWebhookConfigController(deps);
  router.post('/pluggy/webhook-config', deps.ensureAuthenticated, deps.csrfCheck, controller.save);
  return router;
}

module.exports = { createPluggyWebhookConfigRouter };
