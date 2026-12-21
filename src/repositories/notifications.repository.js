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
    markNotificationAsRead
  } = deps;

  return {
    isPushConfigured,
    upsertPushSubscription,
    removePushSubscriptionForUser,
    markAllNotificationsAsRead,
    clearReadNotifications,
    getNotificationForUser,
    getNotificationByHrefForUser,
    resolveNotificationDestination,
    markNotificationAsRead
  };
}

module.exports = {
  createNotificationsRepository
};
