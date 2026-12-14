function createSummaryRepository(deps = {}) {
  const {
    parseMonthYear,
    buildMonthlyReviewViewModel,
    isMonthClosed,
    getMonthLockMessage,
    upsertCardStatementsForMonth,
    upsertPersonPaymentsForMonth
  } = deps;

  return {
    parseMonthYear,
    buildMonthlyReviewViewModel,
    isMonthClosed,
    getMonthLockMessage,
    upsertCardStatementsForMonth,
    upsertPersonPaymentsForMonth
  };
}

module.exports = {
  createSummaryRepository
};
