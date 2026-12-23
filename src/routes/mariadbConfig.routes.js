'use strict';
const express = require('express');
const { createMariaDbConfigController } = require('../controllers/mariadbConfig.controller');
const { csrfCheck } = require('../pluggy/routes');

function createMariaDbConfigRouter(deps = {}) {
  const router = express.Router();
  const controller = createMariaDbConfigController(deps);
  router.post('/save', deps.ensureAuthenticated, csrfCheck, controller.save);
  router.post('/test', deps.ensureAuthenticated, csrfCheck, controller.test);
  router.post('/compatibility', deps.ensureAuthenticated, csrfCheck, controller.compatibility);
  return router;
}
module.exports = { createMariaDbConfigRouter };
