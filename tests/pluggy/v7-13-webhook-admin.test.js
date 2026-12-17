'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { getSettingSection, getSettingDefinitionsBySection } = require('../../src/appConfig');

const root = path.join(__dirname, '..', '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('7.13.1 removes webhook secrets and controls from global Admin configuration', () => {
  assert.equal(getSettingSection('pluggyWebhook'), null);
  assert.deepEqual(getSettingDefinitionsBySection('pluggyWebhook'), []);
  const appConfig = read('src/appConfig.js');
  const adminService = read('src/services/adminCore.service.js');
  assert.doesNotMatch(appConfig, /PLUGGY_WEBHOOK_/);
  assert.doesNotMatch(adminService, /pluggyWebhook|PLUGGY_WEBHOOK_/);
});

test('7.13.1 exposes webhook controls under the authenticated user Pluggy settings', () => {
  const settings = read('views/partials/settings/pluggy-section.ejs');
  const route = read('src/routes/pluggyWebhookConfig.routes.js');
  const service = read('src/services/pluggyWebhookConfig.service.js');
  const repo = read('src/repositories/pluggyWebhookConfig.repository.js');

  assert.match(settings, /Webhook da sua conta/);
  assert.match(settings, /action="\/pluggy\/webhook-config"/);
  assert.match(settings, /name="headerSecret"/);
  assert.match(settings, /name="signingSecret"/);
  assert.match(settings, /Notificar-me quando chegar um evento novo/);
  assert.match(route, /ensureAuthenticated/);
  assert.match(route, /csrfCheck/);
  assert.match(service, /Cadastre primeiro o Client ID/);
  assert.match(repo, /encryptWebhookSecret/);
  assert.match(repo, /decryptWebhookSecret/);
});

test('7.13.1 public Pluggy webhook route uses raw bytes and stays outside session/CSRF contracts', () => {
  const runtime = read('server.runtime.js');
  const router = read('src/routes/pluggyWebhook.routes.js');
  const controller = read('src/controllers/pluggyWebhook.controller.js');

  assert.match(runtime, /req\.rawBodyBuffer\s*=\s*buf\s*\?\s*Buffer\.from\(buf\)/);
  assert.match(runtime, /registerPluggyWebhookRoutes\(app,/);
  assert.match(router, /router\.post\('\/'\s*,\s*controller\.receive\)/);
  assert.doesNotMatch(router, /ensureAuthenticated|csrf/i);
  assert.match(controller, /req\.get\(WEBHOOK_HEADER_NAME\)/);
  assert.match(controller, /req\.get\(SIGNATURE_HEADER_NAME\)/);
  assert.match(controller, /res\.status\(202\)\.json/);
});

test('7.13.1 keeps six-hour polling and adds per-user webhook processor as an additional trigger', () => {
  const sync = read('src/pluggy/sync-l5.js');
  const runtime = read('server.runtime.js');
  const webhook = read('src/services/pluggyWebhook.service.js');

  assert.match(sync, /6\s*\*\s*60\s*\*\s*60\s*\*\s*1000/);
  assert.match(runtime, /pluggyL5Scheduler\.start\(\);\s*pluggyWebhookService\.startProcessor\(\);/s);
  assert.match(runtime, /pluggyL5Scheduler\.stop\(\);\s*pluggyWebhookService\.stopProcessor\(\);/s);
  assert.match(webhook, /configRepository\.privateConfig/);
  assert.match(webhook, /syncAndReconcile\(group\.userId,\s*group\.itemId,\s*\{\s*triggerKind:\s*'webhook'\s*\}\)/);
  assert.match(webhook, /notifyOwnerForEvent/);
  assert.doesNotMatch(webhook, /listAdmins|notifyAdminsForEvent/);
});
