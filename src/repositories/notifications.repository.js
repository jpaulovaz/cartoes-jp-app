'use strict';

// E08-E: the same parameterized, user-scoped statements can be used by the
// SQLite Promise facade and by the MariaDB pooled adapter. No SQL runs on import.
const FIND_BY_ID = 'SELECT * FROM notifications WHERE id = ? AND user_id = ? LIMIT 1';
const FIND_BY_HREF = 'SELECT * FROM notifications WHERE href = ? AND user_id = ? ORDER BY id DESC LIMIT 1';
const READ_ONE = `UPDATE notifications SET is_read = 1, read_at = COALESCE(read_at, ?)
  WHERE id = ? AND user_id = ? AND is_read = 0`;
const READ_ALL = `UPDATE notifications SET is_read = 1, read_at = COALESCE(read_at, ?)
  WHERE user_id = ? AND is_read = 0`;
const DELETE_ONE = 'DELETE FROM notifications WHERE id = ? AND user_id = ?';
const DELETE_READ = 'DELETE FROM notifications WHERE user_id = ? AND is_read = 1';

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

  // E02-B/E02-C: readers remain opt-in to preserve existing injected APIs.
  const persistence = deps.persistence;
  const getNotificationByHrefForUserAsync = persistence
    ? (href, userId) => persistence.queryOne(FIND_BY_HREF, [href, userId]) : null;
  const getNotificationForUserAsync = persistence
    ? (notificationId, userId) => persistence.queryOne(FIND_BY_ID, [notificationId, userId]) : null;

  // E08-E: async writes must be explicitly enabled by the composition root.
  // Existing test/injection callers keep their synchronous methods and behavior.
  const enableWrites = deps.enableAsyncNotificationWrites === true;
  if (enableWrites && (!persistence || typeof persistence.execute !== 'function')) {
    throw new TypeError('E08E_ASYNC_PERSISTENCE_REQUIRED');
  }
  const nowIso = typeof deps.nowIso === 'function' ? deps.nowIso : () => new Date().toISOString();
  const markNotificationAsReadAsync = enableWrites
    ? (id, userId) => persistence.execute(READ_ONE, [nowIso(), id, userId]) : null;
  const markAllNotificationsAsReadAsync = enableWrites
    ? (userId) => persistence.execute(READ_ALL, [nowIso(), userId]) : null;
  const deleteNotificationForUserAsync = enableWrites
    ? (id, userId) => persistence.execute(DELETE_ONE, [id, userId]) : null;
  const clearReadNotificationsAsync = enableWrites
    ? (userId) => persistence.execute(DELETE_READ, [userId]) : null;

  return {
    isPushConfigured,
    upsertPushSubscription,
    removePushSubscriptionForUser,
    markAllNotificationsAsRead,
    ...(markAllNotificationsAsReadAsync ? { markAllNotificationsAsReadAsync } : {}),
    clearReadNotifications,
    ...(clearReadNotificationsAsync ? { clearReadNotificationsAsync } : {}),
    getNotificationForUser,
    ...(getNotificationForUserAsync ? { getNotificationForUserAsync } : {}),
    getNotificationByHrefForUser,
    ...(getNotificationByHrefForUserAsync ? { getNotificationByHrefForUserAsync } : {}),
    resolveNotificationDestination,
    markNotificationAsRead,
    ...(markNotificationAsReadAsync ? { markNotificationAsReadAsync } : {}),
    deleteNotificationForUser,
    ...(deleteNotificationForUserAsync ? { deleteNotificationForUserAsync } : {})
  };
}

module.exports = { createNotificationsRepository };
