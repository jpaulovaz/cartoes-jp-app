'use strict';

function createPluggyWebhookRepository(deps = {}) {
  const { db } = deps;
  if (!db) throw new Error('pluggyWebhook.repository requer db.');

  const insertEventStmt = db.prepare(`
    INSERT OR IGNORE INTO pluggy_webhook_events (
      event_id, event_name, client_id, user_id, item_id, account_id, triggered_by,
      payload_json, header_secret_verified, signature_verified,
      received_at, last_received_at, delivery_count, processing_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'pending')
  `);
  const selectByEventIdStmt = db.prepare(`SELECT * FROM pluggy_webhook_events WHERE event_id = ? LIMIT 1`);
  const selectByIdStmt = db.prepare(`SELECT * FROM pluggy_webhook_events WHERE id = ? LIMIT 1`);
  const bumpDeliveryStmt = db.prepare(`
    UPDATE pluggy_webhook_events
       SET delivery_count = delivery_count + 1,
           last_received_at = ?
     WHERE event_id = ?
  `);
  const updateLogPathStmt = db.prepare(`UPDATE pluggy_webhook_events SET log_path = ? WHERE id = ?`);
  const markNotificationSentStmt = db.prepare(`UPDATE pluggy_webhook_events SET notification_sent_at = ? WHERE id = ?`);
  const clientOwnersStmt = db.prepare(`
    SELECT user_id, enabled
      FROM pluggy_credentials
     WHERE client_id = ?
     ORDER BY user_id
  `);
  const itemOwnersStmt = db.prepare(`
    SELECT i.user_id, i.item_id, i.label, i.institution_name, i.institution_custom_name,
           i.connector_name, i.auto_sync_enabled, c.enabled AS credentials_enabled
      FROM pluggy_items i
      JOIN pluggy_credentials c ON c.user_id = i.user_id
     WHERE c.client_id = ? AND i.item_id = ?
     ORDER BY i.user_id
  `);
  const eligibilityStmt = db.prepare(`
    SELECT i.user_id, i.item_id, i.auto_sync_enabled,
           p.mode, p.activated_at,
           c.enabled AS credentials_enabled
      FROM pluggy_items i
      LEFT JOIN pluggy_import_policies p
        ON p.user_id = i.user_id AND p.item_id = i.item_id
      LEFT JOIN pluggy_credentials c
        ON c.user_id = i.user_id
     WHERE i.user_id = ? AND i.item_id = ?
     LIMIT 1
  `);
  const adminsStmt = db.prepare(`
    SELECT id, email, name
      FROM users
     WHERE role = 'admin'
       AND COALESCE(status, 'active') <> 'deleted'
     ORDER BY id
  `);
  const pendingStmt = db.prepare(`
    SELECT *
      FROM pluggy_webhook_events
     WHERE processing_status = 'pending'
       AND (next_attempt_at IS NULL OR next_attempt_at <= ?)
       AND received_at <= ?
     ORDER BY received_at ASC, id ASC
     LIMIT ?
  `);
  const requeueStaleStmt = db.prepare(`
    UPDATE pluggy_webhook_events
       SET processing_status = 'pending',
           processing_started_at = NULL,
           next_attempt_at = ?,
           last_error = CASE
             WHEN last_error IS NULL OR trim(last_error) = '' THEN 'PROCESSOR_RECOVERY'
             ELSE last_error
           END
     WHERE processing_status = 'processing'
       AND processing_started_at IS NOT NULL
       AND processing_started_at <= ?
  `);
  const markProcessingStmt = db.prepare(`
    UPDATE pluggy_webhook_events
       SET processing_status = 'processing',
           processing_started_at = ?,
           attempt_count = attempt_count + 1,
           next_attempt_at = NULL
     WHERE id = ? AND processing_status = 'pending'
  `);
  const markOutcomeStmt = db.prepare(`
    UPDATE pluggy_webhook_events
       SET processing_status = ?,
           processing_started_at = NULL,
           next_attempt_at = ?,
           sync_requested = ?,
           sync_performed = ?,
           sync_run_id = ?,
           processed_at = ?,
           last_error = ?,
           result_json = ?
     WHERE id = ?
  `);

  function insertEvent(event) {
    const result = insertEventStmt.run(
      event.eventId,
      event.eventName,
      event.clientId,
      event.userId || null,
      event.itemId || null,
      event.accountId || null,
      event.triggeredBy || null,
      event.payloadJson,
      event.headerSecretVerified ? 1 : 0,
      event.signatureVerified ? 1 : 0,
      event.receivedAt,
      event.receivedAt
    );

    if (Number(result.changes || 0) === 1) {
      const row = selectByEventIdStmt.get(event.eventId);
      return { inserted: true, row };
    }

    bumpDeliveryStmt.run(event.receivedAt, event.eventId);
    return { inserted: false, row: selectByEventIdStmt.get(event.eventId) };
  }

  function getEventById(id) {
    return selectByIdStmt.get(Number(id || 0)) || null;
  }

  function getEventByEventId(eventId) {
    return selectByEventIdStmt.get(String(eventId || '')) || null;
  }

  function setLogPath(id, logPath) {
    updateLogPathStmt.run(String(logPath || ''), Number(id || 0));
  }

  function markNotificationSent(id, at) {
    markNotificationSentStmt.run(at, Number(id || 0));
  }

  function findClientOwners(clientId) {
    return clientOwnersStmt.all(String(clientId || ''));
  }

  function findItemOwners(clientId, itemId) {
    return itemOwnersStmt.all(String(clientId || ''), String(itemId || ''));
  }

  function getSyncEligibility(userId, itemId) {
    return eligibilityStmt.get(Number(userId || 0), String(itemId || '')) || null;
  }

  function listAdmins() {
    return adminsStmt.all();
  }

  function listPending({ nowIso, cutoffIso, limit = 100 } = {}) {
    return pendingStmt.all(
      String(nowIso || new Date().toISOString()),
      String(cutoffIso || new Date().toISOString()),
      Math.max(1, Math.min(500, Number(limit || 100)))
    );
  }

  function requeueStaleProcessing({ staleBeforeIso, nextAttemptAt } = {}) {
    return Number(requeueStaleStmt.run(
      String(nextAttemptAt || new Date().toISOString()),
      String(staleBeforeIso || new Date().toISOString())
    ).changes || 0);
  }

  function markProcessing(id, startedAt) {
    return Number(markProcessingStmt.run(String(startedAt || new Date().toISOString()), Number(id || 0)).changes || 0) === 1;
  }

  function markOutcome(id, {
    status,
    nextAttemptAt = null,
    syncRequested = false,
    syncPerformed = false,
    syncRunId = null,
    processedAt = null,
    lastError = null,
    result = null
  } = {}) {
    markOutcomeStmt.run(
      String(status || 'processed'),
      nextAttemptAt ? String(nextAttemptAt) : null,
      syncRequested ? 1 : 0,
      syncPerformed ? 1 : 0,
      syncRunId ? Number(syncRunId) : null,
      processedAt ? String(processedAt) : null,
      lastError ? String(lastError).slice(0, 500) : null,
      result == null ? null : JSON.stringify(result),
      Number(id || 0)
    );
  }

  return {
    insertEvent,
    getEventById,
    getEventByEventId,
    setLogPath,
    markNotificationSent,
    findClientOwners,
    findItemOwners,
    getSyncEligibility,
    listAdmins,
    listPending,
    requeueStaleProcessing,
    markProcessing,
    markOutcome
  };
}

module.exports = { createPluggyWebhookRepository };
