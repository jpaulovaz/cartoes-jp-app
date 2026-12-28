'use strict';
const { makeClient, safeError, PluggyApiError } = require('./client');
const { createOpenFinanceDirectory } = require('./openfinance-directory');
const { resolveInstitution } = require('./institution-resolver');

async function createClientForUser(repo, userId, opts = {}) {
  const { clientId, clientSecret } = repo.privateCredentials(userId, opts.env);
  const api = makeClient(clientId, clientSecret, opts);
  await api.auth();
  return api;
}

function externalFetchFor(opts = {}) {
  if (Object.prototype.hasOwnProperty.call(opts, 'directoryFetchImpl')) return opts.directoryFetchImpl;
  // Unit/integration tests often inject a Pluggy-only fetch mock. Do not let that
  // silently turn into live Open Finance traffic. Production has no fetch override.
  if (opts.fetchImpl) return null;
  return global.fetch;
}

async function enrichInstitution(repo, api, userId, itemId, accounts, opts = {}) {
  let identity = null;
  try { identity = await api.identity(opts.remoteItemId || itemId); } catch (_) { identity = null; }

  const directory = createOpenFinanceDirectory(repo, { fetchImpl: externalFetchFor(opts) });
  let resolution;
  try { resolution = await resolveInstitution({ accounts, identity, directory }); }
  catch (_) { return null; }

  try { repo.applyInstitutionResolution(userId, itemId, resolution); } catch (_) { return resolution; }
  if (resolution.logoUrl) {
    try { await directory.ensureLogo(resolution.logoUrl); } catch (_) { /* visual cache is best effort */ }
  }
  return resolution;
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
  await enrichInstitution(repo, api, userId, itemId, accountRows, opts);
  return { remote, metadataWarning, accounts: accountRows };
}

async function syncItem(repo, userId, itemId, opts = {}) {
  const item = repo.getItem(userId, itemId);
  if (!item) throw new PluggyApiError('ITEM_NOT_FOUND', 404);
  // itemId is the stable local identity. API requests use the validated remote
  // replacement ID (when present) without changing financial or sharing keys.
  const remoteItemId = item.remote_item_id || itemId;
  const runId = repo.beginRun(userId, itemId, opts.triggerKind || 'manual');
  if (!runId) throw new PluggyApiError('SYNC_ALREADY_RUNNING', 409);
  let pages = 0;
  try {
    const api = await createClientForUser(repo, userId, opts);
    let categoryCatalog = null;
    if (typeof opts.refreshCategoryCatalog === 'function') {
      try { categoryCatalog = await opts.refreshCategoryCatalog(api); }
      catch (error) { categoryCatalog = { refreshed: false, warning: safeError(error) }; }
    }
    const remote = await api.item(remoteItemId);
    if (String(remote.id || '').toLowerCase() !== remoteItemId) throw new PluggyApiError('MISMATCH_ITEM');
    if (remote.status !== 'UPDATED' || (remote.executionStatus && remote.executionStatus !== 'SUCCESS')) {
      throw new PluggyApiError(remote.error?.code === 'USER_AUTHORIZATION_EXPIRED' ? 'AUTHORIZATION_EXPIRED' : 'ITEM_NOT_READY');
    }
    const accountsData = await api.allAccounts(remoteItemId);
    pages += accountsData.pages;
    const entries = [];
    for (const account of accountsData.results) {
      if (account.type !== 'CREDIT' || account.subtype !== 'CREDIT_CARD') continue;
      const billsData = await api.bills(account.id);
      const txData = await api.transactions(account.id);
      pages += billsData.pages + txData.pages;
      entries.push({ account, bills: billsData.results, transactions: txData.results });
    }
    const counts = repo.commitSnapshot(userId, itemId, runId, remote, entries, pages, accountsData.results, { deferFinalStatus: !!opts.deferFinalStatus });
    await enrichInstitution(repo, api, userId, itemId, accountsData.results, { ...opts, remoteItemId });
    let bank = null;
    if (opts.bankAccountService && typeof opts.bankAccountService.processSnapshot === 'function') {
      try {
        bank = await opts.bankAccountService.processSnapshot({ userId, itemId, api, accounts: accountsData.results, triggerKind: opts.triggerKind || 'manual' });
      } catch (bankError) {
        bank = { error: safeError(bankError), discovered: 0, synced: 0, transactions: 0 };
      }
    }
    return { ...counts, pages, runId, categoryCatalog, bank };
  } catch (error) {
    repo.failRun(userId, itemId, runId, safeError(error));
    throw error;
  }
}
module.exports = { createClientForUser, registerItem, syncItem, enrichInstitution, externalFetchFor };
