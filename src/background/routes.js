'use strict';
const express = require('express');
function createBackgroundRoutes({ queue, ensureAuthenticated }) {
  if (!queue || typeof ensureAuthenticated !== 'function') throw new Error('BACKGROUND_ROUTES_MISSING_DEPENDENCIES');
  const router = express.Router();
  router.get('/background-jobs', ensureAuthenticated, (req, res) => {
    res.set('Cache-Control', 'no-store, private');
    return res.json({ jobs: queue.recentForUser(req.user.id) });
  });
  router.get('/background-jobs/:jobId', ensureAuthenticated, (req, res) => {
    res.set('Cache-Control', 'no-store, private');
    const id = Number(req.params.jobId);
    if (!Number.isSafeInteger(id) || id < 1) return res.status(404).json({ error: 'Operação não encontrada.' });
    const job = queue.lookupForUser(id, req.user.id);
    if (!job) return res.status(404).json({ error: 'Operação não encontrada.' });
    return res.json(job);
  });
  return router;
}
module.exports = { createBackgroundRoutes };
