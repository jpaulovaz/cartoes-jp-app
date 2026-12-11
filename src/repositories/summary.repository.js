function createSummaryRepository(deps = {}) {
  const {
    parseMonthYear,
    buildMonthlyReviewViewModel,
    buildMerchantPatternFromDescription,
    humanizeMerchantLabel,
    normalizeMerchantText,
    upsertMerchantLearningFeedback,
    getFriendlyErrorDetails,
    isMonthClosed,
    getMonthLockMessage,
    upsertCardStatementsForMonth,
  } = deps;

  return {
    parseMonthYear,
    buildMonthlyReviewViewModel,
    buildMerchantPatternFromDescription,
    humanizeMerchantLabel,
    normalizeMerchantText,
    upsertMerchantLearningFeedback,
    getFriendlyErrorDetails,
    isMonthClosed,
    getMonthLockMessage,
    upsertCardStatementsForMonth,
  };
}

module.exports = {
  createSummaryRepository
};
