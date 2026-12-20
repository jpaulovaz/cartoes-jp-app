'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createDatabaseMaintenanceService } = require('../../src/services/databaseMaintenance.service');

const root = path.resolve(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(root, rel));

test('7.0.0 removes N8N/conversational WhatsApp automation but preserves direct summary sharing', () => {
  const pkg = JSON.parse(read('package.json'));
  const config = read('src/appConfig.js');
  const routes = read('src/routes/index.js');
  const socialRoutes = read('src/routes/socialShare.routes.js');
  const settings = read('views/settings.ejs');
  const migration = read('scripts/migrate.js');
  const legacyCleanup = read('src/db/legacyIntegrationCleanup.js');
  const env = read('.env.example');

  assert.equal(pkg.version, '8.0.35');
  assert.equal(exists('n8n'), false);
  assert.equal(exists('views/admin-automation.ejs'), false);
  assert.equal(exists('src/routes/automationApi.routes.js'), false);
  assert.doesNotMatch(config, /AUTOMATION_/);
  assert.doesNotMatch(routes, /AutomationApi|AutomationOperations|automationApi|automationOperations/);
  assert.doesNotMatch(settings, /automation-whatsapp|WhatsApp.*autom/i);
  assert.match(migration, /cleanupLegacyConversationalAutomation/);
  assert.match(legacyCleanup, /LIKE 'automation_%'/i);
  assert.match(legacyCleanup, /key LIKE 'AUTOMATION_%'/);
  assert.match(socialRoutes, /\/whatsapp\/send-summary/);
  assert.match(config, /EVOLUTION_API_URL/);
  assert.match(env, /EVOLUTION_API_URL=/);
  assert.doesNotMatch(env, /N8N|AUTOMATION_|REDIS_URL/);
});

test('database maintenance keeps optimize/vacuum without automation log retention', () => {
  const calls = { pragma: [], exec: [], statements: [] };
  const fakeDb = {
    name: '',
    pragma(value, options) {
      calls.pragma.push([value, options || null]);
      if (value === 'page_size') return options?.simple ? 4096 : [{ page_size: 4096 }];
      if (value === 'page_count') return options?.simple ? 100 : [{ page_count: 100 }];
      if (value === 'freelist_count') return options?.simple ? 5 : [{ freelist_count: 5 }];
      return [];
    },
    exec(value) { calls.exec.push(value); },
    prepare(sql) {
      calls.statements.push(sql);
      return {
        get() { return null; },
        run() { return { changes: 1 }; }
      };
    }
  };
  const service = createDatabaseMaintenanceService({ db: fakeDb });
  const automatic = service.run();
  assert.equal(automatic.vacuumed, false);
  assert.ok(calls.pragma.some(([name]) => name === 'optimize'));
  assert.equal(calls.exec.length, 0);
  assert.equal(automatic.state.reusableBytes, 5 * 4096);

  service.run({ vacuum: true });
  assert.deepEqual(calls.exec, ['VACUUM']);
});

test('admin loads by section and exposes database maintenance separately', () => {
  const server = read('server.runtime.js');
  const adminView = read('views/admin.ejs');
  const adminRoutes = read('src/routes/adminCore.routes.js');
  const adminService = read('src/services/adminCore.service.js');

  assert.match(server, /normalizeAdminSectionKey/);
  assert.match(server, /sectionKey === 'access'/);
  assert.match(server, /sectionKey === 'database'/);
  assert.match(adminView, /Banco e manutenção/);
  assert.match(adminView, /\/admin\/database\/optimize/);
  assert.match(adminView, /\/admin\/database\/vacuum/);
  assert.match(adminRoutes, /\/database\/optimize/);
  assert.match(adminRoutes, /\/database\/vacuum/);
  assert.match(adminService, /optimizeDatabase/);
  assert.match(adminService, /vacuumDatabase/);
  assert.doesNotMatch(adminView, /Prontinho|Falta tempero|Banco de reservas/i);
});
