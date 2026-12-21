const UNASSIGNED_NOTIFICATION_DELAY_MS = 24 * 60 * 60 * 1000;

function createPurchaseAttentionService(deps = {}) {
  const {
    db,
    nowIso,
    formatBRLFromCents,
    createNotification,
    isUserNotificationGroupEnabled,
    getAutomaticAlertScheduleRuntimeConfig,
    getZonedDateParts,
    getScheduledPushLogs,
    recordScheduledPushLog
  } = deps;

  if (!db) throw new Error('purchaseAttention.service requer db.');

  function timestampMs(value) {
    const stamp = String(value || '').trim();
    if (!stamp) return null;
    // Todas as datas operacionais novas usam ISO UTC. Datas legadas sem fuso
    // nao podem provocar notificacoes antecipadas.
    if (!/^(?:\d{4}-\d{2}-\d{2})[T ]\d{2}:\d{2}:\d{2}/.test(stamp)) return null;
    const normalized = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(stamp) ? stamp : `${stamp.replace(' ', 'T')}Z`;
    const valueMs = Date.parse(normalized);
    return Number.isFinite(valueMs) ? valueMs : null;
  }

  function initialPendingAt(row, stamp) {
    const createdMs = timestampMs(row.created_at);
    const seenMs = timestampMs(stamp);
    if (createdMs === null || seenMs === null || createdMs > seenMs) return stamp;
    return new Date(createdMs).toISOString();
  }

  function isOlderThanDelay(value, nowMs) {
    const then = timestampMs(value);
    return then !== null && nowMs - then >= UNASSIGNED_NOTIFICATION_DELAY_MS;
  }

  function getMostRecentUnassignedAlertAt(userId) {
    const row = db.prepare(`
      SELECT created_at FROM scheduled_push_logs
      WHERE user_id = ? AND event_type = 'purchase_unassigned_reminder'
      ORDER BY created_at DESC LIMIT 1
    `).get(userId);
    return row?.created_at || null;
  }

  function formatCompetenceLabel(month, year) {
    const safeMonth = Number(month || 0);
    const safeYear = Number(year || 0);
    if (safeMonth < 1 || safeMonth > 12 || safeYear < 1) return 'competência não informada';
    return `${String(safeMonth).padStart(2, '0')}/${safeYear}`;
  }

  function getOpenUnassignedPurchaseRows(userId = null) {
    const safeUserId = Number(userId || 0);
    const userClause = safeUserId ? 'AND t.user_id = ?' : '';
    const params = safeUserId ? [safeUserId] : [];
    return db.prepare(`
      SELECT t.id, t.user_id, t.description, t.amount_cents, t.created_at,
             COALESCE(t.due_month, i.month) AS due_month,
             COALESCE(t.due_year, i.year) AS due_year,
             c.name AS card_name
      FROM transactions t
      LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
      LEFT JOIN cards c ON c.id = t.card_id AND c.user_id = t.user_id
      WHERE NOT EXISTS (
        SELECT 1 FROM allocations a
        WHERE a.user_id = t.user_id AND a.transaction_id = t.id
      )
        AND NOT EXISTS (
          SELECT 1 FROM closed_months cm
          WHERE cm.user_id = t.user_id
            AND cm.month = COALESCE(t.due_month, i.month)
            AND cm.year = COALESCE(t.due_year, i.year)
        )
        ${userClause}
      ORDER BY t.user_id ASC,
               COALESCE(t.due_year, i.year) DESC,
               COALESCE(t.due_month, i.month) DESC,
               COALESCE(t.txn_date, '') DESC,
               t.id DESC
    `).all(...params);
  }

  function buildSourceKey(row) {
    return `txn:${Number(row?.id || 0)}:${String(row?.created_at || '')}`;
  }

  function getUnresolvedStateUserIds() {
    return db.prepare(`
      SELECT DISTINCT user_id
      FROM attention_notification_state
      WHERE attention_type = 'unassigned_purchase'
        AND resolved_at IS NULL
      ORDER BY user_id
    `).all().map((row) => Number(row.user_id || 0)).filter(Boolean);
  }

  function syncUnassignedAttentionState(userId, rows = []) {
    const safeUserId = Number(userId || 0);
    if (!safeUserId) return { newRows: [], rows: [] };
    const list = Array.isArray(rows) ? rows.filter((row) => Number(row?.user_id || safeUserId) === safeUserId) : [];
    const stamp = nowIso();
    const stateRows = db.prepare(`
      SELECT source_key, first_seen_at, first_notified_at, resolved_at
      FROM attention_notification_state
      WHERE user_id = ? AND attention_type = 'unassigned_purchase'
    `).all(safeUserId);
    const stateByKey = new Map(stateRows.map((row) => [String(row.source_key), row]));
    const currentKeys = new Set(list.map(buildSourceKey));
    const insertState = db.prepare(`
      INSERT OR IGNORE INTO attention_notification_state
        (user_id, attention_type, source_key, first_seen_at, first_notified_at, last_seen_at, resolved_at)
      VALUES (?, 'unassigned_purchase', ?, ?, NULL, ?, NULL)
    `);
    const touchState = db.prepare(`
      UPDATE attention_notification_state
      SET last_seen_at = ?, resolved_at = NULL
      WHERE user_id = ? AND attention_type = 'unassigned_purchase' AND source_key = ?
    `);
    const reopenState = db.prepare(`
      UPDATE attention_notification_state
      SET first_seen_at = ?, first_notified_at = NULL, last_seen_at = ?, resolved_at = NULL
      WHERE user_id = ? AND attention_type = 'unassigned_purchase' AND source_key = ?
    `);
    const resolveState = db.prepare(`
      UPDATE attention_notification_state
      SET resolved_at = COALESCE(resolved_at, ?), last_seen_at = ?
      WHERE user_id = ? AND attention_type = 'unassigned_purchase' AND source_key = ?
    `);

    const newRows = [];
    db.transaction(() => {
      stateRows.forEach((state) => {
        const key = String(state.source_key || '');
        if (key && !currentKeys.has(key) && !state.resolved_at) resolveState.run(stamp, stamp, safeUserId, key);
      });
      list.forEach((row) => {
        const key = buildSourceKey(row);
        const existing = stateByKey.get(key);
        if (!existing) {
          const firstSeen = initialPendingAt(row, stamp);
          insertState.run(safeUserId, key, firstSeen, stamp);
          newRows.push({ ...row, attention_first_seen_at: firstSeen });
          return;
        }
        if (existing.resolved_at) {
          reopenState.run(stamp, stamp, safeUserId, key);
          newRows.push({ ...row, attention_first_seen_at: stamp });
          return;
        }
        touchState.run(stamp, safeUserId, key);
        if (!existing.first_notified_at) newRows.push({ ...row, attention_first_seen_at: existing.first_seen_at });
      });
    })();

    return { newRows, rows: list };
  }

  function markUnassignedAttentionNotified(userId, rows = []) {
    const safeUserId = Number(userId || 0);
    if (!safeUserId || !rows.length) return;
    const stamp = nowIso();
    const update = db.prepare(`
      UPDATE attention_notification_state
      SET first_notified_at = COALESCE(first_notified_at, ?), last_seen_at = ?
      WHERE user_id = ? AND attention_type = 'unassigned_purchase' AND source_key = ?
    `);
    db.transaction(() => {
      rows.forEach((row) => update.run(stamp, stamp, safeUserId, buildSourceKey(row)));
    })();
  }

  function buildUnassignedAttentionHref(rows = []) {
    const periods = [...new Set((rows || [])
      .map((row) => ({ year: Number(row?.due_year || 0), month: Number(row?.due_month || 0) }))
      .filter(({ year, month }) => year > 0 && month >= 1 && month <= 12)
      .map(({ year, month }) => `${year}-${month}`))];
    if (periods.length === 1) {
      const [year, month] = periods[0].split('-').map(Number);
      return `/month/${year}/${month}?f_allocated=nao`;
    }
    return '/geral';
  }

  function notifyNewUnassignedPurchases(userId, rows = [], { dateKey = null } = {}) {
    const safeRows = Array.isArray(rows) ? rows.filter(Boolean) : [];
    if (!safeRows.length) return null;
    const href = buildUnassignedAttentionHref(safeRows);
    const first = safeRows[0];
    const result = safeRows.length === 1
      ? createNotification({
          userId,
          type: 'purchase_unassigned_new',
          messageKey: 'notification.purchase.unassigned.new.single',
          messageVariables: {
            descricao: String(first.description || 'Compra').trim(),
            valor: formatBRLFromCents(Number(first.amount_cents || 0)),
            competencia: formatCompetenceLabel(first.due_month, first.due_year)
          },
          title: 'Compra sem pessoa definida',
          body: `${String(first.description || 'Compra').trim()} ainda está sem pessoa definida.`,
          href,
          relatedType: 'unassigned_purchase',
          relatedId: Number(first.id || 0) || null
        })
      : createNotification({
          userId,
          type: 'purchase_unassigned_new',
          messageKey: 'notification.purchase.unassigned.new.multi',
          messageVariables: { n_compras: String(safeRows.length) },
          title: `${safeRows.length} compras sem pessoas definidas`,
          body: `Encontramos ${safeRows.length} compras sem pessoas definidas.`,
          href,
          relatedType: 'unassigned_purchase'
        });
    if (result) {
      markUnassignedAttentionNotified(userId, safeRows);
      const cadence = getAutomaticAlertScheduleRuntimeConfig();
      const zonedNow = getZonedDateParts(cadence.timezone);
      recordScheduledPushLog({
        userId,
        eventType: 'purchase_unassigned_reminder',
        dateKey: dateKey || zonedNow.dateKey,
        sequenceNo: 1,
        payload: { reason: 'initial', count: safeRows.length }
      });
    }
    return result;
  }

  function runUnassignedPurchaseDiscovery({ userIds = null, dateKey = null } = {}) {
    const filterIds = Array.isArray(userIds) ? [...new Set(userIds.map(Number).filter(Boolean))] : null;
    const allRows = filterIds?.length
      ? filterIds.flatMap((userId) => getOpenUnassignedPurchaseRows(userId))
      : getOpenUnassignedPurchaseRows();
    const rowsByUser = new Map();
    allRows.forEach((row) => {
      const userId = Number(row.user_id || 0);
      if (!userId) return;
      if (!rowsByUser.has(userId)) rowsByUser.set(userId, []);
      rowsByUser.get(userId).push(row);
    });

    const targetUserIds = filterIds?.length
      ? filterIds
      : [...new Set([...rowsByUser.keys(), ...getUnresolvedStateUserIds()])];
    const output = new Map();
    targetUserIds.forEach((userId) => {
      const state = syncUnassignedAttentionState(userId, rowsByUser.get(userId) || []);
      const nowMs = timestampMs(nowIso());
      const eligibleRows = state.newRows.filter((row) =>
        nowMs !== null && isOlderThanDelay(row.attention_first_seen_at, nowMs)
      );
      if (eligibleRows.length && isUserNotificationGroupEnabled(userId, 'unassigned_purchase_reminders')) {
        const lastAlertAt = getMostRecentUnassignedAlertAt(userId);
        if (!lastAlertAt || isOlderThanDelay(lastAlertAt, nowMs)) {
          notifyNewUnassignedPurchases(userId, eligibleRows, { dateKey });
        }
      }
      output.set(userId, state.rows);
    });
    return output;
  }

  function getOpenPluggyDuplicateReminderRows() {
    return db.prepare(`
      SELECT q.viewer_user_id AS user_id,
             COUNT(*) AS total,
             MIN(q.id) AS first_case_id
      FROM pluggy_duplicate_cases q
      WHERE q.status = 'open'
      GROUP BY q.viewer_user_id
      ORDER BY q.viewer_user_id
    `).all();
  }

  function getPluggyDuplicateReminderDetail(userId, caseId) {
    return db.prepare(`
      SELECT q.id, pt.description, pt.amount_cents
      FROM pluggy_duplicate_cases q
      LEFT JOIN pluggy_transactions pt
        ON pt.user_id = q.owner_user_id
       AND pt.item_id = q.item_id
       AND pt.account_id = q.account_id
       AND pt.transaction_id = q.transaction_id
      WHERE q.viewer_user_id = ? AND q.id = ? AND q.status = 'open'
      LIMIT 1
    `).get(userId, caseId) || null;
  }

  function notifyPluggyDuplicateReminder(userId, total, firstCaseId) {
    const safeTotal = Math.max(0, Number(total || 0));
    if (!safeTotal) return null;
    const detail = safeTotal === 1 ? getPluggyDuplicateReminderDetail(userId, firstCaseId) : null;
    if (safeTotal === 1) {
      return createNotification({
        userId,
        type: 'pluggy_duplicate_reminder',
        messageKey: 'notification.pluggy.duplicate.reminder.single',
        messageVariables: {
          descricao: String(detail?.description || 'essa compra').trim(),
          valor: formatBRLFromCents(Number(detail?.amount_cents || 0))
        },
        title: 'Ainda temos uma compra para analisar',
        body: `Ainda temos ${String(detail?.description || 'uma compra').trim()} para analisar.`,
        href: '/pluggy?duplicidades=1',
        relatedType: 'pluggy_duplicate_case',
        relatedId: Number(firstCaseId || 0) || null
      });
    }
    return createNotification({
      userId,
      type: 'pluggy_duplicate_reminder',
      messageKey: 'notification.pluggy.duplicate.reminder.multi',
      messageVariables: { n_pendentes: String(safeTotal) },
      title: `Ainda temos ${safeTotal} compras para analisar`,
      body: `Ainda existem ${safeTotal} compras aguardando sua revisão.`,
      href: '/pluggy?duplicidades=1',
      relatedType: 'pluggy_duplicate_case'
    });
  }

  function notifyUnassignedPurchaseReminder(userId, rows = []) {
    const safeRows = Array.isArray(rows) ? rows.filter(Boolean) : [];
    if (!safeRows.length) return null;
    const href = buildUnassignedAttentionHref(safeRows);
    const first = safeRows[0];
    if (safeRows.length === 1) {
      return createNotification({
        userId,
        type: 'purchase_unassigned_reminder',
        messageKey: 'notification.purchase.unassigned.reminder.single',
        messageVariables: {
          descricao: String(first.description || 'Compra').trim(),
          valor: formatBRLFromCents(Number(first.amount_cents || 0)),
          competencia: formatCompetenceLabel(first.due_month, first.due_year)
        },
        title: 'Ainda temos uma compra sem pessoa',
        body: `${String(first.description || 'Uma compra').trim()} continua sem pessoa definida.`,
        href,
        relatedType: 'unassigned_purchase',
        relatedId: Number(first.id || 0) || null
      });
    }
    return createNotification({
      userId,
      type: 'purchase_unassigned_reminder',
      messageKey: 'notification.purchase.unassigned.reminder.multi',
      messageVariables: { n_pendentes: String(safeRows.length) },
      title: `Ainda temos ${safeRows.length} compras sem pessoas`,
      body: `Ainda existem ${safeRows.length} compras sem pessoas definidas.`,
      href,
      relatedType: 'unassigned_purchase'
    });
  }

  async function runPurchaseAttentionSweep({ forceReminder = false } = {}) {
    const cadence = getAutomaticAlertScheduleRuntimeConfig();
    const zonedNow = getZonedDateParts(cadence.timezone);
    const unassignedByUser = runUnassignedPurchaseDiscovery({ dateKey: zonedNow.dateKey });
    const firstSendMinute = (cadence.hour * 60) + cadence.minute;
    if (!forceReminder && zonedNow.minutesOfDay < firstSendMinute) return { remindersSent: 0 };

    let remindersSent = 0;
    for (const row of getOpenPluggyDuplicateReminderRows()) {
      const userId = Number(row.user_id || 0);
      if (!userId || !isUserNotificationGroupEnabled(userId, 'pluggy_review_reminders')) continue;
      if (getScheduledPushLogs(userId, 'pluggy_duplicate_reminder', zonedNow.dateKey).length) continue;
      const result = notifyPluggyDuplicateReminder(userId, row.total, row.first_case_id);
      if (result) {
        recordScheduledPushLog({
          userId,
          eventType: 'pluggy_duplicate_reminder',
          dateKey: zonedNow.dateKey,
          sequenceNo: 1,
          payload: { count: Number(row.total || 0) }
        });
        remindersSent += 1;
      }
    }

    for (const [userId, rows] of unassignedByUser.entries()) {
      if (!userId || !rows.length || !isUserNotificationGroupEnabled(userId, 'unassigned_purchase_reminders')) continue;
      if (getScheduledPushLogs(userId, 'purchase_unassigned_reminder', zonedNow.dateKey).length) continue;
      const nowMs = timestampMs(nowIso());
      if (nowMs === null) continue;
      const lastAlertAt = getMostRecentUnassignedAlertAt(userId);
      if (lastAlertAt && !isOlderThanDelay(lastAlertAt, nowMs)) continue;
      // Sem aviso inicial nao ha lembrete: compras novas aguardam 24h,
      // mesmo quando existem pendencias antigas do mesmo usuario.
      const notifiedKeys = new Set(db.prepare(`
        SELECT source_key FROM attention_notification_state
        WHERE user_id = ? AND attention_type = 'unassigned_purchase'
          AND resolved_at IS NULL AND first_notified_at IS NOT NULL
      `).all(userId).map((state) => String(state.source_key || '')));
      const reminderRows = rows.filter((row) => notifiedKeys.has(buildSourceKey(row)));
      if (!reminderRows.length) continue;
      const result = notifyUnassignedPurchaseReminder(userId, reminderRows);
      if (result) {
        recordScheduledPushLog({
          userId,
          eventType: 'purchase_unassigned_reminder',
          dateKey: zonedNow.dateKey,
          sequenceNo: 1,
          payload: { count: reminderRows.length }
        });
        remindersSent += 1;
      }
    }
    return { remindersSent };
  }

  return {
    getOpenUnassignedPurchaseRows,
    runUnassignedPurchaseDiscovery,
    runPurchaseAttentionSweep,
    buildUnassignedAttentionHref,
    syncUnassignedAttentionState
  };
}

module.exports = { createPurchaseAttentionService };
