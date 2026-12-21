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

  return {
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
  };
}

module.exports = {
  createNotificationsRepository
};
