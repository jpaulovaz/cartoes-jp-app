'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { createPluggyWebhookRepository } = require('../repositories/pluggyWebhook.repository');
const { itemNames } = require('../pluggy/notificationMessageContext');
const { createPluggyWebhookConfigRepository } = require('../repositories/pluggyWebhookConfig.repository');

const WEBHOOK_HEADER_NAME = 'x-acerttapay-webhook-secret';
const SIGNATURE_HEADER_NAME = 'x-pluggy-signature';
const ITEM_LIFECYCLE_EVENTS = new Set(['item/created', 'item/deleted']);
const SYNC_EVENTS = new Set([
  'item/updated',
  'transactions/created',
  'transactions/updated',
  'transactions/deleted'
]);

class PluggyWebhookHttpError extends Error {
  constructor(message, status = 400, code = 'PLUGGY_WEBHOOK_REJECTED') {
    super(message);
    this.name = 'PluggyWebhookHttpError';
    this.status = status;
    this.code = code;
  }
}

function safeString(value, max = 500) {
  return String(value == null ? '' : value).trim().slice(0, max);
}

function secureStringEqual(left, right) {
  const a = Buffer.from(String(left || ''), 'utf8');
  const b = Buffer.from(String(right || ''), 'utf8');
  if (!a.length || !b.length || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function parsePluggySignature(value) {
  const parts = String(value || '').split(',').map((part) => part.trim()).filter(Boolean);
  const timestamps = [];
  const signatures = [];
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const raw = part.slice(eq + 1).trim();
    if (key === 't' && /^\d+$/.test(raw)) timestamps.push(Number(raw));
    if (key === 'v1' && /^[a-f0-9]{64}$/i.test(raw)) signatures.push(raw.toLowerCase());
  }
  return { timestamp: timestamps[0] || null, signatures };
}

function verifyPluggySignature({ headerValue, rawBodyBuffer, secrets, nowMs = Date.now(), toleranceSeconds = 300 } = {}) {
  const parsed = parsePluggySignature(headerValue);
  if (!parsed.timestamp || !parsed.signatures.length) return { ok: false, reason: 'SIGNATURE_FORMAT_INVALID' };

  const nowSeconds = Math.floor(Number(nowMs || Date.now()) / 1000);
  if (Math.abs(nowSeconds - parsed.timestamp) > Math.max(1, Number(toleranceSeconds || 300))) {
    return { ok: false, reason: 'SIGNATURE_TIMESTAMP_OUTSIDE_TOLERANCE' };
  }

  const body = Buffer.isBuffer(rawBodyBuffer) ? rawBodyBuffer : Buffer.from(rawBodyBuffer || '');
  const prefix = Buffer.from(`${parsed.timestamp}.`, 'utf8');
  const signedPayload = Buffer.concat([prefix, body]);
  const candidates = (secrets || []).map((secret) => String(secret || '').trim()).filter(Boolean);

  for (const secret of candidates) {
    const expected = crypto.createHmac('sha256', secret).update(signedPayload).digest('hex');
    if (parsed.signatures.some((candidate) => secureStringEqual(expected, candidate))) {
      return { ok: true, timestamp: parsed.timestamp };
    }
  }

  return { ok: false, reason: 'SIGNATURE_MISMATCH' };
}

function validatePayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new PluggyWebhookHttpError('Payload JSON inválido.', 400, 'PAYLOAD_INVALID');
  }

  const eventName = safeString(body.event, 120);
  const eventId = safeString(body.eventId, 200);
  const clientId = safeString(body.clientId, 200);
  const itemId = safeString(body.itemId, 200) || null;
  const accountId = safeString(body.accountId, 200) || null;
  const triggeredBy = safeString(body.triggeredBy, 60) || null;

  if (!eventName || !/^[a-z0-9_/-]+$/i.test(eventName)) {
    throw new PluggyWebhookHttpError('Evento ausente ou inválido.', 400, 'EVENT_INVALID');
  }
  if (!eventId) throw new PluggyWebhookHttpError('eventId ausente.', 400, 'EVENT_ID_MISSING');
  if (!clientId) throw new PluggyWebhookHttpError('clientId ausente.', 400, 'CLIENT_ID_MISSING');

  return { eventName, eventId, clientId, itemId, accountId, triggeredBy };
}

