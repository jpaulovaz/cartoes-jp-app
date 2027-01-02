'use strict';
const { encryptSecret, decryptSecret } = require('./crypto');
const { compactSpaces, normalizePluggyDisplayText, normalizeInstitutionDisplayText, connectionMetadata } = require('./display');
const { characterize } = require('./preview-l3');
const { createCompetenceResolver } = require('./competence-l79');
const ISO = () => new Date().toISOString();
const {createRemoteIdBridge}=require('./remote-id-bridge');
const {holderType}=require('./card-identity');
const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;
function cents(amount) {
  if (amount === null || amount === undefined || amount === '') return null;
  const n = Number(amount);
  if (!Number.isFinite(n) || Math.abs(n) > 1e12) throw new Error('Valor financeiro invalido no retorno da Pluggy.');
  return Math.round((n + Number.EPSILON) * 100);
}
function shortText(value, max = 160) { return String(value ?? '').trim().slice(0, max); }
function last4(value) {
  const digits = String(value ?? '').replace(/\D/g, '');
  return digits ? digits.slice(-4) : '';
}
function isoOrNull(value) { return value ? shortText(value, 40) : null; }
function dayFromIso(value) {
  const match = String(value || '').match(/^\d{4}-\d{2}-(\d{2})/);
  const day = match ? Number(match[1]) : 0;
  return day >= 1 && day <= 31 ? day : null;
}
function pickCurrentBill(bills = []) {
  const today = new Date().toISOString().slice(0, 10);
  const rows = (bills || []).map(bill => ({ bill, key: String(bill?.dueDate || bill?.billClosingDate || '').slice(0, 10) })).filter(row => /^\d{4}-\d{2}-\d{2}$/.test(row.key));
  const future = rows.filter(row => row.key >= today).sort((a, b) => a.key.localeCompare(b.key));
  if (future.length) return future[0].bill;
  rows.sort((a, b) => b.key.localeCompare(a.key));
  return rows[0]?.bill || null;
}
function createRepository(db) {
  const tableExistsCache = new Map();
  const tableColumnsCache = new Map();
  function tableExists(name) {
    const key = String(name || '');
    if (!tableExistsCache.has(key)) {
      tableExistsCache.set(key, !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(key));
    }
    return tableExistsCache.get(key);
  }
  function tableColumns(name) {
    const key = String(name || '');
    if (!tableColumnsCache.has(key)) {
      const safe = key.replaceAll('"', '""');
      tableColumnsCache.set(key, tableExists(key) ? new Set(db.prepare(`PRAGMA table_info("${safe}")`).all().map(row => row.name)) : new Set());
    }
    return tableColumnsCache.get(key);
  }

  function getRemoteBridge(userId,itemId){return createRemoteIdBridge(db,userId,itemId);}
  function credentialsStatus(userId) {
    const r = db.prepare('SELECT user_id, client_id, enabled, updated_at FROM pluggy_credentials WHERE user_id=?').get(userId);
    return r ? { configured: true, enabled: !!r.enabled, clientSuffix: String(r.client_id).slice(-5), updatedAt: r.updated_at } : { configured: false, enabled: false };
  }
  function privateCredentials(userId, env = process.env) {
    const row = db.prepare('SELECT * FROM pluggy_credentials WHERE user_id=? AND enabled=1').get(userId);
    if (!row) throw new Error('CREDENTIALS_NOT_CONFIGURED');
    return { clientId: row.client_id, clientSecret: decryptSecret(row.encrypted_secret, userId, env) };
  }
  function saveCredentials(userId, clientId, clientSecret, env) {
    const encrypted = encryptSecret(clientSecret, userId, env);
    const now = ISO();
    db.prepare(`INSERT INTO pluggy_credentials(user_id,client_id,encrypted_secret,enabled,created_at,updated_at)
      VALUES (?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET client_id=excluded.client_id,
      encrypted_secret=excluded.encrypted_secret,enabled=1,updated_at=excluded.updated_at`)
      .run(userId, clientId, encrypted, 1, now, now);
  }
  function setEnabled(userId, enabled) {
    return db.prepare('UPDATE pluggy_credentials SET enabled=?, updated_at=? WHERE user_id=?').run(enabled ? 1 : 0, ISO(), userId).changes;
  }
  function removeCredentials(userId) {
    // Removing API credentials is deliberately non-destructive: local connections,
    // imported purchases, financial provenance and sharing history remain intact.
    // Without a credentials row the scheduler cannot query Pluggy until the user
    // validates a new Client ID / Client Secret pair.
    return db.prepare('DELETE FROM pluggy_credentials WHERE user_id=?').run(userId).changes;
  }
  function decorateItem(row) {
    if (!row) return row;
    const automatic = normalizeInstitutionDisplayText(row.institution_name || row.institution_legal_name || '');
    const manual = normalizeInstitutionDisplayText(row.institution_manual_friendly_name || row.institution_manual_legal_name || '');
    const custom = compactSpaces(row.institution_custom_name || '');
    const official = manual || automatic;
    return {
      ...row,
      external_item_id: row.remote_item_id || row.item_id,
      institution_auto_display_name: automatic || 'Instituição não identificada',
      institution_official_display_name: official || 'Instituição não identificada',
      institution_display_name: custom || official || 'Instituição não identificada',
      institution_name_is_custom: !!custom,
      institution_identity_is_manual: !!manual,
      institution_effective_logo_url: compactSpaces(row.institution_manual_logo_url || row.institution_logo_url || ''),
      owner_display_name: normalizePluggyDisplayText(row.owner_name || ''),
      connector_display_name: normalizePluggyDisplayText(row.connector_name || '')
    };
  }
  function listItems(userId) {
    return db.prepare(`SELECT *,
      (SELECT COUNT(*) FROM pluggy_accounts a WHERE a.user_id=i.user_id AND a.item_id=i.item_id) AS accounts_count,
      (SELECT COUNT(*) FROM pluggy_transactions t WHERE t.user_id=i.user_id AND t.item_id=i.item_id) AS transactions_count,
      (SELECT COUNT(*) FROM pluggy_bills b WHERE b.user_id=i.user_id AND b.item_id=i.item_id) AS bills_count
      FROM pluggy_items i WHERE user_id=? ORDER BY created_at DESC`).all(userId).map(decorateItem);
  }
  function getItem(userId, itemId) {
    return decorateItem(db.prepare('SELECT * FROM pluggy_items WHERE user_id=? AND item_id=?').get(userId, itemId));
  }
  function findCurrentItemByRemoteId(userId, remoteItemId) {
    if (!tableColumns('pluggy_items').has('remote_item_id')) return getItem(userId,remoteItemId);
    return decorateItem(db.prepare(`SELECT * FROM pluggy_items
      WHERE user_id=? AND (remote_item_id=? OR (remote_item_id IS NULL AND item_id=?))
      LIMIT 1`).get(userId, remoteItemId, remoteItemId));
  }
  function wasRetiredRemoteItem(userId,remoteId) {
    if(!tableExists('pluggy_item_id_change_history'))return false;
    const hit=db.prepare(`SELECT 1 FROM pluggy_item_id_change_history h
      WHERE h.user_id=? AND (h.previous_remote_item_id=? OR h.new_remote_item_id=?)
      AND EXISTS (SELECT 1 FROM pluggy_items i WHERE i.user_id=h.user_id AND i.item_id=h.local_item_id
        AND COALESCE(i.remote_item_id,i.item_id)<>?) LIMIT 1`)
      .get(userId,remoteId,remoteId,remoteId);
    return !!hit;
  }
  function addItem(userId, itemId, labelOrItem, itemOrAccounts, maybeAccounts) {
    // The stable local ID cannot be registered again as an active remote ID
    // after it has been replaced; a late item/created event must not restore it.
    if(wasRetiredRemoteItem(userId,itemId))throw Object.assign(new Error('ITEM_ALREADY_LINKED'),{code:'ITEM_ALREADY_LINKED'});
    const formerLocal = getItem(userId, itemId);
    if (formerLocal?.remote_item_id && formerLocal.remote_item_id !== itemId) {
      throw Object.assign(new Error('ITEM_ALREADY_LINKED'), { code:'ITEM_ALREADY_LINKED' });
    }
    const existingRemote = findCurrentItemByRemoteId(userId, itemId);
    if (existingRemote && existingRemote.item_id !== itemId) {
      throw Object.assign(new Error('ITEM_ALREADY_LINKED'), { code:'ITEM_ALREADY_LINKED' });
    }
    const legacy = typeof labelOrItem !== 'object' || labelOrItem === null || Array.isArray(labelOrItem);
    const legacyLabel = legacy ? shortText(labelOrItem, 80) : '';
    const item = legacy ? itemOrAccounts : labelOrItem;
    const accountRows = legacy ? (Array.isArray(maybeAccounts) ? maybeAccounts : []) : (Array.isArray(itemOrAccounts) ? itemOrAccounts : []);
    const metadata = connectionMetadata(accountRows);
    const institutionName = shortText(metadata.institutionName, 100);
    const ownerName = shortText(metadata.ownerName, 160);
    const label = institutionName || legacyLabel || 'Instituição não identificada';
    const now = ISO();
    db.prepare(`INSERT INTO pluggy_items(user_id,item_id,label,connector_name,institution_name,owner_name,connector_image_url,remote_status,execution_status,consent_expires_at,remote_updated_at,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(user_id,item_id) DO UPDATE SET
      label=CASE WHEN excluded.institution_name<>'' THEN excluded.label ELSE pluggy_items.label END, connector_name=excluded.connector_name,
      institution_name=CASE WHEN excluded.institution_name<>'' THEN excluded.institution_name ELSE pluggy_items.institution_name END,
      owner_name=CASE WHEN excluded.owner_name<>'' THEN excluded.owner_name ELSE pluggy_items.owner_name END,
      connector_image_url=CASE WHEN excluded.connector_image_url<>'' THEN excluded.connector_image_url ELSE pluggy_items.connector_image_url END,
      remote_status=excluded.remote_status, execution_status=excluded.execution_status,
      consent_expires_at=excluded.consent_expires_at, remote_updated_at=excluded.remote_updated_at, updated_at=excluded.updated_at`)
      .run(userId, itemId, label, shortText(item?.connector?.name, 100), institutionName, ownerName,
        shortText(item?.connector?.imageUrl, 1000), shortText(item?.status, 40), shortText(item?.executionStatus, 50),
        isoOrNull(item?.consentExpiresAt), isoOrNull(item?.lastUpdatedAt), now, now);
  }
  function beginRun(userId, itemId, triggerKind = 'manual') {
    const now = ISO();
    return db.transaction(() => {
      // A replacement worker must not race a new snapshot while it validates
      // and commits the account / transaction alias mappings.
      if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_item_replacement_operations'").get()&&
        db.prepare("SELECT 1 FROM pluggy_item_replacement_operations WHERE user_id=? AND local_item_id=? AND status IN ('queued','validating','backing_up','committing') LIMIT 1").get(userId,itemId))return null;
      // A killed PM2 process must not leave a permanent lock.
      db.prepare(`UPDATE pluggy_sync_runs SET status='ABANDONED', finished_at=?
        WHERE user_id=? AND item_id=? AND status='RUNNING' AND started_at < ?`)
        .run(now, userId, itemId, new Date(Date.now() - 25 * 60 * 1000).toISOString());
      const busy = db.prepare(`SELECT id FROM pluggy_sync_runs WHERE user_id=? AND item_id=? AND status='RUNNING' LIMIT 1`).get(userId, itemId);
      if (busy) return null;
      const hasTrigger = tableColumns('pluggy_sync_runs').has('trigger_kind');
      const r = hasTrigger
        ? db.prepare('INSERT INTO pluggy_sync_runs(user_id,item_id,status,started_at,trigger_kind) VALUES (?,?,?,?,?)').run(userId,itemId,'RUNNING',now,String(triggerKind||'manual').slice(0,20))
        : db.prepare('INSERT INTO pluggy_sync_runs(user_id,item_id,status,started_at) VALUES (?,?,?,?)').run(userId,itemId,'RUNNING',now);
      return Number(r.lastInsertRowid);
    })();
  }
  function failRun(userId, itemId, runId, code) {
    const now = ISO();
    db.transaction(() => {
      db.prepare(`UPDATE pluggy_sync_runs SET status='FAILED', finished_at=?, error_code=? WHERE id=? AND user_id=? AND item_id=?`)
        .run(now, shortText(code, 80), runId, userId, itemId);
      db.prepare('UPDATE pluggy_items SET last_checked_at=?, last_error=?, updated_at=? WHERE user_id=? AND item_id=?')
        .run(now, shortText(code, 80), now, userId, itemId);
    })();
  }
  function commitSnapshot(userId, itemId, runId, item, accountEntries, pages, metadataAccounts = [], { deferFinalStatus = false,newHolds=[] } = {}) {
    const now = ISO();
    const remoteItem=getItem(userId,itemId);
    const replacement=!!(remoteItem?.remote_item_id && String(remoteItem.remote_item_id)!==String(itemId) && tableExists('pluggy_item_replacement_legacy'));
    const stagedReplacement=replacement&&(!Number(remoteItem.auto_sync_enabled)||Number(remoteItem.replacement_review_required)===1);
    const markLegacySeen=replacement?db.prepare(`UPDATE pluggy_item_replacement_legacy SET last_seen_run_id=?
      WHERE user_id=? AND local_item_id=? AND kind=? AND local_account_id=? AND local_record_id=?`):null;
    const creditColumns = tableColumns('pluggy_accounts');
    const hasAvailableCreditLimit = creditColumns.has('available_credit_limit_cents');
    const hasCreditLimit = creditColumns.has('credit_limit_cents');
    const hasHolderType = creditColumns.has('holder_type');
    const transactionColumns = tableColumns('pluggy_transactions');
    const hasCategoryMetadata = ['category_name','category_id'].every(name => transactionColumns.has(name));
    const hasMerchantMetadata = ['merchant_cnpj','merchant_name','merchant_business_name'].every(name => transactionColumns.has(name));
    const transactionInsertColumns = [
      'user_id','item_id','account_id','transaction_id','transaction_date','description','amount_cents','type','status','operation_type',
      'card_last4','bill_id','forecast_month','installment_number','total_installments','purchase_date','transaction_datetime','bill_post_date'
    ];
    if (hasCategoryMetadata) transactionInsertColumns.push('category_name','category_id');
    if (hasMerchantMetadata) transactionInsertColumns.push('merchant_cnpj','merchant_name','merchant_business_name');
    const statements = {
      // The optional limits belong to the remote CREDIT Account; a bill's
      // total/balance must never replace either one.
      accounts: (() => {
        const columns = ['user_id','item_id','account_id','name','last4','brand','level','account_status','additional_cards_json'];
        if (hasAvailableCreditLimit) columns.push('available_credit_limit_cents');
        if (hasCreditLimit) columns.push('credit_limit_cents');
        if (hasHolderType) columns.push('holder_type');
        const updates = columns.slice(3).map(name => `${name}=excluded.${name}`).join(',');
        return db.prepare(`INSERT INTO pluggy_accounts(${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})
          ON CONFLICT(user_id,item_id,account_id) DO UPDATE SET ${updates}`);
      })(),
      bills: db.prepare(`INSERT INTO pluggy_bills(user_id,item_id,account_id,bill_id,due_date,closing_date,total_cents) VALUES (?,?,?,?,?,?,?) ON CONFLICT(user_id,item_id,account_id,bill_id) DO UPDATE SET
          due_date=excluded.due_date,closing_date=excluded.closing_date,total_cents=excluded.total_cents`),
      transactions: db.prepare(`INSERT INTO pluggy_transactions(${transactionInsertColumns.join(',')})
        VALUES (${transactionInsertColumns.map(() => '?').join(',')})
        ON CONFLICT(user_id,item_id,account_id,transaction_id) DO UPDATE SET
        ${transactionInsertColumns.filter(c=>!['user_id','item_id','account_id','transaction_id'].includes(c))
          .map(c=>`${c}=excluded.${c}`).join(',')}`)
    };
    const counts = { accounts: 0, bills: 0, transactions: 0 };
    const canSyncCardDays = tableExists('cards') && tableExists('pluggy_account_links');
    db.transaction(() => {
      // Replacing a snapshot is an atomic operation. Partial API fetches never reach here.
      if(replacement){
        // Historical IDs are stable. Never discard rows that were present before
        // an Item replacement merely because the new consent has a shorter window.
        db.prepare(`DELETE FROM pluggy_transactions WHERE user_id=? AND item_id=? AND NOT EXISTS (
          SELECT 1 FROM pluggy_item_replacement_legacy l WHERE l.user_id=pluggy_transactions.user_id
          AND l.local_item_id=pluggy_transactions.item_id AND l.kind='credit'
          AND l.local_account_id=pluggy_transactions.account_id
          AND l.local_record_id=pluggy_transactions.transaction_id)`).run(userId,itemId);
        db.prepare(`DELETE FROM pluggy_bills WHERE user_id=? AND item_id=? AND NOT EXISTS (
          SELECT 1 FROM pluggy_item_replacement_legacy l WHERE l.user_id=pluggy_bills.user_id
          AND l.local_item_id=pluggy_bills.item_id AND l.kind='bill'
          AND l.local_account_id=pluggy_bills.account_id AND l.local_record_id=pluggy_bills.bill_id)`)
          .run(userId,itemId);
        // Old credit accounts remain valid local keys for cards and sharing.
      }else{
        db.prepare('DELETE FROM pluggy_transactions WHERE user_id=? AND item_id=?').run(userId,itemId);
        db.prepare('DELETE FROM pluggy_bills WHERE user_id=? AND item_id=?').run(userId,itemId);
        db.prepare('DELETE FROM pluggy_accounts WHERE user_id=? AND item_id=?').run(userId,itemId);
      }
      for (const entry of accountEntries) {
        const a = entry.account;
        if (!a?.id || a.type !== 'CREDIT' || a.subtype !== 'CREDIT_CARD') {
          throw new Error('Conta de credito invalida no snapshot.');
        }
        const accountId = String(a.id).toLowerCase();
        const extras = (Array.isArray(a.creditData?.additionalCards) ? a.creditData.additionalCards : []).map(c => last4(c.number)).filter(Boolean);
        const accountArgs=[userId, itemId, accountId, shortText(a.name || a.marketingName, 100),
          last4(a.number), shortText(a.creditData?.brand, 50), shortText(a.creditData?.level, 50), shortText(a.creditData?.status, 40), JSON.stringify([...new Set(extras)])];
        if(hasAvailableCreditLimit)accountArgs.push(cents(a.creditData?.availableCreditLimit));
        if(hasCreditLimit)accountArgs.push(cents(a.creditData?.creditLimit));
        if(hasHolderType)accountArgs.push(holderType(a.creditData?.holderType));
        statements.accounts.run(...accountArgs);
        counts.accounts += 1;
        for (const b of entry.bills) {
          if (!b?.id) throw new Error('Fatura sem ID no retorno da Pluggy.');
          statements.bills.run(userId, itemId, accountId, String(b.id).toLowerCase(),
            isoOrNull(b.dueDate), isoOrNull(b.billClosingDate), cents(b.totalAmount));
          counts.bills += 1;
          if(markLegacySeen)markLegacySeen.run(runId,userId,itemId,'bill',accountId,String(b.id).toLowerCase());
        }
        const currentBill = pickCurrentBill(entry.bills);
        if (currentBill && canSyncCardDays && !stagedReplacement) {
          const dueDay = dayFromIso(currentBill.dueDate);
          const closeDay = dayFromIso(currentBill.billClosingDate);
          if (dueDay || closeDay) {
            db.prepare(`UPDATE cards
              SET due_day=COALESCE(due_day, ?), close_day=COALESCE(close_day, ?)
              WHERE user_id=? AND id=(
                SELECT card_id FROM pluggy_account_links
                WHERE user_id=? AND item_id=? AND account_id=? AND card_id IS NOT NULL
                LIMIT 1
              )`).run(dueDay, closeDay, userId, userId, itemId, accountId);
          }
        }
        for (const t of entry.transactions) {
          if (!t?.id || t.accountId !== a.id || !Number.isFinite(Number(t.amount))) {
            throw new Error('Transacao sem identificador, valor ou com conta divergente.');
          }
          const m = t.creditCardMetadata || {};
          const month = monthPattern.test(String(m.billForecastDate || '')) ? m.billForecastDate : null;
          const transactionArgs = [userId, itemId, accountId, String(t.id).toLowerCase(),
            isoOrNull(t.date), shortText(t.description, 250), cents(t.amount), shortText(t.type, 20),
            shortText(t.status, 20), shortText(t.operationType, 80), last4(m.cardNumber),
            m.billId ? String(m.billId).toLowerCase() : null, month,
            Number.isInteger(m.installmentNumber) ? m.installmentNumber : null,
            Number.isInteger(m.totalInstallments) ? m.totalInstallments : null,
            isoOrNull(m.purchaseDate), isoOrNull(m.transactionDateTime), isoOrNull(m.billPostDate)];
          if (hasCategoryMetadata) {
            const categoryName = shortText(t.category, 120);
            const categoryId = shortText(t.categoryId, 40);
            transactionArgs.push(categoryName || null, categoryId || null);
          }
          if (hasMerchantMetadata) {
            const merchant = t.merchant && typeof t.merchant === 'object' ? t.merchant : {};
            transactionArgs.push(
              shortText(merchant.cnpj || merchant.taxId || merchant.document, 24),
              shortText(merchant.name, 180),
              shortText(merchant.businessName || merchant.legalName, 180)
            );
          }
          statements.transactions.run(...transactionArgs);
          counts.transactions += 1;
          if(markLegacySeen)markLegacySeen.run(runId,userId,itemId,'credit',accountId,String(t.id).toLowerCase());
        }
      }
      if(replacement&&newHolds.length){
        const holdInsert=db.prepare(`INSERT OR IGNORE INTO pluggy_item_replacement_holds
          (user_id,local_item_id,remote_account_id,remote_transaction_id,kind,reason,change_history_id,
            created_at,transaction_date,amount_cents,description,status)
          VALUES (?,?,?,?,?,?,?, ?,?,?,?,?)`);
        const history=db.prepare(`SELECT id FROM pluggy_item_id_change_history WHERE user_id=? AND local_item_id=?
          ORDER BY id DESC LIMIT 1`).get(userId,itemId);
        if(!history)throw new Error('REPLACEMENT_HISTORY_MISSING');
        let added=0;
        for(const h of newHolds)added+=holdInsert.run(userId,itemId,h.remoteAccountId,h.remoteTransactionId,
          h.kind,h.reason,history.id,now,h.transactionDate,h.amountCents,h.description,h.status).changes;
        // Holds remain auditable, but the native import flow reviews each
        // historical row. Do not globally suspend future transactions.
        void added;
      }
      const metadata = connectionMetadata(metadataAccounts);
      const institutionName = shortText(metadata.institutionName, 100);
      const ownerName = shortText(metadata.ownerName, 160);
      db.prepare(`UPDATE pluggy_items SET label=CASE WHEN ?<>'' THEN ? ELSE label END, connector_name=?,
        institution_name=CASE WHEN ?<>'' THEN ? ELSE institution_name END,
        owner_name=CASE WHEN ?<>'' THEN ? ELSE owner_name END, connector_image_url=?, remote_status=?, execution_status=?,
        consent_expires_at=?, remote_updated_at=?, last_checked_at=?, last_success_at=?, last_error=NULL, updated_at=?
        WHERE user_id=? AND item_id=?`)
        .run(institutionName, institutionName, shortText(item.connector?.name, 100),
          institutionName, institutionName, ownerName, ownerName, shortText(item.connector?.imageUrl, 1000),
          shortText(item.status, 40), shortText(item.executionStatus, 50),
          isoOrNull(item.consentExpiresAt), isoOrNull(item.lastUpdatedAt), now, now, now, userId, itemId);
      db.prepare(`UPDATE pluggy_sync_runs SET status=?,finished_at=?,accounts_count=?,bills_count=?,
        transactions_count=?,pages_count=? WHERE id=? AND user_id=? AND item_id=?`)
        .run(deferFinalStatus ? 'RUNNING' : 'SUCCESS', deferFinalStatus ? null : now,
          counts.accounts, counts.bills, counts.transactions, pages, runId, userId, itemId);
    })();
    return counts;
  }
  function listAccounts(userId, itemId) {
    const accounts = db.prepare('SELECT * FROM pluggy_accounts WHERE user_id=? AND item_id=? ORDER BY name').all(userId, itemId);
    return accounts.map(a => ({ ...a,
      display_name: normalizePluggyDisplayText(a.name || ''),
      display_level: normalizePluggyDisplayText(a.level || ''),
      additionalCards: JSON.parse(a.additional_cards_json || '[]')
    }));
  }
  function listBills(userId, itemId) {
    return db.prepare(`SELECT b.*, a.name AS account_name FROM pluggy_bills b
      JOIN pluggy_accounts a ON a.user_id=b.user_id AND a.item_id=b.item_id AND a.account_id=b.account_id
      WHERE b.user_id=? AND b.item_id=? ORDER BY b.due_date DESC LIMIT 24`).all(userId, itemId);
  }
  function stats(userId, itemId) {
    const statuses = db.prepare('SELECT status,COUNT(*) count FROM pluggy_transactions WHERE user_id=? AND item_id=? GROUP BY status').all(userId, itemId);
    const cards = db.prepare(`SELECT account_id, card_last4, COUNT(*) count FROM pluggy_transactions
      WHERE user_id=? AND item_id=? GROUP BY account_id,card_last4 ORDER BY count DESC`).all(userId, itemId);
    const total = statuses.reduce((sum, a) => sum + Number(a.count), 0);
    return { statuses, cards, total };
  }
  function movements(userId, itemId, filters = {}) {
    const page = Math.max(1, Math.min(1000, Number.parseInt(filters.page, 10) || 1));
    let where = 'WHERE t.user_id=? AND t.item_id=?';
    const args = [userId, itemId];
    const clean = value => String(value ?? '').trim();
    const parseMoneyCents = value => {
      const raw = clean(value).replace(/\s/g, '').replace(/\.(?=\d{3}(?:\D|$))/g, '').replace(',', '.');
      if (!raw) return null;
      const n = Number(raw);
      return Number.isFinite(n) ? Math.round(n * 100) : null;
    };
    const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(clean(value));
    if (filters.status && ['PENDING', 'POSTED'].includes(filters.status)) { where += ' AND t.status=?'; args.push(filters.status); }
    if (filters.month && monthPattern.test(filters.month)) { where += ' AND t.forecast_month=?'; args.push(filters.month); }
    if (filters.card && /^\d{4}$/.test(filters.card)) { where += ' AND t.card_last4=?'; args.push(filters.card); }
    if (filters.account) { where += ' AND t.account_id=?'; args.push(clean(filters.account)); }
    if (filters.q) { where += ' AND LOWER(COALESCE(t.description,\'\')) LIKE ?'; args.push(`%${clean(filters.q).toLowerCase()}%`); }
    if (validDate(filters.date_from)) { where += ' AND substr(COALESCE(t.purchase_date,t.transaction_date),1,10)>=?'; args.push(clean(filters.date_from)); }
    if (validDate(filters.date_to)) { where += ' AND substr(COALESCE(t.purchase_date,t.transaction_date),1,10)<=?'; args.push(clean(filters.date_to)); }
    const minCents = parseMoneyCents(filters.amount_min);
    const maxCents = parseMoneyCents(filters.amount_max);
    if (minCents !== null) { where += ' AND ABS(t.amount_cents)>=?'; args.push(Math.abs(minCents)); }
    if (maxCents !== null) { where += ' AND ABS(t.amount_cents)<=?'; args.push(Math.abs(maxCents)); }

    const hasSeen = tableExists('pluggy_seen_transactions');
    const hasLinks = tableExists('pluggy_financial_links');
    const hasPolicies = tableExists('pluggy_import_policies');
    const hasReview = tableExists('pluggy_review_decisions');
    const hasAccountLinks = tableExists('pluggy_account_links');
    const hasCards = tableExists('cards');
    const hasEndings = tableExists('pluggy_card_endings');
    const hasBills = tableExists('pluggy_bills');
    const hasBaseline = tableExists('pluggy_import_baseline');
    const hasDuplicates = tableExists('pluggy_duplicate_cases');
    const hasClosedMonths = tableExists('closed_months');

    if (hasSeen && validDate(filters.seen_from)) { where += ' AND substr(s.first_seen_at,1,10)>=?'; args.push(clean(filters.seen_from)); }
    if (hasSeen && validDate(filters.seen_to)) { where += ' AND substr(s.first_seen_at,1,10)<=?'; args.push(clean(filters.seen_to)); }
    const runId = Number.parseInt(filters.run, 10);
    if (hasSeen && Number.isInteger(runId) && runId > 0) { where += ' AND s.first_seen_run_id=?'; args.push(runId); }
    if (hasLinks && filters.imported === 'yes') where += " AND l.state='active'";
    if (hasLinks && filters.imported === 'no') where += ' AND l.transaction_id IS NULL';
    if (hasLinks && filters.imported === 'excluded') where += " AND l.state IN ('user_deleted','bank_deleted')";
    if (!hasLinks && ['yes','excluded'].includes(filters.imported)) where += ' AND 1=0';

    const joins = ` FROM pluggy_transactions t
      ${hasSeen ? 'LEFT JOIN pluggy_seen_transactions s ON s.user_id=t.user_id AND s.item_id=t.item_id AND s.account_id=t.account_id AND s.transaction_id=t.transaction_id' : ''}
      ${hasLinks ? 'LEFT JOIN pluggy_financial_links l ON l.user_id=t.user_id AND l.item_id=t.item_id AND l.account_id=t.account_id AND l.transaction_id=t.transaction_id' : ''}
      ${hasAccountLinks ? 'LEFT JOIN pluggy_account_links al ON al.user_id=t.user_id AND al.item_id=t.item_id AND al.account_id=t.account_id' : ''}
      ${hasCards && hasAccountLinks ? 'LEFT JOIN cards c ON c.user_id=t.user_id AND c.id=al.card_id AND COALESCE(c.active,1)=1' : ''}
      ${hasEndings ? 'LEFT JOIN pluggy_card_endings e ON e.user_id=t.user_id AND e.item_id=t.item_id AND e.account_id=t.account_id AND e.last4=t.card_last4' : ''}
      ${hasBills ? 'LEFT JOIN pluggy_bills b ON b.user_id=t.user_id AND b.item_id=t.item_id AND b.account_id=t.account_id AND b.bill_id=t.bill_id' : ''}
      ${hasReview ? 'LEFT JOIN pluggy_review_decisions d ON d.user_id=t.user_id AND d.item_id=t.item_id AND d.account_id=t.account_id AND d.transaction_id=t.transaction_id' : ''}
      ${hasBaseline ? 'LEFT JOIN pluggy_import_baseline base ON base.user_id=t.user_id AND base.item_id=t.item_id AND base.account_id=t.account_id AND base.transaction_id=t.transaction_id' : ''}
      ${hasDuplicates ? "LEFT JOIN pluggy_duplicate_cases dc ON dc.viewer_user_id=t.user_id AND dc.owner_user_id=t.user_id AND dc.item_id=t.item_id AND dc.account_id=t.account_id AND dc.transaction_id=t.transaction_id AND dc.context='owner' AND dc.share_id=0" : ''}`;
    const count = Number(db.prepare(`SELECT COUNT(*) count ${joins} ${where}`).get(...args)?.count || 0);
    const extras = [
      hasSeen ? 's.first_seen_at, s.first_seen_run_id' : 'NULL AS first_seen_at, NULL AS first_seen_run_id',
      hasLinks ? 'l.state AS import_state, l.local_txn_id' : 'NULL AS import_state, NULL AS local_txn_id',
      hasAccountLinks ? 'al.card_id' : 'NULL AS card_id',
      hasCards && hasAccountLinks ? 'c.name AS local_card_name, c.active AS card_active' : 'NULL AS local_card_name, NULL AS card_active',
      hasCards && hasAccountLinks ? 'c.close_day, c.due_day' : 'NULL AS close_day, NULL AS due_day',
      hasEndings ? 'e.classification, e.person_id' : 'NULL AS classification, NULL AS person_id',
      hasBills ? 'b.due_date AS bill_due_date' : 'NULL AS bill_due_date',
      hasReview ? 'd.decision AS review_decision, d.source_digest AS review_digest' : 'NULL AS review_decision, NULL AS review_digest',
      hasBaseline ? 'CASE WHEN base.transaction_id IS NULL THEN 0 ELSE 1 END AS in_baseline' : '0 AS in_baseline',
      hasDuplicates ? 'dc.status AS duplicate_status, dc.decision AS duplicate_decision' : 'NULL AS duplicate_status, NULL AS duplicate_decision'
    ].join(', ');

    const competenceResolver = hasBills ? createCompetenceResolver(db) : null;
    const policy = hasPolicies ? db.prepare('SELECT * FROM pluggy_import_policies WHERE user_id=? AND item_id=?').get(userId, itemId) || null : null;
    const policyFields = hasPolicies ? tableColumns('pluggy_import_policies') : new Set();
    const closedMonths = hasClosedMonths
      ? new Set(db.prepare('SELECT month, year FROM closed_months WHERE user_id=?').all(userId).map((row) => `${Number(row.year || 0)}-${String(Number(row.month || 0)).padStart(2, '0')}`))
      : null;
    const shortReason = reason => ({
      'Compet\u00eancia banc\u00e1ria ausente':'Mês da fatura ausente',
      'Data original da transação ausente; atualize a coleta antes de importar':'Data da transação ausente',
      'Compet\u00eancia diverge da fatura do banco':'Mês da fatura divergente',
      'Conta sem cart\u00e3o ativo vinculado':'Cart\u00e3o n\u00e3o vinculado',
      'Situa\u00e7\u00e3o banc\u00e1ria n\u00e3o reconhecida':'Situa\u00e7\u00e3o banc\u00e1ria n\u00e3o reconhecida',
      'Fatura da origem n\u00e3o localizada':'Fatura n\u00e3o localizada',
      'Final n\u00e3o marcado como Cart\u00e3o de compra':'Final n\u00e3o marcado como cart\u00e3o de compra',
      'Final marcado como ignorado':'Final do cart\u00e3o marcado como ignorado',
      'Final administrativo (n\u00e3o \u00e9 cart\u00e3o de compra)':'Final classificado como administrativo'
    }[reason] || reason);
    function importReason(row, competenceInfo) {
      if (row.import_state === 'active') return '';
      if (row.import_state === 'user_deleted') return 'Exclu\u00edda pelo usu\u00e1rio';
      if (row.import_state === 'bank_deleted') return 'Removida na origem';
      if (row.duplicate_status === 'open') return 'Poss\u00edvel duplicidade \u00b7 aguardando decis\u00e3o';
      if (row.duplicate_status === 'resolved' && row.duplicate_decision === 'keep_existing') return 'Duplicidade rejeitada \u00b7 lan\u00e7amento existente mantido';
      if (row.review_decision === 'ignore') return 'Ignorada pelo usu\u00e1rio';
      if (row.review_decision === 'later') return 'Aguardando an\u00e1lise';
      if (!policy) return 'Importa\u00e7\u00e3o ainda n\u00e3o configurada';
      if (policyFields.has('activated_at') && !policy.activated_at) return 'Importa\u00e7\u00e3o ainda n\u00e3o ativada';
      let characterized = null;
      try {
        characterized = characterize({
          ...row,
          decision: row.review_decision,
          decision_digest: row.review_digest
        }, policy, new Date(), competenceInfo);
      } catch (_) {}
      if (!characterized) return 'Aguardando an\u00e1lise';
      if (!characterized.month && competenceInfo?.reason === 'pending_too_far_after_latest_close')
        return 'Ciclo bancário antigo; aguarda nova fatura da instituição';
      if (!characterized.month && competenceInfo?.reason === 'next_cycle_close_already_reached')
        return 'Próximo fechamento ainda não confirmado pelo banco';
      if (!characterized.month && competenceInfo?.reason === 'bank_closing_pattern_unconfirmed')
        return 'Fechamento bancário ainda não confirmado; aguarda nova fatura';
      if (!characterized.month && competenceInfo?.reason === 'no_bill_cycle')
        return 'Faturas bancárias insuficientes para conciliar';
      if (characterized.month && closedMonths?.has(characterized.month)) return 'Mês fechado';
      if (characterized.kind === 'payment') return 'Pagamento de fatura';
      if (characterized.state === 'outside') return 'Fora do escopo de importa\u00e7\u00e3o';
      if (characterized.state === 'ignored') {
        if (characterized.classification === 'ignored') return 'Final do cart\u00e3o marcado como ignorado';
        if (characterized.classification === 'administrative') return 'Final classificado como administrativo';
        return 'Ignorada pela regra de importa\u00e7\u00e3o';
      }
      if (characterized.state === 'blocked') return shortReason(characterized.reasons?.[0] || 'Transa\u00e7\u00e3o n\u00e3o eleg\u00edvel');
      if (characterized.state === 'selected') return 'Selecionada \u00b7 aguardando importa\u00e7\u00e3o';
      if (characterized.state === 'ready') return 'Eleg\u00edvel \u00b7 aguardando importa\u00e7\u00e3o';
      if (characterized.state === 'review') return 'Aguardando an\u00e1lise';
      return shortReason(characterized.reasons?.[0] || 'Aguardando an\u00e1lise');
    }

    const rows = db.prepare(`SELECT t.*, ${extras}
      ${joins} ${where}
      ORDER BY COALESCE(t.forecast_month,'9999-99') DESC, t.transaction_date DESC, t.transaction_id DESC LIMIT 50 OFFSET ?`)
      .all(...args, (page - 1) * 50).map(row => {
        // Same competence resolver as Importacao; the Pluggy forecast is
        // displayed as bank metadata, never as the reconciled competence.
        const competenceInfo = competenceResolver ? competenceResolver.resolve(row) : null;
        return {
          ...row,
          resolved_competence_month: competenceInfo?.month || null,
          competence_source: competenceInfo?.source || null,
          forecast_mismatch: !!competenceInfo?.forecastMismatch,
          imported_label: row.import_state === 'active' ? 'Sim' : (row.import_state ? 'Excluída' : 'Não'),
          imported_tone: row.import_state === 'active' ? 'success' : (row.import_state ? 'danger' : 'muted'),
          import_reason: importReason(row, competenceInfo)
        };
      });
    return { rows, page, pages: Math.max(1, Math.ceil(count / 50)), count };
  }
  function runs(userId, itemId) {
    const fields=tableColumns('pluggy_sync_runs');
    const extra=['trigger_kind','imported_count','updated_count','confirmed_count','removed_count','review_count'].filter(x=>fields.has(x));
    return db.prepare(`SELECT id,status,started_at,finished_at,accounts_count,bills_count,transactions_count,pages_count,error_code${extra.length?','+extra.join(','):''}
      FROM pluggy_sync_runs WHERE user_id=? AND item_id=? ORDER BY id DESC LIMIT 15`).all(userId, itemId);
  }
  function openFinanceDirectoryState(registrationNumber) {
    const meta = db.prepare('SELECT fetched_at,expires_at FROM pluggy_openfinance_directory_meta WHERE id=1').get() || null;
    const row = db.prepare('SELECT organisations_json,fetched_at FROM pluggy_openfinance_organisations WHERE registration_number=?').get(shortText(registrationNumber, 14));
    let organisations = null;
    if (row) {
      try { organisations = JSON.parse(row.organisations_json || '[]'); } catch (_) { organisations = []; }
    }
    return { meta, organisations };
  }
  function replaceOpenFinanceDirectory(rows, fetchedAt, expiresAt) {
    const insert = db.prepare(`INSERT INTO pluggy_openfinance_organisations(registration_number,organisations_json,fetched_at)
      VALUES (?,?,?)`);
    const byServer=new Map();
    for(const row of rows||[]){
      for(const organisation of row.organisations||[]){
        for(const server of organisation.authorisationServers||[]){
          if(!server?.id)continue;
          byServer.set(String(server.id),{
            organisationId:shortText(organisation.organisationId,120),
            registrationNumber:shortText(organisation.registrationNumber||row.registrationNumber,14),
            legalName:shortText(organisation.registeredName||organisation.legalEntityName||organisation.organisationName,160),
            friendlyName:shortText(server.friendlyName,160),
            logoUrl:shortText(server.logoUrl,2000)
          });
        }
      }
    }
    db.transaction(() => {
      db.prepare('DELETE FROM pluggy_openfinance_organisations').run();
      for (const row of rows || []) insert.run(shortText(row.registrationNumber,14), JSON.stringify(row.organisations || []), fetchedAt);
      db.prepare(`INSERT INTO pluggy_openfinance_directory_meta(id,fetched_at,expires_at) VALUES (1,?,?)
        ON CONFLICT(id) DO UPDATE SET fetched_at=excluded.fetched_at,expires_at=excluded.expires_at`).run(fetchedAt, expiresAt);
      const selected=db.prepare(`SELECT user_id,item_id,institution_manual_authorisation_server_id AS server_id
        FROM pluggy_items WHERE COALESCE(institution_manual_authorisation_server_id,'')<>''`).all();
      const update=db.prepare(`UPDATE pluggy_items SET institution_manual_organisation_id=?,institution_manual_registration_number=?,
        institution_manual_legal_name=?,institution_manual_friendly_name=?,institution_manual_logo_url=?,institution_manual_updated_at=?,updated_at=?
        WHERE user_id=? AND item_id=?`);
      for(const item of selected){
        const current=byServer.get(String(item.server_id||''));
        if(!current)continue;
        update.run(current.organisationId,current.registrationNumber,current.legalName,current.friendlyName,current.logoUrl,fetchedAt,fetchedAt,item.user_id,item.item_id);
      }
    })();
  }
  function getInstitutionLogoCache(sourceUrl) {
    return db.prepare('SELECT source_url,content_type,body,sha256,fetched_at,expires_at FROM pluggy_institution_logo_cache WHERE source_url=?')
      .get(shortText(sourceUrl, 2000)) || null;
  }
  function saveInstitutionLogoCache(sourceUrl, contentType, body, sha256, fetchedAt, expiresAt) {
    db.prepare(`INSERT INTO pluggy_institution_logo_cache(source_url,content_type,body,sha256,fetched_at,expires_at)
      VALUES (?,?,?,?,?,?) ON CONFLICT(source_url) DO UPDATE SET content_type=excluded.content_type,body=excluded.body,
      sha256=excluded.sha256,fetched_at=excluded.fetched_at,expires_at=excluded.expires_at`)
      .run(shortText(sourceUrl,2000), shortText(contentType,80), body, shortText(sha256,64), fetchedAt, expiresAt);
  }
  function openFinanceDirectoryMeta() {
    return db.prepare('SELECT fetched_at,expires_at FROM pluggy_openfinance_directory_meta WHERE id=1').get() || null;
  }
  function listOpenFinanceDirectoryOrganisations() {
    const rows = db.prepare('SELECT registration_number,organisations_json,fetched_at FROM pluggy_openfinance_organisations ORDER BY registration_number').all();
    const result=[];
    for(const row of rows){
      let organisations=[];
      try{organisations=JSON.parse(row.organisations_json||'[]');}catch(_){organisations=[];}
      for(const organisation of organisations||[]) result.push(organisation);
    }
    return result;
  }
  function findOpenFinanceAuthorisationServer(serverId) {
    const wanted=shortText(serverId, 120);
    if(!wanted)return null;
    for(const organisation of listOpenFinanceDirectoryOrganisations()){
      for(const server of organisation.authorisationServers||[]){
        if(String(server.id||'')===wanted){
          return {
            organisationId: shortText(organisation.organisationId,120),
            registrationNumber: shortText(organisation.registrationNumber,14),
            legalName: shortText(organisation.registeredName||organisation.legalEntityName||organisation.organisationName,160),
            organisationName: shortText(organisation.organisationName||organisation.registeredName||organisation.legalEntityName,160),
            organisationStatus: shortText(organisation.status,40),
            authorisationServerId: wanted,
            serverStatus: shortText(server.status,40),
            friendlyName: shortText(server.friendlyName,160),
            logoUrl: shortText(server.logoUrl,2000),
            openid: shortText(server.openid,2000),
            apiFamilies: Array.isArray(server.apiFamilies)?server.apiFamilies:[]
          };
        }
      }
    }
    return null;
  }
  function setManualInstitutionIdentity(userId,itemId,candidate) {
    if(!getItem(userId,itemId))return null;
    const now=ISO();
    if(!candidate){
      db.prepare(`UPDATE pluggy_items SET institution_manual_organisation_id='',institution_manual_authorisation_server_id='',
        institution_manual_registration_number='',institution_manual_legal_name='',institution_manual_friendly_name='',institution_manual_logo_url='',
        institution_manual_updated_at=?,updated_at=? WHERE user_id=? AND item_id=?`).run(now,now,userId,itemId);
      return getItem(userId,itemId);
    }
    db.prepare(`UPDATE pluggy_items SET institution_manual_organisation_id=?,institution_manual_authorisation_server_id=?,
      institution_manual_registration_number=?,institution_manual_legal_name=?,institution_manual_friendly_name=?,institution_manual_logo_url=?,
      institution_manual_updated_at=?,updated_at=? WHERE user_id=? AND item_id=?`)
      .run(shortText(candidate.organisationId,120),shortText(candidate.authorisationServerId,120),shortText(candidate.registrationNumber,14),
        shortText(candidate.legalName,160),shortText(candidate.friendlyName,160),shortText(candidate.logoUrl,2000),now,now,userId,itemId);
    return getItem(userId,itemId);
  }
  function applyInstitutionResolution(userId, itemId, resolution = {}) {
    const now = ISO();
    const current = db.prepare('SELECT * FROM pluggy_items WHERE user_id=? AND item_id=?').get(userId,itemId);
    if (!current) return false;
    const autoName = shortText(resolution.automaticName, 120);
    const ownerName = shortText(resolution.ownerName, 160);
    const cnpj = shortText(resolution.cnpj, 14);
    const directoryAvailable = resolution.directoryAvailable === true;
    const legalName = shortText(resolution.legalName, 160);
    const friendlyName = shortText(resolution.friendlyName, 160);
    const logoUrl = shortText(resolution.logoUrl, 2000);
    const nameSource = shortText(resolution.nameSource, 60);
    const logoSource = shortText(resolution.logoSource, 60);
    const matchSource = shortText(resolution.matchSource, 60);
    const confidence = Number.isFinite(Number(resolution.matchConfidence)) ? Number(resolution.matchConfidence) : null;

    db.prepare(`UPDATE pluggy_items SET
      label=CASE WHEN ?<>'' THEN ? ELSE label END,
      institution_name=CASE WHEN ?<>'' THEN ? ELSE institution_name END,
      owner_name=CASE WHEN ?<>'' THEN ? ELSE owner_name END,
      institution_cnpj=CASE WHEN ?<>'' THEN ? ELSE institution_cnpj END,
      institution_legal_name=CASE WHEN ?=1 THEN ? ELSE institution_legal_name END,
      institution_friendly_name=CASE WHEN ?=1 THEN ? ELSE institution_friendly_name END,
      institution_logo_url=CASE WHEN ?=1 THEN ? ELSE institution_logo_url END,
      institution_name_source=CASE WHEN ?<>'' THEN ? ELSE institution_name_source END,
      institution_logo_source=CASE WHEN ?=1 THEN ? ELSE institution_logo_source END,
      institution_match_source=CASE WHEN ?<>'' THEN ? ELSE institution_match_source END,
      institution_match_confidence=CASE WHEN ?<>'' THEN ? ELSE institution_match_confidence END,
      institution_identity_updated_at=?,updated_at=?
      WHERE user_id=? AND item_id=?`)
      .run(autoName,autoName,autoName,autoName,ownerName,ownerName,cnpj,cnpj,
        directoryAvailable?1:0,legalName,directoryAvailable?1:0,friendlyName,directoryAvailable?1:0,logoUrl,
        nameSource,nameSource,directoryAvailable?1:0,logoSource,matchSource,matchSource,
        String(confidence ?? ''),confidence,now,now,userId,itemId);
    return true;
  }
  function setCustomInstitutionName(userId,itemId,value) {
    const clean = compactSpaces(value || '');
    if (clean.length > 120) throw Object.assign(new Error('INSTITUTION_NAME_INVALID'),{code:'INSTITUTION_NAME_INVALID'});
    const changed=db.prepare('UPDATE pluggy_items SET institution_custom_name=?,updated_at=? WHERE user_id=? AND item_id=?')
      .run(clean,ISO(),userId,itemId).changes;
    return changed ? getItem(userId,itemId) : null;
  }
  function getInstitutionLogoForItem(userId,itemId) {
    const item=db.prepare('SELECT institution_manual_logo_url,institution_logo_url,connector_image_url FROM pluggy_items WHERE user_id=? AND item_id=?').get(userId,itemId);
    if(!item)return null;
    const effectiveUrl=compactSpaces(item.institution_manual_logo_url||item.institution_logo_url||'');
    const cached=effectiveUrl?getInstitutionLogoCache(effectiveUrl):null;
    return { item:{...item,institution_effective_logo_url:effectiveUrl}, cached };
  }

  function markItemRemoteDeleted(userId,itemId) {
    const now=ISO();
    const result=db.prepare(`UPDATE pluggy_items
      SET remote_status='DELETED', auto_sync_enabled=0, next_sync_at=NULL,
          last_checked_at=?, last_error='ITEM_DELETED_REMOTE', updated_at=?
      WHERE user_id=? AND item_id=?`)
      .run(now,now,userId,itemId);
    return Number(result.changes||0)===1;
  }

  function removeItem(userId,itemId) {
    if(!getItem(userId,itemId)) return false;
    const now=ISO();
    db.transaction(()=>{
      // Operational state is removed, while bank-origin financial links and audit
      // records remain so imported purchases keep their provenance and identity.
      db.prepare(`UPDATE pluggy_reconciliation_queue SET status='resolved',updated_at=?,resolved_at=COALESCE(resolved_at,?)
        WHERE user_id=? AND item_id=? AND status='open'`).run(now,now,userId,itemId);
      db.prepare(`UPDATE pluggy_duplicate_cases SET status='resolved',decision='no_longer_match',updated_at=?,resolved_at=COALESCE(resolved_at,?)
        WHERE owner_user_id=? AND item_id=? AND status='open'`).run(now,now,userId,itemId);
      db.prepare('DELETE FROM pluggy_import_baseline WHERE user_id=? AND item_id=?').run(userId,itemId);
      db.prepare('DELETE FROM pluggy_review_decisions WHERE user_id=? AND item_id=?').run(userId,itemId);
      db.prepare('DELETE FROM pluggy_import_policies WHERE user_id=? AND item_id=?').run(userId,itemId);
      db.prepare('DELETE FROM pluggy_remote_absences WHERE user_id=? AND item_id=?').run(userId,itemId);
      db.prepare('DELETE FROM pluggy_seen_transactions WHERE user_id=? AND item_id=?').run(userId,itemId);
      db.prepare('DELETE FROM pluggy_card_endings WHERE user_id=? AND item_id=?').run(userId,itemId);
      db.prepare('DELETE FROM pluggy_account_links WHERE user_id=? AND item_id=?').run(userId,itemId);
      db.prepare('DELETE FROM pluggy_transactions WHERE user_id=? AND item_id=?').run(userId,itemId);
      db.prepare('DELETE FROM pluggy_bills WHERE user_id=? AND item_id=?').run(userId,itemId);
      db.prepare('DELETE FROM pluggy_accounts WHERE user_id=? AND item_id=?').run(userId,itemId);
      db.prepare('DELETE FROM pluggy_sync_runs WHERE user_id=? AND item_id=?').run(userId,itemId);
      db.prepare('DELETE FROM pluggy_items WHERE user_id=? AND item_id=?').run(userId,itemId);
    })();
    return true;
  }
  return { getRemoteBridge, wasRetiredRemoteItem, credentialsStatus, privateCredentials, saveCredentials, setEnabled, removeCredentials, listItems, getItem, findCurrentItemByRemoteId,
    addItem, beginRun, failRun, commitSnapshot, listAccounts, listBills, stats, movements, runs,
    openFinanceDirectoryState, openFinanceDirectoryMeta, listOpenFinanceDirectoryOrganisations, findOpenFinanceAuthorisationServer,
    replaceOpenFinanceDirectory, getInstitutionLogoCache, saveInstitutionLogoCache,
    applyInstitutionResolution, setManualInstitutionIdentity, setCustomInstitutionName, getInstitutionLogoForItem, markItemRemoteDeleted, removeItem };
}
module.exports = { createRepository, cents, last4 };
