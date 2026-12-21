'use strict';

// O href persistido e apenas uma pista historica. A abertura da notificacao
// consulta novamente o recurso, o proprietario e o estado atual.
function safeInternalHref(href) {
  const value = String(href || '').trim();
  if (!value.startsWith('/') || value.startsWith('//') || /[\\\r\n\t\0]/.test(value) || /%(?:2f|5c|0a|0d)/i.test(value)) return null;
  const path = value.split(/[?#]/, 1)[0];
  if (path === '/month' || /^\/sharing(?:\/|$)/.test(path) || /^\/notifications(?:\/|$)/.test(path)) return null;
  if (/^\/month\//.test(path) || /^\/detalhamento\//.test(path)) {
    if (!/^\/(?:month|detalhamento)\/\d{4}\/(0?[1-9]|1[0-2])$/.test(path)) return null;
  }
  // Nao converter arbitrariamente links antigos em rotas administrativas ou POST.
  if (!/^\/(?:geral|detalhamento|month|summary|people|pluggy|import|settings|cards|cards-overview|bank-account|analytics)(?:[/?#]|$)/.test(value)) return null;
  return value;
}
function validMonthHref(year, month, suffix = '') {
  const y = Number(year), m = Number(month);
  return Number.isInteger(y) && y >= 2000 && y <= 2200 && Number.isInteger(m) && m >= 1 && m <= 12
    ? `/month/${y}/${m}${suffix}` : null;
}
function itemIdFromHref(href) {
  const match = String(href || '').match(/^\/pluggy\/items\/([^/?#]+)/);
  if (!match) return null;
  try { return decodeURIComponent(match[1]); } catch { return null; }
}
function createNotificationNavigationService({ repository }) {
  if (!repository) throw new Error('NOTIFICATION_NAVIGATION_REPOSITORY_REQUIRED');
  const noAction = (reason = 'informative') => ({ href: null, reason });
  const actionable = (href) => href ? { href, reason: 'available' } : noAction('invalid_destination');

  function resolve(notification, userId) {
    if (!notification || !Number(userId) || Number(notification.user_id) !== Number(userId)) return noAction('unauthorized');
    const type = String(notification.type || '').trim();
    const href = safeInternalHref(notification.href);
    const relatedId = Number(notification.related_id || 0);

    // A compra foi retirada/um reenvio foi decidido: nao ha mais decisao a abrir.
    if (type === 'purchase_share_removed' || type === 'purchase_share_resend_answer') return noAction();

    if (type.startsWith('purchase_share_') || type === 'purchase_shares_received') {
      const p = relatedId > 0 ? repository.getProjectionForUser(relatedId, userId) : null;
      if (!p) return noAction('no_longer_available');
      if (type === 'purchase_share_duplicate') {
        return Number(p.recipient_user_id) === Number(userId) && p.state === 'duplicate_pending'
          ? actionable(`/sharing/duplicates/${p.id}`) : noAction('resolved');
      }
      if (type === 'purchase_share_contested' || type === 'purchase_share_resend') {
        const kind = type === 'purchase_share_contested' ? 'contest' : 'resend';
        const expectedOwner = kind === 'contest' ? p.owner_user_id : p.recipient_user_id;
        const originalGroupHref = `/sharing/${kind === 'contest' ? 'contests' : 'resends'}/${encodeURIComponent(p.contest_group_id || '')}`;
        return Number(expectedOwner) === Number(userId)
          && p.contest_group_id && String(notification.href || '').split('?', 1)[0] === originalGroupHref
          && repository.hasPendingGroup(userId, p.contest_group_id, kind)
          ? actionable(`/sharing/${kind === 'contest' ? 'contests' : 'resends'}/${encodeURIComponent(p.contest_group_id)}`)
          : noAction('resolved');
      }
      if (type === 'purchase_share_received' || type === 'purchase_shares_received') {
        if (Number(p.recipient_user_id) !== Number(userId) || p.state !== 'active' || !p.recipient_txn_id) return noAction('no_longer_available');
        const txn = repository.getOwnedTransaction(p.recipient_txn_id, userId);
        return txn ? actionable(validMonthHref(txn.resolved_year, txn.resolved_month)) : noAction('no_longer_available');
      }
      if (type === 'purchase_share_closed_month') {
        if (Number(p.recipient_user_id) !== Number(userId) || p.state !== 'projection_pending_closed_month') return noAction('resolved');
        const txn = repository.getOwnedTransaction(p.owner_txn_id, p.owner_user_id);
        return txn ? actionable(validMonthHref(txn.resolved_year, txn.resolved_month)) : noAction('no_longer_available');
      }
      return noAction('no_longer_available');
    }

    if (type === 'friend_request') {
      const row = relatedId > 0 ? repository.getFriendRequest(relatedId, userId) : null;
      return row?.status === 'pending' ? actionable(`/people?friendRequest=${row.id}`) : noAction('resolved');
    }
    if (type === 'friendship_update') return actionable('/people');

    if (type === 'statement_import_job_ready') {
      const job = relatedId > 0 ? repository.getStatementImportJob(relatedId, userId) : null;
      return job && ['review_ready','review_warn'].includes(String(job.status))
        ? actionable(`/import/pdf/jobs/${job.id}/review`) : noAction('resolved');
    }

    if (type === 'purchase_unassigned_new' || type === 'purchase_unassigned_reminder') {
      const txn = repository.getOpenUnassignedTransaction(userId, relatedId > 0 ? relatedId : null);
      return txn ? actionable(validMonthHref(txn.resolved_year, txn.resolved_month, '?f_allocated=nao')) : noAction('resolved');
    }

    if (type === 'pluggy_duplicate_review' || type === 'pluggy_duplicate_reminder') {
      return repository.countOpenPluggyDuplicates(userId) > 0 ? actionable('/pluggy?duplicidades=1') : noAction('resolved');
    }
    if (type === 'pluggy_item_deleted' || type === 'pluggy_shared_removed') return noAction();
    if (type.startsWith('pluggy_')) {
      const itemId = itemIdFromHref(notification.href);
      if (itemId) {
        const item = repository.getPluggyItem(userId, itemId);
        if (!item || String(item.remote_status || '').toLowerCase() === 'deleted') return noAction('no_longer_available');
        return actionable(href);
      }
      // Avisos de compartilhamento sem item especifico usam a central Pluggy.
      if (type === 'pluggy_share_invite' || type === 'pluggy_share_update' || type.startsWith('pluggy_shared_') || type === 'pluggy_bank_update') {
        return actionable(href && !/^\/month\//.test(href) ? href : '/pluggy');
      }
      return actionable(href);
    }

    // Tipos restantes com paginas estaveis (vencimentos, datas, configuracoes).
    // Links antigos quebrados/externos nao sao navegaveis.
    return actionable(href);
  }

  return { resolve };
}
module.exports = { createNotificationNavigationService, safeInternalHref, validMonthHref };
