'use strict';
const { makeClient, safeError, PluggyApiError } = require('./client');
async function createClientForUser(repo, userId, opts = {}) {
  const { clientId, clientSecret } = repo.privateCredentials(userId, opts.env);
  const api = makeClient(clientId, clientSecret, opts);
  await api.auth();
  return api;
}
async function registerItem(repo, userId, itemId, opts = {}) {
  const api = await createClientForUser(repo, userId, opts);
  const remote = await api.item(itemId);
  if (String(remote.id || '').toLowerCase() !== itemId) throw new PluggyApiError('MISMATCH_ITEM');
  let accountRows = [];
  let metadataWarning = null;
  try {
    const accountsData = await api.allAccounts(itemId);
    accountRows = accountsData.results;
  } catch (error) {
    // A connection can be registered even if account metadata is temporarily unavailable.
    // The next successful sync refreshes institution/owner metadata atomically.
    metadataWarning = safeError(error);
  }
  repo.addItem(userId, itemId, remote, accountRows);
  return { remote, metadataWarning };
}
async function syncItem(repo, userId, itemId, opts = {}) {
  const item = repo.getItem(userId, itemId);
  if (!item) throw new PluggyApiError('ITEM_NOT_FOUND', 404);
  const runId = repo.beginRun(userId, itemId, opts.triggerKind || 'manual');
  if (!runId) throw new PluggyApiError('SYNC_ALREADY_RUNNING', 409);
  let pages = 0;
  try {
    const api = await createClientForUser(repo, userId, opts);
    const remote = await api.item(itemId);
    if (String(remote.id || '').toLowerCase() !== itemId) throw new PluggyApiError('MISMATCH_ITEM');
    if (remote.status !== 'UPDATED' || (remote.executionStatus && remote.executionStatus !== 'SUCCESS')) {
      throw new PluggyApiError(remote.error?.code === 'USER_AUTHORIZATION_EXPIRED' ? 'AUTHORIZATION_EXPIRED' : 'ITEM_NOT_READY');
    }
    const accountsData = await api.allAccounts(itemId);
    pages += accountsData.pages;
    const entries = [];
    for (const account of accountsData.results) {
      if (account.type !== 'CREDIT' || account.subtype !== 'CREDIT_CARD') continue;
      const billsData = await api.bills(account.id);
      const txData = await api.transactions(account.id);
      pages += billsData.pages + txData.pages;
      entries.push({ account, bills: billsData.results, transactions: txData.results });
    }
    const counts = repo.commitSnapshot(userId, itemId, runId, remote, entries, pages, accountsData.results);
    return { ...counts, pages, runId };
  } catch (error) {
    repo.failRun(userId, itemId, runId, safeError(error));
    throw error;
  }
}
module.exports = { createClientForUser, registerItem, syncItem };
