function createSummaryRepository(deps = {}) {
  const {
    parseMonthYear,
    buildMonthlyReviewViewModel,
    isMonthClosed,
    getMonthLockMessage,
    upsertCardStatementsForMonth,
    upsertPersonPaymentsForMonth,
    db,
    getCards,
    getPeopleAll,
    computeDueDate,
    nowIso
  } = deps;

  function getCardPaymentsForMonths(userId, points = []) {
    if (!db) return new Map();
    const periods = (Array.isArray(points) ? points : []).slice(-12).filter(row =>
      Number.isInteger(Number(row.year)) && Number.isInteger(Number(row.month)) && Number(row.month) >= 1 && Number(row.month) <= 12
    );
    if (!periods.length) return new Map();
    const where = periods.map(() => '(s.year = ? AND s.month = ?)').join(' OR ');
    const params = periods.flatMap(row => [Number(row.year), Number(row.month)]);
    const rows = db.prepare(`
      SELECT s.year, s.month, COALESCE(SUM(s.paid_cents), 0) AS paid_cents
      FROM card_statements s
      JOIN cards c ON c.id = s.card_id AND c.user_id = s.user_id
      LEFT JOIN purchase_share_synthetic_cards sc ON sc.card_id = c.id AND sc.recipient_user_id = c.user_id
      WHERE s.user_id = ? AND sc.card_id IS NULL AND (${where})
      GROUP BY s.year, s.month
    `).all(userId, ...params);
    return new Map(rows.map(row => [
      `${Number(row.year)}-${String(row.month).padStart(2, '0')}`,
      Number(row.paid_cents || 0)
    ]));
  }

  // Pagamentos manuais dos acertos sao apresentados em separado no Fluxo;
  // nunca sao inferidos como receitas de caixa ou somados automaticamente.
  function getOtherPersonPaymentsForMonths(userId, selfPersonId, points = []) {
    if (!db) return new Map();
    const periods = (Array.isArray(points) ? points : []).slice(-12).filter(row =>
      Number.isInteger(Number(row.year)) && Number.isInteger(Number(row.month)) && Number(row.month) >= 1 && Number(row.month) <= 12
    );
    if (!periods.length) return new Map();
    const where = periods.map(() => '(pp.year = ? AND pp.month = ?)').join(' OR ');
    const params = periods.flatMap(row => [Number(row.year), Number(row.month)]);
    const rows = db.prepare(`
      SELECT pp.year, pp.month, COALESCE(SUM(pp.paid_cents), 0) AS received_cents
      FROM person_payments pp
      JOIN people p ON p.id = pp.person_id AND p.user_id = pp.user_id
      WHERE pp.user_id = ? AND pp.person_id <> ? AND (${where})
      GROUP BY pp.year, pp.month
    `).all(userId, Number(selfPersonId || 0), ...params);
    return new Map(rows.map(row => [
      `${Number(row.year)}-${String(row.month).padStart(2, '0')}`,
      Number(row.received_cents || 0)
    ]));
  }

  // A expectativa do cliente e verificada na mesma transacao que grava o novo
  // pagamento. Uma repeticao do mesmo POST ou duas abas com dados antigos
  // nao podem executar duas vezes um lancamento aditivo.
  function applyPaymentIfUnchanged(userId, month, year, { kind, entryId, expectedCents, nextCents }) {
    if (!db || !getCards || !getPeopleAll || !nowIso || !computeDueDate) {
      throw new Error('Repositorio de pagamentos nao configurado.');
    }
    return db.transaction(() => {
      if (isMonthClosed(userId, month, year)) {
        return { status: 423, error: getMonthLockMessage(month, year) };
      }

      if (kind === 'card') {
        const card = getCards(userId).find((item) => Number(item.id) === entryId);
        if (!card) return { status: 404, error: 'Cartao nao encontrado nesta conta.' };
        const row = db.prepare(`SELECT id, paid_cents FROM card_statements
          WHERE user_id = ? AND card_id = ? AND month = ? AND year = ?`)
          .get(userId, entryId, month, year);
        const currentCents = Number(row?.paid_cents || 0);
        if (currentCents !== expectedCents) {
          return { status: 409, error: 'O pagamento foi alterado. Atualize a pagina antes de lancar novamente.' };
        }
        if (!row && nextCents === 0) return { ok: true, paid_cents: 0 };
        const now = nowIso();
        if (row) {
          db.prepare('UPDATE card_statements SET paid_cents = ?, updated_at = ? WHERE id = ? AND user_id = ?')
            .run(nextCents, now, row.id, userId);
        } else {
          const computedDue = computeDueDate({ year, month, dueDay: card.due_day, holidayScope: card.holiday_scope || 'BR' });
          db.prepare(`INSERT INTO card_statements
            (user_id, card_id, month, year, computed_due_date, override_due_date, paid_cents, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?)`)
            .run(userId, entryId, month, year, computedDue, nextCents, now, now);
        }
      } else if (kind === 'person') {
        const person = getPeopleAll(userId).find((item) => Number(item.id) === entryId);
        if (!person) return { status: 404, error: 'Pessoa nao encontrada nesta conta.' };
        const row = db.prepare(`SELECT id, paid_cents FROM person_payments
          WHERE user_id = ? AND person_id = ? AND month = ? AND year = ?`)
          .get(userId, entryId, month, year);
        const currentCents = Number(row?.paid_cents || 0);
        if (currentCents !== expectedCents) {
          return { status: 409, error: 'O recebimento foi alterado. Atualize a pagina antes de lancar novamente.' };
        }
        if (!row && nextCents === 0) return { ok: true, paid_cents: 0 };
        const now = nowIso();
        if (row) {
          db.prepare('UPDATE person_payments SET paid_cents = ?, updated_at = ? WHERE id = ? AND user_id = ?')
            .run(nextCents, now, row.id, userId);
        } else {
          db.prepare(`INSERT INTO person_payments
            (user_id, person_id, month, year, paid_cents, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)`)
            .run(userId, entryId, month, year, nextCents, now, now);
        }
      } else {
        return { status: 400, error: 'Tipo de pagamento invalido.' };
      }
      return { ok: true, paid_cents: nextCents };
    })();
  }

  return {
    getCardPaymentsForMonths,
    getOtherPersonPaymentsForMonths,
    parseMonthYear,
    buildMonthlyReviewViewModel,
    isMonthClosed,
    getMonthLockMessage,
    upsertCardStatementsForMonth,
    upsertPersonPaymentsForMonth,
    applyPaymentIfUnchanged
  };
}

module.exports = {
  createSummaryRepository
};
