'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  getSettingSection,
  getSettingDefinitionsBySection,
  getSettingDefinition,
  sanitizeSettingValue
} = require('../../src/appConfig');
const { createAdminCoreService } = require('../../src/services/adminCore.service');

const root = path.join(__dirname, '..', '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

function makeAdminRepository(initial = {}) {
  const values = { ...initial };
  const section = getSettingSection('pluggyWebhook');
  const definitions = getSettingDefinitionsBySection('pluggyWebhook');
  return {
    values,
    isAdminUser: () => true,
    getSettingSection: (key) => key === 'pluggyWebhook' ? section : null,
    getSettingDefinitionsBySection: (key) => key === 'pluggyWebhook' ? definitions : [],
    getSettingValue: (key) => values[key] ?? '',
    sanitizeSettingValue,
    updateAppSettings: (entries) => Object.assign(values, entries),
    isGoogleAuthConfigured: () => true
  };
}

test('7.13.0 exposes webhook controls in Admin without rendering stored secrets', () => {
  const section = getSettingSection('pluggyWebhook');
  assert.equal(section.title, 'Webhook Pluggy');

  const defs = getSettingDefinitionsBySection('pluggyWebhook');
  const keys = new Set(defs.map((item) => item.key));
  for (const key of [
    'PLUGGY_WEBHOOK_ENABLED',
    'PLUGGY_WEBHOOK_HEADER_SECRET',
    'PLUGGY_WEBHOOK_HEADER_SECRET_PREVIOUS',
    'PLUGGY_WEBHOOK_SIGNING_SECRET',
    'PLUGGY_WEBHOOK_SIGNING_SECRET_PREVIOUS',
    'PLUGGY_WEBHOOK_AUTO_SYNC',
    'PLUGGY_WEBHOOK_ADMIN_NOTIFY'
  ]) assert.ok(keys.has(key), key);

  for (const key of [
    'PLUGGY_WEBHOOK_HEADER_SECRET',
    'PLUGGY_WEBHOOK_HEADER_SECRET_PREVIOUS',
    'PLUGGY_WEBHOOK_SIGNING_SECRET',
    'PLUGGY_WEBHOOK_SIGNING_SECRET_PREVIOUS'
  ]) {
    const def = getSettingDefinition(key);
    assert.equal(def.secret, true, key);
    assert.equal(def.maskedInAdmin, true, key);
    assert.equal(def.preserveWhenBlank, true, key);
  }

  const runtime = read('server.runtime.js');
  const field = read('views/partials/admin/setting-field.ejs');
  assert.match(runtime, /value:\s*definition\.maskedInAdmin\s*\?\s*''\s*:\s*storedValue/);
  assert.match(runtime, /secretConfigured:\s*definition\.maskedInAdmin/);
  assert.match(field, /Configurado — deixe vazio para manter/);
  assert.match(field, /__clear_<%= field\.key %>/);
});

test('7.13.0 validates webhook secrets and preserves configured values when Admin fields stay blank', () => {
  const headerDef = getSettingDefinition('PLUGGY_WEBHOOK_HEADER_SECRET');
  const signingDef = getSettingDefinition('PLUGGY_WEBHOOK_SIGNING_SECRET');
  assert.throws(() => sanitizeSettingValue(headerDef, 'curto'), /pelo menos 32 caracteres/);
  assert.throws(() => sanitizeSettingValue(signingDef, 'whsec_invalido'), /whsec_/);

  const header = 'h'.repeat(64);
  const signing = `whsec_${'a'.repeat(64)}`;
  const repository = makeAdminRepository({
    PLUGGY_WEBHOOK_ENABLED: '1',
    PLUGGY_WEBHOOK_HEADER_SECRET: header,
    PLUGGY_WEBHOOK_SIGNING_SECRET: signing,
    PLUGGY_WEBHOOK_HEADER_SECRET_PREVIOUS: '',
    PLUGGY_WEBHOOK_SIGNING_SECRET_PREVIOUS: '',
    PLUGGY_WEBHOOK_AUTO_SYNC: '1',
    PLUGGY_WEBHOOK_ADMIN_NOTIFY: '1'
  });
  const service = createAdminCoreService({ repository });
  const result = service.saveSettingsSection(1, 'pluggyWebhook', {
    PLUGGY_WEBHOOK_ENABLED: '1',
    PLUGGY_WEBHOOK_HEADER_SECRET: '',
    PLUGGY_WEBHOOK_SIGNING_SECRET: '',
    PLUGGY_WEBHOOK_AUTO_SYNC: '1',
    PLUGGY_WEBHOOK_ADMIN_NOTIFY: '1'
  });

  assert.equal(result.state.activeSection, 'pluggyWebhook');
  assert.equal(repository.values.PLUGGY_WEBHOOK_HEADER_SECRET, header);
  assert.equal(repository.values.PLUGGY_WEBHOOK_SIGNING_SECRET, signing);
});

test('7.13.0 public Pluggy webhook route uses raw bytes and stays outside session/CSRF contracts', () => {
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

test('7.13.0 keeps six-hour polling and adds webhook processor as an additional trigger', () => {
  const sync = read('src/pluggy/sync-l5.js');
  const runtime = read('server.runtime.js');
  const webhook = read('src/services/pluggyWebhook.service.js');

  assert.match(sync, /6\s*\*\s*60\s*\*\s*60\s*\*\s*1000/);
  assert.match(runtime, /pluggyL5Scheduler\.start\(\);\s*pluggyWebhookService\.startProcessor\(\);/s);
  assert.match(runtime, /pluggyL5Scheduler\.stop\(\);\s*pluggyWebhookService\.stopProcessor\(\);/s);
  assert.match(webhook, /syncAndReconcile\(group\.userId,\s*group\.itemId,\s*\{\s*triggerKind:\s*'webhook'\s*\}\)/);
});
