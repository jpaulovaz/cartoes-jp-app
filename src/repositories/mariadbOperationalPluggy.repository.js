'use strict';
// M2-C: MariaDB-only, read-only and user-scoped Pluggy inventory. No remote
// API, webhooks, category mutation, credential disclosure or implicit sync.
const { assertPersistenceContract } = require('../persistence/contracts');
const { positiveId } = require('./mariadbOperationalAuth.repository');

function pluggyItemId(value) {
  const text=String(value??'');
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,119}$/.test(text))
    throw Error('M2C_PLUGGY_ITEM_ID_INVALID');
  return text;
}
function createMariaDbOperationalPluggyRepository({persistence}={}) {
  const db=assertPersistenceContract(persistence);
  if(db.engine!=='mariadb')throw Error('M2C_PLUGGY_MARIADB_REQUIRED');
  const user=positiveId;
  return Object.freeze({
    async items(userId) {
      return db.queryAll(`SELECT i.item_id,i.label,i.institution_name,i.institution_custom_name,
          i.remote_status,i.execution_status,i.consent_expires_at,i.last_checked_at,
          i.last_success_at,i.auto_sync_enabled,i.next_sync_at,
          (SELECT COUNT(*) FROM pluggy_accounts a WHERE a.user_id=i.user_id
            AND a.item_id=i.item_id) AS accounts_count,
          (SELECT COUNT(*) FROM pluggy_transactions t WHERE t.user_id=i.user_id
            AND t.item_id=i.item_id) AS transactions_count,
          (SELECT COUNT(*) FROM pluggy_bills b WHERE b.user_id=i.user_id
            AND b.item_id=i.item_id) AS bills_count
        FROM pluggy_items i WHERE i.user_id=?
        ORDER BY i.updated_at DESC,i.item_id LIMIT 40`,[user(userId)]);
    },
    async item(userId,itemId) {
      return db.queryOne(`SELECT item_id,label,institution_name,institution_custom_name,
          remote_status,execution_status,consent_expires_at,last_checked_at,
          last_success_at,auto_sync_enabled,next_sync_at
        FROM pluggy_items WHERE user_id=? AND item_id=?`,[user(userId),pluggyItemId(itemId)]);
    },
    async accounts(userId,itemId) {
      return db.queryAll(`SELECT account_id,name,last4,brand,account_status,level,
          CAST(available_credit_limit_cents AS CHAR) AS available_credit_limit_cents
        FROM pluggy_accounts WHERE user_id=? AND item_id=?
        ORDER BY name,account_id LIMIT 80`,[user(userId),pluggyItemId(itemId)]);
    },
    async transactions(userId,itemId) {
      return db.queryAll(`SELECT account_id,transaction_id,transaction_date,description,
          CAST(amount_cents AS CHAR) AS amount_cents,type,status,
          category_name,category_id,card_last4,forecast_month
        FROM pluggy_transactions WHERE user_id=? AND item_id=?
        ORDER BY transaction_date DESC,transaction_id DESC LIMIT 80`,[user(userId),pluggyItemId(itemId)]);
    },
    async bills(userId,itemId) {
      return db.queryAll(`SELECT account_id,bill_id,due_date,closing_date,
          CAST(total_cents AS CHAR) AS total_cents
        FROM pluggy_bills WHERE user_id=? AND item_id=?
        ORDER BY due_date DESC,bill_id DESC LIMIT 40`,[user(userId),pluggyItemId(itemId)]);
    },
    async bankAccounts(userId,itemId) {
      return db.queryAll(`SELECT account_id,name,subtype,number_last4,currency_code,
          enabled,remote_present,
          CAST(balance_cents AS CHAR) AS balance_cents,
          CAST(automatically_invested_balance_cents AS CHAR) AS automatically_invested_balance_cents,
          last_success_at
        FROM pluggy_bank_accounts WHERE user_id=? AND item_id=?
        ORDER BY name,account_id LIMIT 40`,[user(userId),pluggyItemId(itemId)]);
    },
    async bankTransactions(userId,itemId) {
      return db.queryAll(`SELECT account_id,transaction_id,transaction_date,description,
          CAST(amount_cents AS CHAR) AS amount_cents,status,category_name,
          is_credit_card_payment,is_self_transfer
        FROM pluggy_bank_transactions WHERE user_id=? AND item_id=?
        ORDER BY transaction_date DESC,transaction_id DESC LIMIT 60`,[user(userId),pluggyItemId(itemId)]);
    },
    async runs(userId,itemId) {
      return db.queryAll(`SELECT id,status,started_at,finished_at,trigger_kind,
          accounts_count,bills_count,transactions_count,pages_count,
          imported_count,updated_count,confirmed_count,removed_count,review_count
        FROM pluggy_sync_runs WHERE user_id=? AND item_id=?
        ORDER BY started_at DESC,id DESC LIMIT 20`,[user(userId),pluggyItemId(itemId)]);
    },
    async webhookEvents(userId,itemId) {
      return db.queryAll(`SELECT event_name,received_at,last_received_at,
          delivery_count,processing_status
        FROM pluggy_webhook_events WHERE user_id=? AND item_id=?
        ORDER BY received_at DESC,id DESC LIMIT 20`,[user(userId),pluggyItemId(itemId)]);
    },
    // Preflight candidates only. Does not claim, schedule, execute or
    // synchronize any item. An actual multi-instance scheduler is still gated.
    async dueCandidates(userId, now=new Date().toISOString()) {
      if(typeof now!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(now))
        throw Error('M2C_PLUGGY_TIME_INVALID');
      return db.queryAll(`SELECT i.item_id,i.label,i.next_sync_at
        FROM pluggy_items i
        JOIN pluggy_credentials c ON c.user_id=i.user_id AND c.enabled=1
        WHERE i.user_id=? AND i.auto_sync_enabled=1
          AND i.next_sync_at IS NOT NULL AND i.next_sync_at<=?
        ORDER BY i.next_sync_at,i.item_id LIMIT 30`,[user(userId),now]);
    }
  });
}
module.exports={createMariaDbOperationalPluggyRepository,pluggyItemId};
