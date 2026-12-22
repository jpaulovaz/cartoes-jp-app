const { createMonthToolsRepository } = require('../repositories/monthTools.repository');

function createMonthToolsService(deps = {}) {
  const repo = deps.repository || createMonthToolsRepository(deps);
  const errorResponse = (error, fallback) => {
    const details = typeof deps.getFriendlyErrorDetails === 'function'
      ? deps.getFriendlyErrorDetails(error, { defaultMessage: fallback })
      : { status: 500, message: fallback };
    return { status: details.status || 500, body: { error: details.message || fallback } };
  };
  const validPeriod = (month, year) => Number.isInteger(month) && month >= 1 && month <= 12 && Number.isInteger(year) && year >= 2000 && year <= 2100;
  return {
    saveNotes(userId, yearRaw, monthRaw, body = {}) {
      try {
        const month = Number(monthRaw), year = Number(yearRaw);
        if (!validPeriod(month, year) || !['text', 'math'].includes(body.type) || typeof body.content !== 'string') {
          return { status: 400, body: { error: 'Confira a competência e o conteúdo da anotação.' } };
        }
        if (repo.isMonthClosed(userId, month, year)) {
          return { status: 423, body: { error: deps.getMonthLockMessage(month, year) } };
        }
        repo.saveNotes(userId, year, month, body.type, body.content);
        return { status: 200, body: { success: true } };
      } catch (error) { return errorResponse(error, 'Não consegui salvar essa anotação.'); }
    },
    toggleClose(userId, body = {}) {
      try {
        const month = Number(body.month), year = Number(body.year);
        if (!validPeriod(month, year) || !['open', 'close'].includes(body.status)) {
          return { status: 400, body: { error: 'Confira a competência e a ação desejada.' } };
        }
        repo.toggleMonthClose(userId, month, year, body.status);
        if (body.status === 'open' && deps.purchaseSharingService && typeof deps.purchaseSharingService.applyPendingForUser === 'function') {
          deps.purchaseSharingService.applyPendingForUser(userId);
        }
        return { status: 200, body: { success: true } };
      } catch (error) { return errorResponse(error, 'Não consegui alterar o fechamento desta competência.'); }
    }
  };
}
module.exports = { createMonthToolsService };
