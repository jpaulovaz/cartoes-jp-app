'use strict';
const { makeClient, safeError, PluggyApiError } = require('./client');
async function createClientForUser(repo, userId, opts = {}) {
  const { clientId, clientSecret } = repo.privateCredentials(userId, opts.env);
  const api = makeClient(clientId, clientSecret, opts);
  await api.auth();
  return api;
}
async function registerItem(repo, userId, itemId, label, opts = {}) {
  const api = await createClientForUser(repo, userId, opts);
  const remote = await api.item(itemId);
  if (String(remote.id || '').toLowerCase() !== itemId) throw new PluggyApiError('MISMATCH_ITEM');
  repo.addItem(userId, itemId, label, remote);
  return remote;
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
    const accountsData = await api.accounts(itemId);
    pages += accountsData.pages;
    const entries = [];
    for (const account of accountsData.results) {
      if (account.type !== 'CREDIT' || account.subtype !== 'CREDIT_CARD') continue;
      const billsData = await api.bills(account.id);
      const txData = await api.transactions(account.id);
      pages += billsData.pages + txData.pages;
      entries.push({ account, bills: billsData.results, transactions: txData.results });
    }
    const counts = repo.commitSnapshot(userId, itemId, runId, remote, entries, pages);
    return { ...counts, pages, runId };
  } catch (error) {
    repo.failRun(userId, itemId, runId, safeError(error));
    throw error;
  }
}
module.exports = { createClientForUser, registerItem, syncItem };
