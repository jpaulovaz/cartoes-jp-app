const { createMonthToolsService } = require('../services/monthTools.service');

function createMonthToolsController(deps = {}) {
  const service = deps.service || createMonthToolsService(deps);
  return {
    saveNotes(req, res) {
      const result = service.saveNotes(req.user.id, req.params.year, req.params.month, req.body);
      return res.status(result.status).json(result.body);
    },
    toggleClose(req, res) {
      const result = service.toggleClose(req.user.id, req.body);
      return res.status(result.status).json(result.body);
    }
  };
}
module.exports = { createMonthToolsController };
