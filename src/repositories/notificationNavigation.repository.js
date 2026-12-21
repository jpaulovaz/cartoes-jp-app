'use strict';

// Apenas consultas de leitura e sempre com escopo do usuario autenticado.
// Nenhuma tabela ou dado existente precisa de migration.
function createNotificationNavigationRepository({ db }) {
  if (!db) throw new Error('NOTIFICATION_NAVIGATION_DB_REQUIRED');
  const tableAvailable = new Map();
  const hasTable = (name) => {
    if (!tableAvailable.has(name)) {
      tableAvailable.set(name, !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name));
    }
    return tableAvailable.get(name);
  };
  const get = (table, sql, ...args) => hasTable(table) ? db.prepare(sql).get(...args) : null;

  return {
    getProjectionForUser(id, userId) {
      return get('purchase_share_projections', `SELECT * FROM purchase_share_projections
        WHERE id=? AND (owner_user_id=? OR recipient_user_id=?) LIMIT 1`, id, userId, userId);
    },
    hasPendingGroup(userId, groupId, kind) {
      if (!hasTable('purchase_share_projections') || !groupId) return false;
      const owner = kind === 'contest';
      const row = db.prepare(`SELECT 1 FROM purchase_share_projections
        WHERE contest_group_id=? AND ${owner ? 'owner_user_id' : 'recipient_user_id'}=?
          AND state=? LIMIT 1`).get(String(groupId), userId, owner ? 'contested' : 'resend_pending');
      return !!row;
    },
    getOwnedTransaction(id, userId) {
      if (!hasTable('transactions')) return null;
      return db.prepare(`SELECT t.*, COALESCE(t.due_month,i.month) AS resolved_month,
        COALESCE(t.due_year,i.year) AS resolved_year
        FROM transactions t LEFT JOIN imports i ON i.id=t.import_id AND i.user_id=t.user_id
        WHERE t.id=? AND t.user_id=? LIMIT 1`).get(id, userId);
    },
    getOpenUnassignedTransaction(userId, id = null) {
      if (!hasTable('transactions') || !hasTable('allocations') || !hasTable('closed_months')) return null;
      const query = `SELECT t.id, COALESCE(t.due_month,i.month) AS resolved_month,
        COALESCE(t.due_year,i.year) AS resolved_year FROM transactions t
        LEFT JOIN imports i ON i.id=t.import_id AND i.user_id=t.user_id
        WHERE t.user_id=? ${id ? 'AND t.id=?' : ''}
          AND NOT EXISTS(SELECT 1 FROM allocations a WHERE a.user_id=t.user_id AND a.transaction_id=t.id)
          AND NOT EXISTS(SELECT 1 FROM closed_months cm WHERE cm.user_id=t.user_id
            AND cm.month=COALESCE(t.due_month,i.month) AND cm.year=COALESCE(t.due_year,i.year))
        ORDER BY t.id DESC LIMIT 1`;
      return db.prepare(query).get(...(id ? [userId,id] : [userId]));
    },
    getFriendRequest(id, userId) {
      return get('friend_requests', `SELECT id,status FROM friend_requests
        WHERE id=? AND target_user_id=? LIMIT 1`, id, userId);
    },
    getStatementImportJob(id, userId) {
      return get('statement_import_jobs', `SELECT id,status FROM statement_import_jobs
        WHERE id=? AND user_id=? LIMIT 1`, id, userId);
    },
    countOpenPluggyDuplicates(userId) {
      const row = get('pluggy_duplicate_cases', `SELECT COUNT(*) AS n FROM pluggy_duplicate_cases
        WHERE viewer_user_id=? AND status='open'`, userId);
      return Number(row?.n || 0);
    },
    getPluggyItem(userId, itemId) {
      return get('pluggy_items', `SELECT item_id,remote_status FROM pluggy_items
        WHERE user_id=? AND item_id=? LIMIT 1`, userId, itemId);
    },
    getNotificationByHrefForUser(href, userId) {
      return get('notifications', `SELECT * FROM notifications WHERE user_id=? AND href=?
        ORDER BY id DESC LIMIT 1`, userId, href);
    }
  };
}

module.exports = { createNotificationNavigationRepository };