function createPluggyWebhookService(deps = {}) {
  const repository = deps.repository || createPluggyWebhookRepository(deps);
  const configRepository = deps.configRepository || createPluggyWebhookConfigRepository(deps);
  const l5Service = deps.l5Service || null;
  const itemLifecycleService = deps.itemLifecycleService || null;
  const createNotification = typeof deps.createNotification === 'function' ? deps.createNotification : null;
  const logger = deps.logger || console;
  const now = typeof deps.now === 'function' ? deps.now : (() => new Date());
  const appRoot = deps.appRoot || process.cwd();
  const logDir = String(deps.logDir || path.join(appRoot, 'data', 'pluggy-webhooks')).trim();
  const signatureToleranceSeconds = Math.max(30, Math.min(900, Number(deps.signatureToleranceSeconds || 300)));
  const coalesceMs = Math.max(0, Number(deps.coalesceMs ?? 3000));
  const sweepIntervalMs = Math.max(1000, Number(deps.sweepIntervalMs ?? 30000));
  const retryBaseMs = Math.max(1000, Number(deps.retryBaseMs ?? 30000));
  const maxAttempts = Math.max(1, Number(deps.maxAttempts ?? 3));

  let running = false;
  let scheduledHandle = null;
  let intervalHandle = null;

  function userConfig(userId) {
    try {
      return configRepository.privateConfig(Number(userId || 0));
    } catch (error) {
      logger.error?.('[pluggy-webhook] Falha ao abrir configuração criptografada do usuário:', error?.message || error);
      return null;
    }
  }

  function verifyHeaderSecret(provided, cfg) {
    const candidates = [cfg?.headerSecret, cfg?.headerSecretPrevious].filter(Boolean);
    return candidates.some((candidate) => secureStringEqual(candidate, provided));
  }

  function authenticateOwner({ meta, headerSecret, signatureHeader, rawBodyBuffer }) {
    const clientOwners = repository.findClientOwners(meta.clientId);
    if (!clientOwners.length) {
      throw new PluggyWebhookHttpError('clientId não reconhecido.', 403, 'CLIENT_ID_UNKNOWN');
    }

    const matches = [];
    for (const owner of clientOwners) {
      const cfg = userConfig(owner.user_id);
      if (!cfg?.enabled || !cfg.headerSecret || !cfg.signingSecret) continue;
      if (!verifyHeaderSecret(headerSecret, cfg)) continue;
      const signature = verifyPluggySignature({
        headerValue: signatureHeader,
        rawBodyBuffer,
        secrets: [cfg.signingSecret, cfg.signingSecretPrevious],
        nowMs: now().getTime(),
        toleranceSeconds: signatureToleranceSeconds
      });
      if (signature.ok) matches.push({ userId: Number(owner.user_id), cfg, signature });
    }

    if (!matches.length) {
      throw new PluggyWebhookHttpError('Autenticação do webhook inválida.', 401, 'WEBHOOK_AUTH_INVALID');
    }
    if (matches.length !== 1) {
      throw new PluggyWebhookHttpError('Não foi possível identificar com segurança o proprietário do webhook.', 403, 'WEBHOOK_OWNER_AMBIGUOUS');
    }

    const match = matches[0];
    if (meta.itemId) {
      const mappedOwners = repository.findItemOwners(meta.clientId, meta.itemId);
      if (mappedOwners.length && !mappedOwners.some((row) => Number(row.user_id) === match.userId)) {
        throw new PluggyWebhookHttpError('O Item informado não pertence à integração autenticada.', 403, 'ITEM_OWNER_MISMATCH');
      }
    }
    return match;
  }

  function appendJournal({ userId, acceptedAt, payload, meta, duplicate }) {
    const dayKey = String(acceptedAt || new Date().toISOString()).slice(0, 10) || 'unknown-date';
    const userDir = path.join(logDir, `user-${Number(userId)}`);
    fs.mkdirSync(userDir, { recursive: true, mode: 0o700 });
    const filePath = path.join(userDir, `${dayKey}.jsonl`);
    const line = JSON.stringify({
      receivedAt: acceptedAt,
      duplicate: !!duplicate,
      userId: Number(userId),
      eventId: meta.eventId,
      event: meta.eventName,
      clientId: meta.clientId,
      itemId: meta.itemId,
      accountId: meta.accountId,
      triggeredBy: meta.triggeredBy,
      headerSecretVerified: true,
      signatureVerified: true,
      payload
    });
    fs.appendFileSync(filePath, `${line}\n`, { encoding: 'utf8', mode: 0o600 });
    return path.relative(appRoot, filePath).replace(/\\/g, '/');
  }

  function acceptWebhook({ headerSecret, signatureHeader, rawBodyBuffer, body } = {}) {
    const meta = validatePayload(body);
    const owner = authenticateOwner({ meta, headerSecret, signatureHeader, rawBodyBuffer });
    const receivedAt = now().toISOString();
    const payloadJson = JSON.stringify(body);

    const insertResult = repository.insertEvent({
      ...meta,
      userId: owner.userId,
      payloadJson,
      headerSecretVerified: true,
      signatureVerified: true,
      receivedAt
    });

    let logPath = null;
    try {
      logPath = appendJournal({ userId: owner.userId, acceptedAt: receivedAt, payload: body, meta, duplicate: !insertResult.inserted });
      if (insertResult.inserted && insertResult.row?.id) repository.setLogPath(insertResult.row.id, logPath);
    } catch (error) {
      logger.error?.('[pluggy-webhook] Falha ao gravar journal JSONL:', error?.message || error);
    }

    return {
      accepted: true,
      duplicate: !insertResult.inserted,
      eventId: meta.eventId,
      event: meta.eventName,
      userId: owner.userId,
      rowId: Number(insertResult.row?.id || 0) || null,
      logPath,
      scheduleProcessing: true
    };
  }

  function summarizeSyncResult(outcome = {}) {
    return {
      runId: Number(outcome.runId || 0) || null,
      accounts: Number(outcome.accounts || 0),
      bills: Number(outcome.bills || 0),
      transactions: Number(outcome.transactions || 0),
      imported: Number(outcome.imported || 0),
      updated: Number(outcome.updated || 0),
      confirmed: Number(outcome.confirmed || 0),
      removed: Number(outcome.removed || 0),
      review: Number(outcome.review || 0),
      newTransactions: Number(outcome.newTransactions || 0)
    };
  }

  function eligibilityReason(row) {
    if (!row) return 'ITEM_NOT_REGISTERED';
    if (Number(row.credentials_enabled || 0) !== 1) return 'CREDENTIALS_PAUSED';
    if (Number(row.auto_sync_enabled || 0) !== 1) return 'ITEM_AUTO_SYNC_PAUSED';
    if (!row.activated_at) return 'POLICY_NOT_ACTIVATED';
    if (!['auto', 'review'].includes(String(row.mode || ''))) return 'POLICY_MANUAL';
    return null;
  }

  function notifyOwnerForLifecycle(row, cfg, result) {
    if (!cfg?.notifyOwner || row.notification_sent_at || !createNotification || !row.user_id) return;
    const eventName = String(row.event_name || '');
    const isCreated = eventName === 'item/created' && result?.action === 'registered';
    const isDeleted = eventName === 'item/deleted' && result?.action === 'deactivated';
    if (!isCreated && !isDeleted) return;

    const messageKey = isCreated ? 'notification.pluggy.item.created' : 'notification.pluggy.item.deleted';
    const type = isCreated ? 'pluggy_item_created' : 'pluggy_item_deleted';
    const fallbackTitle = isCreated ? 'Nova instituição adicionada' : 'Instituição desativada na Pluggy';
    const fallbackBody = isCreated
      ? `${result.institution || 'Uma instituição'} foi adicionada automaticamente. Revise os vínculos e as configurações antes de ativar a importação automática.`
      : `${result.institution || 'Uma instituição'} deixou de estar disponível na Pluggy. As sincronizações foram interrompidas e o histórico foi preservado.`;
    try {
      createNotification({
        userId: Number(row.user_id),
        type,
        title: fallbackTitle,
        body: fallbackBody,
        messageKey,
        messageVariables: itemNames({ ...result?.item, institution_name: result?.item?.institution_name || result?.institution }),
        href: result?.item?.item_id ? `/pluggy/items/${encodeURIComponent(String(result.item.item_id))}` : '/pluggy',
        relatedType: 'pluggy_webhook_event',
        relatedId: Number(row.id)
      });
      repository.markNotificationSent(row.id, now().toISOString());
    } catch (error) {
      logger.error?.('[pluggy-webhook] Falha ao notificar ciclo de vida do Item:', error?.message || error);
    }
  }

  function notifyOwnerForEvent(row, cfg) {
    if (!cfg?.notifyOwner || row.notification_sent_at || !createNotification || !row.user_id) return;
    const itemShort = row.item_id ? String(row.item_id).slice(0, 8) : '';
    const details = [row.event_name, itemShort ? `item ${itemShort}…` : null].filter(Boolean).join(' · ');
    try {
      createNotification({
        userId: Number(row.user_id),
        type: 'pluggy_webhook_received',
        title: 'Webhook Pluggy recebido',
        body: details || 'A Pluggy enviou um novo evento para a sua integração.',
        href: row.item_id ? `/pluggy/items/${encodeURIComponent(String(repository.getSyncEligibility(row.user_id,row.item_id)?.item_id||row.item_id))}/diagnostico` : '/settings#pluggy',
        relatedType: 'pluggy_webhook_event',
        relatedId: Number(row.id)
      });
      repository.markNotificationSent(row.id, now().toISOString());
    } catch (error) {
      logger.error?.('[pluggy-webhook] Falha ao notificar proprietário:', error?.message || error);
    }
  }

  function markObserved(row, reason, { syncRequested = false } = {}) {
    repository.markOutcome(row.id, {
      status: 'ignored',
      syncRequested,
      syncPerformed: false,
      processedAt: now().toISOString(),
      lastError: null,
      result: { reason }
    });
  }

  function scheduleRetry(rows, error) {
    const code = safeString(error?.code || error?.message || 'SYNC_FAILED', 200) || 'SYNC_FAILED';
    const currentAttempt = Math.max(...rows.map((row) => Number(row.attempt_count || 0) + 1));
    const retryableConcurrent = code === 'SYNC_ALREADY_RUNNING';
    const canRetry = retryableConcurrent || currentAttempt < maxAttempts;
    const delay = retryableConcurrent ? retryBaseMs : retryBaseMs * Math.max(1, currentAttempt);
    const nextAttemptAt = canRetry ? new Date(now().getTime() + delay).toISOString() : null;

    for (const row of rows) {
      repository.markOutcome(row.id, {
        status: canRetry ? 'pending' : 'error',
        nextAttemptAt,
        syncRequested: true,
        syncPerformed: false,
        processedAt: canRetry ? null : now().toISOString(),
        lastError: code,
        result: { reason: code, retry: canRetry, nextAttemptAt }
      });
    }
    return { retry: canRetry, nextAttemptAt, code };
  }

  async function processPendingNow() {
    if (running) return { skipped: true, reason: 'already_running' };

    running = true;
    const started = now();
    const summary = { selected: 0, processed: 0, ignored: 0, syncedItems: 0, failed: 0 };
    try {
      const staleBefore = new Date(started.getTime() - 5 * 60 * 1000).toISOString();
      repository.requeueStaleProcessing({ staleBeforeIso: staleBefore, nextAttemptAt: started.toISOString() });

      const cutoff = new Date(started.getTime() - coalesceMs).toISOString();
      const rows = repository.listPending({ nowIso: started.toISOString(), cutoffIso: cutoff, limit: 200 });
      summary.selected = rows.length;
      if (!rows.length) return summary;

      const claimed = [];
      for (const row of rows) {
        if (repository.markProcessing(row.id, started.toISOString())) claimed.push(row);
      }
      if (!claimed.length) return summary;

      const groups = new Map();
      for (const row of claimed) {
        const cfg = row.user_id ? userConfig(row.user_id) : null;
        if (!cfg?.enabled) {
          markObserved(row, 'WEBHOOK_DISABLED_BY_USER');
          summary.ignored += 1;
          continue;
        }

        const eventName = String(row.event_name || '');
        if (ITEM_LIFECYCLE_EVENTS.has(eventName)) {
          if (!row.user_id || !row.item_id) {
            markObserved(row, 'ITEM_NOT_MAPPED');
            summary.ignored += 1;
            continue;
          }
          if (!itemLifecycleService) {
            const retry = scheduleRetry([row], Object.assign(new Error('ITEM_LIFECYCLE_SERVICE_UNAVAILABLE'), { code: 'ITEM_LIFECYCLE_SERVICE_UNAVAILABLE' }));
            if (!retry.retry) summary.failed += 1;
            continue;
          }
          try {
            const result = eventName === 'item/created'
              ? await itemLifecycleService.handleCreated({ userId: Number(row.user_id), itemId: row.item_id, autoSync: !!cfg.autoSync })
              : await itemLifecycleService.handleDeleted({ userId: Number(row.user_id), itemId: row.item_id });

            notifyOwnerForLifecycle(row, cfg, result);
            const handled = result?.action === 'registered' || result?.action === 'already_registered' || result?.action === 'deactivated';
            repository.markOutcome(row.id, {
              status: handled ? 'processed' : 'ignored',
              syncRequested: eventName === 'item/created' && !!cfg.autoSync,
              syncPerformed: !!result?.syncPerformed,
              syncRunId: Number(result?.syncRunId || 0) || null,
              processedAt: now().toISOString(),
              result: {
                lifecycle: result?.action || 'unknown',
                institution: result?.institution || null,
                syncError: result?.syncError || null
              }
            });
            if (handled) summary.processed += 1;
            else summary.ignored += 1;
            if (result?.syncPerformed) summary.syncedItems += 1;
          } catch (error) {
            const retry = scheduleRetry([row], error);
            if (!retry.retry) summary.failed += 1;
            logger.error?.(`[pluggy-webhook] Falha ao processar ciclo de vida do item ${String(row.item_id).slice(0, 8)}…:`, error?.message || error);
          }
          continue;
        }

        notifyOwnerForEvent(row, cfg);

        if (!SYNC_EVENTS.has(eventName)) {
          markObserved(row, 'OBSERVED_ONLY');
          summary.ignored += 1;
          continue;
        }

        if (!cfg.autoSync) {
          markObserved(row, 'WEBHOOK_AUTO_SYNC_DISABLED');
          summary.ignored += 1;
          continue;
        }

        if (!row.user_id || !row.item_id) {
          markObserved(row, 'ITEM_NOT_MAPPED', { syncRequested: true });
          summary.ignored += 1;
          continue;
        }

        const eligibility = repository.getSyncEligibility(row.user_id, row.item_id);
        const blockedReason = eligibilityReason(eligibility);
        if (blockedReason) {
          markObserved(row, blockedReason, { syncRequested: true });
          summary.ignored += 1;
          continue;
        }

        const canonicalItemId=String(eligibility.item_id);
        const key = `${row.user_id}:${canonicalItemId}`;
        if (!groups.has(key)) groups.set(key, { userId: Number(row.user_id), itemId: canonicalItemId, rows: [] });
        groups.get(key).rows.push(row);
      }

      for (const group of groups.values()) {
        try {
          if (!l5Service || typeof l5Service.syncAndReconcile !== 'function') {
            throw Object.assign(new Error('WEBHOOK_SYNC_SERVICE_UNAVAILABLE'), { code: 'WEBHOOK_SYNC_SERVICE_UNAVAILABLE' });
          }
          const outcome = await l5Service.syncAndReconcile(group.userId, group.itemId, { triggerKind: 'webhook' });
          const result = summarizeSyncResult(outcome);
          for (const row of group.rows) {
            repository.markOutcome(row.id, {
              status: 'processed',
              syncRequested: true,
              syncPerformed: true,
              syncRunId: result.runId,
              processedAt: now().toISOString(),
              result
            });
            summary.processed += 1;
          }
          summary.syncedItems += 1;
        } catch (error) {
          const retry = scheduleRetry(group.rows, error);
          if (!retry.retry) summary.failed += group.rows.length;
          logger.error?.(`[pluggy-webhook] Falha ao processar item ${String(group.itemId).slice(0, 8)}…:`, error?.message || error);
        }
      }

      return summary;
    } finally {
      running = false;
    }
  }

  function scheduleProcessing(delayMs = coalesceMs) {
    if (scheduledHandle) return;
    scheduledHandle = setTimeout(() => {
      scheduledHandle = null;
      processPendingNow().catch((error) => logger.error?.('[pluggy-webhook] Falha no processador:', error?.message || error));
    }, Math.max(0, Number(delayMs || 0)));
    scheduledHandle.unref?.();
  }

  function startProcessor() {
    stopProcessor();
    const stamp = now();
    repository.requeueStaleProcessing({
      staleBeforeIso: new Date(stamp.getTime() - 5 * 60 * 1000).toISOString(),
      nextAttemptAt: stamp.toISOString()
    });
    scheduleProcessing(1000);
    intervalHandle = setInterval(() => scheduleProcessing(0), sweepIntervalMs);
    intervalHandle.unref?.();
  }

  function stopProcessor() {
    if (scheduledHandle) clearTimeout(scheduledHandle);
    if (intervalHandle) clearInterval(intervalHandle);
    scheduledHandle = null;
    intervalHandle = null;
  }

  return {
    acceptWebhook,
    processPendingNow,
    scheduleProcessing,
    startProcessor,
    stopProcessor,
    isRunning: () => running
  };
}

module.exports = {
  WEBHOOK_HEADER_NAME,
  SIGNATURE_HEADER_NAME,
  ITEM_LIFECYCLE_EVENTS,
  SYNC_EVENTS,
  PluggyWebhookHttpError,
  parsePluggySignature,
  verifyPluggySignature,
  createPluggyWebhookService
};
