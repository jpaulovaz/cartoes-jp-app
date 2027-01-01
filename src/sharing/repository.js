'use strict';

function createPurchaseSharingRepository({ db }) {
  const projectionByKey = db.prepare(`SELECT * FROM purchase_share_projections
    WHERE owner_user_id=? AND owner_txn_id=? AND recipient_user_id=? LIMIT 1`);
  const projectionById = db.prepare(`SELECT * FROM purchase_share_projections WHERE id=? LIMIT 1`);
  const projectionByRecipientTxn = db.prepare(`SELECT * FROM purchase_share_projections
    WHERE recipient_user_id=? AND recipient_txn_id=? ORDER BY id DESC LIMIT 1`);
  const insertProjection = db.prepare(`INSERT INTO purchase_share_projections(
    owner_user_id,owner_txn_id,recipient_user_id,owner_person_id,owner_card_id,
    recipient_txn_id,recipient_card_id,synthetic_card_id,shared_amount_cents,state,
    duplicate_decision,duplicate_candidates_json,recipient_created,manual_snapshot_json,
    recipient_snapshot_json,pending_json,category_local_override,contest_group_id,contest_scope,
    resend_status,effective_at,detached_at,created_at,updated_at
  ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);

  function now() { return new Date().toISOString(); }
  function parseJson(value, fallback = null) {
    if (!value) return fallback;
    try { return JSON.parse(value); } catch (_) { return fallback; }
  }
  function stringify(value) { return value == null ? null : JSON.stringify(value); }

  function getSetting(key) {
    return db.prepare('SELECT value FROM app_settings WHERE key=?').get(String(key || ''))?.value || null;
  }

  function setSetting(key, value) {
    const stamp = now();
    db.prepare(`INSERT INTO app_settings(key,value,updated_at,updated_by_user_id) VALUES(?,?,?,NULL)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at,updated_by_user_id=NULL`)
      .run(String(key || ''), String(value ?? ''), stamp);
    return String(value ?? '');
  }

  function getEffectiveFrom() {
    return getSetting('purchase_sharing_effective_from');
  }

  function getProjection(ownerUserId, ownerTxnId, recipientUserId) {
    const row = projectionByKey.get(ownerUserId, ownerTxnId, recipientUserId);
    return decorateProjection(row);
  }

  function getProjectionById(id) { return decorateProjection(projectionById.get(Number(id || 0))); }
  function getProjectionByRecipientTxn(recipientUserId, txnId) {
    return decorateProjection(projectionByRecipientTxn.get(recipientUserId, txnId));
  }

  // Uma consulta por lote, preservando o ultimo registro por compra.
  function listReceivedMetas(recipientUserId, txnIds) {
    const ids = [...new Set((Array.isArray(txnIds) ? txnIds : [])
      .map(Number).filter(id => Number.isSafeInteger(id) && id > 0))];
    const byTxn = new Map();
    for (let start = 0; start < ids.length; start += 250) {
      const chunk = ids.slice(start, start + 250);
      const sql = `SELECT p.recipient_txn_id AS txn_id,p.id,p.state,p.owner_user_id,
        u.name AS owner_name,
        CASE WHEN p.state='active' AND EXISTS (
          SELECT 1 FROM friendships f WHERE f.user_low_id=MIN(p.owner_user_id,p.recipient_user_id)
            AND f.user_high_id=MAX(p.owner_user_id,p.recipient_user_id) AND f.status='active'
        ) THEN 1 ELSE 0 END AS contestable
        FROM purchase_share_projections p
        LEFT JOIN users u ON u.id=p.owner_user_id AND COALESCE(u.status,'active')<>'deleted'
        WHERE p.recipient_user_id=? AND p.recipient_txn_id IN (${chunk.map(() => '?').join(',')})
        ORDER BY p.id DESC`;
      for (const row of db.prepare(sql).all(recipientUserId, ...chunk)) {
        const txnId = Number(row.txn_id);
        if (!byTxn.has(txnId)) byTxn.set(txnId, {
          projectionId: row.id, state: row.state, ownerUserId: row.owner_user_id,
          ownerName: row.owner_name || '', contestable: !!row.contestable
        });
      }
    }
    return byTxn;
  }

  function decorateProjection(row) {
    if (!row) return null;
    return {
      ...row,
      duplicate_candidates: parseJson(row.duplicate_candidates_json, []),
      manual_snapshot: parseJson(row.manual_snapshot_json, null),
      recipient_snapshot: parseJson(row.recipient_snapshot_json, null),
      pending: parseJson(row.pending_json, null)
    };
  }

  function ensureProjection(data) {
    const existing = getProjection(data.ownerUserId, data.ownerTxnId, data.recipientUserId);
    if (existing) return existing;
    const stamp = data.now || now();
    const info = insertProjection.run(
      data.ownerUserId, data.ownerTxnId, data.recipientUserId, data.ownerPersonId, data.ownerCardId,
      data.recipientTxnId || null, data.recipientCardId || null, data.syntheticCardId || null,
      Number(data.sharedAmountCents || 0), data.state || 'eligible', data.duplicateDecision || null,
      stringify(data.duplicateCandidates || null), data.recipientCreated ? 1 : 0,
      stringify(data.manualSnapshot || null), stringify(data.recipientSnapshot || null), stringify(data.pending || null),
      data.categoryLocalOverride ? 1 : 0, data.contestGroupId || null, data.contestScope || null,
      data.resendStatus || null, data.effectiveAt || stamp, data.detachedAt || null, stamp, stamp
    );
    return getProjectionById(info.lastInsertRowid);
  }

  function updateProjection(id, patch = {}) {
    const allowed = {
      owner_person_id: 'ownerPersonId', owner_card_id: 'ownerCardId', recipient_txn_id: 'recipientTxnId',
      recipient_card_id: 'recipientCardId', synthetic_card_id: 'syntheticCardId', shared_amount_cents: 'sharedAmountCents',
      state: 'state', duplicate_decision: 'duplicateDecision', duplicate_candidates_json: 'duplicateCandidates',
      recipient_created: 'recipientCreated', manual_snapshot_json: 'manualSnapshot', recipient_snapshot_json: 'recipientSnapshot',
      pending_json: 'pending', category_local_override: 'categoryLocalOverride', contest_group_id: 'contestGroupId',
      contest_scope: 'contestScope', resend_status: 'resendStatus', effective_at: 'effectiveAt', detached_at: 'detachedAt'
    };
    const sets = [];
    const values = [];
    for (const [column, key] of Object.entries(allowed)) {
      if (!Object.prototype.hasOwnProperty.call(patch, key)) continue;
      let value = patch[key];
      if (column.endsWith('_json')) value = stringify(value);
      if (column === 'recipient_created' || column === 'category_local_override') value = value ? 1 : 0;
      sets.push(`${column}=?`); values.push(value == null ? null : value);
    }
    if (!sets.length) return getProjectionById(id);
    sets.push('updated_at=?'); values.push(patch.updatedAt || now(), Number(id));
    db.prepare(`UPDATE purchase_share_projections SET ${sets.join(',')} WHERE id=?`).run(...values);
    return getProjectionById(id);
  }

  function listOwnerProjections(ownerUserId, ownerTxnIds = null) {
    const ids = Array.isArray(ownerTxnIds) ? [...new Set(ownerTxnIds.map(Number).filter(Boolean))] : [];
    if (!ids.length) return db.prepare('SELECT * FROM purchase_share_projections WHERE owner_user_id=? ORDER BY id')
      .all(ownerUserId).map(decorateProjection);
    const rows = [];
    for (let i = 0; i < ids.length; i += 250) {
      const chunk = ids.slice(i, i + 250);
      rows.push(...db.prepare(`SELECT * FROM purchase_share_projections
        WHERE owner_user_id=? AND owner_txn_id IN (${chunk.map(()=>'?').join(',')}) ORDER BY id`)
        .all(ownerUserId, ...chunk));
    }
    return rows.sort((a, b) => Number(a.id) - Number(b.id)).map(decorateProjection);
  }

  // Uma consulta por grupo de compras, nunca uma consulta por avatar.
  function listOwnerDeliveryRows(ownerUserId, txnIds) {
    const ids = [...new Set((Array.isArray(txnIds) ? txnIds : []).map(Number).filter((id) => Number.isInteger(id) && id > 0))];
    if (!ids.length) return [];
    const rows = [];
    for (let offset = 0; offset < ids.length; offset += 250) {
      const chunk = ids.slice(offset, offset + 250);
      rows.push(...db.prepare(`
        SELECT a.transaction_id AS txn_id, a.person_id,
               pal.linked_user_id AS recipient_user_id,
               CASE WHEN linked_user.id IS NOT NULL AND f.id IS NOT NULL THEN 1 ELSE 0 END AS friendship_active,
               projection.state AS projection_state,
               projection.duplicate_candidates_json,
               CASE WHEN recipient_tx.id IS NOT NULL THEN 1 ELSE 0 END AS recipient_txn_exists
        FROM allocations a
        LEFT JOIN person_app_links pal ON pal.owner_user_id=a.user_id AND pal.person_id=a.person_id
        LEFT JOIN users linked_user ON linked_user.id=pal.linked_user_id
          AND COALESCE(linked_user.status,'active')<>'deleted'
        LEFT JOIN friendships f ON f.user_low_id=MIN(a.user_id,pal.linked_user_id)
          AND f.user_high_id=MAX(a.user_id,pal.linked_user_id) AND f.status='active'
        LEFT JOIN purchase_share_projections projection ON projection.owner_user_id=a.user_id
          AND projection.owner_txn_id=a.transaction_id AND projection.recipient_user_id=pal.linked_user_id
        LEFT JOIN transactions recipient_tx ON recipient_tx.user_id=projection.recipient_user_id
          AND recipient_tx.id=projection.recipient_txn_id
        WHERE a.user_id=? AND a.transaction_id IN (${chunk.map(() => '?').join(',')})
          AND a.share_cents>0
      `).all(ownerUserId, ...chunk));
    }
    return rows;
  }

  function listExistingRecipientTransactions(txnIds) {
    const ids = [...new Set((Array.isArray(txnIds) ? txnIds : []).map(Number).filter((id) => Number.isInteger(id) && id > 0))];
    const rows = [];
    for (let offset = 0; offset < ids.length; offset += 250) {
      const chunk = ids.slice(offset, offset + 250);
      rows.push(...db.prepare(`SELECT id,user_id FROM transactions WHERE id IN (${chunk.map(() => '?').join(',')})`).all(...chunk));
    }
    return rows;
  }

  // Apenas leitura: uma contagem independente da competencia, limitada ao destinatario autenticado.
  const recipientDuplicateAttentionStmt = db.prepare(`
    SELECT COUNT(*) AS pending_count, MIN(id) AS first_projection_id
    FROM purchase_share_projections
    WHERE recipient_user_id=? AND state='duplicate_pending'
  `);
  function getRecipientDuplicateAttentionSummary(recipientUserId) {
    const row = recipientDuplicateAttentionStmt.get(Number(recipientUserId));
    return {
      pendingCount: Number(row?.pending_count || 0),
      firstProjectionId: Number(row?.first_projection_id || 0) || null
    };
  }

  function listRecipientProjections(recipientUserId, states = null) {
    const list = Array.isArray(states) ? states.filter(Boolean) : [];
    const sql = list.length
      ? `SELECT * FROM purchase_share_projections WHERE recipient_user_id=? AND state IN (${list.map(()=>'?').join(',')}) ORDER BY id`
      : `SELECT * FROM purchase_share_projections WHERE recipient_user_id=? ORDER BY id`;
    return db.prepare(sql).all(recipientUserId, ...list).map(decorateProjection);
  }

  function listContestGroup(groupId) {
    return db.prepare(`SELECT * FROM purchase_share_projections WHERE contest_group_id=? ORDER BY owner_txn_id,id`)
      .all(String(groupId || '')).map(decorateProjection);
  }

  // Consultas somente leitura: cada decisao continua pertencendo a um grupo.
  // O escopo (titular/contestado ou destinatario/reenviado) e fixo e nao vem da URL.
  function pendingDecisionScope(kind) {
    if (kind === 'contest') return { userColumn: 'owner_user_id', state: 'contested' };
    if (kind === 'resend') return { userColumn: 'recipient_user_id', state: 'resend_pending' };
    throw new Error('SHARE_REVIEW_KIND_INVALID');
  }
  function listPendingDecisionGroupIds(userId, kind, limit = 80) {
    const { userColumn, state } = pendingDecisionScope(kind);
    const capped = Math.min(80, Math.max(1, Math.trunc(Number(limit) || 80)));
    return db.prepare(`SELECT contest_group_id FROM purchase_share_projections
      WHERE ${userColumn}=? AND state=? AND contest_group_id IS NOT NULL AND TRIM(contest_group_id)<>''
      GROUP BY contest_group_id ORDER BY MIN(id) ASC LIMIT ?`)
      .all(Number(userId), state, capped).map((row) => row.contest_group_id);
  }
  function countPendingDecisionGroups(userId, kind) {
    const { userColumn, state } = pendingDecisionScope(kind);
    return Number(db.prepare(`SELECT COUNT(DISTINCT contest_group_id) AS count FROM purchase_share_projections
      WHERE ${userColumn}=? AND state=? AND contest_group_id IS NOT NULL AND TRIM(contest_group_id)<>''`)
      .get(Number(userId), state)?.count || 0);
  }

  function addEvent(projection, eventType, { before = null, after = null, actorUserId = null } = {}) {
    if (!projection) return null;
    return db.prepare(`INSERT INTO purchase_share_events(
      projection_id,owner_user_id,owner_txn_id,recipient_user_id,event_type,before_json,after_json,actor_user_id,created_at
    ) VALUES(?,?,?,?,?,?,?,?,?)`).run(
      projection.id || null, projection.owner_user_id, projection.owner_txn_id, projection.recipient_user_id,
      String(eventType || 'event'), stringify(before), stringify(after), actorUserId || null, now()
    );
  }

  function getSourceTransaction(ownerUserId, txnId) {
    return db.prepare(`SELECT t.*, COALESCE(t.due_month,i.month) AS effective_month, COALESCE(t.due_year,i.year) AS effective_year,
      c.name AS owner_card_name,c.due_day AS owner_card_due_day,c.holiday_scope AS owner_card_holiday_scope,c.last4 AS owner_card_last4
      FROM transactions t
      LEFT JOIN imports i ON i.id=t.import_id AND i.user_id=t.user_id
      JOIN cards c ON c.id=t.card_id AND c.user_id=t.user_id
      WHERE t.user_id=? AND t.id=? LIMIT 1`).get(ownerUserId, txnId);
  }

  function listSourceTransactions(ownerUserId, txnIds = null) {
    const ids = Array.isArray(txnIds) ? [...new Set(txnIds.map(Number).filter(Boolean))] : [];
    const query = (chunk) => {
      const where = chunk.length ? ` AND t.id IN (${chunk.map(()=>'?').join(',')})` : '';
      return db.prepare(`SELECT t.*, COALESCE(t.due_month,i.month) AS effective_month, COALESCE(t.due_year,i.year) AS effective_year,
        c.name AS owner_card_name,c.due_day AS owner_card_due_day,c.holiday_scope AS owner_card_holiday_scope,c.last4 AS owner_card_last4
        FROM transactions t LEFT JOIN imports i ON i.id=t.import_id AND i.user_id=t.user_id
        JOIN cards c ON c.id=t.card_id AND c.user_id=t.user_id
        WHERE t.user_id=?${where} ORDER BY t.id`).all(ownerUserId, ...chunk);
    };
    if (!ids.length) return query([]);
    const rows = [];
    for (let i = 0; i < ids.length; i += 250) rows.push(...query(ids.slice(i, i + 250)));
    return rows.sort((a, b) => Number(a.id) - Number(b.id));
  }

  function listAllocations(ownerUserId, txnId) {
    return db.prepare(`SELECT a.person_id,a.share_cents,p.name AS person_name,pal.linked_user_id
      FROM allocations a
      JOIN people p ON p.id=a.person_id AND p.user_id=a.user_id
      LEFT JOIN person_app_links pal ON pal.owner_user_id=a.user_id AND pal.person_id=a.person_id
      WHERE a.user_id=? AND a.transaction_id=? ORDER BY a.id`).all(ownerUserId, txnId);
  }
  // Prefetch apenas dos dados de origem. A verificação/autorização permanece no service.
  // A ordem de allocations (a.id) e projections (p.id) é preservada por compra.
  function listReconcileInputs(ownerUserId, transactionIds) {
    const ids = [...new Set((Array.isArray(transactionIds) ? transactionIds : [])
      .map(Number).filter(id => Number.isSafeInteger(id) && id > 0))];
    const receivedTxnIds = new Set(), allocationsByTxn = new Map(), projectionsByTxn = new Map();
    for (let offset = 0; offset < ids.length; offset += 200) {
      const chunk = ids.slice(offset, offset + 200), marks = chunk.map(() => '?').join(',');
      for (const row of db.prepare(`SELECT DISTINCT recipient_txn_id FROM purchase_share_projections
        WHERE recipient_user_id=? AND recipient_txn_id IN (${marks})`).all(ownerUserId, ...chunk)) {
        receivedTxnIds.add(Number(row.recipient_txn_id));
      }
      for (const row of db.prepare(`SELECT a.transaction_id,a.person_id,a.share_cents,p.name AS person_name,pal.linked_user_id
        FROM allocations a JOIN people p ON p.id=a.person_id AND p.user_id=a.user_id
        LEFT JOIN person_app_links pal ON pal.owner_user_id=a.user_id AND pal.person_id=a.person_id
        WHERE a.user_id=? AND a.transaction_id IN (${marks}) ORDER BY a.id`).all(ownerUserId, ...chunk)) {
        const id = Number(row.transaction_id);
        if (!allocationsByTxn.has(id)) allocationsByTxn.set(id, []);
        allocationsByTxn.get(id).push(row);
      }
      for (const row of db.prepare(`SELECT * FROM purchase_share_projections
        WHERE owner_user_id=? AND owner_txn_id IN (${marks}) ORDER BY id`).all(ownerUserId, ...chunk)) {
        const id = Number(row.owner_txn_id);
        if (!projectionsByTxn.has(id)) projectionsByTxn.set(id, []);
        projectionsByTxn.get(id).push(decorateProjection(row));
      }
    }
    return {receivedTxnIds, allocationsByTxn, projectionsByTxn};
  }

  // Verificação barata independente do item: exclusão de origem e perda de
  // compra de destino também precisam ser detectadas após uma sincronização
  // que não alterou compras locais. Evita varrer todas as origens para isso.
  function listOutstandingProjectionOwnerTxnIds(ownerUserId) {
    return db.prepare(`SELECT DISTINCT p.owner_txn_id AS id
      FROM purchase_share_projections p
      LEFT JOIN transactions source_tx ON source_tx.user_id=p.owner_user_id AND source_tx.id=p.owner_txn_id
      LEFT JOIN transactions recipient_tx ON recipient_tx.user_id=p.recipient_user_id AND recipient_tx.id=p.recipient_txn_id
      WHERE p.owner_user_id=? AND (
        (source_tx.id IS NULL AND p.state IN ('active','source_change_pending','source_removed_pending','contested','contest_rejected','resend_pending','resend_rejected'))
        OR (p.recipient_txn_id IS NOT NULL AND recipient_tx.id IS NULL
          AND p.state IN ('active','source_change_pending','source_removed_pending','eligible'))
        -- Revogação de amizade, troca de vínculo ou retirada do rateio:
        -- sem esta cláusula uma sincronização Pluggy sem compras modificadas
        -- poderia adiar a revogação até a próxima varredura periódica.
        OR (source_tx.id IS NOT NULL AND p.state IN ('active','source_change_pending','source_removed_pending','eligible')
          AND (
            NOT EXISTS (SELECT 1 FROM allocations a WHERE a.user_id=p.owner_user_id
              AND a.transaction_id=p.owner_txn_id AND a.person_id=p.owner_person_id AND a.share_cents<>0)
            OR NOT EXISTS (SELECT 1 FROM person_app_links pal WHERE pal.owner_user_id=p.owner_user_id
              AND pal.person_id=p.owner_person_id AND pal.linked_user_id=p.recipient_user_id)
            OR NOT EXISTS (SELECT 1 FROM friendships f WHERE f.user_low_id=MIN(p.owner_user_id,p.recipient_user_id)
              AND f.user_high_id=MAX(p.owner_user_id,p.recipient_user_id) AND f.status='active')
          ))
      ) ORDER BY p.owner_txn_id`).all(ownerUserId)
      .map(row => Number(row.id)).filter(id => Number.isSafeInteger(id) && id > 0);
  }


  // /month: prefetch the same read-only data used by getSendCapabilities.
  // Small IN batches avoid SQLite variable limits on months with many purchases.
  // Authorization rules remain in the service, not in the repository.
  function getSendCapabilityInputs(ownerUserId, txnIds) {
    const ids = [...new Set((Array.isArray(txnIds) ? txnIds : []).map(Number)
      .filter((id) => Number.isInteger(id) && id > 0))];
    const sources = new Map();
    const receivedTxnIds = new Set();
    const allocations = new Map();
    const projections = new Map();
    const linkedIds = new Set();
    const futureFamilyIds = new Set();
    if (!ids.length) return { sources, receivedTxnIds, allocations, projections, activeFriendIds: new Set(), userNames: new Map(), futureFamilyIds };
    const chunks = [];
    for (let i = 0; i < ids.length; i += 250) chunks.push(ids.slice(i, i + 250));
    for (const chunk of chunks) {
      for (const row of listSourceTransactions(ownerUserId, chunk)) sources.set(Number(row.id), row);
      const placeholders = chunk.map(() => '?').join(',');
      for (const row of db.prepare(`SELECT DISTINCT recipient_txn_id FROM purchase_share_projections
          WHERE recipient_user_id=? AND recipient_txn_id IN (${placeholders})`).all(ownerUserId, ...chunk)) {
        receivedTxnIds.add(Number(row.recipient_txn_id));
      }
      for (const row of db.prepare(`SELECT a.transaction_id,a.person_id,a.share_cents,
            p.name AS person_name,pal.linked_user_id
          FROM allocations a
          JOIN people p ON p.id=a.person_id AND p.user_id=a.user_id
          LEFT JOIN person_app_links pal ON pal.owner_user_id=a.user_id AND pal.person_id=a.person_id
          WHERE a.user_id=? AND a.transaction_id IN (${placeholders}) ORDER BY a.id`).all(ownerUserId, ...chunk)) {
        const id = Number(row.transaction_id);
        if (!allocations.has(id)) allocations.set(id, []);
        allocations.get(id).push(row);
        if (Number(row.share_cents || 0) !== 0 && Number(row.linked_user_id || 0) > 0) linkedIds.add(Number(row.linked_user_id));
      }
      for (const row of db.prepare(`SELECT id,owner_txn_id,recipient_user_id,state,contest_group_id
          FROM purchase_share_projections
          WHERE owner_user_id=? AND owner_txn_id IN (${placeholders}) ORDER BY id`).all(ownerUserId, ...chunk)) {
        const key = `${row.owner_txn_id}:${row.recipient_user_id}`;
        if (!projections.has(key)) projections.set(key, row);
      }
    }
    // Batch the two existence checks performed by familyInfo for each source.
    // Keep its precedence: recurring rule -> first Pluggy installment group ->
    // parent/child family. The correlated LIMIT 1 preserves the legacy choice
    // even if multiple Pluggy financial links exist for one local purchase.
    const familyCandidates = [...sources.values()].filter((source) => {
      const id = Number(source.id);
      if (Number(source.recurring_rule_id || 0) > 0 || source.parent_txn_id) {
        futureFamilyIds.add(id);
        return false;
      }
      return true;
    });
    const candidateIds = familyCandidates.map((source) => Number(source.id));
    for (let offset = 0; offset < candidateIds.length; offset += 250) {
      const chunk = candidateIds.slice(offset, offset + 250);
      const places = chunk.map(() => '?').join(',');
      for (const row of db.prepare(`SELECT t.id,
          (SELECT pim.group_id FROM pluggy_financial_links pfl
            JOIN pluggy_installment_members pim ON pim.user_id=pfl.user_id
              AND pim.item_id=pfl.item_id AND pim.account_id=pfl.account_id
              AND pim.transaction_id=pfl.transaction_id
            WHERE pfl.user_id=? AND pfl.local_txn_id=t.id AND pfl.state='active' LIMIT 1) AS group_id
          FROM transactions t WHERE t.user_id=? AND t.id IN (${places})`).all(ownerUserId, ownerUserId, ...chunk)) {
        if (row.group_id) futureFamilyIds.add(Number(row.id));
      }
      for (const row of db.prepare(`SELECT DISTINCT parent_txn_id FROM transactions
          WHERE user_id=? AND parent_txn_id IN (${places})`).all(ownerUserId, ...chunk)) {
        futureFamilyIds.add(Number(row.parent_txn_id));
      }
    }
    // The previous activeFriendship checked only the friendship row, irrespective
    // of the linked user's status. Preserve that exact semantics.
    const activeFriendIds = new Set();
    for (const row of db.prepare(`SELECT user_low_id,user_high_id FROM friendships
        WHERE status='active' AND (user_low_id=? OR user_high_id=?)`).all(ownerUserId, ownerUserId)) {
      const other = Number(row.user_low_id) === Number(ownerUserId) ? Number(row.user_high_id) : Number(row.user_low_id);
      if (other !== Number(ownerUserId) && linkedIds.has(other)) activeFriendIds.add(other);
    }
    const userNames = new Map();
    const linked = [...linkedIds];
    for (let i = 0; i < linked.length; i += 250) {
      const chunk = linked.slice(i, i + 250);
      for (const row of db.prepare(`SELECT id,name FROM users WHERE id IN (${chunk.map(() => '?').join(',')})
          AND COALESCE(status,'active')<>'deleted'`).all(...chunk)) {
        userNames.set(Number(row.id), row.name);
      }
    }
    return { sources, receivedTxnIds, allocations, projections, activeFriendIds, userNames, futureFamilyIds };
  }

  function getPersonLink(ownerUserId, personId) {
    return db.prepare(`SELECT pal.*,p.name AS person_name,u.name AS recipient_name,u.email AS recipient_email
      FROM person_app_links pal
      JOIN people p ON p.id=pal.person_id AND p.user_id=pal.owner_user_id
      JOIN users u ON u.id=pal.linked_user_id AND COALESCE(u.status,'active')<>'deleted'
      WHERE pal.owner_user_id=? AND pal.person_id=? LIMIT 1`).get(ownerUserId, personId);
  }

  function activeFriendship(userA, userB) {
    const a = Number(userA || 0), b = Number(userB || 0);
    if (!a || !b || a === b) return false;
    const low = Math.min(a,b), high = Math.max(a,b);
    return !!db.prepare(`SELECT 1 FROM friendships WHERE user_low_id=? AND user_high_id=? AND status='active'`).get(low, high);
  }

  function isMonthClosed(userId, month, year) {
    return !!db.prepare(`SELECT 1 FROM closed_months WHERE user_id=? AND month=? AND year=?`).get(userId, month, year);
  }

  function getSelfPerson(userId) {
    return db.prepare(`SELECT id,name FROM people WHERE user_id=?
      AND COALESCE(profile_kind,CASE WHEN COALESCE(is_owner,0)=1 THEN 'self' ELSE 'contact' END)='self'
      AND COALESCE(status,'active')<>'deleted' ORDER BY id LIMIT 1`).get(userId);
  }

  function getUser(userId) { return db.prepare(`SELECT id,name,email FROM users WHERE id=? AND COALESCE(status,'active')<>'deleted'`).get(userId); }

  // A foto pertence ao contato local do destinatario. Na ausencia dela, usa a
  // foto publica da conta vinculada somente se a amizade estiver ativa.
  // Alguns bancos de testes antigos nao possuem as colunas opcionais de avatar.
  const userPhotoColumns = new Set(db.prepare('PRAGMA table_info(users)').all().map((row) => row.name));
  const peoplePhotoColumns = new Set(db.prepare('PRAGMA table_info(people)').all().map((row) => row.name));
  const localPhotoStmt = peoplePhotoColumns.has('photo_url')
    ? db.prepare(`SELECT NULLIF(TRIM(p.photo_url),'') AS photo_url
      FROM people p JOIN person_app_links pal ON pal.owner_user_id=p.user_id AND pal.person_id=p.id
      WHERE p.user_id=? AND pal.linked_user_id=? AND NULLIF(TRIM(COALESCE(p.photo_url,'')),'') IS NOT NULL
      ${peoplePhotoColumns.has('active') ? 'AND COALESCE(p.active,1)=1' : ''}
      ${peoplePhotoColumns.has('status') ? "AND COALESCE(p.status,'active')<>'deleted'" : ''}
      ORDER BY p.id LIMIT 1`)
    : null;
  const userPhotoStmt = userPhotoColumns.has('profile_photo_url') && userPhotoColumns.has('google_photo_url')
    ? db.prepare(`SELECT profile_photo_url,google_photo_url,${userPhotoColumns.has('profile_photo_mode') ? 'profile_photo_mode' : "'default' AS profile_photo_mode"}
      FROM users WHERE id=? AND COALESCE(status,'active')<>'deleted'`)
    : null;
  function getSenderAvatarForRecipient(recipientUserId, senderUserId) {
    const localPhoto = localPhotoStmt?.get(recipientUserId, senderUserId)?.photo_url;
    if (localPhoto) return String(localPhoto);
    if (!activeFriendship(recipientUserId, senderUserId)) return '';
    const profile = userPhotoStmt?.get(senderUserId);
    if (!profile || profile.profile_photo_mode === 'none') return '';
    const manual = String(profile.profile_photo_url || '').trim();
    if (manual) return manual;
    return profile.profile_photo_mode === 'manual' ? '' : String(profile.google_photo_url || '').trim();
  }


  function getSyntheticCard(recipientUserId, ownerUserId) {
    return db.prepare(`SELECT s.*,c.name AS internal_name,c.active,u.name AS owner_name
      FROM purchase_share_synthetic_cards s JOIN cards c ON c.id=s.card_id AND c.user_id=s.recipient_user_id
      JOIN users u ON u.id=s.owner_user_id WHERE s.recipient_user_id=? AND s.owner_user_id=? LIMIT 1`)
      .get(recipientUserId, ownerUserId);
  }

  function getSyntheticByCard(userId, cardId) {
    return db.prepare(`SELECT s.*,u.name AS owner_name FROM purchase_share_synthetic_cards s JOIN users u ON u.id=s.owner_user_id
      WHERE s.recipient_user_id=? AND s.card_id=? LIMIT 1`).get(userId, cardId);
  }

  function insertSyntheticCard(recipientUserId, ownerUserId, cardId, last4) {
    const stamp = now();
    db.prepare(`INSERT INTO purchase_share_synthetic_cards(recipient_user_id,owner_user_id,card_id,last4,active,created_at,updated_at)
      VALUES(?,?,?,?,1,?,?)`).run(recipientUserId, ownerUserId, cardId, last4, stamp, stamp);
    return getSyntheticCard(recipientUserId, ownerUserId);
  }

  function listSyntheticCardsForRecipient(userId) {
    return db.prepare(`SELECT s.*,u.name AS owner_name,c.active,c.name AS internal_name
      FROM purchase_share_synthetic_cards s JOIN users u ON u.id=s.owner_user_id JOIN cards c ON c.id=s.card_id
      WHERE s.recipient_user_id=? ORDER BY lower(COALESCE(u.name,u.email)),s.id`).all(userId);
  }

  function getMapping(recipientUserId, ownerUserId, ownerCardId) {
    return db.prepare(`SELECT * FROM purchase_share_card_mappings WHERE recipient_user_id=? AND owner_user_id=? AND owner_card_id=? AND active=1 LIMIT 1`)
      .get(recipientUserId, ownerUserId, ownerCardId);
  }

  function setMapping(recipientUserId, ownerUserId, ownerCardId, recipientCardId) {
    const stamp = now();
    db.prepare(`INSERT INTO purchase_share_card_mappings(recipient_user_id,owner_user_id,owner_card_id,recipient_card_id,active,created_at,updated_at)
      VALUES(?,?,?,?,1,?,?)
      ON CONFLICT(recipient_user_id,owner_user_id,owner_card_id) DO UPDATE SET recipient_card_id=excluded.recipient_card_id,active=1,updated_at=excluded.updated_at`)
      .run(recipientUserId, ownerUserId, ownerCardId, recipientCardId || null, stamp, stamp);
    return getMapping(recipientUserId, ownerUserId, ownerCardId);
  }

  function listMappingsByRecipientCard(recipientUserId, recipientCardId) {
    return db.prepare(`SELECT * FROM purchase_share_card_mappings WHERE recipient_user_id=? AND recipient_card_id=? AND active=1 ORDER BY id`)
      .all(recipientUserId, recipientCardId);
  }

  function clearMappingsForFriendship(userA, userB) {
    const stamp = now();
    return db.prepare(`UPDATE purchase_share_card_mappings SET active=0,updated_at=?
      WHERE (recipient_user_id=? AND owner_user_id=?) OR (recipient_user_id=? AND owner_user_id=?)`)
      .run(stamp, userA, userB, userB, userA);
  }

  function listOwnerCardsForSynthetic(recipientUserId, ownerUserId) {
    return db.prepare(`SELECT DISTINCT p.owner_card_id,c.name,c.due_day,c.holiday_scope,c.last4,m.recipient_card_id
      FROM purchase_share_projections p JOIN cards c ON c.id=p.owner_card_id AND c.user_id=p.owner_user_id
      LEFT JOIN purchase_share_card_mappings m ON m.recipient_user_id=p.recipient_user_id AND m.owner_user_id=p.owner_user_id
        AND m.owner_card_id=p.owner_card_id AND m.active=1
      WHERE p.recipient_user_id=? AND p.owner_user_id=?
      ORDER BY lower(c.name),c.id`).all(recipientUserId, ownerUserId);
  }

  function listRecipientLocalCards(userId) {
    return db.prepare(`SELECT c.id,c.name,c.due_day,c.close_day,c.brand,c.last4,COALESCE(c.active,1) AS active
      FROM cards c LEFT JOIN purchase_share_synthetic_cards s ON s.card_id=c.id
      WHERE c.user_id=? AND COALESCE(c.active,1)=1 AND s.card_id IS NULL ORDER BY lower(c.name),c.id`).all(userId);
  }

  function upsertPluggyRule(data) {
    const stamp = now();
    db.prepare(`INSERT INTO purchase_share_pluggy_rules(
      owner_user_id,item_id,account_id,last4,owner_person_id,recipient_user_id,effective_from,status,created_at,updated_at
    ) VALUES(?,?,?,?,?,?,?,'active',?,?)
    ON CONFLICT(owner_user_id,item_id,account_id,last4) DO UPDATE SET owner_person_id=excluded.owner_person_id,
      recipient_user_id=excluded.recipient_user_id,effective_from=CASE
        WHEN purchase_share_pluggy_rules.status='active' AND purchase_share_pluggy_rules.owner_person_id=excluded.owner_person_id
          AND purchase_share_pluggy_rules.recipient_user_id=excluded.recipient_user_id THEN purchase_share_pluggy_rules.effective_from
        ELSE excluded.effective_from END,
      status='active',updated_at=excluded.updated_at`)
      .run(data.ownerUserId,data.itemId,data.accountId,data.last4,data.ownerPersonId,data.recipientUserId,data.effectiveFrom||stamp,stamp,stamp);
    return getPluggyRule(data.ownerUserId,data.itemId,data.accountId,data.last4);
  }

  function deactivatePluggyRule(ownerUserId,itemId,accountId,last4) {
    return db.prepare(`UPDATE purchase_share_pluggy_rules SET status='inactive',updated_at=?
      WHERE owner_user_id=? AND item_id=? AND account_id=? AND last4=? AND status='active'`)
      .run(now(),ownerUserId,itemId,accountId,last4);
  }

  function getPluggyRule(ownerUserId,itemId,accountId,last4) {
    return db.prepare(`SELECT * FROM purchase_share_pluggy_rules WHERE owner_user_id=? AND item_id=? AND account_id=? AND last4=? LIMIT 1`)
      .get(ownerUserId,itemId,accountId,last4);
  }


  function deactivatePluggyRulesForItem(ownerUserId, itemId) {
    return db.prepare(`UPDATE purchase_share_pluggy_rules SET status='inactive',updated_at=?
      WHERE owner_user_id=? AND item_id=? AND status='active'`)
      .run(now(), ownerUserId, itemId);
  }

  function listPluggyRules(ownerUserId) {
    return db.prepare(`SELECT r.*,p.name AS person_name,u.name AS recipient_name,u.email AS recipient_email,
      i.label AS item_label,a.name AS account_name
      FROM purchase_share_pluggy_rules r
      JOIN people p ON p.id=r.owner_person_id AND p.user_id=r.owner_user_id
      JOIN users u ON u.id=r.recipient_user_id
      LEFT JOIN pluggy_items i ON i.user_id=r.owner_user_id AND i.item_id=r.item_id
      LEFT JOIN pluggy_accounts a ON a.user_id=r.owner_user_id AND a.item_id=r.item_id AND a.account_id=r.account_id
      WHERE r.owner_user_id=? AND r.status='active' ORDER BY COALESCE(i.label,''),COALESCE(a.name,''),r.last4`).all(ownerUserId);
  }

  function listPluggyRulesForAccount(ownerUserId,itemId,accountId) {
    return db.prepare(`SELECT * FROM purchase_share_pluggy_rules WHERE owner_user_id=? AND item_id=? AND account_id=? AND status='active'`)
      .all(ownerUserId,itemId,accountId);
  }

  function getPluggyIdentityForLocalTxn(ownerUserId,txnId) {
    return db.prepare(`SELECT pfl.item_id,pfl.account_id,pfl.transaction_id,pt.card_last4,pt.purchase_date,pt.transaction_date,pt.transaction_datetime
      FROM pluggy_financial_links pfl
      JOIN pluggy_transactions pt ON pt.user_id=pfl.user_id AND pt.item_id=pfl.item_id AND pt.account_id=pfl.account_id AND pt.transaction_id=pfl.transaction_id
      WHERE pfl.user_id=? AND pfl.local_txn_id=? AND pfl.state='active' LIMIT 1`).get(ownerUserId,txnId);
  }

  function addFutureBlock(data) {
    const stamp=now();
    return db.prepare(`INSERT INTO purchase_share_future_blocks(
      owner_user_id,recipient_user_id,family_kind,family_key,from_year,from_month,state,contest_group_id,created_at,updated_at
    ) VALUES(?,?,?,?,?,?,'contested',?,?,?)
    ON CONFLICT(owner_user_id,recipient_user_id,family_kind,family_key,from_year,from_month)
    DO UPDATE SET state='contested',contest_group_id=excluded.contest_group_id,updated_at=excluded.updated_at`)
      .run(data.ownerUserId,data.recipientUserId,data.familyKind,data.familyKey,data.fromYear||null,data.fromMonth||null,data.contestGroupId||null,stamp,stamp);
  }

  function listFutureBlocks(ownerUserId, recipientUserId) {
    // Estados que ainda precisam interferir nas ocorrencias futuras da familia.
    // resend_accepted e friendship_ended sao terminais e nao entram aqui.
    return db.prepare(`SELECT * FROM purchase_share_future_blocks WHERE owner_user_id=? AND recipient_user_id=?
      AND state IN ('contested','rejected','resend_pending','resend_rejected','accepted')`)
      .all(ownerUserId,recipientUserId);
  }

  function resolveFutureBlocksByGroup(groupId, state) {
    const target=String(state||'').trim();
    const allowedFrom={
      accepted:['contested'],
      rejected:['contested'],
      resend_pending:['rejected','resend_rejected'],
      resend_rejected:['resend_pending'],
      resend_accepted:['resend_pending']
    }[target] || [];
    if (!allowedFrom.length) return { changes: 0 };
    const marks=allowedFrom.map(()=>'?').join(',');
    return db.prepare(`UPDATE purchase_share_future_blocks SET state=?,updated_at=? WHERE contest_group_id=? AND state IN (${marks})`)
      .run(target,now(),String(groupId||''),...allowedFrom);
  }

  function listActiveProjectionsForSynthetic(recipientUserId, syntheticCardId, month, year) {
    return db.prepare(`SELECT p.*,
      COALESCE(rt.due_month,ri.month) AS recipient_due_month,COALESCE(rt.due_year,ri.year) AS recipient_due_year,
      t.raw_json,t.card_id AS source_card_id,t.txn_date,
      oc.due_day AS owner_card_due_day,oc.holiday_scope AS owner_card_holiday_scope,oc.last4 AS owner_card_last4
      FROM purchase_share_projections p
      JOIN transactions rt ON rt.user_id=p.recipient_user_id AND rt.id=p.recipient_txn_id
      LEFT JOIN imports ri ON ri.id=rt.import_id AND ri.user_id=rt.user_id
      LEFT JOIN transactions t ON t.user_id=p.owner_user_id AND t.id=p.owner_txn_id
      LEFT JOIN cards oc ON oc.user_id=p.owner_user_id AND oc.id=p.owner_card_id
      WHERE p.recipient_user_id=? AND p.synthetic_card_id=? AND p.recipient_card_id=?
        AND p.state IN ('active','source_change_pending','source_removed_pending','friendship_ended','detached_legacy')
        AND COALESCE(rt.due_month,ri.month)=? AND COALESCE(rt.due_year,ri.year)=? ORDER BY p.id`)
      .all(recipientUserId,syntheticCardId,syntheticCardId,month,year).map(decorateProjection);
  }

  function listOpenProjectionRowsForOwnerCard(recipientUserId,ownerUserId,ownerCardId) {
    return db.prepare(`SELECT p.*,COALESCE(rt.due_month,ri.month) AS due_month,COALESCE(rt.due_year,ri.year) AS due_year
      FROM purchase_share_projections p
      JOIN transactions rt ON rt.user_id=p.recipient_user_id AND rt.id=p.recipient_txn_id
      LEFT JOIN imports ri ON ri.id=rt.import_id AND ri.user_id=rt.user_id
      WHERE p.recipient_user_id=? AND p.owner_user_id=? AND p.owner_card_id=?
        AND p.state IN ('active','source_change_pending','source_removed_pending','friendship_ended','detached_legacy') AND p.recipient_txn_id IS NOT NULL
      ORDER BY COALESCE(rt.due_year,ri.year),COALESCE(rt.due_month,ri.month),p.id`).all(recipientUserId,ownerUserId,ownerCardId).map(decorateProjection);
  }

  return {
    db, now, parseJson, stringify,
    getSetting, setSetting, getEffectiveFrom, getProjection, getProjectionById, getProjectionByRecipientTxn, listReceivedMetas, ensureProjection, updateProjection,
    getSenderAvatarForRecipient,
    listOwnerProjections, listRecipientProjections, getRecipientDuplicateAttentionSummary, listOwnerDeliveryRows, listExistingRecipientTransactions,
    listContestGroup, listPendingDecisionGroupIds, countPendingDecisionGroups, addEvent,
    getSourceTransaction, listSourceTransactions, listAllocations, listReconcileInputs, listOutstandingProjectionOwnerTxnIds, getSendCapabilityInputs, getPersonLink, activeFriendship, isMonthClosed, getSelfPerson, getUser,
    getSyntheticCard, getSyntheticByCard, insertSyntheticCard, listSyntheticCardsForRecipient,
    getMapping, setMapping, listMappingsByRecipientCard, clearMappingsForFriendship, listOwnerCardsForSynthetic, listRecipientLocalCards,
    upsertPluggyRule, deactivatePluggyRule, deactivatePluggyRulesForItem, getPluggyRule, listPluggyRules, listPluggyRulesForAccount, getPluggyIdentityForLocalTxn,
    addFutureBlock, listFutureBlocks, resolveFutureBlocksByGroup,
    listActiveProjectionsForSynthetic, listOpenProjectionRowsForOwnerCard
  };
}

module.exports = { createPurchaseSharingRepository };
