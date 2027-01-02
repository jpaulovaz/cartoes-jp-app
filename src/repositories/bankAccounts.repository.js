'use strict';

const ISO = () => new Date().toISOString();
const clampLimit = (value, fallback = 500) => Math.max(1, Math.min(2000, Number(value || fallback)));
const accountIds = (values = []) => [...new Set((Array.isArray(values) ? values : [values]).map((value) => String(value || '').trim()).filter(Boolean))];
function accountScope(alias, values, args) {
  const ids = accountIds(values);
  if (!ids.length) return '';
  args.push(...ids);
  return ` AND ${alias}.account_id IN (${ids.map(() => '?').join(',')})`;
}

function createBankAccountsRepository({ db } = {}) {
  if (!db) throw new Error('DB_REQUIRED');

  const upsertItemState = db.prepare(`
    INSERT INTO pluggy_bank_item_state(user_id,item_id,discovery_status,bank_accounts_found,last_checked_at,last_error,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?)
    ON CONFLICT(user_id,item_id) DO UPDATE SET
      discovery_status=excluded.discovery_status,
      bank_accounts_found=excluded.bank_accounts_found,
      last_checked_at=excluded.last_checked_at,
      last_error=excluded.last_error,
      updated_at=excluded.updated_at
  `);
  const getItemStateStmt = db.prepare(`SELECT * FROM pluggy_bank_item_state WHERE user_id=? AND item_id=? LIMIT 1`);
  const markItemAccountsMissingStmt = db.prepare(`
    UPDATE pluggy_bank_accounts
    SET remote_present=0, updated_at=?
    WHERE user_id=? AND item_id=?
  `);
  const upsertAccountStmt = db.prepare(`
    INSERT INTO pluggy_bank_accounts(
      user_id,item_id,account_id,institution_name,subtype,name,marketing_name,number_last4,currency_code,
      enabled,remote_present,balance_cents,closing_balance_cents,automatically_invested_balance_cents,
      overdraft_contracted_limit_cents,overdraft_used_limit_cents,unarranged_overdraft_amount_cents,
      first_discovered_at,last_discovered_at,enabled_at,disabled_at,last_synced_at,last_success_at,next_sync_at,last_error,created_at,updated_at
    ) VALUES(?,?,?,?,?,?,?,?,?,0,1,?,?,?,?,?,?,?, ?,NULL,NULL,NULL,NULL,NULL,NULL,?,?)
    ON CONFLICT(user_id,item_id,account_id) DO UPDATE SET
      institution_name=excluded.institution_name,
      subtype=excluded.subtype,
      name=excluded.name,
      marketing_name=excluded.marketing_name,
      number_last4=excluded.number_last4,
      currency_code=excluded.currency_code,
      remote_present=1,
      balance_cents=excluded.balance_cents,
      closing_balance_cents=excluded.closing_balance_cents,
      automatically_invested_balance_cents=excluded.automatically_invested_balance_cents,
      overdraft_contracted_limit_cents=excluded.overdraft_contracted_limit_cents,
      overdraft_used_limit_cents=excluded.overdraft_used_limit_cents,
      unarranged_overdraft_amount_cents=excluded.unarranged_overdraft_amount_cents,
      last_discovered_at=excluded.last_discovered_at,
      updated_at=excluded.updated_at
  `);
  const accountStmt = db.prepare(`SELECT * FROM pluggy_bank_accounts WHERE user_id=? AND item_id=? AND account_id=? LIMIT 1`);
  const accountsForItemStmt = db.prepare(`
    SELECT b.*, i.remote_updated_at AS institution_remote_updated_at, COALESCE(NULLIF(i.institution_custom_name,''),NULLIF(i.institution_friendly_name,''),NULLIF(i.institution_name,''),NULLIF(i.label,''),NULLIF(i.connector_name,''),b.institution_name,b.name,'Instituição') AS display_institution
    FROM pluggy_bank_accounts b
    LEFT JOIN pluggy_items i ON i.user_id=b.user_id AND i.item_id=b.item_id
    WHERE b.user_id=? AND b.item_id=?
    ORDER BY b.remote_present DESC,b.enabled DESC,COALESCE(NULLIF(b.marketing_name,''),b.name),b.account_id
  `);
  const activeAccountsStmt = db.prepare(`
    SELECT b.*, i.remote_updated_at AS institution_remote_updated_at, COALESCE(NULLIF(i.institution_custom_name,''),NULLIF(i.institution_friendly_name,''),NULLIF(i.institution_name,''),NULLIF(i.label,''),NULLIF(i.connector_name,''),b.institution_name,b.name,'Instituição') AS display_institution
    FROM pluggy_bank_accounts b
    LEFT JOIN pluggy_items i ON i.user_id=b.user_id AND i.item_id=b.item_id
    WHERE b.user_id=? AND b.enabled=1
    ORDER BY b.remote_present DESC,display_institution,COALESCE(NULLIF(b.marketing_name,''),b.name),b.account_id
  `);
  const activeCountStmt = db.prepare(`SELECT COUNT(*) AS n FROM pluggy_bank_accounts WHERE user_id=? AND enabled=1`);
  const activePresentSummaryStmt = db.prepare(`
    SELECT COUNT(*) AS n, COALESCE(SUM(balance_cents),0) AS total_cents
    FROM pluggy_bank_accounts WHERE user_id=? AND enabled=1 AND remote_present=1
  `);
  const enableStmt = db.prepare(`
    UPDATE pluggy_bank_accounts SET enabled=1,enabled_at=COALESCE(enabled_at,?),disabled_at=NULL,next_sync_at=?,last_error=NULL,updated_at=?
    WHERE user_id=? AND item_id=? AND account_id=? AND remote_present=1
  `);
  const disableStmt = db.prepare(`
    UPDATE pluggy_bank_accounts SET enabled=0,disabled_at=?,next_sync_at=NULL,updated_at=?
    WHERE user_id=? AND item_id=? AND account_id=?
  `);
  const disableItemStmt = db.prepare(`
    UPDATE pluggy_bank_accounts SET enabled=0,remote_present=0,disabled_at=?,next_sync_at=NULL,updated_at=?
    WHERE user_id=? AND item_id=?
  `);
  const syncSuccessStmt = db.prepare(`
    UPDATE pluggy_bank_accounts SET last_synced_at=?,last_success_at=?,next_sync_at=?,last_error=NULL,updated_at=?
    WHERE user_id=? AND item_id=? AND account_id=?
  `);
  const syncFailureStmt = db.prepare(`
    UPDATE pluggy_bank_accounts SET last_synced_at=?,next_sync_at=?,last_error=?,updated_at=?
    WHERE user_id=? AND item_id=? AND account_id=?
  `);
  const hasLegacy=!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_item_replacement_legacy'").get();
  const markTransactionsMissingStmt = db.prepare(`
    UPDATE pluggy_bank_transactions SET remote_present=0,updated_at=?
    WHERE user_id=? AND item_id=? AND account_id=? AND transaction_date>=?
    ${hasLegacy?`AND NOT EXISTS (SELECT 1 FROM pluggy_item_replacement_legacy l
      WHERE l.user_id=pluggy_bank_transactions.user_id AND l.local_item_id=pluggy_bank_transactions.item_id
      AND l.local_account_id=pluggy_bank_transactions.account_id
      AND l.local_record_id=pluggy_bank_transactions.transaction_id AND l.kind='bank')`:''}
  `);
  const upsertTransactionStmt = db.prepare(`
    INSERT INTO pluggy_bank_transactions(
      user_id,item_id,account_id,transaction_id,transaction_date,amount_cents,type,status,operation_type,operation_type_additional_info,
      category_name,category_id,description,description_raw,currency_code,payment_method,payment_reason,counterparty_name,source_fingerprint,
      is_self_transfer,self_transfer_source,is_credit_card_payment,credit_card_payment_source,is_future_pending,remote_present,
      remote_created_at,remote_updated_at,first_seen_at,last_seen_at,created_at,updated_at
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?,?,?,?,?)
    ON CONFLICT(user_id,item_id,account_id,transaction_id) DO UPDATE SET
      transaction_date=excluded.transaction_date,
      amount_cents=excluded.amount_cents,
      type=excluded.type,
      status=excluded.status,
      operation_type=excluded.operation_type,
      operation_type_additional_info=excluded.operation_type_additional_info,
      category_name=excluded.category_name,
      category_id=excluded.category_id,
      description=excluded.description,
      description_raw=excluded.description_raw,
      currency_code=excluded.currency_code,
      payment_method=excluded.payment_method,
      payment_reason=excluded.payment_reason,
      counterparty_name=excluded.counterparty_name,
      source_fingerprint=excluded.source_fingerprint,
      is_self_transfer=excluded.is_self_transfer,
      self_transfer_source=excluded.self_transfer_source,
      is_credit_card_payment=excluded.is_credit_card_payment,
      credit_card_payment_source=excluded.credit_card_payment_source,
      is_future_pending=excluded.is_future_pending,
      remote_present=1,
      remote_created_at=excluded.remote_created_at,
      remote_updated_at=excluded.remote_updated_at,
      last_seen_at=excluded.last_seen_at,
      updated_at=excluded.updated_at
  `);

  function setItemState(userId, itemId, { status = 'checked', count = 0, error = null } = {}) {
    const now = ISO();
    const existing = getItemStateStmt.get(Number(userId), String(itemId)) || null;
    upsertItemState.run(Number(userId), String(itemId), String(status), Number(count || 0), now, error ? String(error).slice(0,300) : null, existing?.created_at || now, now);
    return getItemStateStmt.get(Number(userId), String(itemId)) || null;
  }
  function getItemState(userId, itemId) { return getItemStateStmt.get(Number(userId), String(itemId)) || null; }
  function markItemAccountsMissing(userId, itemId) { return markItemAccountsMissingStmt.run(ISO(), Number(userId), String(itemId)).changes; }
  function upsertAccount(userId, itemId, row = {}) {
    const now = ISO();
    const old = accountStmt.get(Number(userId), String(itemId), String(row.accountId));
    upsertAccountStmt.run(
      Number(userId), String(itemId), String(row.accountId), row.institutionName || '', row.subtype || '', row.name || '', row.marketingName || '', row.numberLast4 || '', row.currencyCode || 'BRL',
      row.balanceCents ?? null, row.closingBalanceCents ?? null, row.automaticallyInvestedBalanceCents ?? null, row.overdraftContractedLimitCents ?? null, row.overdraftUsedLimitCents ?? null, row.unarrangedOverdraftAmountCents ?? null,
      old?.first_discovered_at || now, now, old?.created_at || now, now
    );
    return accountStmt.get(Number(userId), String(itemId), String(row.accountId));
  }
  function getAccount(userId, itemId, accountId) { return accountStmt.get(Number(userId), String(itemId), String(accountId)) || null; }
  function listForItem(userId, itemId) { return accountsForItemStmt.all(Number(userId), String(itemId)); }
  function listActive(userId) { return activeAccountsStmt.all(Number(userId)); }
  function hasActive(userId) { return Number(activeCountStmt.get(Number(userId))?.n || 0) > 0; }
  function activePresentSummary(userId, selectedAccountIds = []) {
    const ids = accountIds(selectedAccountIds);
    let row;
    if (!ids.length) {
      row = activePresentSummaryStmt.get(Number(userId)) || {};
    } else {
      const args = [Number(userId)];
      const scope = accountScope('b', ids, args);
      row = db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(b.balance_cents),0) AS total_cents FROM pluggy_bank_accounts b WHERE b.user_id=? AND b.enabled=1 AND b.remote_present=1${scope}`).get(...args) || {};
    }
    return {count:Number(row.n||0),totalBalanceCents:Number(row.total_cents||0)};
  }
  function setEnabled(userId, itemId, accountId, enabled, nextSyncAt = null) {
    const now=ISO();
    const stmt=enabled?enableStmt:disableStmt;
    const result=enabled
      ? stmt.run(now,nextSyncAt,now,Number(userId),String(itemId),String(accountId))
      : stmt.run(now,now,Number(userId),String(itemId),String(accountId));
    return result.changes ? getAccount(userId,itemId,accountId) : null;
  }
  function disableItem(userId,itemId){const now=ISO();return disableItemStmt.run(now,now,Number(userId),String(itemId)).changes;}
  function syncSuccess(userId,itemId,accountId,nextSyncAt){const now=ISO();syncSuccessStmt.run(now,now,nextSyncAt,now,Number(userId),String(itemId),String(accountId));}
  function syncFailure(userId,itemId,accountId,error,nextSyncAt){const now=ISO();syncFailureStmt.run(now,nextSyncAt,String(error||'SYNC_FAILED').slice(0,300),now,Number(userId),String(itemId),String(accountId));}
  function replaceTransactions(userId,itemId,accountId,rows=[],windowStartIso='1970-01-01T00:00:00.000Z',newHolds=[]){
    const now=ISO();
    return db.transaction(()=>{
      // Pluggy exposes a rolling bank-history window. Mark as remotely absent only
      // rows still inside the queried window; older imported history remains local.
      markTransactionsMissingStmt.run(now,Number(userId),String(itemId),String(accountId),String(windowStartIso));
      for(const row of rows){
        const existing=db.prepare(`SELECT first_seen_at,created_at FROM pluggy_bank_transactions WHERE user_id=? AND item_id=? AND account_id=? AND transaction_id=?`).get(Number(userId),String(itemId),String(accountId),String(row.transactionId));
        upsertTransactionStmt.run(
          Number(userId),String(itemId),String(accountId),String(row.transactionId),String(row.transactionDate),Number(row.amountCents||0),row.type||'',row.status||'',row.operationType||'',row.operationTypeAdditionalInfo||null,
          row.categoryName||null,row.categoryId||null,row.description||'',row.descriptionRaw||'',row.currencyCode||'BRL',row.paymentMethod||null,row.paymentReason||null,row.counterpartyName||null,row.sourceFingerprint||null,
          row.isSelfTransfer?1:0,row.selfTransferSource||null,row.isCreditCardPayment?1:0,row.creditCardPaymentSource||null,row.isFuturePending?1:0,row.remoteCreatedAt||null,row.remoteUpdatedAt||null,existing?.first_seen_at||now,now,existing?.created_at||now,now
        );
      }
      if(newHolds.length&&hasLegacy){
        const hist=db.prepare(`SELECT id FROM pluggy_item_id_change_history WHERE user_id=? AND local_item_id=?
          ORDER BY id DESC LIMIT 1`).get(userId,itemId);
        if(!hist)throw new Error('REPLACEMENT_HISTORY_MISSING');
        const insert=db.prepare(`INSERT OR IGNORE INTO pluggy_item_replacement_holds
          (user_id,local_item_id,remote_account_id,remote_transaction_id,kind,reason,change_history_id,
           created_at,transaction_date,amount_cents,description,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`);
        for(const row of newHolds)insert.run(userId,itemId,row.remoteAccountId,row.remoteTransactionId,
          'bank',row.reason,hist.id,now,row.transactionDate,row.amountCents,row.description,row.status);
        // 8.15+: review is per transaction in the standard import flow. A
        // bank-history hold must NOT reinstate the obsolete Item-wide pause,
        // particularly after the owner has explicitly re-enabled auto-sync.
        // Keep the hold and its existing decision untouched for audit; held
        // bank movements remain outside the bank snapshot in syncOne().
      }
      return rows.length;
    })();
  }
  function transactionRowsForPairing(userId, fromIso, toIso){
    return db.prepare(`SELECT user_id,item_id,account_id,transaction_id,transaction_date,amount_cents,type,status,operation_type,category_name,description,is_self_transfer,self_transfer_source
      FROM pluggy_bank_transactions
      WHERE user_id=? AND remote_present=1 AND status='POSTED' AND transaction_date>=? AND transaction_date<?
        AND operation_type IN ('PIX','TED')
      ORDER BY transaction_date ASC`).all(Number(userId),fromIso,toIso);
  }
  function markSelfTransfer(userId, rows, source='account_pair'){
    const stmt=db.prepare(`UPDATE pluggy_bank_transactions SET is_self_transfer=1,self_transfer_source=CASE WHEN self_transfer_source IS NULL OR self_transfer_source='' THEN ? ELSE self_transfer_source END,updated_at=? WHERE user_id=? AND item_id=? AND account_id=? AND transaction_id=?`);
    const now=ISO(); return db.transaction(()=>{let n=0;for(const r of rows)n+=stmt.run(source,now,Number(userId),r.item_id,r.account_id,r.transaction_id).changes;return n;})();
  }
  function listTransactions(userId,{month,accountIds:selectedAccountIds=[],accountId='',direction='',q='',category='',limit=800}={}){
    const [year,mon]=String(month||'').split('-').map(Number); const start=`${year}-${String(mon).padStart(2,'0')}-01T00:00:00.000Z`; const next=new Date(Date.UTC(year,mon,1)).toISOString();
    const where=['t.user_id=?','t.remote_present=1','t.transaction_date>=?','t.transaction_date<?']; const args=[Number(userId),start,next];
    const scopedIds=accountIds(selectedAccountIds);
    if(scopedIds.length){where.push(`t.account_id IN (${scopedIds.map(()=>'?').join(',')})`);args.push(...scopedIds);}
    else if(accountId){where.push('t.account_id=?');args.push(String(accountId));}
    if(direction==='credit'){where.push("t.type='CREDIT'");} else if(direction==='debit'){where.push("t.type='DEBIT'");}
    if(category){where.push('t.category_name=?');args.push(String(category));}
    if(q){where.push('(LOWER(t.description) LIKE ? OR LOWER(COALESCE(t.counterparty_name,\'\')) LIKE ?)'); const needle=`%${String(q).toLowerCase()}%`;args.push(needle,needle);}
    args.push(clampLimit(limit,800));
    return db.prepare(`SELECT t.*,b.name AS account_name,b.marketing_name,b.number_last4,b.institution_name,
      COALESCE(NULLIF(i.institution_custom_name,''),NULLIF(i.institution_friendly_name,''),NULLIF(i.institution_name,''),NULLIF(i.label,''),NULLIF(i.connector_name,''),b.institution_name,b.name,'Instituição') AS display_institution
      FROM pluggy_bank_transactions t
      JOIN pluggy_bank_accounts b ON b.user_id=t.user_id AND b.item_id=t.item_id AND b.account_id=t.account_id AND b.enabled=1
      LEFT JOIN pluggy_items i ON i.user_id=t.user_id AND i.item_id=t.item_id
      WHERE ${where.join(' AND ')} ORDER BY t.transaction_date DESC,t.transaction_id DESC LIMIT ?`).all(...args);
  }
  function monthMetrics(userId,month,selectedAccountIds=[]){
    const [year,mon]=String(month||'').split('-').map(Number); const start=`${year}-${String(mon).padStart(2,'0')}-01T00:00:00.000Z`; const next=new Date(Date.UTC(year,mon,1)).toISOString();
    const args=[Number(userId),start,next]; const scope=accountScope('t',selectedAccountIds,args);
    const row=db.prepare(`SELECT
      COALESCE(SUM(CASE WHEN t.status='POSTED' AND t.type='CREDIT' THEN ABS(t.amount_cents) ELSE 0 END),0) raw_credits,
      COALESCE(SUM(CASE WHEN t.status='POSTED' AND t.type='DEBIT' THEN ABS(t.amount_cents) ELSE 0 END),0) raw_debits,
      COALESCE(SUM(CASE WHEN t.status='POSTED' AND t.type='CREDIT' AND t.is_self_transfer=0 THEN ABS(t.amount_cents) ELSE 0 END),0) analytic_credits,
      COALESCE(SUM(CASE WHEN t.status='POSTED' AND t.type='DEBIT' AND t.is_self_transfer=0 THEN ABS(t.amount_cents) ELSE 0 END),0) analytic_debits,
      COALESCE(SUM(CASE WHEN t.status='POSTED' AND t.type='DEBIT' AND t.is_self_transfer=0 AND t.is_credit_card_payment=0 THEN ABS(t.amount_cents) ELSE 0 END),0) consolidated_debits
      FROM pluggy_bank_transactions t JOIN pluggy_bank_accounts b ON b.user_id=t.user_id AND b.item_id=t.item_id AND b.account_id=t.account_id
      WHERE t.user_id=? AND b.enabled=1 AND t.remote_present=1 AND t.transaction_date>=? AND t.transaction_date<?${scope}`).get(...args)||{};
    return Object.fromEntries(Object.entries(row).map(([k,v])=>[k,Number(v||0)]));
  }
  function categories(userId,month,limit=8,selectedAccountIds=[]){
    const [year,mon]=String(month||'').split('-').map(Number); const start=`${year}-${String(mon).padStart(2,'0')}-01T00:00:00.000Z`; const next=new Date(Date.UTC(year,mon,1)).toISOString();
    const args=[Number(userId),start,next]; const scope=accountScope('t',selectedAccountIds,args); args.push(clampLimit(limit,8));
    return db.prepare(`SELECT COALESCE(NULLIF(t.category_name,''),'Outros') category_name,SUM(ABS(t.amount_cents)) total_cents,COUNT(*) n
      FROM pluggy_bank_transactions t JOIN pluggy_bank_accounts b ON b.user_id=t.user_id AND b.item_id=t.item_id AND b.account_id=t.account_id
      WHERE t.user_id=? AND b.enabled=1 AND t.remote_present=1 AND t.status='POSTED' AND t.type='DEBIT' AND t.is_self_transfer=0 AND t.is_credit_card_payment=0 AND t.transaction_date>=? AND t.transaction_date<?${scope}
      GROUP BY COALESCE(NULLIF(t.category_name,''),'Outros') ORDER BY total_cents DESC LIMIT ?`).all(...args);
  }
  function dailyFlow(userId,month,selectedAccountIds=[]){
    const [year,mon]=String(month||'').split('-').map(Number); const start=`${year}-${String(mon).padStart(2,'0')}-01T00:00:00.000Z`; const next=new Date(Date.UTC(year,mon,1)).toISOString();
    const args=[Number(userId),start,next]; const scope=accountScope('t',selectedAccountIds,args);
    return db.prepare(`SELECT CAST(SUBSTR(t.transaction_date,9,2) AS INTEGER) day,
      COALESCE(SUM(CASE WHEN t.status='POSTED' AND t.type='CREDIT' THEN ABS(t.amount_cents) ELSE 0 END),0) credits_cents,
      COALESCE(SUM(CASE WHEN t.status='POSTED' AND t.type='DEBIT' THEN ABS(t.amount_cents) ELSE 0 END),0) debits_cents
      FROM pluggy_bank_transactions t JOIN pluggy_bank_accounts b ON b.user_id=t.user_id AND b.item_id=t.item_id AND b.account_id=t.account_id
      WHERE t.user_id=? AND b.enabled=1 AND t.remote_present=1 AND t.transaction_date>=? AND t.transaction_date<?${scope}
      GROUP BY CAST(SUBSTR(t.transaction_date,9,2) AS INTEGER) ORDER BY day`).all(...args);
  }
  function topDebits(userId,month,limit=6,selectedAccountIds=[]){
    const [year,mon]=String(month||'').split('-').map(Number); const start=`${year}-${String(mon).padStart(2,'0')}-01T00:00:00.000Z`; const next=new Date(Date.UTC(year,mon,1)).toISOString();
    const args=[Number(userId),start,next]; const scope=accountScope('t',selectedAccountIds,args); args.push(clampLimit(limit,6));
    return db.prepare(`SELECT t.*,b.name AS account_name,b.marketing_name,b.number_last4,b.institution_name,
      COALESCE(NULLIF(i.institution_custom_name,''),NULLIF(i.institution_friendly_name,''),NULLIF(i.institution_name,''),NULLIF(i.label,''),NULLIF(i.connector_name,''),b.institution_name,b.name,'Instituição') AS display_institution
      FROM pluggy_bank_transactions t
      JOIN pluggy_bank_accounts b ON b.user_id=t.user_id AND b.item_id=t.item_id AND b.account_id=t.account_id AND b.enabled=1
      LEFT JOIN pluggy_items i ON i.user_id=t.user_id AND i.item_id=t.item_id
      WHERE t.user_id=? AND t.remote_present=1 AND t.status='POSTED' AND t.type='DEBIT' AND t.is_self_transfer=0
        AND t.transaction_date>=? AND t.transaction_date<?${scope}
      ORDER BY ABS(t.amount_cents) DESC,t.transaction_date DESC LIMIT ?`).all(...args);
  }
  function futurePending(userId,limit=8,selectedAccountIds=[],fromIso=ISO(),toIso=''){
    const start=String(fromIso||ISO());
    const startMs=Date.parse(start);
    const end=String(toIso||new Date((Number.isFinite(startMs)?startMs:Date.now())+(30*24*60*60*1000)).toISOString());
    const args=[Number(userId),start,end]; const scope=accountScope('t',selectedAccountIds,args); args.push(clampLimit(limit,8));
    return db.prepare(`SELECT t.*,b.name account_name,COALESCE(NULLIF(i.institution_custom_name,''),NULLIF(i.institution_friendly_name,''),NULLIF(i.institution_name,''),NULLIF(i.label,''),b.institution_name,b.name) display_institution
      FROM pluggy_bank_transactions t JOIN pluggy_bank_accounts b ON b.user_id=t.user_id AND b.item_id=t.item_id AND b.account_id=t.account_id AND b.enabled=1
      LEFT JOIN pluggy_items i ON i.user_id=t.user_id AND i.item_id=t.item_id
      WHERE t.user_id=? AND t.remote_present=1 AND t.status='PENDING' AND t.type='DEBIT' AND t.transaction_date>? AND t.transaction_date<=?${scope}
      ORDER BY t.transaction_date ASC LIMIT ?`).all(...args);
  }
  function ownerCardShare(userId,year,month){
    const owner=db.prepare(`SELECT id FROM people WHERE user_id=? AND COALESCE(profile_kind,CASE WHEN COALESCE(is_owner,0)=1 THEN 'self' ELSE 'contact' END)='self' AND COALESCE(status,CASE WHEN COALESCE(active,1)=0 THEN 'inactive' ELSE 'active' END)<>'deleted' ORDER BY id LIMIT 1`).get(Number(userId));
    if(!owner)return 0;
    const row=db.prepare(`SELECT COALESCE(SUM(a.share_cents),0) total
      FROM allocations a JOIN transactions t ON t.id=a.transaction_id AND t.user_id=a.user_id
      LEFT JOIN imports i ON i.id=t.import_id AND i.user_id=t.user_id
      WHERE a.user_id=? AND a.person_id=? AND COALESCE(t.due_month,i.month)=? AND COALESCE(t.due_year,i.year)=?`).get(Number(userId),Number(owner.id),Number(month),Number(year));
    return Number(row?.total||0);
  }
  function distinctCategories(userId,selectedAccountIds=[]){const args=[Number(userId)];const scope=accountScope('t',selectedAccountIds,args);return db.prepare(`SELECT DISTINCT category_name FROM pluggy_bank_transactions t JOIN pluggy_bank_accounts b ON b.user_id=t.user_id AND b.item_id=t.item_id AND b.account_id=t.account_id WHERE t.user_id=? AND b.enabled=1 AND category_name IS NOT NULL AND category_name<>''${scope} ORDER BY category_name`).all(...args).map(r=>r.category_name);}

  return { setItemState,getItemState,markItemAccountsMissing,upsertAccount,getAccount,listForItem,listActive,hasActive,activePresentSummary,setEnabled,disableItem,syncSuccess,syncFailure,replaceTransactions,transactionRowsForPairing,markSelfTransfer,listTransactions,monthMetrics,categories,dailyFlow,topDebits,futurePending,ownerCardShare,distinctCategories };
}

module.exports = { createBankAccountsRepository };
