const { createNotificationsRepository } = require('../repositories/notifications.repository');

function createNotificationsService(deps = {}) {
  const {
    formatCountLabel
  } = deps;

  const repository = deps.repository || createNotificationsRepository(deps);

  function subscribePush({ userId, subscription }) {
    if (!repository.isPushConfigured()) {
      return { status: 503, body: { ok: false, error: 'push_unavailable' } };
    }

    const endpoint = String(subscription?.endpoint || '').trim();
    if (!endpoint) {
      return { status: 400, body: { ok: false, error: 'invalid_subscription' } };
    }

    repository.upsertPushSubscription(userId, subscription);
    return { status: 200, body: { ok: true } };
  }

  function unsubscribePush({ userId, endpoint }) {
    if (!String(endpoint || '').trim()) {
      return { status: 400, body: { ok: false, error: 'invalid_endpoint' } };
    }

    repository.removePushSubscriptionForUser(userId, endpoint);
    return { status: 200, body: { ok: true } };
  }

  function markAllAsRead(userId) {
    repository.markAllNotificationsAsRead(userId);
    return {
      flash: {
        type: 'success',
        message: 'Pronto! Seus avisos já foram marcados como lidos.'
      }
    };
  }

  function clearRead(userId) {
    const result = repository.clearReadNotifications(userId);
    const removedCount = Number(result?.changes || 0);

    if (removedCount > 0) {
      return {
        flash: {
          type: 'success',
          message: `Tudo certo! ${formatCountLabel(removedCount, 'aviso antigo saiu da lista', 'avisos antigos saíram da lista')}.`
        }
      };
    }

    return {
      flash: {
        type: 'info',
        message: 'Por enquanto não há aviso antigo para limpar.'
      }
    };
  }

  function deleteNotification(notificationId, userId) {
    if (!Number.isSafeInteger(notificationId) || notificationId <= 0) {
      return { status: 400, body: { ok: false, error: 'invalid_notification' }, flash: { type: 'error', message: 'Aviso inválido.' } };
    }
    const result = repository.deleteNotificationForUser(notificationId, userId);
    if (!result || Number(result.changes) !== 1) {
      // Do not disclose the existence of another user's notification.
      return { status: 404, body: { ok: false, error: 'notification_not_found' }, flash: { type: 'info', message: 'Este aviso não está mais disponível.' } };
    }
    return { status: 200, body: { ok: true, id: notificationId }, flash: { type: 'success', message: 'Notificação excluída.' } };
  }

  function readNotification(notificationId, userId) {
    if (!Number.isSafeInteger(notificationId) || notificationId <= 0) {
      return { redirectTo: '/geral', flash: { type: 'error', message: 'Ops, esse aviso não é válido.' } };
    }

    const notification = repository.getNotificationForUser(notificationId, userId);
    if (!notification) {
      return { redirectTo: '/geral', flash: { type: 'error', message: 'Ops, não encontrei esse aviso.' } };
    }

    repository.markNotificationAsRead(notificationId, userId);
    const action = repository.resolveNotificationDestination?.(notification, userId);
    return { redirectTo: action?.href || '/geral', hasAction: !!action?.href };
  }

  function openNotification(notificationId, userId) {
    const result = readNotification(notificationId, userId);
    if (result.flash) return result;
    return result.hasAction ? { redirectTo: result.redirectTo } : {
      redirectTo: '/geral',
      flash: { type: 'info', message: 'Esse aviso é apenas informativo ou já foi resolvido.' }
    };
  }

  function openLegacyNotification(userId, legacyHref) {
    const href = String(legacyHref || '').trim();
    if (!href.startsWith('/') || href.startsWith('//') || href.length > 512 || /[\\\r\n]/.test(href)) {
      return { redirectTo: '/geral' };
    }
    const notification = repository.getNotificationByHrefForUser?.(href, userId);
    if (notification) return openNotification(Number(notification.id), userId);
    // Pushes de rotinas nao persistidas podem apontar para uma competencia valida.
    const { safeInternalHref } = require('./notificationNavigation.service');
    return { redirectTo: safeInternalHref(href) || '/geral' };
  }

  return {
    subscribePush,
    unsubscribePush,
    markAllAsRead,
    clearRead,
    deleteNotification,
    readNotification,
    openNotification,
    openLegacyNotification
  };
}

module.exports = {
  createNotificationsService
};
