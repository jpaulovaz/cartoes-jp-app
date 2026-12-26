'use strict';
const { assertReleaseMetadata } = require('../helpers/releaseMetadata');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createNotificationsService } = require('../../src/services/notifications.service');
const { createNotificationsRepository } = require('../../src/repositories/notifications.repository');
const root = path.resolve(__dirname, '../..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

test('8.0.75: exclusao individual atinge somente a notificacao do usuario', () => {
  const rows = new Map([
    [1, { id: 1, user_id: 7, title: 'A' }],
    [2, { id: 2, user_id: 8, title: 'B' }]
  ]);
  const deleteNotificationForUser = (id, userId) => {
    const row = rows.get(id);
    if (!row || row.user_id !== userId) return { changes: 0 };
    rows.delete(id); return { changes: 1 };
  };
  const repo = createNotificationsRepository({ deleteNotificationForUser });
  const service = createNotificationsService({ repository: repo });
  assert.equal(service.deleteNotification(0, 7).status, 400);
  assert.equal(service.deleteNotification(-1, 7).status, 400);
  assert.equal(service.deleteNotification(1.5, 7).status, 400);
  assert.equal(service.deleteNotification(2, 7).status, 404);
  assert.equal(rows.size, 2);
  assert.deepEqual(service.deleteNotification(1, 7).body, { ok: true, id: 1 });
  assert.equal(rows.size, 1);
  assert.equal(rows.has(2), true);
  assert.equal(service.deleteNotification(1, 7).status, 404);
});

test('8.0.75: SQL delete exige id e user_id, sem mutacao das compras', () => {
  const server = read('server.runtime.js');
  assert.match(server,/function deleteNotificationForUser\(notificationId, userId\)\s*\{[\s\S]*?DELETE FROM notifications[\s\S]*?WHERE id = \? AND user_id = \?[\s\S]*?\.run\(notificationId, userId\)/);
  assert.match(server,/deleteNotificationForUser\s*\n\}\);/);
  assert.doesNotMatch(read('src/services/notifications.service.js').split('function deleteNotification(')[1].split('function readNotification(')[0], /deleteTransactions|allocations|purchaseSharing/);
});

test('8.0.75: POST exclusivo e autenticado reutiliza CSRF existente', () => {
  const route = read('src/routes/notifications.routes.js');
  assert.match(route,/post\('\/notifications\/:id\/delete', deps\.ensureAuthenticated, csrfCheck, controller\.deleteNotification\)/);
  assert.match(route,/require\('\.\.\/pluggy\/routes'\)/);
  const controller = read('src/controllers/notifications.controller.js');
  assert.match(controller,/deleteNotification\(req, res\)/);
  assert.match(controller,/service\.deleteNotification\(Number\(req\.params\.id\), req\.user\.id\)/);
  assert.match(controller,/res\.set\('Cache-Control', 'no-store, private'\)/);
  assert.match(read('src/pluggy/routes.js'),/timingSafeEqual/);
  assert.match(read('server.runtime.js'),/notificationCsrfToken = require\('\.\/src\/pluggy\/routes'\)\.createCsrfToken\(req\)/);
});

test('8.0.75: topo usa toggle unico, sem engrenagem e sem segundo switch no rodape', () => {
  const html = read('views/partials/header.ejs');
  const center = html.slice(html.indexOf('  <% /* Central de alertas:'),html.indexOf('  <main class="op-app-main'));
  assert.equal((center.match(/\sdata-push-toggle(?:\s|>)/g) || []).length, 1);
  assert.match(center,/class="setting-switch ap-alert-switch"/);
  assert.doesNotMatch(center,/class="ap-alert-icon-button" href="\/settings#alerts"/);
  assert.match(center,/data-push-status-target="#notification-center-push-status"/);
});

test('8.0.75: PWA so duas opcoes e leitura em lote, Desktop preserva Acoes', () => {
  const css = read('public/app.css');
  const app = read('public/app.js');
  assert.match(css,/body\.op-device-phone \.ap-alert-filter\[data-notification-filter="actions"\]/);
  assert.match(css,/grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(app,/isPhone\(\) && filter === 'actions' \? 'all'/);
  assert.match(read('views/partials/header.ejs'),/Marcar todas como lidas/);
});

test('8.0.75: deslizar revela, clique executa POST e aguarda confirmacao antes de remover', () => {
  const html = read('views/partials/header.ejs') + read('views/partials/notification-center-items.ejs');
  const app = read('public/app.js');
  const css = read('public/app.css');
  assert.match(html,/data-notification-swipe-shell/);
  assert.match(html,/data-notification-delete-form/);
  assert.match(html,/action="\/notifications\/<%= notification\.id %>\/delete"/);
  assert.match(html,/name="_csrf" value="<%= notificationCsrfToken %>"/);
  assert.match(app,/touchstart/);
  assert.match(app,/touchmove/);
  assert.match(app,/touchend/);
  assert.match(app,/if \(dx < -38\) setSwipeRevealed\(shell, true\)/);
  assert.match(app,/new URLSearchParams\(new FormData\(form\)\)/);
  assert.match(app,/if \(!response\.ok \|\| !result\?\.ok\) throw/);
  assert.match(app,/list\.innerHTML = data\.html/);
  assert.match(app,/bindSwipeShells\(\)/);
  assert.match(css,/is-revealed > \.ap-alert-entry/);
  assert.match(css,/background: #b8323d/);
});

test('8.0.75: versao e cache PWA alinhados', () => {
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  assertReleaseMetadata();
  assert.equal(lock.version, pkg.version);
  assert.equal(lock.packages[''].version, pkg.version);
  assertReleaseMetadata();
});
