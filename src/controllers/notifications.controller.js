const { createNotificationsService } = require('../services/notifications.service');

function createNotificationsController(deps = {}) {
  const {
    setFlash,
    redirectBackOr,
    getFriendlyErrorMessage
  } = deps;

  const service = deps.service || createNotificationsService(deps);

  function applyFlash(req, flash) {
    if (flash) setFlash(req, flash.type, flash.message);
  }

  function wantsJson(req) {
    return /application\/json/i.test(String(req.get?.('Accept') || ''))
      || String(req.get?.('X-Requested-With') || '').toLowerCase() === 'xmlhttprequest';
  }

  function replyToMutation(req, res, status = 200, body = { ok: true }) {
    res.set('Cache-Control', 'no-store, private');
    if (wantsJson(req)) {
      return res.status(status).json({ ...body, counts: deps.getNotificationCountsForUser(req.user.id) });
    }
    return res.redirect(redirectBackOr(req, '/geral'));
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

    preview(req, res) {
      res.set('Cache-Control', 'no-store, private');
      const counts = deps.getNotificationCountsForUser(req.user.id);
      const recentNotificationItems = deps.getRecentNotificationsPreview(req.user.id, 6);
      return res.render('partials/notification-center-items', {
        recentNotificationItems,
        notificationCsrfToken: res.locals.notificationCsrfToken
      }, (error, html) => {
        if (error) {
          console.error('[notifications] Erro ao preparar lista:', error);
          return res.status(500).json({ ok: false, error: 'notification_preview_failed' });
        }
        return res.json({ ok: true, html, counts });
      });
    },

    markAllAsRead(req, res) {
      service.markAllAsRead(req.user.id);
      return replyToMutation(req, res);
    },

    clearRead(req, res) {
      service.clearRead(req.user.id);
      return replyToMutation(req, res);
    },

    deleteNotification(req, res) {
      const result = service.deleteNotification(Number(req.params.id), req.user.id);
      return replyToMutation(req, res, result.status, result.body);
    },

    readNotification(req, res) {
      const result = service.readNotification(Number(req.params.id), req.user.id);
      if (result.flash && wantsJson(req)) {
        return replyToMutation(req, res, 404, { ok: false, error: 'notification_not_found' });
      }
      if (!wantsJson(req)) applyFlash(req, result.flash);
      // Marcar como lido nao executa a acao do aviso nem tira o usuario da tela.
      return replyToMutation(req, res);
    },

    openNotification(req, res) {
      const result = service.openNotification(Number(req.params.id), req.user.id);
      applyFlash(req, result.flash);
      return res.redirect(result.redirectTo);
    },

    openLegacyNotification(req, res) {
      const result = service.openLegacyNotification(req.user.id, req.query?.target);
      applyFlash(req, result.flash);
      return res.redirect(result.redirectTo);
    }
  };
}

module.exports = {
  createNotificationsController
};
