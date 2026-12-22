const express = require('express');
const { createMonthToolsController } = require('../controllers/monthTools.controller');

function createMonthToolsRouter(deps = {}) {
  const router = express.Router();
  const controller = createMonthToolsController(deps);
  router.post('/month-tools/notes/:year/:month', deps.ensureAuthenticated, express.json(), controller.saveNotes);
  router.post('/month-tools/toggle-close', deps.ensureAuthenticated, express.json(), controller.toggleClose);
  return router;
}
module.exports = { createMonthToolsRouter };
