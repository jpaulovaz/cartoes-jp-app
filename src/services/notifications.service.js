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
        message: 'Avisos marcados como lidos.'
      }
    };
  }

  // E08-E: written updates are awaited before the response is sent.
  // Legacy callers without the new persistence contract keep sync behavior.
  async function markAllAsReadAsync(userId) {
    if (typeof repository.markAllNotificationsAsReadAsync !== 'function') return markAllAsRead(userId);
    await repository.markAllNotificationsAsReadAsync(userId);
    return { flash: { type: 'success', message: 'Avisos marcados como lidos.' } };
  }

  function clearRead(userId) {
    const result = repository.clearReadNotifications(userId);
    const removedCount = Number(result?.changes || 0);

    if (removedCount > 0) {
      return {
        flash: {
          type: 'success',
          message: `${formatCountLabel(removedCount, 'aviso antigo saiu da lista', 'avisos antigos saíram da lista')}.`
        }
      };
    }

    return {
      flash: {
        type: 'info',
        message: 'Não há avisos antigos para excluir.'
      }
    };
  }

  async function clearReadAsync(userId) {
    if (typeof repository.clearReadNotificationsAsync !== 'function') return clearRead(userId);
    const result = await repository.clearReadNotificationsAsync(userId);
    const removedCount = Number(result?.changes || 0);
    if (removedCount > 0) {
      return { flash: { type: 'success', message: `${formatCountLabel(removedCount, 'aviso antigo saiu da lista', 'avisos antigos saíram da lista')}.` } };
    }
    return { flash: { type: 'info', message: 'Não há avisos antigos para excluir.' } };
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

  async function deleteNotificationAsync(notificationId, userId) {
    if (typeof repository.deleteNotificationForUserAsync !== 'function') return deleteNotification(notificationId, userId);
    if (!Number.isSafeInteger(notificationId) || notificationId <= 0) {
      return { status: 400, body: { ok: false, error: 'invalid_notification' }, flash: { type: 'error', message: 'Aviso inválido.' } };
    }
    const result = await repository.deleteNotificationForUserAsync(notificationId, userId);
    if (!result || Number(result.changes) !== 1) {
      return { status: 404, body: { ok: false, error: 'notification_not_found' }, flash: { type: 'info', message: 'Este aviso não está mais disponível.' } };
    }
    return { status: 200, body: { ok: true, id: notificationId }, flash: { type: 'success', message: 'Notificação excluída.' } };
  }

  // E03-A: as duas rotas de abertura e o POST de marcar como lido
  // compartilham a mesma regra de leitura. Somente o SELECT e async:
  // o UPDATE atual continua no repository SQLite sincrono existente.
  function finishReadNotification(notification, notificationId, userId) {
    if (!notification) {
      return { redirectTo: '/geral', flash: { type: 'error', message: 'Aviso não encontrado.' } };
    }

    repository.markNotificationAsRead(notificationId, userId);
    const action = repository.resolveNotificationDestination?.(notification, userId);
    return { redirectTo: action?.href || '/geral', hasAction: !!action?.href };
  }

  function readNotification(notificationId, userId) {
    if (!Number.isSafeInteger(notificationId) || notificationId <= 0) {
      return { redirectTo: '/geral', flash: { type: 'error', message: 'Aviso inválido.' } };
    }
    return finishReadNotification(repository.getNotificationForUser(notificationId, userId), notificationId, userId);
  }

  async function readNotificationAsync(notificationId, userId) {
    // Compatibilidade de injeções antigas sem persistence: manter API sincrona.
    if (typeof repository.getNotificationForUserAsync !== 'function') {
      return readNotification(notificationId, userId);
    }
    if (!Number.isSafeInteger(notificationId) || notificationId <= 0) {
      return { redirectTo: '/geral', flash: { type: 'error', message: 'Aviso inválido.' } };
    }
    const notification = await repository.getNotificationForUserAsync(notificationId, userId);
    if (typeof repository.markNotificationAsReadAsync !== 'function') {
      return finishReadNotification(notification, notificationId, userId);
    }
    if (!notification) {
      return { redirectTo: '/geral', flash: { type: 'error', message: 'Aviso não encontrado.' } };
    }
    await repository.markNotificationAsReadAsync(notificationId, userId);
    const action = repository.resolveNotificationDestination?.(notification, userId);
    return { redirectTo: action?.href || '/geral', hasAction: !!action?.href };
  }

  function finishOpenNotification(result) {
    if (result.flash) return result;
    return result.hasAction ? { redirectTo: result.redirectTo } : {
      redirectTo: '/geral',
      flash: { type: 'info', message: 'Esse aviso é apenas informativo ou já foi resolvido.' }
    };
  }

  function openNotification(notificationId, userId) {
    return finishOpenNotification(readNotification(notificationId, userId));
  }

  async function openNotificationAsync(notificationId, userId) {
    return finishOpenNotification(await readNotificationAsync(notificationId, userId));
  }

  function validatedLegacyHref(legacyHref) {
    const href = String(legacyHref || '').trim();
    return href.startsWith('/') && !href.startsWith('//') && href.length <= 512 && !/[\\\r\n]/.test(href)
      ? href : null;
  }

  function finishLegacyNotificationLookup(notification, userId, href) {
    if (notification) return openNotification(Number(notification.id), userId);
    // Pushes antigos nao persistidos continuam usando somente destinos internos validos.
    const { safeInternalHref } = require('./notificationNavigation.service');
    return { redirectTo: safeInternalHref(href) || '/geral' };
  }

  // Compatibilidade: consumidores existentes ainda recebem resultado sincrono.
  function openLegacyNotification(userId, legacyHref) {
    const href = validatedLegacyHref(legacyHref);
    if (!href) return { redirectTo: '/geral' };
    const notification = repository.getNotificationByHrefForUser?.(href, userId);
    return finishLegacyNotificationLookup(notification, userId, href);
  }

  // E02-B: utilizado apenas pela rota de abertura de notificação antiga.
  // Nao altera o fluxo sincrono de marcacao de leitura nem transacoes.
  async function openLegacyNotificationAsync(userId, legacyHref) {
    const href = validatedLegacyHref(legacyHref);
    if (!href) return { redirectTo: '/geral' };
    if (typeof repository.getNotificationByHrefForUserAsync !== 'function') {
      return openLegacyNotification(userId, href);
    }
    const notification = await repository.getNotificationByHrefForUserAsync(href, userId);
    // Do not jump back into synchronous SQLite after an asynchronous MariaDB
    // lookup. This is important even when href is supplied by an old push.
    if (notification) return openNotificationAsync(Number(notification.id), userId);
    return finishLegacyNotificationLookup(null, userId, href);
  }

  return {
    subscribePush,
    unsubscribePush,
    markAllAsRead,
    markAllAsReadAsync,
    clearRead,
    clearReadAsync,
    deleteNotification,
    deleteNotificationAsync,
    readNotification,
    readNotificationAsync,
    openNotification,
    openNotificationAsync,
    openLegacyNotification,
    openLegacyNotificationAsync
  };
}

module.exports = {
  createNotificationsService
};
