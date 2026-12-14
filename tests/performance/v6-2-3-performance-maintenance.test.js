'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createDatabaseMaintenanceService } = require('../../src/services/databaseMaintenance.service');

const root = path.resolve(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('6.2.3 defaults technical log retention to 24h and errors to 7 days', () => {
  const pkg = JSON.parse(read('package.json'));
  const config = read('src/appConfig.js');
  const adminView = read('views/admin-automation.ejs');
  const sw = read('public/sw.js');

  assert.equal(pkg.version, '6.2.3');
  assert.match(config, /key: 'AUTOMATION_LOG_RETENTION_HOURS'[\s\S]{0,260}defaultValue: '24'/);
  assert.match(config, /key: 'AUTOMATION_ERROR_RETENTION_HOURS'[\s\S]{0,260}defaultValue: '168'/);
  assert.match(adminView, /name="request_hours"[\s\S]{0,120}security\.logRetentionHours \|\| 24/);
  assert.match(adminView, /name="error_hours"[\s\S]{0,120}security\.errorRetentionHours \|\| 168/);
  assert.match(sw, /acerttapay-static-v6\.2\.3-ui1/);
});

test('database maintenance prunes with configured hours and never vacuums unless explicitly requested', () => {
  const calls = { prune: [], pragma: [], exec: [], settings: [] };
  const fakeDb = {
    pragma(value) { calls.pragma.push(value); return []; },
    exec(value) { calls.exec.push(value); }
  };
  const fakeRepository = {
    getAppSetting(key, fallback) {
      if (key === 'AUTOMATION_LOG_RETENTION_HOURS') return '24';
      if (key === 'AUTOMATION_ERROR_RETENTION_HOURS') return '168';
      return fallback;
    },
    pruneAutomationLogs(options) {
      calls.prune.push(options);
      return { requestLogs: 10, intentLogs: 20, errorEvents: 2 };
    },
    setAppSetting(key, value) { calls.settings.push([key, value]); }
  };
  const service = createDatabaseMaintenanceService({ db: fakeDb, automationRepository: fakeRepository });

  const automatic = service.run();
  assert.deepEqual(calls.prune[0], { requestHours: 24, intentHours: 24, errorHours: 168 });
  assert.deepEqual(calls.pragma, ['optimize']);
  assert.equal(calls.exec.length, 0);
  assert.equal(automatic.vacuumed, false);
  assert.equal(automatic.logRetentionHours, 24);
  assert.equal(automatic.errorRetentionHours, 168);
  assert.ok(calls.settings.some(([key, value]) => key === 'AUTOMATION_LOG_LAST_PRUNE_REMOVED' && value === '32'));

  service.run({ vacuum: true, record: false });
  assert.deepEqual(calls.exec, ['VACUUM']);
});

test('6.2.3 removes request-path recurring sync and avoids global/N+1 work', () => {
  const server = read('server.runtime.js');
  const summaryRoutes = read('src/routes/summary.routes.js');
  const summaryService = read('src/services/summary.service.js');
  const pluggyRepository = read('src/pluggy/repository.js');
  const reminders = read('src/services/automationReminders.service.js');
  const automationApi = read('src/services/automationApi.service.js');

  assert.doesNotMatch(server, /shouldSyncRecurringTransactionsForRequest/);
  assert.doesNotMatch(server, /syncRecurringTransactionsForRequest/);
  assert.match(server, /getRecentNotificationsPreview\(req\.user\.id, 6\)/);
  assert.match(server, /getSelfPerson\(req\.user\.id\)\s*\|\|\s*ensureSelfPerson/);
  assert.match(server, /COUNT\(\*\) AS txn_count,[\s\S]{0,180}SUM\(t\.amount_cents\)/);
  assert.match(server, /getFutureScopeFlagsForTransactions\(userId, txns, month, year\)/);
  assert.match(server, /\[slow-request\]/);
  assert.match(server, /createDatabaseMaintenanceService/);

  assert.match(summaryService, /getSummaryPage[\s\S]{0,260}includeAnalytics: false/);
  assert.match(summaryService, /getAnalyticsPage[\s\S]{0,260}includeAnalytics: true/);
  assert.doesNotMatch(summaryRoutes, /merchant-suggestions|merchant-learning/);
  assert.doesNotMatch(server, /getPersonMerchantRanking|getSummaryMerchantRanking|merchant_learning_feedback/);

  assert.match(pluggyRepository, /const tableExistsCache = new Map\(\)/);
  assert.match(pluggyRepository, /const tableColumnsCache = new Map\(\)/);
  assert.match(pluggyRepository, /const closedMonths = hasClosedMonths[\s\S]{0,220}new Set/);
  assert.doesNotMatch(pluggyRepository, /closedStmt\.get\(/);

  assert.match(reminders, /if \(reminders\.length > 0\) \{[\s\S]{0,220}operation: 'reminder\.due'/);
  assert.match(automationApi, /const isEmptyReminderPoll = context\.operation === 'reminder\.dispatch'/);
});
