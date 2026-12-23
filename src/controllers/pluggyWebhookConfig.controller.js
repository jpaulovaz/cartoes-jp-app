'use strict';

const { createPluggyWebhookConfigService } = require('../services/pluggyWebhookConfig.service');

function createPluggyWebhookConfigController(deps = {}) {
  const service = deps.service || createPluggyWebhookConfigService(deps);
  const setFlash = deps.setFlash || (() => {});
  return {
    save(req, res) {
      try {
        const result = service.save({ userId: req.user.id, body: req.body });
        setFlash(req, result.flash.type, result.flash.message);
        return res.redirect(result.redirectTo);
      } catch (error) {
        setFlash(req, 'error', error?.message || 'Não foi possível salvar a configuração do webhook Pluggy.');
        return res.redirect('/settings#pluggy');
      }
    }
  };
}

module.exports = { createPluggyWebhookConfigController };
