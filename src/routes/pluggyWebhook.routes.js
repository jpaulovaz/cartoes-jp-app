'use strict';

const express = require('express');
const { createPluggyWebhookController } = require('../controllers/pluggyWebhook.controller');

function createPluggyWebhookRouter(deps = {}) {
  const router = express.Router();
  const controller = createPluggyWebhookController(deps);
  router.post('/', controller.receive);
  return router;
}

module.exports = { createPluggyWebhookRouter };
