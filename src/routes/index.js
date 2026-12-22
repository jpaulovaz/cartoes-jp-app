const { createAuthRouter } = require('./auth.routes');
const { createSecurityRouter } = require('./security.routes');
const { createNotificationsRouter } = require('./notifications.routes');
const { createAdminMessagesRouter } = require('./adminMessages.routes');
const { createAdminCoreRouter } = require('./adminCore.routes');
const { createCardsRouter } = require('./cards.routes');
const { createMonthToolsRouter } = require('./monthTools.routes');
const { createFinanceControlRouter } = require('./financeControl.routes');
const { createImportRouter } = require('./import.routes');
const { createSummaryRouter } = require('./summary.routes');
const { createPeopleRouter } = require('./people.routes');
const { createSocialShareRouter } = require('./socialShare.routes');
const { createMonthlyEmailSummaryRouter } = require('./monthlyEmailSummary.routes');
const { createPurchaseCategoriesRouter } = require('./purchaseCategories.routes');
const { createPluggyWebhookRouter } = require('./pluggyWebhook.routes');
const { createPluggyWebhookConfigRouter } = require('./pluggyWebhookConfig.routes');
const { createBankAccountsRouter } = require('./bankAccounts.routes');
const { createPurchaseSharingRouter } = require('./purchaseSharing.routes');

function registerAuthRoutes(app, deps = {}) {
  app.use(createAuthRouter(deps));
}

function registerSecurityRoutes(app, deps = {}) {
  app.use(createSecurityRouter(deps));
}

function registerNotificationsRoutes(app, deps = {}) {
  app.use(createNotificationsRouter(deps));
}

function registerAdminCoreRoutes(app, deps = {}) {
  app.use('/admin', createAdminCoreRouter(deps));
}


function registerAdminMessagesRoutes(app, deps = {}) {
  app.use('/admin', createAdminMessagesRouter(deps));
}

function registerCardsRoutes(app, deps = {}) {
  app.use(createCardsRouter(deps));
}

function registerFinanceControlRoutes(app, deps = {}) {
  app.use(createFinanceControlRouter(deps));
}

function registerMonthToolsRoutes(app, deps = {}) {
  app.use(createMonthToolsRouter(deps));
}

function registerImportRoutes(app, deps = {}) {
  app.use(createImportRouter(deps));
}

function registerSummaryRoutes(app, deps = {}) {
  app.use(createSummaryRouter(deps));
}


function registerPeopleRoutes(app, deps = {}) {
  app.use(createPeopleRouter(deps));
}


function registerSocialShareRoutes(app, deps = {}) {
  app.use(createSocialShareRouter(deps));
}

function registerMonthlyEmailSummaryRoutes(app, deps = {}) {
  app.use(createMonthlyEmailSummaryRouter(deps));
}

function registerPurchaseCategoriesRoutes(app, deps = {}) {
  app.use(createPurchaseCategoriesRouter(deps));
}

function registerPluggyWebhookRoutes(app, deps = {}) {
  app.use('/webhooks/pluggy', createPluggyWebhookRouter(deps));
}

function registerPluggyWebhookConfigRoutes(app, deps = {}) {
  app.use(createPluggyWebhookConfigRouter(deps));
}

function registerBankAccountsRoutes(app, deps = {}) {
  app.use(createBankAccountsRouter(deps));
}

function registerPurchaseSharingRoutes(app, deps = {}) {
  app.use(createPurchaseSharingRouter(deps));
}


module.exports = {
  registerAuthRoutes,
  registerSecurityRoutes,
  registerNotificationsRoutes,
  registerAdminCoreRoutes,
  registerAdminMessagesRoutes,
  registerCardsRoutes,
  registerMonthToolsRoutes,
  registerFinanceControlRoutes,
  registerImportRoutes,
  registerSummaryRoutes,
  registerPeopleRoutes,
  registerSocialShareRoutes,
  registerMonthlyEmailSummaryRoutes,
  registerPurchaseCategoriesRoutes,
  registerPluggyWebhookRoutes,
  registerPluggyWebhookConfigRoutes,
  registerBankAccountsRoutes,
  registerPurchaseSharingRoutes,
  createAuthRouter,
  createSecurityRouter,
  createNotificationsRouter,
  createAdminCoreRouter,
  createAdminMessagesRouter,
  createCardsRouter,
  createMonthToolsRouter,
  createFinanceControlRouter,
  createImportRouter,
  createSummaryRouter,
  createPeopleRouter,
  createSocialShareRouter,
  createMonthlyEmailSummaryRouter,
  createPurchaseCategoriesRouter,
  createPluggyWebhookRouter,
  createPluggyWebhookConfigRouter,
  createBankAccountsRouter,
  createPurchaseSharingRouter
};
