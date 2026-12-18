'use strict';

const crypto = require('node:crypto');
const { masterKey } = require('./crypto');
const { createClientForUser, registerItem } = require('./collector');
const { safeError, validateUuid } = require('./client');

const MEU_PLUGGY_NAME = 'MeuPluggy';

function connectClientUserId(userId, env = process.env) {
  const id = Number(userId || 0);
  if (!Number.isInteger(id) || id <= 0) throw new Error('INVALID_USER_ID');
  return `ap_${crypto.createHmac('sha256', masterKey(env))
    .update(`pluggy-connect-v1:${id}`)
    .digest('hex')
    .slice(0, 40)}`;
}

function normalizeConnectorName(value) {
  return String(value || '').trim().toLocaleLowerCase('pt-BR').replace(/\s+/g, '');
}

function createPluggyConnectService({ repo, l5Service, bankAccounts = null, fetchImpl, directoryFetchImpl, env = process.env } = {}) {
  if (!repo) throw new Error('PLUGGY_CONNECT_REPO_REQUIRED');
  const clientOpts = {
    ...(fetchImpl ? { fetchImpl } : {}),
    ...(directoryFetchImpl !== undefined ? { directoryFetchImpl } : {}),
    env
  };

  function expectedClientUserId(userId) {
    return connectClientUserId(userId, env);
  }

  function matchesClientUserId(userId, value) {
    const expected = Buffer.from(expectedClientUserId(userId), 'utf8');
    const received = Buffer.from(String(value || '').trim(), 'utf8');
    return received.length === expected.length && crypto.timingSafeEqual(received, expected);
  }

  async function issueToken(userId) {
    const api = await createClientForUser(repo, userId, clientOpts);
    const connectorData = await api.connectors({ name: MEU_PLUGGY_NAME, sandbox: false });
    const target = (connectorData.results || []).find((connector) => normalizeConnectorName(connector?.name) === normalizeConnectorName(MEU_PLUGGY_NAME));
    if (!target || !Number.isInteger(Number(target.id)) || Number(target.id) <= 0) {
      const error = new Error('MEU_PLUGGY_CONNECTOR_NOT_AVAILABLE');
      error.code = 'MEU_PLUGGY_CONNECTOR_NOT_AVAILABLE';
      throw error;
    }
    const token = await api.connectToken({
      options: {
        clientUserId: expectedClientUserId(userId),
        avoidDuplicates: true
      }
    });
    return {
      accessToken: token.accessToken,
      connectorId: Number(target.id),
      expiresInSeconds: 1800
    };
  }

  async function finalizeItem(userId, rawItemId, { triggerKind = 'initial', skipSyncIfFreshExisting = false, tolerateSyncFailure = false } = {}) {
    const itemId = validateUuid(rawItemId);
    let registered = repo.getItem(userId, itemId);
    const existedBefore = !!registered;
    let created = false;
    let metadataWarning = null;
    let accountRows = [];

    if (!registered) {
      const registration = await registerItem(repo, userId, itemId, clientOpts);
      created = true;
      metadataWarning = registration.metadataWarning || null;
      accountRows = registration.accounts || [];
      registered = repo.getItem(userId, itemId);
      if (bankAccounts && typeof bankAccounts.discoverAccounts === 'function') {
        bankAccounts.discoverAccounts(userId, itemId, accountRows, metadataWarning ? { error: metadataWarning } : {});
      }
    }

    let sync = null;
    let safeSyncError = null;
    const canSkipSync = skipSyncIfFreshExisting && existedBefore && !!registered?.last_success_at;
    if (!canSkipSync && l5Service && typeof l5Service.syncAndReconcile === 'function') {
      try {
        sync = await l5Service.syncAndReconcile(userId, itemId, { triggerKind });
      } catch (error) {
        if (!tolerateSyncFailure) throw error;
        safeSyncError = safeError(error);
      }
    }

    return {
      itemId,
      created,
      metadataWarning,
      item: registered,
      sync,
      safeSyncError
    };
  }

  async function finalizeItemBestEffort(userId, rawItemId, options = {}) {
    try {
      return await finalizeItem(userId, rawItemId, options);
    } catch (error) {
      error.safeCode = error.safeCode || safeError(error);
      throw error;
    }
  }

  return {
    issueToken,
    finalizeItem,
    finalizeItemBestEffort,
    expectedClientUserId,
    matchesClientUserId
  };
}

module.exports = {
  MEU_PLUGGY_NAME,
  connectClientUserId,
  createPluggyConnectService
};
