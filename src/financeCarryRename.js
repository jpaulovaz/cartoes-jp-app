'use strict';

const crypto = require('node:crypto');

class FinanceCarryRenameError extends Error {
  constructor(status, message, details = {}) {
    super(message);
    this.name = 'FinanceCarryRenameError';
    this.code = 'FINANCE_CARRY_RENAME';
    this.status = status;
    this.details = details;
  }
}

function financePeriod(year, month) {
  return `${String(month).padStart(2, '0')}/${year}`;
}

// Call only inside the caller's write transaction. The same operation must update
// the current month and every eligible existing future month, or update none.
function renameFinanceAndFuture(db, isMonthClosed, userId, id, description, options = {}) {
  const source = db.prepare(`
    SELECT id, user_id, month, year, type, amount_mode, carry_key, description
    FROM monthly_finances WHERE id = ? AND user_id = ? LIMIT 1
  `).get(id, userId);
  if (!source) throw new FinanceCarryRenameError(404, 'Lançamento não encontrado.');

  const expectedDescription = options.expected_description;
  if (typeof expectedDescription === 'string' && String(source.description || '') !== expectedDescription) {
    throw new FinanceCarryRenameError(409, 'A descrição mudou em outra sessão. Reabra a edição para continuar.');
  }
  const carryKey = String(source.carry_key || '').trim();
  if (!carryKey) {
    throw new FinanceCarryRenameError(409,
      'Este lançamento antigo ainda não possui uma chave de recorrência. Regularize as chaves antes de alterar o nome para os meses seguintes.');
  }
  const cut = db.prepare(`
    SELECT year, month FROM monthly_finance_carry_exceptions
    WHERE user_id = ? AND carry_key = ?
      AND (year > ? OR (year = ? AND month >= ?))
    ORDER BY year, month LIMIT 1
  `).get(userId, carryKey, Number(source.year), Number(source.year), Number(source.month));
  const rows = db.prepare(`
    SELECT id, year, month, type, amount_mode, description
    FROM monthly_finances
    WHERE user_id = ? AND carry_key = ?
      AND (year > ? OR (year = ? AND month >= ?))
    ORDER BY year, month, id
  `).all(userId, carryKey, Number(source.year), Number(source.year), Number(source.month))
    .filter((row) => !cut || Number(row.year) < Number(cut.year)
      || (Number(row.year) === Number(cut.year) && Number(row.month) < Number(cut.month)));

  if (cut && Number(source.year) === Number(cut.year) && Number(source.month) === Number(cut.month)) {
    throw new FinanceCarryRenameError(409, 'Esta recorrência foi interrompida na competência atual.');
  }
  if (!rows.some((row) => Number(row.id) === Number(source.id))) {
    throw new FinanceCarryRenameError(409, 'O vínculo da recorrência mudou. Reabra a edição.');
  }
  const mismatched = rows.find((row) => row.type !== source.type || row.amount_mode !== source.amount_mode);
  if (mismatched) {
    throw new FinanceCarryRenameError(409, 'A chave está associada a tipos diferentes de lançamento. É necessário revisar o vínculo antes de renomear.');
  }
  const locked = rows.filter((row) => isMonthClosed(userId, Number(row.month), Number(row.year)));
  if (locked.length) {
    const periods = [...new Set(locked.map((row) => financePeriod(row.year, row.month)))];
    throw new FinanceCarryRenameError(423,
      `Não foi possível renomear toda a recorrência porque há competências fechadas: ${periods.join(', ')}. Nenhuma descrição foi modificada.`);
  }

  const futureWithCustomNames = rows.filter((row) => Number(row.id) !== Number(source.id)
    && String(row.description || '') !== String(source.description || '')
    && String(row.description || '') !== description);
  const signature = crypto.createHash('sha256').update(JSON.stringify({
    userId, financeId: Number(source.id), carryKey, sourceDescription: String(source.description || ''),
    destination: description, cut: cut || null, rows
  })).digest('hex');
  if (futureWithCustomNames.length && (!options.override_future_description || options.expected_future_signature !== signature)) {
    throw new FinanceCarryRenameError(409,
      'Existem descrições diferentes em meses futuros. Confirme se deseja padronizar esses nomes, sem alterar valores ou pagamentos.',
      {
        reason: 'future_description_conflict', signature,
        periods: futureWithCustomNames.map((row) => financePeriod(row.year, row.month))
      });
  }
  // A supplied approval is always tied to the exact database snapshot.
  if (options.override_future_description && options.expected_future_signature !== signature) {
    throw new FinanceCarryRenameError(409, 'Os registros futuros mudaram desde a confirmação. Reabra a edição.');
  }

  const update = db.prepare('UPDATE monthly_finances SET description = ? WHERE id = ? AND user_id = ?');
  let changed = 0;
  for (const row of rows) {
    if (String(row.description || '') === description) continue;
    changed += Number(update.run(description, Number(row.id), userId).changes || 0);
  }
  return { changed, total: rows.length, lastPeriod: rows.length ? financePeriod(rows[rows.length - 1].year, rows[rows.length - 1].month) : null };
}

module.exports = { FinanceCarryRenameError, renameFinanceAndFuture };
