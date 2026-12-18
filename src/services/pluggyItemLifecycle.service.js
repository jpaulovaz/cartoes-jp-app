'use strict';

const { createRepository } = require('../pluggy/repository');
const { registerItem } = require('../pluggy/collector');
const { validateUuid, safeError } = require('../pluggy/client');

function institutionName(item) {
  return String(
    item?.institution_display_name ||
    item?.institution_custom_name ||
    item?.institution_name ||
    item?.label ||
    item?.connector_display_name ||
    item?.connector_name ||
    'Instituição Pluggy'
  ).trim() || 'Instituição Pluggy';
}

function createPluggyItemLifecycleService(deps = {}) {
  if (!deps.db && !deps.repository) throw new Error('pluggyItemLifecycle.service requer db ou repository.');

  const repository = deps.repository || createRepository(deps.db);
  const bankAccountService = deps.bankAccountService || null;
  const l5Service = deps.l5Service || null;
  const registerItemFn = typeof deps.registerItem === 'function' ? deps.registerItem : registerItem;
  const clientOptions = deps.clientOptions || {};

  async function handleCreated({ userId, itemId, autoSync = false } = {}) {
    const safeUserId = Number(userId || 0);
    const safeItemId = validateUuid(itemId);
    if (!safeUserId) throw new Error('WEBHOOK_USER_INVALID');

    const existing = repository.getItem(safeUserId, safeItemId);
    if (existing) {
      return {
        action: 'already_registered',
        itemId: safeItemId,
        item: existing,
        institution: institutionName(existing),
        syncPerformed: false,
        syncRunId: null
      };
    }

    const registered = await registerItemFn(repository, safeUserId, safeItemId, clientOptions);
    let bankDiscovery = null;
    if (bankAccountService && typeof bankAccountService.discoverAccounts === 'function') {
      bankDiscovery = bankAccountService.discoverAccounts(
        safeUserId,
        safeItemId,
        registered.accounts || [],
        registered.metadataWarning ? { error: registered.metadataWarning } : {}
      );
    }

    let sync = null;
    let syncError = null;
    if (autoSync && l5Service && typeof l5Service.syncAndReconcile === 'function') {
      try {
        sync = await l5Service.syncAndReconcile(safeUserId, safeItemId, { triggerKind: 'webhook_created' });
      } catch (error) {
        syncError = safeError(error);
      }
    }

    const item = repository.getItem(safeUserId, safeItemId);
    return {
      action: 'registered',
      itemId: safeItemId,
      item,
      institution: institutionName(item),
      bankDiscovery,
      sync,
      syncError,
      syncPerformed: !!sync,
      syncRunId: Number(sync?.runId || 0) || null
    };
  }

  function handleDeleted({ userId, itemId } = {}) {
    const safeUserId = Number(userId || 0);
    const safeItemId = validateUuid(itemId);
    if (!safeUserId) throw new Error('WEBHOOK_USER_INVALID');

    const existing = repository.getItem(safeUserId, safeItemId);
    if (!existing) {
      return {
        action: 'not_registered',
        itemId: safeItemId,
        item: null,
        institution: 'Instituição Pluggy'
      };
    }

    repository.markItemRemoteDeleted(safeUserId, safeItemId);
    if (bankAccountService && typeof bankAccountService.handleItemRemoved === 'function') {
      bankAccountService.handleItemRemoved(safeUserId, safeItemId);
    }

    const item = repository.getItem(safeUserId, safeItemId);
    return {
      action: 'deactivated',
      itemId: safeItemId,
      item,
      institution: institutionName(item || existing)
    };
  }

  return { handleCreated, handleDeleted };
}

module.exports = { createPluggyItemLifecycleService, institutionName };
