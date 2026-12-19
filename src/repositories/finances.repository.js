const { expressionToCents } = require('../financeExpression');
const { computeFinanceDeletionPreview } = require('../financeCarryDeletion');
const { renameFinanceAndFuture } = require('../financeCarryRename');

function createFinancesRepository(deps = {}) {
  const {
    db,
    serializeFinanceForApi,
    isMonthClosed,
    normalizeFinanceType,
    normalizeFinanceAmountMode,
    sanitizeFinanceDescription,
    sanitizeVariableFinanceItems,
    normalizeFinanceDayOfMonth,
    normalizeFinanceScheduleKind,
    sumFinanceItemCents,
    createMonthlyFinanceCarryKey,
    getFriendlyErrorMessage,
    getFriendlyErrorDetails,
    getFinanceByIdForUser,
    getFinanceItemsByFinanceId,
    normalizePositiveInteger,
    normalizeFinancePaidFlag,
    buildExpensePaymentProgress,
    normalizeMonthlyFinanceCarryKey,
    syncFutureLegacyFixedFinanceScheduleFromRow,
    getMonthLockMessage,
    nowIso
  } = deps;

  function createFinanceRow({ userId, month, year, type, description, totalCents, amountMode, carryKey, dayOfMonth, scheduleKind, nowIsoValue, items }) {
    const insertFinance = db.prepare(`
      INSERT INTO monthly_finances (user_id, month, year, type, description, formula, amount_cents, amount_mode, carry_key, day_of_month, schedule_kind, created_at)
      VALUES (?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?)
    `);
    const insertItem = db.prepare(`
      INSERT INTO monthly_finance_items (finance_id, user_id, item_date, item_source, amount_cents, is_paid, paid_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    return db.transaction(() => {
      const result = insertFinance.run(userId, month, year, type, description, totalCents, amountMode, carryKey, dayOfMonth, scheduleKind, nowIsoValue);
      const createdFinanceId = Number(result.lastInsertRowid);
      if (amountMode === 'variable') {
        for (const item of items) {
          const itemIsPaid = normalizeFinancePaidFlag(item?.is_paid);
          insertItem.run(createdFinanceId, userId, item.item_date, item.item_source, item.amount_cents, itemIsPaid, itemIsPaid ? nowIsoValue : null, nowIsoValue, nowIsoValue);
        }
      }
      return createdFinanceId;
    })();
  }

  function updateVariableFinanceItems({ userId, id, description, items, totalCents, nowIsoValue, currentItems, renameOptions = {} }) {
    const currentItemsById = new Map(currentItems.map((item) => [Number(item.id || 0), item]));
    const updateFinance = db.prepare(`
      UPDATE monthly_finances
      SET description = ?, formula = '', amount_cents = ?, amount_mode = 'variable'
      WHERE id = ? AND user_id = ?
    `);
    const updateItem = db.prepare(`
      UPDATE monthly_finance_items
      SET item_date = ?, item_source = ?, amount_cents = ?, is_paid = ?, paid_at = ?, updated_at = ?
      WHERE id = ? AND finance_id = ? AND user_id = ?
    `);
    const insertItem = db.prepare(`
      INSERT INTO monthly_finance_items (finance_id, user_id, item_date, item_source, amount_cents, is_paid, paid_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const deleteItem = db.prepare(`
      DELETE FROM monthly_finance_items
      WHERE finance_id = ? AND user_id = ? AND id = ?
    `);

    return db.transaction(() => {
      const fresh = getFinanceByIdForUser(userId, id);
      if (!fresh) throw new Error('Lançamento não encontrado.');
      if (String(fresh.description || '') !== description) {
        renameFinanceAndFuture(db, isMonthClosed, userId, id, description, renameOptions);
      } else if (typeof renameOptions.expected_description === 'string'
          && String(fresh.description || '') !== renameOptions.expected_description) {
        // Stale modal: prevent overwriting a description changed by another session.
        renameFinanceAndFuture(db, isMonthClosed, userId, id, description, renameOptions);
      }
      updateFinance.run(description, totalCents, id, userId);
      const retainedIds = new Set();
      for (const item of items) {
        const itemId = normalizePositiveInteger(item?.id);
        const nextPaid = normalizeFinancePaidFlag(item?.is_paid);
        if (itemId && currentItemsById.has(itemId)) {
          const currentItem = currentItemsById.get(itemId);
          const currentPaid = normalizeFinancePaidFlag(currentItem?.is_paid);
          const paidAt = nextPaid ? (currentPaid ? (currentItem?.paid_at || nowIsoValue) : nowIsoValue) : null;
          updateItem.run(item.item_date, item.item_source, item.amount_cents, nextPaid, paidAt, nowIsoValue, itemId, id, userId);
          retainedIds.add(itemId);
        } else {
          insertItem.run(id, userId, item.item_date, item.item_source, item.amount_cents, nextPaid, nextPaid ? nowIsoValue : null, nowIsoValue, nowIsoValue);
        }
      }
      for (const currentItem of currentItems) {
        const currentId = Number(currentItem.id || 0);
        if (!currentId || retainedIds.has(currentId)) continue;
        deleteItem.run(id, userId, currentId);
      }
    })();
  }

  function updateFixedFinanceRow({ userId, id, description, dayOfMonth, scheduleKind, nextCarryKey, renameOptions = {} }) {
    return db.transaction(() => {
      const fresh = getFinanceByIdForUser(userId, id);
      if (!fresh) throw new Error('Lançamento não encontrado.');
      if (String(fresh.description || '') !== description) {
        renameFinanceAndFuture(db, isMonthClosed, userId, id, description, renameOptions);
      } else if (typeof renameOptions.expected_description === 'string'
          && String(fresh.description || '') !== renameOptions.expected_description) {
        renameFinanceAndFuture(db, isMonthClosed, userId, id, description, renameOptions);
      }
      return db.prepare(`
        UPDATE monthly_finances
        SET description = ?, day_of_month = ?, schedule_kind = ?, carry_key = CASE
          WHEN ? IS NOT NULL AND TRIM(?) <> '' AND (carry_key IS NULL OR TRIM(carry_key) = '') THEN ?
          ELSE carry_key
        END
        WHERE id = ? AND user_id = ?
      `).run(description, dayOfMonth, scheduleKind, nextCarryKey || null, nextCarryKey || '', nextCarryKey || null, id, userId);
    })();
  }

  function updateFinancePaymentToggle(userId, id, nextPaid, paidAt) {
    return db.prepare(`
      UPDATE monthly_finances
      SET is_paid = ?, paid_at = ?
      WHERE id = ? AND user_id = ?
    `).run(nextPaid, paidAt, id, userId);
  }

  function getFinanceItemToggleState(userId, itemId) {
    return db.prepare(`
      SELECT fi.id, fi.finance_id, fi.user_id, fi.is_paid, fi.paid_at,
             mf.month, mf.year, mf.type, mf.amount_mode
      FROM monthly_finance_items fi
      JOIN monthly_finances mf ON mf.id = fi.finance_id AND mf.user_id = fi.user_id
      WHERE fi.id = ? AND fi.user_id = ?
      LIMIT 1
    `).get(itemId, userId);
  }

  function updateFinanceItemPaymentToggle(userId, itemId, nextPaid, paidAt) {
    return db.prepare(`
      UPDATE monthly_finance_items
      SET is_paid = ?, paid_at = ?, updated_at = ?
      WHERE id = ? AND user_id = ?
    `).run(nextPaid, paidAt, nowIso(), itemId, userId);
  }

  function updateFinanceDescription(userId, id, value, renameOptions = {}) {
    return db.transaction(() => renameFinanceAndFuture(db, isMonthClosed, userId, id, value, renameOptions))();
  }

  function updateFinanceFormulaAndValue(userId, id, formula, parsedAmountCents) {
    return db.prepare('UPDATE monthly_finances SET formula = ?, amount_cents = ? WHERE id = ? AND user_id = ?').run(formula, parsedAmountCents, id, userId);
  }

  function previewFinanceDeletion(userId, row) {
    return computeFinanceDeletionPreview(db, isMonthClosed, userId, row);
  }

  function deleteFinanceRow(userId, financeIdRaw, row, body = {}) {
    return db.transaction(() => {
      const fresh = getFinanceByIdForUser(userId, financeIdRaw);
      if (!fresh) return { status: 404, error: 'Lançamento não encontrado.' };
      const preview = previewFinanceDeletion(userId, fresh);
      if (!preview) return { status: 404, error: 'Lançamento não encontrado.' };
      if (preview.blocked_months.length) {
        return { status: 423, error: `Reabra primeiro as competências protegidas: ${preview.blocked_months.join(', ')}. Nenhum lançamento foi apagado.`, preview };
      }
      if (preview.future_count && String(body.expected_signature || '') !== preview.signature) {
        return { status: 409, error: 'O alcance mudou desde a prévia. Revise novamente antes de apagar.', preview };
      }
      if (preview.populated_count && body.confirm_populated_future !== true) {
        return { status: 409, error: 'Existem lançamentos futuros com valores ou pagamentos. Confirme a remoção do período em diante.', preview };
      }
      if (fresh.carry_key) {
        db.prepare(`
          INSERT OR IGNORE INTO monthly_finance_carry_exceptions (user_id, carry_key, month, year, created_at)
          VALUES (?, ?, ?, ?, ?)
        `).run(userId, String(fresh.carry_key).trim(), Number(fresh.month), Number(fresh.year), nowIso());
        db.prepare(`
          DELETE FROM monthly_finance_items
          WHERE user_id = ? AND finance_id IN (
            SELECT id FROM monthly_finances
            WHERE user_id = ? AND carry_key = ? AND (year > ? OR (year = ? AND month >= ?))
          )
        `).run(userId, userId, String(fresh.carry_key).trim(), Number(fresh.year), Number(fresh.year), Number(fresh.month));
        db.prepare(`
          DELETE FROM monthly_finances
          WHERE user_id = ? AND carry_key = ? AND (year > ? OR (year = ? AND month >= ?))
        `).run(userId, String(fresh.carry_key).trim(), Number(fresh.year), Number(fresh.year), Number(fresh.month));
      } else {
        db.prepare('DELETE FROM monthly_finance_items WHERE finance_id = ? AND user_id = ?').run(financeIdRaw, userId);
        db.prepare('DELETE FROM monthly_finances WHERE id = ? AND user_id = ?').run(financeIdRaw, userId);
      }
      return { status: 200, future_count: preview.future_count, deleted_total: preview.future_count + 1 };
    })();
  }

  function applyFixedFinanceAmountAction(userId, id, body = {}) {
    const action = String(body.action || '');
    if (!['add', 'replace', 'zero'].includes(action)) return { status: 400, error: 'Ação inválida.' };
    if (!Number.isSafeInteger(body.expected_cents) || typeof body.expected_formula !== 'string') {
      return { status: 400, error: 'Reabra a edição para atualizar o valor registrado.' };
    }
    return db.transaction(() => {
      const row = getFinanceByIdForUser(userId, id);
      if (!row) return { status: 404, error: 'Lançamento não encontrado.' };
      if (row.amount_mode !== 'fixed') return { status: 400, error: 'Abra os lançamentos individuais para editar este item.' };
      if (isMonthClosed(userId, Number(row.month), Number(row.year))) {
        return { status: 423, error: getMonthLockMessage(Number(row.month), Number(row.year)) };
      }
      const previousCents = Number(row.amount_cents || 0);
      const previousFormula = String(row.formula || '');
      if (previousCents !== body.expected_cents || previousFormula !== body.expected_formula) {
        return { status: 409, error: 'O valor foi alterado em outra sessão. Atualize a página antes de continuar.' };
      }
      let nextCents = 0;
      let nextFormula = '';
      if (action !== 'zero') {
        nextFormula = String(body.value || '').trim();
        try { nextCents = expressionToCents(nextFormula); }
        catch (error) { return { status: 400, error: error.message }; }
        if (action === 'add') {
          if (nextCents <= 0) return { status: 400, error: 'Informe um valor positivo para somar.' };
          nextCents += previousCents;
          if (!Number.isSafeInteger(nextCents)) return { status: 400, error: 'Valor ultrapassa o limite permitido.' };
          nextFormula = previousFormula
            ? `(${previousFormula}) + (${nextFormula})`
            : `${(previousCents / 100).toFixed(2)} + (${nextFormula})`;
        }
      }
      updateFinanceFormulaAndValue(userId, id, nextFormula, nextCents);
      return { status: 200, amount_cents: nextCents, formula: nextFormula };
    })();
  }

  function saveFinanceNotes(userId, year, month, type, content) {
    const column = type === 'math' ? 'content_math' : 'content_text';
    const existing = db.prepare('SELECT 1 FROM scratchpad WHERE user_id = ? AND month = ? AND year = ?').get(userId, month, year);
    if (existing) {
      return db.prepare(`UPDATE scratchpad SET ${column} = ? WHERE user_id = ? AND month = ? AND year = ?`).run(content, userId, month, year);
    }
    const mathVal = type === 'math' ? content : '';
    const textVal = type === 'text' ? content : '';
    return db.prepare('INSERT INTO scratchpad (user_id, month, year, content_math, content_text) VALUES (?, ?, ?, ?, ?)').run(userId, month, year, mathVal, textVal);
  }

  function toggleMonthClose(userId, body = {}) {
    const { month, year, status } = body;
    if (status === 'close') {
      return db.prepare('INSERT OR IGNORE INTO closed_months (user_id, month, year) VALUES (?, ?, ?)').run(userId, month, year);
    }
    return db.prepare('DELETE FROM closed_months WHERE user_id = ? AND month = ? AND year = ?').run(userId, month, year);
  }

  return {
    db,
    serializeFinanceForApi,
    isMonthClosed,
    normalizeFinanceType,
    normalizeFinanceAmountMode,
    sanitizeFinanceDescription,
    sanitizeVariableFinanceItems,
    normalizeFinanceDayOfMonth,
    normalizeFinanceScheduleKind,
    sumFinanceItemCents,
    createMonthlyFinanceCarryKey,
    getFriendlyErrorMessage,
    getFriendlyErrorDetails,
    getFinanceByIdForUser,
    getFinanceItemsByFinanceId,
    normalizePositiveInteger,
    normalizeFinancePaidFlag,
    buildExpensePaymentProgress,
    normalizeMonthlyFinanceCarryKey,
    syncFutureLegacyFixedFinanceScheduleFromRow,
    getMonthLockMessage,
    nowIso,
    createFinanceRow,
    updateVariableFinanceItems,
    updateFixedFinanceRow,
    updateFinancePaymentToggle,
    getFinanceItemToggleState,
    updateFinanceItemPaymentToggle,
    updateFinanceDescription,
    updateFinanceFormulaAndValue,
    deleteFinanceRow,
    previewFinanceDeletion,
    applyFixedFinanceAmountAction,
    saveFinanceNotes,
    toggleMonthClose
  };
}

module.exports = {
  createFinancesRepository
};
