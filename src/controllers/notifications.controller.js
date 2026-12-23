const { createNotificationsService } = require('../services/notifications.service');

function createNotificationsController(deps = {}) {
  const {
    setFlash,
    redirectBackOr,
    getFriendlyErrorMessage
  } = deps;

  const service = deps.service || createNotificationsService(deps);

  function applyFlash(req, flash) {
    if (flash) {
      setFlash(req, flash.type, flash.message);
    }
  }

  return {
    subscribePush(req, res) {
      try {
        const result = service.subscribePush({
          userId: req.user.id,
          subscription: req.body?.subscription
        });
        return res.status(result.status).json(result.body);
      } catch (err) {
        console.error('Erro ao salvar subscription de push:', err);
        return res.status(500).json({ ok: false, error: 'subscription_save_failed' });
      }
    },

    unsubscribePush(req, res) {
      try {
        const result = service.unsubscribePush({
          userId: req.user.id,
          endpoint: req.body?.endpoint
        });
        return res.status(result.status).json(result.body);
      } catch (err) {
        console.error('Erro ao remover subscription de push:', err);
        return res.status(500).json({ ok: false, error: 'subscription_remove_failed' });
      }
    },

    notificationsHome(req, res) {
      return res.redirect('/geral');
    },

    markAllAsRead(req, res) {
      const result = service.markAllAsRead(req.user.id);
      applyFlash(req, result.flash);
      return res.redirect(redirectBackOr(req, '/geral'));
    },

    clearRead(req, res) {
      const result = service.clearRead(req.user.id);
      applyFlash(req, result.flash);
      return res.redirect(redirectBackOr(req, '/geral'));
    },

    deleteNotification(req, res) {
      const result = service.deleteNotification(Number(req.params.id), req.user.id);
      res.set('Cache-Control', 'no-store');
      const wantsJson = /application\/json/i.test(String(req.get?.('Accept') || ''))
        || String(req.get?.('X-Requested-With') || '').toLowerCase() === 'xmlhttprequest';
      if (wantsJson) return res.status(result.status).json(result.body);
      applyFlash(req, result.flash);
      return res.redirect(redirectBackOr(req, '/geral'));
    },

    readNotification(req, res) {
      const result = service.readNotification(Number(req.params.id), req.user.id);
      applyFlash(req, result.flash);
      // Marcar como lido nao executa a acao do aviso nem tira o usuario da tela.
      return res.redirect(redirectBackOr(req, '/geral'));
    },

    async openNotification(req, res) {
      try {
        const result = typeof service.openNotificationAsync === 'function'
          ? await service.openNotificationAsync(Number(req.params.id), req.user.id)
          : service.openNotification(Number(req.params.id), req.user.id);
        applyFlash(req, result.flash);
        return res.redirect(result.redirectTo);
      } catch (error) {
        // Express 4: falhas de Promise nao sao encaminhadas automaticamente.
        // Nao expor dados de outros usuarios nem responder duas vezes.
        console.error('[notifications] Falha na leitura de aviso por ID:', error?.message || error);
        if (res.headersSent) return;
        return res.redirect('/geral');
      }
    },

    async openLegacyNotification(req, res) {
      try {
        const result = typeof service.openLegacyNotificationAsync === 'function'
          ? await service.openLegacyNotificationAsync(req.user.id, req.query?.target)
          : service.openLegacyNotification(req.user.id, req.query?.target);
        applyFlash(req, result.flash);
        return res.redirect(result.redirectTo);
      } catch (error) {
        // Express 4 nao captura automaticamente rejeicoes de handlers async.
        // Falha fechada sem revelar dados de outros usuarios nem destino bruto.
        console.error('[notifications] Falha na consulta de aviso antigo:', error?.message || error);
        if (res.headersSent) return;
        return res.redirect('/geral');
      }
    }
  };
}

module.exports = {
  createNotificationsController
};
