function createNotificationsRepository(deps = {}) {
  const {
    isPushConfigured,
    upsertPushSubscription,
    removePushSubscriptionForUser,
    markAllNotificationsAsRead,
    clearReadNotifications,
    getNotificationForUser,
    getNotificationByHrefForUser,
    resolveNotificationDestination,
    markNotificationAsRead,
    deleteNotificationForUser
  } = deps;

  // E02-B: primeiro acesso REAL de um repository ao contrato async de
  // persistencia. Somente leitura, com escopo do usuario autenticado.
  // Ausente em injeções antigas: os demais caminhos continuam sincronos.
  const getNotificationByHrefForUserAsync = deps.persistence
    ? async (href, userId) => deps.persistence.queryOne(
      'SELECT * FROM notifications WHERE href = ? AND user_id = ? ORDER BY id DESC LIMIT 1',
      [href, userId]
    )
    : null;

  return {
    isPushConfigured,
    upsertPushSubscription,
    removePushSubscriptionForUser,
    markAllNotificationsAsRead,
    clearReadNotifications,
    getNotificationForUser,
    getNotificationByHrefForUser,
    ...(getNotificationByHrefForUserAsync ? { getNotificationByHrefForUserAsync } : {}),
    resolveNotificationDestination,
    markNotificationAsRead,
    deleteNotificationForUser
  };
}

module.exports = {
  createNotificationsRepository
};
