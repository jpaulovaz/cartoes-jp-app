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

  // E03-A: fronteira unificada para Promises em Express 4.
  // Os tres handlers aguardam o service e encerram falhas sem segundo redirect.
  async function sendNotificationRedirect(req, res, operation, { context, stayOnPage = false }) {
    try {
      const result = await operation();
      if (res.headersSent || res.writableEnded) return;
      applyFlash(req, result?.flash);
      const destination = stayOnPage
        ? redirectBackOr(req, '/geral')
        : (result?.redirectTo || '/geral');
      return res.redirect(destination);
    } catch (error) {
      console.error(`[notifications] ${context}:`, error?.message || error);
      if (res.headersSent || res.writableEnded) return;
      return res.redirect('/geral');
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
      return sendNotificationRedirect(req, res, () => (
        typeof service.readNotificationAsync === 'function'
          ? service.readNotificationAsync(Number(req.params.id), req.user.id)
          : service.readNotification(Number(req.params.id), req.user.id)
      ), { context: 'Falha ao marcar aviso como lido', stayOnPage: true });
    },

    openNotification(req, res) {
      return sendNotificationRedirect(req, res, () => (
        typeof service.openNotificationAsync === 'function'
          ? service.openNotificationAsync(Number(req.params.id), req.user.id)
          : service.openNotification(Number(req.params.id), req.user.id)
      ), { context: 'Falha na leitura de aviso por ID' });
    },

    openLegacyNotification(req, res) {
      return sendNotificationRedirect(req, res, () => (
        typeof service.openLegacyNotificationAsync === 'function'
          ? service.openLegacyNotificationAsync(req.user.id, req.query?.target)
          : service.openLegacyNotification(req.user.id, req.query?.target)
      ), { context: 'Falha na consulta de aviso antigo' });
    }

  };
}

module.exports = {
  createNotificationsController
};
