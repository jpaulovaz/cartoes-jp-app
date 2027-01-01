'use strict';

const crypto = require('crypto');
const { computeDueDate } = require('../dueDate');
const { createPurchaseSharingRepository } = require('./repository');
const defaultPerformanceMonitor = require('../observability/performance');

function createPurchaseSharingService(deps = {}) {
  const db = deps.db;
  if (!db) throw new Error('PURCHASE_SHARING_DB_REQUIRED');
  const repo = deps.repository || createPurchaseSharingRepository({ db });
  const perf = deps.performanceMonitor || defaultPerformanceMonitor;
  const nowIso = deps.nowIso || (() => new Date().toISOString());
  const createNotification = typeof deps.createNotification === 'function' ? deps.createNotification : (() => null);
  const resolveCatalogText = typeof deps.resolveCatalogText === 'function' ? deps.resolveCatalogText : ((key, vars, fallback) => ({ title: fallback?.fallbackTitle || '', body: fallback?.fallbackBody || '' }));
  const formatBRL = typeof deps.formatBRLFromCents === 'function'
    ? deps.formatBRLFromCents
    : (cents) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(cents || 0) / 100);
  const resolvePurchaseCategoryId = typeof deps.resolvePurchaseCategoryId === 'function' ? deps.resolvePurchaseCategoryId : null;

  const transactionColumns = new Set(db.prepare('PRAGMA table_info(transactions)').all().map((r) => r.name));
  const cardColumns = new Set(db.prepare('PRAGMA table_info(cards)').all().map((r) => r.name));
  const hasPurchaseCategory = transactionColumns.has('purchase_category_id');
  const hasCardLast4 = cardColumns.has('last4');
  function catalog(messageKey, variables, fallbackTitle, fallbackBody) {
    return resolveCatalogText(messageKey, variables || {}, { fallbackTitle, fallbackBody });
  }

  const insertTxnColumns = ['user_id', 'card_id', 'txn_date', 'description', 'amount_cents', 'card_number', 'raw_json', 'due_month', 'due_year'];
  if (hasPurchaseCategory) insertTxnColumns.push('purchase_category_id');
  insertTxnColumns.push('created_at');
  const insertTxn = db.prepare(`INSERT INTO transactions (${insertTxnColumns.join(',')}) VALUES (${insertTxnColumns.map(() => '?').join(',')})`);
  const updateTxnBase = db.prepare(`UPDATE transactions SET card_id=?,txn_date=?,description=?,amount_cents=?,card_number=?,raw_json=?,due_month=?,due_year=?
    WHERE user_id=? AND id=?`);
  const updateTxnCategory = hasPurchaseCategory ? db.prepare('UPDATE transactions SET purchase_category_id=? WHERE user_id=? AND id=?') : null;
  const deleteTxn = db.prepare('DELETE FROM transactions WHERE user_id=? AND id=?');
  const deleteAlloc = db.prepare('DELETE FROM allocations WHERE user_id=? AND transaction_id=?');
  const insertAlloc = db.prepare('INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(?,?,?,?,?)');
  const updateAlloc = db.prepare('UPDATE allocations SET share_cents=? WHERE user_id=? AND transaction_id=? AND person_id=?');
  const transactionById = db.prepare(`SELECT t.*,COALESCE(t.due_month,i.month) AS effective_month,COALESCE(t.due_year,i.year) AS effective_year,
      c.name AS card_name,c.due_day AS card_due_day,c.holiday_scope AS card_holiday_scope,c.last4 AS card_last4
    FROM transactions t LEFT JOIN imports i ON i.id=t.import_id AND i.user_id=t.user_id
    JOIN cards c ON c.id=t.card_id AND c.user_id=t.user_id WHERE t.user_id=? AND t.id=? LIMIT 1`);
  const recipientTxnById = db.prepare(`SELECT t.*,c.name AS card_name FROM transactions t JOIN cards c ON c.id=t.card_id AND c.user_id=t.user_id
    WHERE t.user_id=? AND t.id=? LIMIT 1`);
  const allocationRows = db.prepare('SELECT person_id,share_cents FROM allocations WHERE user_id=? AND transaction_id=? ORDER BY person_id');
  const sourceCategory = hasPurchaseCategory ? db.prepare(`SELECT pc.id,pc.name FROM transactions t LEFT JOIN purchase_categories pc ON pc.id=t.purchase_category_id AND pc.user_id=t.user_id WHERE t.user_id=? AND t.id=?`) : null;
  const sourceCardById = db.prepare('SELECT id,name,due_day,close_day,holiday_scope,brand,last4,COALESCE(active,1) AS active FROM cards WHERE user_id=? AND id=?');
  const targetCard = db.prepare(`SELECT c.id,c.name,c.due_day,c.close_day,c.holiday_scope,c.brand,c.last4,COALESCE(c.active,1) AS active,
      CASE WHEN s.card_id IS NULL THEN 0 ELSE 1 END AS synthetic
    FROM cards c LEFT JOIN purchase_share_synthetic_cards s ON s.card_id=c.id WHERE c.user_id=? AND c.id=?`);
  const candidateTxn = db.prepare(`SELECT t.id,t.card_id,t.txn_date,t.description,t.amount_cents,t.import_id,
      COALESCE(t.due_month,i.month) AS due_month,COALESCE(t.due_year,i.year) AS due_year,c.name AS card_name
    FROM transactions t
    LEFT JOIN imports i ON i.id=t.import_id AND i.user_id=t.user_id
    JOIN cards c ON c.id=t.card_id AND c.user_id=t.user_id
    WHERE t.user_id=? AND t.txn_date=? AND t.amount_cents=?
      AND COALESCE(t.due_month,i.month)=? AND COALESCE(t.due_year,i.year)=?
      AND NOT EXISTS(SELECT 1 FROM purchase_share_projections p WHERE p.recipient_user_id=t.user_id AND p.recipient_txn_id=t.id)
      AND NOT EXISTS(SELECT 1 FROM pluggy_financial_links pfl WHERE pfl.user_id=t.user_id AND pfl.local_txn_id=t.id AND pfl.state='active')
    ORDER BY CASE WHEN t.import_id IS NULL THEN 0 ELSE 1 END,t.id`);
  const activeCardMappingsForOwner = db.prepare(`SELECT * FROM purchase_share_card_mappings WHERE recipient_user_id=? AND owner_user_id=? AND active=1`);
  // Um JOIN em transactions nao retorna projecoes orfas. Validar antes de
  // alterar o mapeamento para que a operacao seja atomica e nao mascare o erro.
  const missingMappingRecipient = db.prepare(`SELECT p.id FROM purchase_share_projections p
    WHERE p.recipient_user_id=? AND p.owner_user_id=? AND p.owner_card_id=?
      AND p.state IN ('active','source_change_pending','source_removed_pending')
      AND p.recipient_txn_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM transactions t WHERE t.id=p.recipient_txn_id AND t.user_id=p.recipient_user_id)
    LIMIT 1`);

  const stmtByCardMonth = db.prepare('SELECT * FROM card_statements WHERE user_id=? AND card_id=? AND month=? AND year=?');
  const insertStatement = db.prepare(`INSERT INTO card_statements(user_id,card_id,month,year,computed_due_date,override_due_date,paid_cents,created_at,updated_at)
    VALUES(?,?,?,?,?,NULL,0,?,?)`);
  const updateStatementComputed = db.prepare('UPDATE card_statements SET computed_due_date=?,updated_at=? WHERE user_id=? AND card_id=? AND month=? AND year=?');
  const deleteEmptyStatement = db.prepare('DELETE FROM card_statements WHERE user_id=? AND card_id=? AND month=? AND year=? AND COALESCE(paid_cents,0)=0 AND override_due_date IS NULL');

  function fail(code, message) {
    const error = new Error(message || code);
    error.code = code;
    return error;
  }
  function json(value, fallback = {}) {
    if (!value) return fallback;
    if (typeof value === 'object') return value;
    try { return JSON.parse(String(value)); } catch (_) { return fallback; }
  }
  function safeStringify(value) {
    try { return JSON.stringify(value ?? {}); } catch (_) { return '{}'; }
  }
  function cleanDate(value) {
    const match = String(value || '').match(/^(\d{4}-\d{2}-\d{2})/);
    return match ? match[1] : '';
  }
  function monthKey(year, month) {
    const y = Number(year || 0), m = Number(month || 0);
    return y > 0 && m >= 1 && m <= 12 ? `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}` : '';
  }
  function compareIsoDate(a, b) {
    const x = cleanDate(a), y = cleanDate(b);
    if (!x || !y) return 0;
    return x.localeCompare(y);
  }
  function uniqueIds(values) {
    return [...new Set((Array.isArray(values) ? values : [values]).map(Number).filter((v) => Number.isInteger(v) && v > 0))];
  }
  function txMonth(row) {
    return { month: Number(row?.effective_month ?? row?.due_month ?? row?.month ?? 0), year: Number(row?.effective_year ?? row?.due_year ?? row?.year ?? 0) };
  }
  function snapshotTransaction(userId, txnId) {
    const row = recipientTxnById.get(userId, txnId);
    if (!row) return null;
    return { transaction: { ...row }, allocations: allocationRows.all(userId, txnId).map((a) => ({ person_id: Number(a.person_id), share_cents: Number(a.share_cents || 0) })) };
  }
  function restoreTransactionSnapshot(userId, txnId, snapshot) {
    const tx = snapshot?.transaction;
    if (!tx) return false;
    if (updateTxnBase.run(tx.card_id, tx.txn_date, tx.description, tx.amount_cents, tx.card_number || null, tx.raw_json || null,
      tx.due_month || null, tx.due_year || null, userId, txnId).changes !== 1) {
      throw fail('SHARE_RECIPIENT_TXN_MISSING', 'A compra a restaurar nao existe. Revise a projecao.');
    }
    // Snapshots novos e antigos preservam os vinculos de parcelas e recorrencias.
    const restoreLinks = [];
    const linkValues = [];
    for (const column of ['parent_txn_id', 'recurring_rule_id']) {
      if (transactionColumns.has(column) && Object.prototype.hasOwnProperty.call(tx, column)) {
        restoreLinks.push(`${column}=?`);
        linkValues.push(tx[column] || null);
      }
    }
    if (restoreLinks.length) {
      db.prepare(`UPDATE transactions SET ${restoreLinks.join(',')} WHERE user_id=? AND id=?`)
        .run(...linkValues, userId, txnId);
    }
    if (hasPurchaseCategory) updateTxnCategory.run(tx.purchase_category_id || null, userId, txnId);
    deleteAlloc.run(userId, txnId);
    for (const a of snapshot.allocations || []) insertAlloc.run(userId, txnId, a.person_id, a.share_cents, nowIso());
    return true;
  }
  function rescaleRecipientAllocations(userId, txnId, newAmount) {
    const rows = allocationRows.all(userId, txnId);
    const target = Number(newAmount || 0);
    if (!rows.length) {
      const self = repo.getSelfPerson(userId);
      if (self?.id) insertAlloc.run(userId, txnId, self.id, target, nowIso());
      return;
    }
    if (rows.length === 1) {
      updateAlloc.run(target, userId, txnId, rows[0].person_id);
      return;
    }
    const sign = target < 0 ? -1 : 1;
    const targetAbs = Math.abs(target);
    const weights = rows.map((r) => Math.abs(Number(r.share_cents || 0)));
    const total = weights.reduce((sum, n) => sum + n, 0) || rows.length;
    let used = 0;
    rows.forEach((row, index) => {
      const nextAbs = index === rows.length - 1 ? targetAbs - used : Math.floor(targetAbs * (weights[index] || 1) / total);
      if (index !== rows.length - 1) used += nextAbs;
      updateAlloc.run(nextAbs * sign, userId, txnId, row.person_id);
    });
  }
  function recipientCategoryId(recipientUserId, sourceTxnId, projection) {
    if (!hasPurchaseCategory || projection?.category_local_override) return null;
    const category = sourceCategory?.get(projection?.owner_user_id, sourceTxnId);
    if (!category?.name || !resolvePurchaseCategoryId) return null;
    return Number(resolvePurchaseCategoryId(recipientUserId, category.name, null) || 0) || null;
  }
  function buildProjectionRaw(projection, source, owner) {
    // Nunca copie o raw_json da compra de origem entre contas. Ele pode conter
    // metadados bancarios/importados que pertencem somente ao titular. A
    // destinataria recebe apenas o minimo necessario para rastrear a projecao.
    return safeStringify({
      acerttaPayShared: true,
      sharingVersion: '8.0.0',
      shareProjectionId: Number(projection.id || 0),
      ownerUserId: Number(projection.owner_user_id),
      ownerName: owner?.name || null,
      ownerTxnId: Number(source.id),
      ownerCardId: Number(source.card_id),
      sourceCardLast4: source.owner_card_last4 || source.card_last4 || null,
      sourceAmountCents: Number(projection.shared_amount_cents || 0)
    });
  }

  function generateLast4(recipientUserId) {
    const used = new Set(db.prepare('SELECT last4 FROM cards WHERE user_id=? AND last4 IS NOT NULL').all(recipientUserId).map((r) => String(r.last4 || '').padStart(4, '0')));
    for (let i = 0; i < 10000; i += 1) {
      const value = String(crypto.randomInt(0, 10000)).padStart(4, '0');
      if (!used.has(value)) return value;
    }
    throw fail('SYNTHETIC_CARD_LAST4_EXHAUSTED', 'Não consegui gerar o identificador do cartão virtual.');
  }
  function ensureSyntheticCard(recipientUserId, ownerUserId) {
    const existing = repo.getSyntheticCard(recipientUserId, ownerUserId);
    if (existing) return existing;
    const owner = repo.getUser(ownerUserId);
    if (!owner) throw fail('SHARE_OWNER_NOT_FOUND', 'Não encontrei quem enviou esta compra.');
    const last4 = generateLast4(recipientUserId);
    const internalName = `__acerttapay_share_${ownerUserId}`;
    const values = [recipientUserId, internalName, null, null, 'BR', 'acerttapay'];
    if (hasCardLast4) values.push(last4);
    const columns = ['user_id', 'name', 'due_day', 'close_day', 'holiday_scope', 'brand'];
    if (hasCardLast4) columns.push('last4');
    const info = db.prepare(`INSERT INTO cards(${columns.join(',')}) VALUES(${columns.map(() => '?').join(',')})`).run(...values);
    return repo.insertSyntheticCard(recipientUserId, ownerUserId, Number(info.lastInsertRowid), last4);
  }
  function resolveDestinationCard(recipientUserId, ownerUserId, ownerCardId) {
    const mapping = repo.getMapping(recipientUserId, ownerUserId, ownerCardId);
    if (mapping?.recipient_card_id) {
      const card = targetCard.get(recipientUserId, mapping.recipient_card_id);
      if (card && Number(card.active || 0) === 1 && !Number(card.synthetic || 0)) return { cardId: Number(card.id), syntheticCardId: null, mapped: true };
    }
    const synthetic = ensureSyntheticCard(recipientUserId, ownerUserId);
    return { cardId: Number(synthetic.card_id), syntheticCardId: Number(synthetic.card_id), mapped: false };
  }
  function effectiveSourceDueDate(projection, source) {
    const y = Number(source.effective_year || source.due_year || 0), m = Number(source.effective_month || source.due_month || 0);
    if (!y || !m) return null;
    const pluggyBill = db.prepare(`SELECT pb.due_date
      FROM pluggy_account_links l JOIN pluggy_bills pb ON pb.user_id=l.user_id AND pb.item_id=l.item_id AND pb.account_id=l.account_id
      WHERE l.user_id=? AND l.card_id=? AND substr(pb.due_date,1,7)=? ORDER BY pb.due_date LIMIT 1`)
      .get(projection.owner_user_id, source.card_id, monthKey(y, m));
    if (cleanDate(pluggyBill?.due_date)) return cleanDate(pluggyBill.due_date);
    return computeDueDate({ year: y, month: m, dueDay: Number(source.owner_card_due_day || source.card_due_day || 0) || null, holidayScope: source.owner_card_holiday_scope || source.card_holiday_scope || 'BR' });
  }
  // A reconciliação de um lote não deve recalcular o mesmo extrato sintético
  // depois de cada origem. Deduplicar por destinatário/cartão/competência e
  // atualizar o vencimento com o estado FINAL das projeções no fim do lote.
  // Fora de syncForOwner (edição individual/mapeamento), mantém efeito imediato.
  let syntheticRefreshQueue = null;
  function refreshSyntheticStatement(recipientUserId, syntheticCardId, month, year) {
    const cardId = Number(syntheticCardId || 0), m = Number(month || 0), y = Number(year || 0);
    if (!cardId || !m || !y) return null;
    if (syntheticRefreshQueue) {
      const key = `${Number(recipientUserId)}:${cardId}:${y}:${m}`;
      syntheticRefreshQueue.set(key, [recipientUserId, cardId, m, y]);
      return null;
    }
    const projections = repo.listActiveProjectionsForSynthetic(recipientUserId, cardId, m, y);
    const dueDates = projections.map((p) => {
      const src = repo.getSourceTransaction(p.owner_user_id, p.owner_txn_id) || {
        card_id: Number(p.owner_card_id || p.source_card_id || 0),
        effective_month: Number(p.recipient_due_month || 0),
        effective_year: Number(p.recipient_due_year || 0),
        owner_card_due_day: p.owner_card_due_day,
        owner_card_holiday_scope: p.owner_card_holiday_scope,
        owner_card_last4: p.owner_card_last4
      };
      return effectiveSourceDueDate(p, src);
    }).filter(Boolean).sort();
    const stmt = stmtByCardMonth.get(recipientUserId, cardId, m, y);
    if (!dueDates.length) {
      if (stmt && Number(stmt.paid_cents || 0) === 0 && !stmt.override_due_date) deleteEmptyStatement.run(recipientUserId, cardId, m, y);
      return stmt || null;
    }
    const computed = dueDates[0];
    if (stmt && String(stmt.computed_due_date || '') !== String(computed)) {
      updateStatementComputed.run(computed, nowIso(), recipientUserId, cardId, m, y);
    } else if (!stmt) insertStatement.run(recipientUserId, cardId, m, y, computed, nowIso(), nowIso());
    return stmtByCardMonth.get(recipientUserId, cardId, m, y);
  }

  function duplicateCandidates(recipientUserId, source, amountCents) {
    const { month, year } = txMonth(source);
    if (!cleanDate(source.txn_date) || !month || !year) return [];
    return candidateTxn.all(recipientUserId, cleanDate(source.txn_date), Number(amountCents || 0), month, year).map((r) => ({
      id: Number(r.id), cardId: Number(r.card_id), cardName: r.card_name || '', date: r.txn_date, description: r.description,
      amountCents: Number(r.amount_cents || 0), dueMonth: Number(r.due_month || 0), dueYear: Number(r.due_year || 0),
      origin: r.import_id ? 'PDF/CSV' : 'Manual', safeReplace: !r.import_id
    }));
  }
  function purchaseMessageContext(source) {
    const month = Number(source?.effective_month || source?.due_month || 0);
    const year = Number(source?.effective_year || source?.due_year || 0);
    return {
      cartao: String(source?.owner_card_name || '').trim(),
      final_cartao: String(source?.owner_card_last4 || '').replace(/\D/g, '').slice(-4),
      competencia: month >= 1 && month <= 12 && year > 0 ? `${String(month).padStart(2,'0')}/${year}` : ''
    };
  }
  function notifyDuplicate(projection, source) {
    const owner = repo.getUser(projection.owner_user_id);
    const msg = catalog('notification.purchase_share.duplicate', { pessoa: owner?.name || 'Um contato', descricao: source.description || 'uma compra', valor: formatBRL(projection.shared_amount_cents), ...purchaseMessageContext(source) }, 'Compra recebida precisa de revisão', `${owner?.name || 'Um contato'} enviou ${source.description || 'uma compra'} de ${formatBRL(projection.shared_amount_cents)}.`);
    createNotification({
      userId: projection.recipient_user_id,
      type: 'purchase_share_duplicate',
      title: msg.title,
      body: msg.body,
      href: `/sharing/duplicates/${projection.id}`,
      relatedType: 'purchase_share', relatedId: projection.id, groupKey: 'sharing_activity'
    });
  }
  function notifyReceived(projection, source, { aggregated = false, count = 1, totalCents = null } = {}) {
    const owner = repo.getUser(projection.owner_user_id);
    const name = owner?.name || 'Um contato';
    const key = aggregated ? 'notification.purchase_share.received.multi' : 'notification.purchase_share.received.single';
    const msg = catalog(key, { n_compras: count, pessoa: name, descricao: source.description || 'Compra', descricao_primeira: source.description || 'Compra', valor: formatBRL(totalCents ?? projection.shared_amount_cents), ...purchaseMessageContext(source) }, aggregated ? `${count} compras recebidas` : 'Compra recebida', aggregated ? `${name}: ${formatBRL(totalCents ?? projection.shared_amount_cents)}.` : `${source.description || 'Compra'} · ${formatBRL(projection.shared_amount_cents)} · ${name}`);
    createNotification({
      userId: projection.recipient_user_id,
      type: aggregated ? 'purchase_shares_received' : 'purchase_share_received',
      title: msg.title,
      body: msg.body,
      href: `/month/${source.effective_year || source.due_year}/${source.effective_month || source.due_month}`,
      relatedType: 'purchase_share', relatedId: projection.id, groupKey: 'sharing_activity'
    });
  }
  function notifyClosed(projection, source) {
    const owner = repo.getUser(projection.owner_user_id);
    const competence = `${String(source.effective_month || source.due_month).padStart(2, '0')}/${source.effective_year || source.due_year}`;
    const msg = catalog('notification.purchase_share.closed_month', { pessoa: owner?.name || 'Um contato', ...purchaseMessageContext(source), competencia: competence, descricao: source.description || '' }, 'Compra aguardando reabertura', `${owner?.name || 'Um contato'} enviou uma compra para ${competence}.`);
    createNotification({ userId: projection.recipient_user_id, type: 'purchase_share_closed_month', title: msg.title,
      body: msg.body,
      href: `/month/${source.effective_year || source.due_year}/${source.effective_month || source.due_month}`,
      relatedType: 'purchase_share', relatedId: projection.id, groupKey: 'sharing_activity' });
  }
  function notifyRemoved(projection, source) {
    const owner = repo.getUser(projection.owner_user_id);
    const msg = catalog('notification.purchase_share.removed', { descricao: source?.description || 'Uma compra', pessoa: owner?.name || 'um contato', ...purchaseMessageContext(source) }, 'Compra retirada', `${source?.description || 'Uma compra'} de ${owner?.name || 'um contato'} foi retirada.`);
    createNotification({ userId: projection.recipient_user_id, type: 'purchase_share_removed', title: msg.title,
      body: msg.body,
      href: null, relatedType: 'purchase_share', relatedId: projection.id, groupKey: 'sharing_activity' });
  }

  function materializeProjection(projection, source, { notify = true, deferReceived = false, forceDuplicateReview = true, reuseTxnId = null, forceUpdate = false } = {}) {
    const recipientUserId = Number(projection.recipient_user_id);
    const amount = Number(projection.shared_amount_cents || 0);
    const owner = repo.getUser(projection.owner_user_id);
    const { month, year } = txMonth(source);
    if (!month || !year) throw fail('SHARE_COMPETENCE_INVALID', 'Não foi possível identificar o mês da fatura desta compra.');
    const currentRecipient = projection.recipient_txn_id ? recipientTxnById.get(recipientUserId, projection.recipient_txn_id) : null;
    // A projecao nunca pode reaproveitar um ID que nao pertence mais ao destinatario.
    if (projection.recipient_txn_id && !currentRecipient) {
      throw fail('SHARE_RECIPIENT_TXN_MISSING', 'Compra vinculada ao compartilhamento nao encontrada. Exige revisao local.');
    }
    const currentPeriod = txMonth(currentRecipient);
    const currentPeriodDiffers = !!currentRecipient && currentPeriod.month && currentPeriod.year
      && (currentPeriod.month !== month || currentPeriod.year !== year);
    const recipientTargetClosed = repo.isMonthClosed(recipientUserId, month, year);
    const recipientCurrentClosed = currentPeriodDiffers && repo.isMonthClosed(recipientUserId, currentPeriod.month, currentPeriod.year);
    if (recipientTargetClosed || recipientCurrentClosed) {
      const pending = {
        kind: projection.recipient_txn_id ? 'update' : 'create', sourceSnapshot: source, amountCents: amount,
        fromMonth: currentPeriod.month || null, fromYear: currentPeriod.year || null, toMonth: month, toYear: year
      };
      const nextState = projection.recipient_txn_id ? 'source_change_pending' : 'projection_pending_closed_month';
      if (projection.state === nextState && JSON.stringify(projection.pending) === JSON.stringify(pending)) {
        return { projection, pending: true, created: false, updated: false };
      }
      const next = repo.updateProjection(projection.id, { state: nextState, pending });
      repo.addEvent(next, 'closed_month_pending', { after: pending });
      if (!projection.pending && notify) notifyClosed(next, source);
      return { projection: next, pending: true, created: false, updated: false };
    }

    if (!projection.recipient_txn_id && forceDuplicateReview && !reuseTxnId) {
      const candidates = duplicateCandidates(recipientUserId, source, amount);
      if (candidates.length && projection.duplicate_decision !== 'show_both') {
        if (projection.state === 'duplicate_pending' && !projection.pending &&
            JSON.stringify(projection.duplicate_candidates || []) === JSON.stringify(candidates)) {
          return { projection, duplicate: true, created: false, updated: false };
        }
        const next = repo.updateProjection(projection.id, { state: 'duplicate_pending', duplicateCandidates: candidates, pending: null });
        repo.addEvent(next, 'duplicate_pending', { after: { candidates } });
        if (projection.state !== 'duplicate_pending' && notify) notifyDuplicate(next, source);
        return { projection: next, duplicate: true, created: false, updated: false };
      }
    }

    const destination = resolveDestinationCard(recipientUserId, projection.owner_user_id, source.card_id);
    const raw = buildProjectionRaw(projection, source, owner);
    let recipientTxnId = Number(reuseTxnId || projection.recipient_txn_id || 0);
    let created = false;
    let before = recipientTxnId ? snapshotTransaction(recipientUserId, recipientTxnId) : null;
    if (recipientTxnId && !before) {
      throw fail('SHARE_RECIPIENT_TXN_MISSING', 'Compra de destino ausente antes da materializacao.');
    }

    // Evita UPDATE de compra, rateios e evento de historico quando nada mudou.
    // Comparar o destino completo (inclusive categoria, override e JSON de origem)
    // e nao apenas o valor; preservar alteracoes locais no rateio do destinatario.
    return db.transaction(() => {
      const categoryId = recipientCategoryId(recipientUserId, source.id, projection);
      const expectedLast4 = source.owner_card_last4 || source.card_number || null;
      const recipientAllocations = currentRecipient ? allocationRows.all(recipientUserId, recipientTxnId) : [];
      const validRecipientAllocations = recipientAllocations.length > 0 &&
        recipientAllocations.reduce((sum, allocation) => sum + Number(allocation.share_cents || 0), 0) === amount;
      const sameRecipient = !!currentRecipient && validRecipientAllocations && !forceUpdate &&
        projection.state === 'active' && !projection.pending && !projection.resend_status
        && Number(projection.recipient_card_id || 0) === Number(destination.cardId)
        && Number(currentRecipient.card_id) === Number(destination.cardId)
        && String(currentRecipient.txn_date || '') === String(source.txn_date || '')
        && String(currentRecipient.description || '') === String(source.description || '')
        && Number(currentRecipient.amount_cents || 0) === amount
        && String(currentRecipient.card_number || '') === String(expectedLast4 || '')
        && String(currentRecipient.raw_json || '') === String(raw || '')
        && Number(currentRecipient.due_month || 0) === month
        && Number(currentRecipient.due_year || 0) === year
        && (projection.category_local_override || !hasPurchaseCategory ||
            Number(currentRecipient.purchase_category_id || 0) === Number(categoryId || 0));
      if (sameRecipient) {
        // O vencimento do cartao de origem pode mudar sem mudar a compra.
        // Manter o calculo do extrato sintetico, mas sem UPDATE se a data for igual.
        if (projection.synthetic_card_id) refreshSyntheticStatement(recipientUserId, projection.synthetic_card_id, month, year);
        return { projection, source, created: false, updated: false, skipped: 'unchanged', localId: recipientTxnId };
      }

      if (!recipientTxnId) {
        const values = [recipientUserId, destination.cardId, source.txn_date, source.description, amount,
          source.owner_card_last4 || source.card_number || null, raw, month, year];
        if (hasPurchaseCategory) values.push(categoryId);
        values.push(nowIso());
        const info = insertTxn.run(...values);
        recipientTxnId = Number(info.lastInsertRowid);
        const self = repo.getSelfPerson(recipientUserId);
        if (self?.id) insertAlloc.run(recipientUserId, recipientTxnId, self.id, amount, nowIso());
        created = true;
      } else {
        if (updateTxnBase.run(destination.cardId, source.txn_date, source.description, amount, source.owner_card_last4 || source.card_number || null,
          raw, month, year, recipientUserId, recipientTxnId).changes !== 1) {
          throw fail('SHARE_RECIPIENT_TXN_MISSING', 'Compra de destino nao atualizada.');
        }
        if (hasPurchaseCategory && !projection.category_local_override) updateTxnCategory.run(categoryId, recipientUserId, recipientTxnId);
        rescaleRecipientAllocations(recipientUserId, recipientTxnId, amount);
      }

    const next = repo.updateProjection(projection.id, {
      recipientTxnId, recipientCardId: destination.cardId, syntheticCardId: destination.syntheticCardId || projection.synthetic_card_id,
      ownerCardId: source.card_id, state: 'active', pending: null, resendStatus: null,
      recipientCreated: created ? true : projection.recipient_created
    });
    repo.addEvent(next, created ? 'materialized' : 'updated', { before, after: snapshotTransaction(recipientUserId, recipientTxnId) });
    // Atualize tanto a competência/cartão virtual anterior quanto o destino atual.
    // Isso evita manter vencimento fantasma quando uma projeção sai do sintético,
    // troca de competência ou passa a usar um cartão local mapeado.
    if (projection.synthetic_card_id && currentPeriod.month && currentPeriod.year) {
      refreshSyntheticStatement(recipientUserId, projection.synthetic_card_id, currentPeriod.month, currentPeriod.year);
    }
    if (next.synthetic_card_id) refreshSyntheticStatement(recipientUserId, next.synthetic_card_id, month, year);
    if (notify && created && !deferReceived) notifyReceived(next, source);
    return { projection: next, source, created, updated: !created, localId: recipientTxnId };
    })();
  }

  function removeMaterializedProjection(projection, source, { state = 'removed', notify = true, preserveRecipientSnapshot = false } = {}) {
    const recipientTxnId = Number(projection.recipient_txn_id || 0);
    const recipientRow = recipientTxnId ? recipientTxnById.get(projection.recipient_user_id, recipientTxnId) : null;
    if (recipientTxnId && !recipientRow) {
      throw fail('SHARE_RECIPIENT_TXN_MISSING', 'Compra de destino ausente antes da remocao de compartilhamento.');
    }
    // A remoção altera a competência onde a projeção está materializada; se ela
    // estiver fechada, a origem pode mudar, mas o histórico da destinatária não.
    const monthSource = recipientRow || source || repo.getSourceTransaction(projection.owner_user_id, projection.owner_txn_id) || projection.pending?.sourceSnapshot || {};
    const { month, year } = txMonth(monthSource);
    if (recipientTxnId && month && year && repo.isMonthClosed(projection.recipient_user_id, month, year)) {
      const pending = { kind: 'remove', nextState: state };
      if (projection.state === 'source_removed_pending' && JSON.stringify(projection.pending) === JSON.stringify(pending)) {
        return { projection, pending: true };
      }
      const next = repo.updateProjection(projection.id, { state: 'source_removed_pending', pending });
      repo.addEvent(next, 'remove_pending_closed_month', { after: next.pending });
      return { projection: next, pending: true };
    }
    const snapshot = recipientTxnId ? snapshotTransaction(projection.recipient_user_id, recipientTxnId) : null;
    return db.transaction(() => {
      if (recipientTxnId) {
        if (projection.manual_snapshot) restoreTransactionSnapshot(projection.recipient_user_id, recipientTxnId, projection.manual_snapshot);
        else {
          deleteAlloc.run(projection.recipient_user_id, recipientTxnId);
          deleteTxn.run(projection.recipient_user_id, recipientTxnId);
        }
      }
    const next = repo.updateProjection(projection.id, {
      state,
      // Quando uma compra manual é restaurada ela volta a ser totalmente local.
      // O vínculo mantém o snapshot para auditoria/reenvio, mas deixa de apontar
      // para aquela transação até que uma nova materialização seja aceita.
      recipientTxnId: null,
      recipientCardId: null,
      pending: null,
      recipientSnapshot: preserveRecipientSnapshot ? snapshot : projection.recipient_snapshot
    });
    repo.addEvent(next, state, { before: snapshot, after: null });
    if (projection.synthetic_card_id && month && year) refreshSyntheticStatement(projection.recipient_user_id, projection.synthetic_card_id, month, year);
    if (notify && projection.state === 'active') notifyRemoved(next, source);
    return { projection: next, removed: true };
    })();
  }

  function isFutureBlocked(source, recipientUserId) {
    const family = familyInfo(source.user_id, source);
    if (!family) return null;
    const rows = repo.listFutureBlocks(source.user_id, recipientUserId);
    const { month, year } = txMonth(source);
    return rows.find((row) => row.family_kind === family.kind && String(row.family_key) === String(family.key)
      && (!row.from_year || year > row.from_year || (year === row.from_year && month >= row.from_month))) || null;
  }
  function familyInfo(ownerUserId, source) {
    if (Number(source.recurring_rule_id || 0) > 0) return { kind: 'recurring', key: String(source.recurring_rule_id) };
    const pluggyGroup = db.prepare(`SELECT pim.group_id FROM pluggy_financial_links pfl
      JOIN pluggy_installment_members pim ON pim.user_id=pfl.user_id AND pim.item_id=pfl.item_id AND pim.account_id=pfl.account_id AND pim.transaction_id=pfl.transaction_id
      WHERE pfl.user_id=? AND pfl.local_txn_id=? AND pfl.state='active' LIMIT 1`).get(ownerUserId, source.id);
    if (pluggyGroup?.group_id) return { kind: 'pluggy_installment', key: String(pluggyGroup.group_id) };
    const root = Number(source.parent_txn_id || source.id || 0);
    const child = db.prepare('SELECT 1 FROM transactions WHERE user_id=? AND parent_txn_id=? LIMIT 1').get(ownerUserId, root);
    if (source.parent_txn_id || child) return { kind: 'installment', key: String(root) };
    return null;
  }
  function scopeRows(ownerUserId, source, scope) {
    if (String(scope || 'single') !== 'future') return [source];
    const family = familyInfo(ownerUserId, source);
    if (!family) return [source];
    const { month, year } = txMonth(source);
    if (family.kind === 'recurring') {
      return db.prepare(`SELECT t.*,COALESCE(t.due_month,i.month) AS effective_month,COALESCE(t.due_year,i.year) AS effective_year,
        c.name AS owner_card_name,c.due_day AS owner_card_due_day,c.holiday_scope AS owner_card_holiday_scope,c.last4 AS owner_card_last4
        FROM transactions t LEFT JOIN imports i ON i.id=t.import_id AND i.user_id=t.user_id JOIN cards c ON c.id=t.card_id AND c.user_id=t.user_id
        WHERE t.user_id=? AND t.recurring_rule_id=? AND (COALESCE(t.due_year,i.year)>? OR (COALESCE(t.due_year,i.year)=? AND COALESCE(t.due_month,i.month)>=?))
        ORDER BY effective_year,effective_month,t.id`).all(ownerUserId, Number(family.key), year, year, month);
    }
    if (family.kind === 'pluggy_installment') {
      return db.prepare(`SELECT t.*,COALESCE(t.due_month,i.month) AS effective_month,COALESCE(t.due_year,i.year) AS effective_year,
        c.name AS owner_card_name,c.due_day AS owner_card_due_day,c.holiday_scope AS owner_card_holiday_scope,c.last4 AS owner_card_last4
        FROM pluggy_installment_members pim JOIN pluggy_financial_links pfl ON pfl.user_id=pim.user_id AND pfl.item_id=pim.item_id AND pfl.account_id=pim.account_id AND pfl.transaction_id=pim.transaction_id AND pfl.state='active'
        JOIN transactions t ON t.user_id=pfl.user_id AND t.id=pfl.local_txn_id LEFT JOIN imports i ON i.id=t.import_id AND i.user_id=t.user_id
        JOIN cards c ON c.id=t.card_id AND c.user_id=t.user_id
        WHERE pim.user_id=? AND pim.group_id=? AND (COALESCE(t.due_year,i.year)>? OR (COALESCE(t.due_year,i.year)=? AND COALESCE(t.due_month,i.month)>=?))
        ORDER BY effective_year,effective_month,t.id`).all(ownerUserId, Number(family.key), year, year, month);
    }
    return db.prepare(`SELECT t.*,COALESCE(t.due_month,i.month) AS effective_month,COALESCE(t.due_year,i.year) AS effective_year,
      c.name AS owner_card_name,c.due_day AS owner_card_due_day,c.holiday_scope AS owner_card_holiday_scope,c.last4 AS owner_card_last4
      FROM transactions t LEFT JOIN imports i ON i.id=t.import_id AND i.user_id=t.user_id JOIN cards c ON c.id=t.card_id AND c.user_id=t.user_id
      WHERE t.user_id=? AND (t.id=? OR t.parent_txn_id=?) AND (COALESCE(t.due_year,i.year)>? OR (COALESCE(t.due_year,i.year)=? AND COALESCE(t.due_month,i.month)>=?))
      ORDER BY effective_year,effective_month,t.id`).all(ownerUserId, Number(family.key), Number(family.key), year, year, month);
  }

  function pluggyRuleEligibility(ownerUserId, source, allocation, { force = false } = {}) {
    if (force) return true;
    const identity = repo.getPluggyIdentityForLocalTxn(ownerUserId, source.id);
    if (!identity) {
      const effective = repo.getEffectiveFrom();
      return !effective || String(source.created_at || '') >= String(effective);
    }
    const last4 = String(identity.card_last4 || source.owner_card_last4 || '').replace(/\D/g, '').slice(-4);
    const rule = repo.getPluggyRule(ownerUserId, identity.item_id, identity.account_id, last4);
    if (!rule || rule.status !== 'active' || Number(rule.owner_person_id) !== Number(allocation.person_id) || Number(rule.recipient_user_id) !== Number(allocation.linked_user_id)) return false;
    const financialDate = cleanDate(identity.purchase_date || identity.transaction_datetime || identity.transaction_date || source.txn_date);
    return !!financialDate && compareIsoDate(financialDate, rule.effective_from) >= 0;
  }

  function shiftAllocationToSelf(ownerUserId, source, allocation) {
    const self = repo.getSelfPerson(ownerUserId);
    if (!self?.id || Number(self.id) === Number(allocation.person_id)) return;
    db.transaction(() => {
      const existingSelf = db.prepare('SELECT share_cents FROM allocations WHERE user_id=? AND transaction_id=? AND person_id=?').get(ownerUserId, source.id, self.id);
      if (existingSelf) updateAlloc.run(Number(existingSelf.share_cents || 0) + Number(allocation.share_cents || 0), ownerUserId, source.id, self.id);
      else insertAlloc.run(ownerUserId, source.id, self.id, Number(allocation.share_cents || 0), nowIso());
      db.prepare('DELETE FROM allocations WHERE user_id=? AND transaction_id=? AND person_id=?').run(ownerUserId, source.id, allocation.person_id);
    })();
  }

  function syncOneRecipient(ownerUserId, source, allocation, options = {}) {
    const recipientUserId = Number(allocation.linked_user_id || 0);
    if (!recipientUserId || recipientUserId === Number(ownerUserId)) return { skipped: 'not_linked' };
    const existing = repo.getProjection(ownerUserId, source.id, recipientUserId);
    if (existing?.recipient_txn_id && ['active', 'source_change_pending', 'source_removed_pending', 'eligible'].includes(existing.state)
        && !recipientTxnById.get(recipientUserId, existing.recipient_txn_id)) {
      throw fail('SHARE_RECIPIENT_TXN_MISSING', 'Projecao com compra de destino inexistente.');
    }
    if (!repo.activeFriendship(ownerUserId, recipientUserId)) {
      if (existing && existing.state === 'active') detachProjection(existing, 'friendship_ended');
      return { skipped: 'friendship' };
    }
    const blocked = isFutureBlocked(source, recipientUserId);
    if (blocked && ['contested', 'rejected', 'resend_pending', 'resend_rejected'].includes(blocked.state) && !options.forceRecipientIds?.has(recipientUserId)) return { skipped: 'future_block' };
    if (blocked && blocked.state === 'accepted' && !options.forceRecipientIds?.has(recipientUserId)) {
      shiftAllocationToSelf(ownerUserId, source, allocation);
      return { skipped: 'contest_accepted_future' };
    }
    if (!existing && !pluggyRuleEligibility(ownerUserId, source, allocation, { force: options.forceRecipientIds?.has(recipientUserId) })) return { skipped: 'historical' };

    const sharedAmount = Number(allocation.share_cents || 0);
    if (!sharedAmount) return { skipped: 'zero' };
    let projection = existing || repo.ensureProjection({ ownerUserId, ownerTxnId: source.id, recipientUserId, ownerPersonId: allocation.person_id,
      ownerCardId: source.card_id, sharedAmountCents: sharedAmount, state: 'eligible', effectiveAt: nowIso() });
    const before = { state: projection.state, amount: projection.shared_amount_cents, ownerCardId: projection.owner_card_id };
    const projectionMetadataChanged = Number(projection.owner_person_id || 0) !== Number(allocation.person_id) ||
      Number(projection.owner_card_id || 0) !== Number(source.card_id) ||
      Number(projection.shared_amount_cents || 0) !== sharedAmount;
    if (projectionMetadataChanged) {
      projection = repo.updateProjection(projection.id, { ownerPersonId: allocation.person_id, ownerCardId: source.card_id, sharedAmountCents: sharedAmount });
    }

    if (['friendship_ended', 'detached_legacy'].includes(projection.state)) return { skipped: projection.state };
    const forcedRecipient = options.forceRecipientIds?.has(recipientUserId);
    // Depois de uma contestacao aceita, qualquer NOVA atribuicao dentro do escopo
    // contestado precisa de nova aprovacao da destinataria. Isso vale inclusive
    // para ocorrencias futuras que ainda nao existiam quando a contestacao nasceu.
    if (forcedRecipient && (projection.state === 'contest_accepted' || blocked?.state === 'accepted')) {
      // Uma nova atribuicao depois de contestacao aceita e um novo pedido de aceite.
      // Nao reutilize o grupo original, pois isso poderia incluir outras parcelas
      // reatribuídas em momentos diferentes. O chamador pode fornecer um grupo
      // comum quando a mesma acao alterou varias ocorrencias de uma vez.
      const resendGroupId = options.newAssignmentGroupIdsByRecipient?.get(recipientUserId) || crypto.randomUUID();
      const next = repo.updateProjection(projection.id, {
        state: 'resend_pending',
        resendStatus: 'pending',
        contestGroupId: resendGroupId,
        contestScope: options.newAssignmentScope || 'single',
        pending: { kind: 'new_assignment_after_contest', originalContestGroupId: projection.contest_group_id || blocked?.contest_group_id || null }
      });
      notifyResend(next, source);
      return { projection: next, resendPending: true };
    }
    if (['contested', 'contest_rejected', 'resend_pending', 'resend_rejected'].includes(projection.state)) return { skipped: projection.state };
    if (projection.state === 'duplicate_kept_existing') {
      const candidateIds = (projection.duplicate_candidates || []).map((c) => Number(c.id || 0)).filter(Boolean);
      const stillExists = candidateIds.some((id) => !!recipientTxnById.get(recipientUserId, id));
      if (stillExists) return { skipped: 'duplicate_kept_existing' };
      projection = repo.updateProjection(projection.id, { state: 'eligible', duplicateDecision: null, duplicateCandidates: [] });
    }
    const out = materializeProjection(projection, source, {
      notify: options.notify !== false, deferReceived: !!options.deferReceived,
      forceUpdate: projectionMetadataChanged
    });
    if (before.amount !== sharedAmount || before.ownerCardId !== source.card_id) repo.addEvent(out.projection, 'source_changed', { before, after: { amount: sharedAmount, ownerCardId: source.card_id } });
    return out;
  }

  function syncForOwner(ownerUserId, options = {}) {
    return perf.measureSharing(Array.isArray(options.txnIds) ? 'targeted' : 'global',
      options.source, () => {
    const parentRefreshQueue = syntheticRefreshQueue;
    const refreshQueue = new Map();
    syntheticRefreshQueue = refreshQueue;
    try {
    const txnIds = Array.isArray(options.txnIds) ? uniqueIds(options.txnIds) : null;
    // [] significa escopo vazio, NUNCA uma varredura global.
    const sources = txnIds && !txnIds.length ? [] : repo.listSourceTransactions(ownerUserId, txnIds);
    const sourceById = new Map(sources.map((r) => [Number(r.id), r]));
    const reconcileInputs = repo.listReconcileInputs(ownerUserId, sources.map(r => Number(r.id)));
    const forceMap = options.forceRecipientsByTxn instanceof Map ? options.forceRecipientsByTxn : new Map();
    const totals = { sources: sources.length, projectionsExamined: 0, created: 0, updated: 0, pending: 0, duplicate: 0, removed: 0, skipped: 0 };
    const receivedNotices = [];

    for (const source of sources) {
      // Uma compra recebida pode ter rateio local, mas nunca cria um segundo salto de compartilhamento.
      if (reconcileInputs.receivedTxnIds.has(Number(source.id))) { totals.skipped += 1; continue; }
      const allocations = (reconcileInputs.allocationsByTxn.get(Number(source.id)) || [])
        .filter((a) => Number(a.share_cents || 0) !== 0 && Number(a.linked_user_id || 0) > 0);
      const currentRecipients = new Set(allocations.map((a) => Number(a.linked_user_id)));
      for (const allocation of allocations) {
        const result = syncOneRecipient(ownerUserId, source, allocation, {
          notify: options.notify !== false,
          deferReceived: options.notify !== false,
          forceRecipientIds: forceMap.get(Number(source.id)) || new Set(),
          newAssignmentGroupIdsByRecipient: options.newAssignmentGroupIdsByRecipient,
          newAssignmentScope: options.newAssignmentScope
        });
        if (result.created) { totals.created += 1; receivedNotices.push({ projection: result.projection, source }); }
        else if (result.updated) totals.updated += 1;
        else if (result.pending) totals.pending += 1;
        else if (result.duplicate) totals.duplicate += 1;
        else totals.skipped += 1;
      }
      // As projeções anteriores à passagem bastam para remoções: uma projeção
      // recém-criada tem destinatário em currentRecipients e não pode ser órfã.
      const existingProjections = reconcileInputs.projectionsByTxn.get(Number(source.id)) || [];
      totals.projectionsExamined += existingProjections.length;
      for (const projection of existingProjections) {
        if (!currentRecipients.has(Number(projection.recipient_user_id)) && !['removed', 'contest_accepted', 'friendship_ended', 'detached_legacy'].includes(projection.state)) {
          const result = removeMaterializedProjection(projection, source, { state: projection.state === 'contested' ? 'contest_auto_resolved' : 'removed', notify: true });
          if (result.removed) totals.removed += 1;
          else if (result.pending) totals.pending += 1;
        }
      }
    }

    // Uma exclusao direcionada nao aparece em listSourceTransactions. Verificar
    // projecoes dos IDs apagados, preservando a regra de meses fechados/orfandade.
    const missingIds = txnIds ? txnIds.filter((id) => !sourceById.has(id)) : null;
    if (!txnIds || missingIds.length) {
      const orphanCandidates = repo.listOwnerProjections(ownerUserId, txnIds ? missingIds : null);
      totals.projectionsExamined += orphanCandidates.length;
      for (const projection of orphanCandidates) {
        if (sourceById.has(Number(projection.owner_txn_id))) continue;
        if (['active', 'source_change_pending', 'source_removed_pending', 'contested', 'contest_rejected', 'resend_pending', 'resend_rejected'].includes(projection.state)) {
          const nextState = projection.state === 'contested' ? 'contest_auto_resolved' : 'removed';
          const result = removeMaterializedProjection(projection, null, { state: nextState, notify: projection.state === 'active' });
          if (result.removed) totals.removed += 1;
          else if (result.pending) totals.pending += 1;
        }
      }
    }
    if (options.notify !== false && receivedNotices.length) {
      const groups = new Map();
      for (const notice of receivedNotices) {
        const p = notice.projection;
        const src = notice.source;
        const key = `${p.recipient_user_id}:${p.owner_user_id}:${src.effective_year || src.due_year}:${src.effective_month || src.due_month}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(notice);
      }
      for (const group of groups.values()) {
        if (group.length === 1) notifyReceived(group[0].projection, group[0].source);
        else notifyReceived(group[0].projection, group[0].source, { aggregated: true, count: group.length, totalCents: group.reduce((sum, x) => sum + Number(x.projection.shared_amount_cents || 0), 0) });
      }
    }
    return totals;
    } finally {
      // Atualizar mesmo em falha para preservar extratos se alguma origem foi
      // conciliada antes da exceção. Em chamadas aninhadas, unir ao lote pai.
      syntheticRefreshQueue = parentRefreshQueue;
      for (const args of refreshQueue.values()) refreshSyntheticStatement(...args);
    }
    }, Array.isArray(options.txnIds) ? options.txnIds.length : 0);
  }

  function syncAfterAllocationChange(ownerUserId, targetTxnIds, beforeAllocationsByTxn = new Map(), options = {}) {
    const targetIds = uniqueIds(targetTxnIds);
    const forceRecipientsByTxn = new Map();
    const newAssignmentGroupIdsByRecipient = new Map();
    for (const txnId of targetIds) {
      const beforeRows = beforeAllocationsByTxn.get(Number(txnId)) || [];
      const beforeRecipients = new Set(beforeRows.map((a) => Number(a.linked_user_id || 0)).filter(Boolean));
      const afterRows = repo.listAllocations(ownerUserId, txnId);
      const newlyAdded = new Set(afterRows.map((a) => Number(a.linked_user_id || 0)).filter((id) => id && !beforeRecipients.has(id)));
      if (newlyAdded.size) {
        forceRecipientsByTxn.set(Number(txnId), newlyAdded);
        for (const recipientUserId of newlyAdded) {
          if (!newAssignmentGroupIdsByRecipient.has(recipientUserId)) newAssignmentGroupIdsByRecipient.set(recipientUserId, crypto.randomUUID());
        }
      }
    }
    return syncForOwner(ownerUserId, {
      txnIds: targetIds,
      forceRecipientsByTxn,
      newAssignmentGroupIdsByRecipient,
      newAssignmentScope: targetIds.length > 1 ? 'future' : 'single',
      notify: options.notify !== false,
      source: 'sharing.allocations'
    });
  }

  function syncRecipientProjectionsForOwner(ownerUserId, itemId = null, options = {}) {
    // Se o produtor conhece todos os IDs locais gravados, não percorremos o
    // histórico inteiro. A verificação independente de projeções órfãs e de
    // compras de destino ausentes mantém a proteção de integridade do global.
    // Chamadores sem escopo comprovado continuam no fallback global.
    const scoped = Array.isArray(options.txnIds);
    const scopedIds = scoped ? uniqueIds(options.txnIds) : null;
    const attentionIds = scoped ? repo.listOutstandingProjectionOwnerTxnIds(ownerUserId) : [];
    return syncForOwner(ownerUserId, {
      ...(scoped ? { txnIds: uniqueIds([...scopedIds, ...attentionIds]) } : {}),
      notify: options.notifyDuplicates !== false,
      source: options.source || 'sharing.manual'
    });
  }

  function markCategoryOverride(recipientUserId, txnId) {
    const p = repo.getProjectionByRecipientTxn(recipientUserId, txnId);
    if (!p) return false;
    if (p.category_local_override) return true;
    repo.updateProjection(p.id, { categoryLocalOverride: true });
    repo.addEvent(p, 'recipient_category_override', { actorUserId: recipientUserId });
    return true;
  }
  function getProjectionByRecipientTxn(userId, txnId) { return repo.getProjectionByRecipientTxn(userId, txnId); }
  function getReceivedMetas(userId, txnIds) {
    return repo.listReceivedMetas(userId, txnIds);
  }

  function getReceivedMeta(userId, txnId) {
    const p = repo.getProjectionByRecipientTxn(userId, txnId);
    if (!p) return null;
    const owner = repo.getUser(p.owner_user_id);
    return { projectionId: p.id, state: p.state, ownerUserId: p.owner_user_id, ownerName: owner?.name || '', contestable: p.state === 'active' && repo.activeFriendship(p.owner_user_id, userId) };
  }

  function resolveDuplicate(recipientUserId, projectionId, decision, candidateTxnId = null) {
    let p = repo.getProjectionById(projectionId);
    if (!p || Number(p.recipient_user_id) !== Number(recipientUserId) || p.state !== 'duplicate_pending') throw fail('SHARE_DUPLICATE_NOT_PENDING', 'Essa revisão já foi resolvida.');
    const source = repo.getSourceTransaction(p.owner_user_id, p.owner_txn_id);
    if (!source) throw fail('SHARE_SOURCE_NOT_FOUND', 'A compra original não existe mais.');
    if (decision === 'keep_existing') {
      return db.transaction(() => {
        const current = repo.getProjectionById(projectionId);
        if (current?.state !== 'duplicate_pending') throw fail('SHARE_DUPLICATE_NOT_PENDING', 'Essa revisao ja foi resolvida.');
        const next = repo.updateProjection(current.id, { state: 'duplicate_kept_existing', duplicateDecision: 'keep_existing', pending: null });
        repo.addEvent(next, 'duplicate_keep_existing', { actorUserId: recipientUserId });
        return next;
      })();
    }
    if (decision === 'show_both') {
      return db.transaction(() => {
        const current = repo.getProjectionById(projectionId);
        if (current?.state !== 'duplicate_pending') throw fail('SHARE_DUPLICATE_NOT_PENDING', 'Essa revisao ja foi resolvida.');
        const next = repo.updateProjection(current.id, { state: 'eligible', duplicateDecision: 'show_both' });
        return materializeProjection(next, source, { notify: true, forceDuplicateReview: false }).projection;
      })();
    }
    if (decision === 'replace_manual') {
      const allowed = (p.duplicate_candidates || []).find((c) => Number(c.id) === Number(candidateTxnId) && c.safeReplace);
      if (!allowed) throw fail('SHARE_DUPLICATE_REPLACE_INVALID', 'Escolha uma compra manual válida.');
      const candidate = recipientTxnById.get(recipientUserId, candidateTxnId);
      if (!candidate || candidate.import_id) throw fail('SHARE_DUPLICATE_REPLACE_INVALID', 'Essa compra não pode ser substituída.');
      return db.transaction(() => {
        const current = repo.getProjectionById(projectionId);
        const candidateNow = recipientTxnById.get(recipientUserId, candidateTxnId);
        if (current?.state !== 'duplicate_pending' || !candidateNow || candidateNow.import_id
            || repo.getProjectionByRecipientTxn(recipientUserId, candidateTxnId)
            || db.prepare("SELECT 1 FROM pluggy_financial_links WHERE user_id=? AND local_txn_id=? AND state='active' LIMIT 1")
              .get(recipientUserId, candidateTxnId)) {
          throw fail('SHARE_DUPLICATE_REPLACE_INVALID', 'A compra manual mudou. Revise a duplicidade novamente.');
        }
        const snapshot = snapshotTransaction(recipientUserId, candidateTxnId);
        if (!snapshot) throw fail('SHARE_DUPLICATE_REPLACE_INVALID', 'A compra manual nao esta disponivel.');
        const next = repo.updateProjection(current.id, { state: 'eligible', duplicateDecision: 'replace_manual', manualSnapshot: snapshot, recipientTxnId: Number(candidateTxnId), recipientCreated: false });
        return materializeProjection(next, source, { notify: true, forceDuplicateReview: false, reuseTxnId: Number(candidateTxnId) }).projection;
      })();
    }
    throw fail('SHARE_DUPLICATE_DECISION_INVALID', 'Escolha uma opção válida.');
  }

  function notifyContest(p, source) {
    const recipient = repo.getUser(p.recipient_user_id);
    const msg = catalog('notification.purchase_share.contested', { pessoa: recipient?.name || 'Seu contato', descricao: source.description || 'uma compra', valor: formatBRL(p.shared_amount_cents), ...purchaseMessageContext(source) }, 'Compra contestada', `${recipient?.name || 'Seu contato'} contestou ${source.description || 'uma compra'} de ${formatBRL(p.shared_amount_cents)}.`);
    createNotification({ userId: p.owner_user_id, type: 'purchase_share_contested', title: msg.title,
      body: msg.body,
      href: `/sharing/contests/${p.contest_group_id}`, relatedType: 'purchase_share', relatedId: p.id, groupKey: 'sharing_activity' });
  }
  function notifyResend(p, source) {
    const owner = repo.getUser(p.owner_user_id);
    const msg = catalog('notification.purchase_share.resend', { pessoa: owner?.name || 'Um contato', descricao: source.description || 'uma compra', ...purchaseMessageContext(source) }, 'Compra reenviada', `${owner?.name || 'Um contato'} enviou novamente ${source.description || 'uma compra'}.`);
    createNotification({ userId: p.recipient_user_id, type: 'purchase_share_resend', title: msg.title,
      body: msg.body,
      href: `/sharing/resends/${p.contest_group_id || p.id}`, relatedType: 'purchase_share', relatedId: p.id, groupKey: 'sharing_activity' });
  }
  function notifyResendAnswer(p, accepted) {
    const recipient = repo.getUser(p.recipient_user_id);
    const msg = catalog('notification.purchase_share.resend_answer', { status: accepted ? 'aceito' : 'recusado', pessoa: recipient?.name || 'Seu contato', acao: accepted ? 'aceitou' : 'recusou' }, accepted ? 'Reenvio aceito' : 'Reenvio recusado', `${recipient?.name || 'Seu contato'} ${accepted ? 'aceitou' : 'recusou'} a compra reenviada.`);
    createNotification({ userId: p.owner_user_id, type: 'purchase_share_resend_answer', title: msg.title,
      body: msg.body,
      href: null, relatedType: 'purchase_share', relatedId: p.id, groupKey: 'sharing_activity' });
  }

  function contest(recipientUserId, projectionId, scope = 'single') {
    const base = repo.getProjectionById(projectionId);
    if (!base || Number(base.recipient_user_id) !== Number(recipientUserId) || base.state !== 'active') throw fail('SHARE_CONTEST_INVALID', 'Essa compra não pode ser contestada agora.');
    if (!repo.activeFriendship(base.owner_user_id, recipientUserId)) throw fail('SHARE_FRIENDSHIP_REQUIRED', 'A amizade não está mais ativa.');
    const source = repo.getSourceTransaction(base.owner_user_id, base.owner_txn_id);
    if (!source) throw fail('SHARE_SOURCE_NOT_FOUND', 'A compra original não existe mais.');
    const rows = scopeRows(base.owner_user_id, source, scope === 'future' ? 'future' : 'single');
    const contestableStates = new Set(['active', 'duplicate_pending', 'projection_pending_closed_month', 'source_change_pending']);
    const projections = rows.map((row) => repo.getProjection(base.owner_user_id, row.id, recipientUserId))
      .filter((p) => p && contestableStates.has(p.state));
    for (const p of projections) {
      // Só uma projeção já materializada altera o financeiro ao ser contestada.
      // Revisões de duplicidade e recebimentos ainda pendentes podem ser bloqueados
      // sem exigir a abertura de um mês onde nada entrou nos totais.
      if (!p.recipient_txn_id) continue;
      const recipientTxn = recipientTxnById.get(recipientUserId, p.recipient_txn_id);
      const { month, year } = txMonth(recipientTxn);
      if (month && year && repo.isMonthClosed(recipientUserId, month, year)) throw fail('SHARE_MONTH_CLOSED', 'Reabra o mês para contestar esta compra.');
    }
    const groupId = crypto.randomUUID();
    db.transaction(() => {
      for (const p of projections) {
        const src = repo.getSourceTransaction(p.owner_user_id, p.owner_txn_id);
        const recipientSnapshot = p.recipient_txn_id ? snapshotTransaction(recipientUserId, p.recipient_txn_id) : null;
        if (p.recipient_txn_id) removeMaterializedProjection(p, src, { state: 'contested', notify: false, preserveRecipientSnapshot: true });
        const next = repo.updateProjection(p.id, { state: 'contested', contestGroupId: groupId, contestScope: scope === 'future' ? 'future' : 'single', recipientSnapshot, pending: null, resendStatus: null });
        repo.addEvent(next, 'contested', { actorUserId: recipientUserId, before: recipientSnapshot });
      }
      if (scope === 'future') {
        const family = familyInfo(base.owner_user_id, source);
        const { month, year } = txMonth(source);
        if (family) repo.addFutureBlock({ ownerUserId: base.owner_user_id, recipientUserId, familyKind: family.kind, familyKey: family.key, fromMonth: month, fromYear: year, contestGroupId: groupId });
      }
    })();
    notifyContest(repo.getProjectionById(base.id), source);
    return { contestGroupId: groupId, count: projections.length };
  }

  function respondContest(ownerUserId, groupId, action) {
    const rows = repo.listContestGroup(groupId).filter((p) => Number(p.owner_user_id) === Number(ownerUserId) && p.state === 'contested');
    if (!rows.length) throw fail('SHARE_CONTEST_NOT_FOUND', 'Essa contestação já foi resolvida.');
    const sources = rows.map((p) => ({ p, source: repo.getSourceTransaction(ownerUserId, p.owner_txn_id) })).filter((x) => x.source);
    for (const { source } of sources) {
      const { month, year } = txMonth(source);
      if (repo.isMonthClosed(ownerUserId, month, year)) throw fail('SHARE_MONTH_CLOSED', 'Reabra o mês para responder à contestação.');
    }
    if (action === 'accept') {
      db.transaction(() => {
        for (const { p, source } of sources) {
          const alloc = repo.listAllocations(ownerUserId, source.id).find((a) => Number(a.person_id) === Number(p.owner_person_id));
          if (alloc) shiftAllocationToSelf(ownerUserId, source, alloc);
          const next = repo.updateProjection(p.id, {
            state: 'contest_accepted',
            resendStatus: null,
            pending: null,
            recipientTxnId: null,
            recipientCardId: null,
            manualSnapshot: null,
            recipientSnapshot: null,
            duplicateDecision: null,
            duplicateCandidates: []
          });
          repo.addEvent(next, 'contest_accepted', { actorUserId: ownerUserId });
        }
        repo.resolveFutureBlocksByGroup(groupId, 'accepted');
      })();
      return { accepted: true, count: rows.length };
    }
    if (action === 'reject') {
      db.transaction(() => {
        for (const { p } of sources) {
          const next = repo.updateProjection(p.id, { state: 'contest_rejected', resendStatus: null, pending: null });
          repo.addEvent(next, 'contest_rejected', { actorUserId: ownerUserId });
        }
        repo.resolveFutureBlocksByGroup(groupId, 'rejected');
      })();
      return { accepted: false, count: rows.length };
    }
    throw fail('SHARE_CONTEST_ACTION_INVALID', 'Escolha aceitar ou rejeitar.');
  }

  function requestResend(ownerUserId, groupId) {
    const rows = repo.listContestGroup(groupId).filter((p) => Number(p.owner_user_id) === Number(ownerUserId) && ['contest_rejected', 'resend_rejected'].includes(p.state));
    if (!rows.length) throw fail('SHARE_RESEND_INVALID', 'Essa compra não pode ser reenviada agora.');
    if (!rows.every((p) => repo.activeFriendship(p.owner_user_id, p.recipient_user_id))) throw fail('SHARE_FRIENDSHIP_REQUIRED', 'A amizade precisa estar ativa para reenviar.');
    db.transaction(() => {
      for (const p of rows) {
        const next = repo.updateProjection(p.id, { state: 'resend_pending', resendStatus: 'pending' });
        repo.addEvent(next, 'resend_requested', { actorUserId: ownerUserId });
      }
      repo.resolveFutureBlocksByGroup(groupId, 'resend_pending');
    })();
    const first = rows[0], source = repo.getSourceTransaction(first.owner_user_id, first.owner_txn_id);
    if (source) notifyResend(repo.getProjectionById(first.id), source);
    return { count: rows.length };
  }

  function respondResend(recipientUserId, groupId, action) {
    const rows = repo.listContestGroup(groupId).filter((p) => Number(p.recipient_user_id) === Number(recipientUserId) && p.state === 'resend_pending');
    if (!rows.length) throw fail('SHARE_RESEND_NOT_FOUND', 'Esse reenvio já foi respondido.');
    if (action === 'reject') {
      db.transaction(() => {
        rows.forEach((p) => { const next = repo.updateProjection(p.id, { state: 'resend_rejected', resendStatus: 'rejected' }); repo.addEvent(next, 'resend_rejected', { actorUserId: recipientUserId }); });
        repo.resolveFutureBlocksByGroup(groupId, 'resend_rejected');
      })();
      notifyResendAnswer(rows[0], false);
      return { accepted: false, count: rows.length };
    }
    if (action !== 'accept') throw fail('SHARE_RESEND_ACTION_INVALID', 'Escolha aceitar ou recusar.');
    for (const p of rows) {
      const source = repo.getSourceTransaction(p.owner_user_id, p.owner_txn_id);
      if (!source) continue;
      const { month, year } = txMonth(source);
      if (repo.isMonthClosed(recipientUserId, month, year)) throw fail('SHARE_MONTH_CLOSED', 'Reabra o mês para aceitar esta compra.');
    }
    db.transaction(() => {
      for (const p of rows) {
        const source = repo.getSourceTransaction(p.owner_user_id, p.owner_txn_id);
        if (!source || !repo.activeFriendship(p.owner_user_id, recipientUserId)) continue;
        let next = repo.updateProjection(p.id, { state: 'eligible', resendStatus: 'accepted' });
        if (p.recipient_snapshot && !p.manual_snapshot && !p.recipient_txn_id) {
          // A projeção será recriada e o rateio local anterior reaplicado logo após.
          const out = materializeProjection(next, source, { notify: false, forceDuplicateReview: true });
          next = out.projection;
          if (out.projection?.state === 'active' && p.recipient_snapshot?.allocations?.length) {
            deleteAlloc.run(recipientUserId, out.projection.recipient_txn_id);
            const targetAmount = Number(out.projection.shared_amount_cents || 0);
            const old = p.recipient_snapshot.allocations;
            const total = old.reduce((s, a) => s + Math.abs(Number(a.share_cents || 0)), 0) || old.length;
            let used = 0;
            old.forEach((a, index) => {
              const nextAbs = index === old.length - 1 ? Math.abs(targetAmount) - used : Math.floor(Math.abs(targetAmount) * Math.abs(Number(a.share_cents || 0)) / total);
              if (index !== old.length - 1) used += nextAbs;
              insertAlloc.run(recipientUserId, out.projection.recipient_txn_id, a.person_id, (targetAmount < 0 ? -1 : 1) * nextAbs, nowIso());
            });
          }
        } else {
          const restoredManualTxnId = Number(p.manual_snapshot?.transaction?.id || 0) || null;
          materializeProjection(next, source, { notify: false, forceDuplicateReview: !restoredManualTxnId, reuseTxnId: restoredManualTxnId });
        }
        repo.addEvent(repo.getProjectionById(p.id), 'resend_accepted', { actorUserId: recipientUserId });
      }
      // Um reenvio do escopo originalmente rejeitado reabre a familia quando aceito.
      // Uma NOVA atribuicao depois de contestacao aceita, porem, pode ser granular
      // (por exemplo somente a parcela 2/3) e nao deve liberar automaticamente
      // todas as proximas ocorrencias que continuaram aceitas como contestadas.
      const isNewAssignmentAfterAcceptedContest = rows.some((p) => p.pending?.kind === 'new_assignment_after_contest');
      if (!isNewAssignmentAfterAcceptedContest) repo.resolveFutureBlocksByGroup(groupId, 'resend_accepted');
    })();
    notifyResendAnswer(rows[0], true);
    return { accepted: true, count: rows.length };
  }

  function detachProjection(p, state = 'friendship_ended') {
    const next = repo.updateProjection(p.id, { state, detachedAt: nowIso(), pending: null, resendStatus: null });
    repo.addEvent(next, state, { after: { detachedAt: next.detached_at } });
    return next;
  }
  function detachFriendship(userA, userB) {
    const projections = db.prepare(`SELECT * FROM purchase_share_projections WHERE
      (owner_user_id=? AND recipient_user_id=?) OR (owner_user_id=? AND recipient_user_id=?)`).all(userA, userB, userB, userA);
    db.transaction(() => {
      for (const raw of projections) {
        const p = repo.getProjectionById(raw.id);
        if (!['removed', 'friendship_ended', 'detached_legacy'].includes(p.state)) detachProjection(p, 'friendship_ended');
      }
      repo.clearMappingsForFriendship(userA, userB);
      db.prepare(`UPDATE purchase_share_pluggy_rules SET status='inactive',updated_at=? WHERE
        (owner_user_id=? AND recipient_user_id=?) OR (owner_user_id=? AND recipient_user_id=?)`).run(nowIso(), userA, userB, userB, userA);
      db.prepare(`UPDATE purchase_share_future_blocks SET state='friendship_ended',updated_at=? WHERE
        (owner_user_id=? AND recipient_user_id=?) OR (owner_user_id=? AND recipient_user_id=?)`).run(nowIso(), userA, userB, userB, userA);
    })();
    return { detached: projections.length };
  }

  function applyPendingForUser(recipientUserId) {
    const rows = repo.listRecipientProjections(recipientUserId, ['projection_pending_closed_month', 'source_change_pending', 'source_removed_pending']);
    const totals = { applied: 0, blocked: 0, missing: 0 };
    for (const p of rows) {
      const source = repo.getSourceTransaction(p.owner_user_id, p.owner_txn_id);
      const pending = p.pending || {};
      if (!source && pending.kind !== 'remove') { totals.missing += 1; continue; }
      const month = Number(source?.effective_month || source?.due_month || pending.sourceSnapshot?.effective_month || pending.toMonth || 0);
      const year = Number(source?.effective_year || source?.due_year || pending.sourceSnapshot?.effective_year || pending.toYear || 0);
      const recipientRow = p.recipient_txn_id ? recipientTxnById.get(recipientUserId, p.recipient_txn_id) : null;
      const current = txMonth(recipientRow);
      const targetClosed = month && year && repo.isMonthClosed(recipientUserId, month, year);
      const currentClosed = current.month && current.year && (current.month !== month || current.year !== year)
        && repo.isMonthClosed(recipientUserId, current.month, current.year);
      if (targetClosed || currentClosed) { totals.blocked += 1; continue; }
      if (pending.kind === 'remove' || p.state === 'source_removed_pending') removeMaterializedProjection(p, source, { state: pending.nextState || 'removed', notify: true });
      else materializeProjection(repo.updateProjection(p.id, { state: 'eligible' }), source, { notify: p.state === 'projection_pending_closed_month' });
      totals.applied += 1;
    }
    return totals;
  }

  function setCardMapping(recipientUserId, ownerUserId, ownerCardId, recipientCardId = null) {
    if (recipientCardId) {
      const card = targetCard.get(recipientUserId, recipientCardId);
      if (!card || Number(card.active || 0) !== 1 || Number(card.synthetic || 0) === 1) throw fail('SHARE_MAPPING_CARD_INVALID', 'Escolha um cartão local ativo.');
    }
    if (!repo.getSyntheticCard(recipientUserId, ownerUserId)) throw fail('SHARE_SYNTHETIC_NOT_FOUND', 'Cartão virtual não encontrado.');
    return db.transaction(() => {
      if (missingMappingRecipient.get(recipientUserId, ownerUserId, ownerCardId)) {
        throw fail('SHARE_RECIPIENT_TXN_MISSING', 'O mapeamento nao pode ser alterado: compra compartilhada ausente.');
      }
      repo.setMapping(recipientUserId, ownerUserId, ownerCardId, recipientCardId || null);
      const rows = repo.listOpenProjectionRowsForOwnerCard(recipientUserId, ownerUserId, ownerCardId);
      for (const p of rows) {
        const source = repo.getSourceTransaction(p.owner_user_id, p.owner_txn_id);
        const recipientTxn = p.recipient_txn_id ? recipientTxnById.get(recipientUserId, p.recipient_txn_id) : null;
        if (p.recipient_txn_id && !recipientTxn) {
          throw fail('SHARE_RECIPIENT_TXN_MISSING', 'Compra compartilhada ausente durante a alteracao do mapeamento.');
        }
        const periodSource = source || recipientTxn;
        if (!periodSource) continue;
        const { month, year } = txMonth(periodSource);
        if (repo.isMonthClosed(recipientUserId, month, year)) continue;
        const destination = resolveDestinationCard(recipientUserId, ownerUserId, ownerCardId);
        if (p.recipient_txn_id && db.prepare('UPDATE transactions SET card_id=? WHERE user_id=? AND id=?')
          .run(destination.cardId, recipientUserId, p.recipient_txn_id).changes !== 1) {
          throw fail('SHARE_RECIPIENT_TXN_MISSING', 'Compra compartilhada nao atualizada no mapeamento.');
        }
        repo.updateProjection(p.id, { recipientCardId: destination.cardId, syntheticCardId: destination.syntheticCardId || p.synthetic_card_id });
        if (p.synthetic_card_id) refreshSyntheticStatement(recipientUserId, p.synthetic_card_id, month, year);
        if (destination.syntheticCardId) refreshSyntheticStatement(recipientUserId, destination.syntheticCardId, month, year);
      }
      return repo.getMapping(recipientUserId, ownerUserId, ownerCardId);
    })();
  }
  function handleRecipientCardDeactivated(recipientUserId, cardId) {
    const mappings = repo.listMappingsByRecipientCard(recipientUserId, cardId);
    for (const mapping of mappings) setCardMapping(recipientUserId, mapping.owner_user_id, mapping.owner_card_id, null);
    return { reset: mappings.length };
  }

  function getSyntheticCardView(recipientUserId, cardId) {
    const synthetic = repo.getSyntheticByCard(recipientUserId, cardId);
    if (!synthetic) return null;
    const ownerCards = repo.listOwnerCardsForSynthetic(recipientUserId, synthetic.owner_user_id).map((card) => {
      const projection = db.prepare(`SELECT p.* FROM purchase_share_projections p WHERE p.recipient_user_id=? AND p.owner_user_id=? AND p.owner_card_id=? ORDER BY p.id DESC LIMIT 1`)
        .get(recipientUserId, synthetic.owner_user_id, card.owner_card_id);
      const source = projection ? repo.getSourceTransaction(synthetic.owner_user_id, projection.owner_txn_id) : null;
      const recipientTxn = projection?.recipient_txn_id ? recipientTxnById.get(recipientUserId, projection.recipient_txn_id) : null;
      const fallbackSource = recipientTxn ? {
        card_id: Number(card.owner_card_id),
        effective_month: Number(recipientTxn.due_month || 0),
        effective_year: Number(recipientTxn.due_year || 0),
        owner_card_due_day: card.due_day,
        owner_card_holiday_scope: card.holiday_scope,
        owner_card_last4: card.last4
      } : null;
      const dueDate = projection && (source || fallbackSource) ? effectiveSourceDueDate(projection, source || fallbackSource) : null;
      return { ...card, effective_due_date: dueDate };
    });
    return { ...synthetic, ownerCards, localCards: repo.listRecipientLocalCards(recipientUserId) };
  }

  function syncPluggyEndingRule(ownerUserId, itemId, accountId, last4) {
    const cleanLast4 = String(last4 || '').replace(/\D/g, '').slice(-4);
    const ending = db.prepare(`SELECT * FROM pluggy_card_endings WHERE user_id=? AND item_id=? AND account_id=? AND last4=? LIMIT 1`).get(ownerUserId, itemId, accountId, cleanLast4);
    if (!ending || ending.classification !== 'card' || !ending.person_id) {
      repo.deactivatePluggyRule(ownerUserId, itemId, accountId, cleanLast4);
      return null;
    }
    const link = repo.getPersonLink(ownerUserId, ending.person_id);
    if (!link?.linked_user_id || !repo.activeFriendship(ownerUserId, link.linked_user_id)) {
      repo.deactivatePluggyRule(ownerUserId, itemId, accountId, cleanLast4);
      return null;
    }
    return repo.upsertPluggyRule({ ownerUserId, itemId, accountId, last4: cleanLast4, ownerPersonId: ending.person_id, recipientUserId: link.linked_user_id, effectiveFrom: nowIso() });
  }
  function listPluggyRules(ownerUserId) { return repo.listPluggyRules(ownerUserId); }
  function deactivatePluggyRulesForItem(ownerUserId, itemId) { return repo.deactivatePluggyRulesForItem(ownerUserId, itemId); }

  function bootstrapPluggyRulesFromEndings() {
    const bootstrapKey = 'purchase_sharing_pluggy_rules_bootstrapped';
    if (repo.getSetting(bootstrapKey) === '1') return { activated: 0, skipped: 0, alreadyBootstrapped: true };
    const effective = repo.getEffectiveFrom() || nowIso();
    const rows = db.prepare(`SELECT e.user_id,e.item_id,e.account_id,e.last4,e.person_id,pal.linked_user_id
      FROM pluggy_card_endings e
      JOIN person_app_links pal ON pal.owner_user_id=e.user_id AND pal.person_id=e.person_id
      WHERE e.classification='card' AND e.person_id IS NOT NULL`).all();
    let activated = 0, skipped = 0;
    db.transaction(() => {
      for (const row of rows) {
        if (!row.linked_user_id || !repo.activeFriendship(row.user_id, row.linked_user_id)) { skipped += 1; continue; }
        const existing = repo.getPluggyRule(row.user_id, row.item_id, row.account_id, row.last4);
        if (existing?.status === 'active') { skipped += 1; continue; }
        repo.upsertPluggyRule({ ownerUserId: row.user_id, itemId: row.item_id, accountId: row.account_id, last4: row.last4, ownerPersonId: row.person_id, recipientUserId: row.linked_user_id, effectiveFrom: effective });
        activated += 1;
      }
      // O bootstrap acontece uma unica vez. Reabrir amizade nao pode reativar
      // silenciosamente uma regra antiga de final Pluggy apos um restart.
      repo.setSetting(bootstrapKey, '1');
    })();
    return { activated, skipped, alreadyBootstrapped: false };
  }

  function historicalTargets(ownerUserId, txnIds, includeFuture = false) {
    const byId = new Map();
    for (const id of uniqueIds(txnIds)) {
      const source = repo.getSourceTransaction(ownerUserId, id);
      if (!source || repo.getProjectionByRecipientTxn(ownerUserId, source.id)) continue;
      for (const row of scopeRows(ownerUserId, source, includeFuture ? 'future' : 'single')) {
        if (!repo.getProjectionByRecipientTxn(ownerUserId, row.id)) byId.set(Number(row.id), row);
      }
    }
    return [...byId.values()].sort((a, b) => (Number(a.effective_year) - Number(b.effective_year)) || (Number(a.effective_month) - Number(b.effective_month)) || (Number(a.id) - Number(b.id)));
  }
  function previewHistoricalSend(ownerUserId, txnIds, { includeFuture = false } = {}) {
    const rows = historicalTargets(ownerUserId, txnIds, includeFuture);
    const summary = { selected: uniqueIds(txnIds).length, reached: rows.length, processable: 0, alreadySent: 0, noFriendship: 0, noRecipient: 0, contested: 0, closedRecipient: 0, totalCents: 0, items: [] };
    for (const source of rows) {
      const allocs = repo.listAllocations(ownerUserId, source.id).filter((a) => Number(a.share_cents || 0) !== 0 && a.linked_user_id);
      if (!allocs.length) summary.noRecipient += 1;
      for (const a of allocs) {
        const p = repo.getProjection(ownerUserId, source.id, a.linked_user_id);
        let status = 'processable';
        if (!repo.activeFriendship(ownerUserId, a.linked_user_id)) { status = 'no_friendship'; summary.noFriendship += 1; }
        else if (p && ['active', 'duplicate_kept_existing', 'duplicate_pending', 'projection_pending_closed_month', 'source_change_pending', 'detached_legacy'].includes(p.state)) { status = 'already_sent'; summary.alreadySent += 1; }
        else if (p && ['contested', 'contest_rejected', 'resend_pending', 'resend_rejected', 'contest_accepted'].includes(p.state)) { status = 'contested'; summary.contested += 1; }
        else {
          summary.processable += 1; summary.totalCents += Number(a.share_cents || 0);
          const { month, year } = txMonth(source); if (repo.isMonthClosed(a.linked_user_id, month, year)) summary.closedRecipient += 1;
        }
        summary.items.push({ txnId: Number(source.id), recipientUserId: Number(a.linked_user_id), personId: Number(a.person_id), amountCents: Number(a.share_cents || 0), status });
      }
    }
    return summary;
  }
  function executeHistoricalSend(ownerUserId, txnIds, { includeFuture = false } = {}) {
    const preview = previewHistoricalSend(ownerUserId, txnIds, { includeFuture });
    const forceRecipientsByTxn = new Map();
    for (const item of preview.items.filter((i) => i.status === 'processable')) {
      if (!forceRecipientsByTxn.has(item.txnId)) forceRecipientsByTxn.set(item.txnId, new Set());
      forceRecipientsByTxn.get(item.txnId).add(item.recipientUserId);
    }
    const result = syncForOwner(ownerUserId, { txnIds: [...forceRecipientsByTxn.keys()], forceRecipientsByTxn, notify: true });
    return { preview, result };
  }

  function reconcileScopeRows(ownerUserId, rule, scope = 'current', month = null, year = null) {
    let start = null, end = null;
    const now = new Date();
    if (scope === 'current') { start = { month: now.getMonth() + 1, year: now.getFullYear() }; end = start; }
    else if (scope === 'next') { const d = new Date(Date.UTC(now.getFullYear(), now.getMonth() + 1, 1)); start = { month: d.getUTCMonth() + 1, year: d.getUTCFullYear() }; end = start; }
    else if (scope === 'month') { start = { month: Number(month), year: Number(year) }; end = start; }
    const sql = `SELECT t.*,COALESCE(t.due_month,i.month) AS effective_month,COALESCE(t.due_year,i.year) AS effective_year,
      c.name AS owner_card_name,c.due_day AS owner_card_due_day,c.holiday_scope AS owner_card_holiday_scope,c.last4 AS owner_card_last4,
      pfl.item_id,pfl.account_id,pfl.transaction_id,pt.card_last4
      FROM pluggy_financial_links pfl JOIN transactions t ON t.user_id=pfl.user_id AND t.id=pfl.local_txn_id
      LEFT JOIN imports i ON i.id=t.import_id AND i.user_id=t.user_id
      JOIN pluggy_transactions pt ON pt.user_id=pfl.user_id AND pt.item_id=pfl.item_id AND pt.account_id=pfl.account_id AND pt.transaction_id=pfl.transaction_id
      JOIN cards c ON c.id=t.card_id AND c.user_id=t.user_id
      WHERE pfl.user_id=? AND pfl.item_id=? AND pfl.account_id=? AND pfl.state='active' AND pt.card_last4=?`;
    return db.prepare(sql).all(ownerUserId, rule.item_id, rule.account_id, rule.last4)
      .filter((r) => !start || (Number(r.effective_month) === start.month && Number(r.effective_year) === start.year));
  }
  function previewReconcile(ownerUserId, ruleId, input = {}) {
    const rule = db.prepare("SELECT * FROM purchase_share_pluggy_rules WHERE id=? AND owner_user_id=? AND status='active'").get(ruleId, ownerUserId);
    if (!rule) throw fail('SHARE_PLUGGY_RULE_NOT_FOUND', 'Regra do cartão não encontrada.');
    const rows = reconcileScopeRows(ownerUserId, rule, input.scope || 'current', input.month, input.year);
    const summary = {
      found: rows.length, reconcile: 0, alreadySent: 0, manualPreserved: 0, closedOwner: 0,
      closedRecipient: 0, duplicatePending: 0, noFriendship: 0, failures: 0, totalCents: 0, items: []
    };
    for (const source of rows) {
      const allocs = repo.listAllocations(ownerUserId, source.id);
      const maria = allocs.find((a) => Number(a.person_id) === Number(rule.owner_person_id));
      const hasManual = allocs.length > 0;
      const p = repo.getProjection(ownerUserId, source.id, rule.recipient_user_id);
      let status = 'reconcile';
      let amount = Number(maria?.share_cents || source.amount_cents || 0);
      const needsAllocationChange = !maria && !hasManual;
      const recipientClosed = repo.isMonthClosed(rule.recipient_user_id, source.effective_month, source.effective_year);
      if (!repo.activeFriendship(ownerUserId, rule.recipient_user_id)) { status = 'no_friendship'; summary.noFriendship += 1; }
      else if (p && ['active', 'duplicate_kept_existing', 'projection_pending_closed_month', 'source_change_pending', 'detached_legacy'].includes(p.state)) { status = 'already_sent'; summary.alreadySent += 1; }
      else if (p?.state === 'duplicate_pending') { status = 'duplicate_pending'; summary.duplicatePending += 1; }
      else if (hasManual && !maria) { status = 'manual_preserved'; summary.manualPreserved += 1; amount = 0; }
      else if (needsAllocationChange && repo.isMonthClosed(ownerUserId, source.effective_month, source.effective_year)) { status = 'closed_owner'; summary.closedOwner += 1; }
      let duplicateExpected = false;
      if (status === 'reconcile') {
        summary.reconcile += 1;
        summary.totalCents += amount;
        if (recipientClosed) summary.closedRecipient += 1;
        duplicateExpected = !p && duplicateCandidates(rule.recipient_user_id, source, amount).length > 0;
        if (duplicateExpected) summary.duplicatePending += 1;
      }
      summary.items.push({
        txnId: Number(source.id), status, amountCents: amount, needsAllocationChange, recipientClosed, duplicateExpected,
        effectiveMonth: Number(source.effective_month || 0), effectiveYear: Number(source.effective_year || 0)
      });
    }
    return { rule, summary };
  }

  function executeReconcile(ownerUserId, ruleId, input = {}) {
    const dry = previewReconcile(ownerUserId, ruleId, input);
    const executed = {
      reconciled: 0, materialized: 0, pendingClosedRecipient: 0, duplicateReview: 0,
      skippedAfterRevalidation: 0, failures: 0,
      alreadySent: dry.summary.alreadySent, manualPreserved: dry.summary.manualPreserved,
      closedOwner: dry.summary.closedOwner, noFriendship: dry.summary.noFriendship
    };

    for (const item of dry.summary.items.filter((i) => i.status === 'reconcile')) {
      try {
        const currentDry = previewReconcile(ownerUserId, ruleId, input);
        const live = currentDry.summary.items.find((x) => x.txnId === item.txnId);
        const sameRule = Number(currentDry.rule.owner_person_id) === Number(dry.rule.owner_person_id)
          && Number(currentDry.rule.recipient_user_id) === Number(dry.rule.recipient_user_id)
          && String(currentDry.rule.item_id) === String(dry.rule.item_id)
          && String(currentDry.rule.account_id) === String(dry.rule.account_id)
          && String(currentDry.rule.last4) === String(dry.rule.last4);
        const samePreview = !!live && live.status === 'reconcile'
          && Number(live.amountCents || 0) === Number(item.amountCents || 0)
          && !!live.needsAllocationChange === !!item.needsAllocationChange
          && !!live.recipientClosed === !!item.recipientClosed
          && !!live.duplicateExpected === !!item.duplicateExpected;
        if (!sameRule || !samePreview) { executed.skippedAfterRevalidation += 1; continue; }

        const result = db.transaction(() => {
          if (live.needsAllocationChange) {
            deleteAlloc.run(ownerUserId, item.txnId);
            insertAlloc.run(ownerUserId, item.txnId, currentDry.rule.owner_person_id, Number(live.amountCents || 0), nowIso());
          }
          const force = new Map([[Number(item.txnId), new Set([Number(currentDry.rule.recipient_user_id)])]]);
          return syncForOwner(ownerUserId, { txnIds: [Number(item.txnId)], forceRecipientsByTxn: force, notify: true });
        })();

        executed.reconciled += 1;
        executed.materialized += Number(result.created || 0);
        executed.pendingClosedRecipient += Number(result.pending || 0);
        executed.duplicateReview += Number(result.duplicate || 0);
      } catch (_) {
        executed.failures += 1;
      }
    }
    return { dryRun: dry.summary, executed };
  }

  function getPluggyShareCenter(ownerUserId) {
    return { rules: repo.listPluggyRules(ownerUserId) };
  }

  // Borda de avatar = estado confirmado no banco, não apenas string do vínculo.
  // Não expor metadados do destinatário para a UI: somente o estado por pessoa.
  function getParticipantDeliveryStatuses(ownerUserId, txnIds) {
    const rows = repo.listOwnerDeliveryRows(ownerUserId, uniqueIds(txnIds));
    const candidateIds = new Set();
    const candidatesByRow = new Map();
    for (const row of rows) {
      if (row.projection_state !== 'duplicate_kept_existing') continue;
      const candidates = json(row.duplicate_candidates_json, []);
      const ids = (Array.isArray(candidates) ? candidates : [])
        .map((candidate) => Number(candidate.id || 0)).filter((id) => Number.isInteger(id) && id > 0);
      candidatesByRow.set(row, ids);
      ids.forEach((id) => candidateIds.add(id));
    }
    const existingCandidates = new Map(repo.listExistingRecipientTransactions([...candidateIds])
      .map((txn) => [Number(txn.id), Number(txn.user_id)]));
    const statuses = {};
    const blocked = new Set(['contested','contest_rejected','contest_accepted','resend_pending','resend_rejected']);
    const historical = new Set(['friendship_ended','detached_legacy']);
    for (const row of rows) {
      let status = 'neutral';
      if (Number(row.friendship_active) && !historical.has(row.projection_state)) {
        if (blocked.has(row.projection_state)) {
          status = 'purple';
        } else if (row.projection_state === 'duplicate_kept_existing') {
          const match = (candidatesByRow.get(row) || []).some((id) => existingCandidates.get(id) === Number(row.recipient_user_id));
          status = match ? 'green' : 'yellow';
        } else if (Number(row.recipient_txn_exists) && row.projection_state) {
          status = 'green';
        } else {
          status = row.projection_state ? 'yellow' : 'red';
        }
      }
      if (!statuses[row.txn_id]) statuses[row.txn_id] = {};
      statuses[row.txn_id][row.person_id] = status;
    }
    return statuses;
  }

  function getSendCapabilities(ownerUserId, txnIds) {
    const out = {};
    const ids = uniqueIds(txnIds);
    if (!ids.length) return out;
    const context = repo.getSendCapabilityInputs(ownerUserId, ids);
    for (const id of ids) {
      const source = context.sources.get(id);
      if (!source || context.receivedTxnIds.has(id)) {
        out[id] = { canSend: false, canPreviewSend: false, canIncludeFuture: false, pendingRecipients: 0, resendGroups: [] };
        continue;
      }
      const allocs = (context.allocations.get(id) || [])
        .filter((a) => Number(a.share_cents || 0) !== 0 && Number(a.linked_user_id || 0) > 0);
      let pending = 0; let previewTargets = 0; const resendGroups = [];
      for (const a of allocs) {
        const recipientId = Number(a.linked_user_id);
        const p = context.projections.get(`${id}:${recipientId}`);
        if (!p) {
          previewTargets += 1;
          if (context.activeFriendIds.has(recipientId)) pending += 1;
        }
        if (p && ['contest_rejected','resend_rejected'].includes(p.state) && context.activeFriendIds.has(recipientId)) {
          resendGroups.push({ projectionId: p.id, groupId: p.contest_group_id,
            recipientUserId: p.recipient_user_id, recipientName: context.userNames.get(Number(p.recipient_user_id)) || '' });
        }
      }
      out[id] = { canSend: pending > 0, canPreviewSend: previewTargets > 0,
        canIncludeFuture: context.futureFamilyIds.has(id), pendingRecipients: pending, resendGroups };
    }
    return out;
  }

  function getDuplicateReview(recipientUserId, projectionId) {
    const projection = repo.getProjectionById(projectionId);
    if (!projection || Number(projection.recipient_user_id) !== Number(recipientUserId) || projection.state !== 'duplicate_pending') return null;
    return { projection, source: repo.getSourceTransaction(projection.owner_user_id, projection.owner_txn_id),
      owner: repo.getUser(projection.owner_user_id),
      ownerAvatar: repo.getSenderAvatarForRecipient?.(recipientUserId, projection.owner_user_id) || '',
      candidates: projection.duplicate_candidates || [] };
  }
  // Uma URL recebida por notificacao continua abrindo a compra indicada.
  // Exibe tambem as outras pendencias do MESMO destinatario, sem ampliar permissoes.
  function getPendingDuplicateReviews(recipientUserId, selectedProjectionId) {
    const selected = getDuplicateReview(recipientUserId, selectedProjectionId);
    if (!selected) return null;
    const pending = repo.listRecipientProjections(recipientUserId, ['duplicate_pending']);
    const others = pending.filter((p) => Number(p.id) !== Number(selectedProjectionId))
      .slice(0, 79).map((p) => getDuplicateReview(recipientUserId, p.id)).filter(Boolean);
    return { reviews: [selected, ...others], pendingCount: pending.length, selectedProjectionId: Number(selectedProjectionId) };
  }
  function getNextDuplicateReviewId(recipientUserId) {
    return repo.listRecipientProjections(recipientUserId, ['duplicate_pending'])[0]?.id || null;
  }
  function getDuplicateAttentionSummary(recipientUserId) {
    return repo.getRecipientDuplicateAttentionSummary(recipientUserId);
  }
  // Contagem por GRUPO, sempre limitada ao titular (contestacao) ou ao
  // destinatario (reenvio), sem depender da competencia em /detalhamento.
  function getContestAttentionSummary(ownerUserId) {
    return {
      pendingCount: repo.countPendingDecisionGroups(ownerUserId, 'contest'),
      firstGroupId: repo.listPendingDecisionGroupIds(ownerUserId, 'contest', 1)[0] || null
    };
  }
  function getResendAttentionSummary(recipientUserId) {
    return {
      pendingCount: repo.countPendingDecisionGroups(recipientUserId, 'resend'),
      firstGroupId: repo.listPendingDecisionGroupIds(recipientUserId, 'resend', 1)[0] || null
    };
  }
  // O agrupamento e estritamente informativo: nunca alterar centavos nem o escopo
  // das decisoes de contestacao e reenvio. Competencias e cartoes heterogeneos
  // sao mostrados como multiplos para nao ocultar parte do grupo.
  function reviewGroupSummary(rows) {
    const cents = rows.reduce((sum, { projection }) => sum + Number(projection.shared_amount_cents || 0), 0);
    const months = [...new Set(rows.map(({ source }) => {
      const month = Number(source.effective_month || source.due_month || 0);
      const year = Number(source.effective_year || source.due_year || 0);
      return month >= 1 && month <= 12 && year > 2000 ? `${year}-${String(month).padStart(2, '0')}` : '';
    }).filter(Boolean))];
    const cards = [...new Set(rows.map(({ source }) => String(source.owner_card_name || '').trim()).filter(Boolean))];
    return {
      totalCents: cents,
      monthLabel: months.length === 1 ? months[0] : (months.length > 1 ? 'Vários meses' : 'Não informada'),
      cardLabel: cards.length === 1 ? cards[0] : (cards.length > 1 ? 'Vários cartões' : 'Não informado'),
      purchaseCount: rows.length
    };
  }
  function getContestReview(ownerUserId, groupId) {
    const rows = repo.listContestGroup(groupId).filter((p) => Number(p.owner_user_id) === Number(ownerUserId) && p.state === 'contested');
    if (!rows.length) return null;
    const recipient = repo.getUser(rows[0].recipient_user_id);
    const purchases = rows.map((p) => ({ projection: p, source: repo.getSourceTransaction(p.owner_user_id, p.owner_txn_id) })).filter((x) => x.source);
    return { groupId, recipient, recipientAvatar: repo.getSenderAvatarForRecipient?.(ownerUserId, rows[0].recipient_user_id) || '',
      rows: purchases, summary: reviewGroupSummary(purchases) };
  }
  function getResendReview(recipientUserId, groupId) {
    const rows = repo.listContestGroup(groupId).filter((p) => Number(p.recipient_user_id) === Number(recipientUserId) && p.state === 'resend_pending');
    if (!rows.length) return null;
    const owner = repo.getUser(rows[0].owner_user_id);
    const purchases = rows.map((p) => ({ projection: p, source: repo.getSourceTransaction(p.owner_user_id, p.owner_txn_id) })).filter((x) => x.source);
    return { groupId, owner, ownerAvatar: repo.getSenderAvatarForRecipient?.(recipientUserId, rows[0].owner_user_id) || '',
      rows: purchases, summary: reviewGroupSummary(purchases) };
  }
  // Notificacoes continuam abrindo primeiro o grupo indicado; os demais grupos
  // pendentes pertencem ao mesmo usuario e conservam POST/CSRF independentes.
  function getPendingGroupReviews(userId, selectedGroupId, kind) {
    const getOne = kind === 'contest' ? getContestReview : getResendReview;
    const selected = getOne(userId, selectedGroupId);
    if (!selected) return null;
    const ids = repo.listPendingDecisionGroupIds(userId, kind, 80);
    const others = ids.filter((id) => String(id) !== String(selectedGroupId)).slice(0, 79)
      .map((id) => getOne(userId, id)).filter(Boolean);
    return { groups: [selected, ...others], selectedGroupId: String(selectedGroupId),
      pendingCount: repo.countPendingDecisionGroups(userId, kind) };
  }
  function getPendingContestReviews(userId, groupId) {
    return getPendingGroupReviews(userId, groupId, 'contest');
  }
  function getPendingResendReviews(userId, groupId) {
    return getPendingGroupReviews(userId, groupId, 'resend');
  }
  function getNextContestReviewGroupId(userId) {
    return repo.listPendingDecisionGroupIds(userId, 'contest', 1)[0] || null;
  }
  function getNextResendReviewGroupId(userId) {
    return repo.listPendingDecisionGroupIds(userId, 'resend', 1)[0] || null;
  }

  return {
    repo,
    syncForOwner,
    syncAfterAllocationChange,
    syncRecipientProjectionsForOwner,
    getProjectionByRecipientTxn,
    getReceivedMeta,
    getReceivedMetas,
    markCategoryOverride,
    resolveDuplicate,
    contest,
    respondContest,
    requestResend,
    respondResend,
    detachFriendship,
    applyPendingForUser,
    setCardMapping,
    handleRecipientCardDeactivated,
    getSyntheticCardView,
    syncPluggyEndingRule,
    bootstrapPluggyRulesFromEndings,
    listPluggyRules,
    deactivatePluggyRulesForItem,
    getPluggyShareCenter,
    getDuplicateReview,
    getPendingDuplicateReviews,
    getNextDuplicateReviewId,
    getDuplicateAttentionSummary,
    getContestAttentionSummary,
    getResendAttentionSummary,
    getContestReview,
    getResendReview,
    getPendingContestReviews,
    getPendingResendReviews,
    getNextContestReviewGroupId,
    getNextResendReviewGroupId,
    getSendCapabilities,
    getParticipantDeliveryStatuses,
    previewHistoricalSend,
    executeHistoricalSend,
    previewReconcile,
    executeReconcile,
    refreshSyntheticStatement,
    ensureSyntheticCard,
    isSyntheticCard(userId, cardId) { return !!repo.getSyntheticByCard(userId, cardId); },
    listSyntheticCardsForRecipient(userId) { return repo.listSyntheticCardsForRecipient(userId); },
    getEffectiveFrom() { return repo.getEffectiveFrom(); }
  };
}

module.exports = { createPurchaseSharingService };
