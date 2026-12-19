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
