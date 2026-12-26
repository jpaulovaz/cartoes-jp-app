'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createNotificationsController } = require('../../src/controllers/notifications.controller');
const read = (p) => fs.readFileSync(path.resolve(__dirname, '../..', p), 'utf8');

function fixture() {
  const rows = [
    { id: 11, user_id: 1, is_read: 0 },
    { id: 12, user_id: 1, is_read: 1 },
    { id: 13, user_id: 2, is_read: 0 }
  ];
  let flashed = 0;
  const counts = (userId) => ({
    unread: rows.filter((n) => n.user_id === userId && n.is_read === 0).length,
    read: rows.filter((n) => n.user_id === userId && n.is_read === 1).length
  });
  const controller = createNotificationsController({
    service: {
      markAllAsRead(userId) { rows.filter(n => n.user_id === userId).forEach(n => n.is_read = 1); },
      clearRead(userId) { for (let i = rows.length - 1; i >= 0; i--) if (rows[i].user_id === userId && rows[i].is_read === 1) rows.splice(i, 1); },
      deleteNotification(id, userId) {
        const index = rows.findIndex(n => n.id === id && n.user_id === userId);
        if (index < 0) return { status: 404, body: { ok: false, error: 'notification_not_found' } };
        rows.splice(index, 1);
        return { status: 200, body: { ok: true, id } };
      },
      readNotification(id, userId) {
        const row = rows.find(n => n.id === id && n.user_id === userId);
        if (!row) return { flash: { type: 'error' }, redirectTo: '/geral' };
        row.is_read = 1;
        return { redirectTo: '/pluggy' }; // Nao navegar neste POST interno.
      }
    },
    setFlash: () => flashed++,
    redirectBackOr: () => '/month/2026/12',
    getNotificationCountsForUser: counts,
    getRecentNotificationsPreview: (id, limit) => rows.filter(n => n.user_id === id).slice(0, limit)
  });
  const req = (userId = 1, id = 11) => ({ user: { id: userId }, params: { id }, get: (header) => header === 'Accept' ? 'application/json' : '', body: {} });
  const res = () => ({
    statusCode: 200,
    headers: {},
    set(name, value) { this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(data) { this.body = data; return this; },
    redirect(url) { this.redirected = url; return this; },
    locals: { notificationCsrfToken: 'csrf' },
    render(name, data, cb) { this.view = name; this.localsPassed = data; cb(null, 'AVISOS_HTML'); }
  });
  return { rows, counts, req, res, controller, get flashed() { return flashed; } };
}

test('8.4.5: marcar todas como lidas permanece no modal, sem flash e com contagem por usuario', () => {
  const f = fixture(), response = f.res();
  f.controller.markAllAsRead(f.req(), response);
  assert.equal(response.redirected, undefined);
  assert.equal(response.body.ok, true);
  assert.deepEqual(response.body.counts, { unread: 0, read: 2 });
  assert.equal(f.rows.find(n => n.user_id === 2).is_read, 0);
  assert.equal(f.flashed, 0);
  assert.match(response.headers['Cache-Control'], /no-store/);
});

test('8.4.5: limpar lidas exclui apenas notificacoes do usuario e nao afeta compras', () => {
  const f = fixture(), response = f.res();
  f.controller.clearRead(f.req(), response);
  assert.deepEqual(response.body.counts, { unread: 1, read: 0 });
  assert.deepEqual(f.rows.map(n => n.id), [11, 13]);
  assert.equal(f.flashed, 0);
});

test('8.4.5: marcar individualmente nao segue destino da notificacao; exclusao alheia nao vaza dados', () => {
  const f = fixture(); let response = f.res();
  f.controller.readNotification(f.req(), response);
  assert.equal(response.redirected, undefined);
  assert.deepEqual(response.body.counts, { unread: 0, read: 2 });
  response = f.res();
  f.controller.deleteNotification(f.req(1, 13), response);
  assert.equal(response.statusCode, 404);
  assert.equal(response.body.ok, false);
  assert.equal(f.rows.some(n => n.id === 13), true);
  response = f.res();
  f.controller.deleteNotification(f.req(1, 11), response);
  assert.equal(response.body.ok, true);
  assert.deepEqual(response.body.counts, { unread: 0, read: 1 });
  assert.equal(f.flashed, 0);
});

test('8.4.5: preview autenticada retorna lista atualizada e nao usa um estado inicial desatualizado', () => {
  const f = fixture(), response = f.res();
  f.controller.preview(f.req(), response);
  assert.equal(response.view, 'partials/notification-center-items');
  assert.equal(response.body.html, 'AVISOS_HTML');
  assert.deepEqual(response.body.counts, { unread: 1, read: 1 });
  assert.deepEqual(response.localsPassed.recentNotificationItems.map(row => row.id), [11,12]);
});

test('8.4.5: os quatro POST exigem CSRF e JSON, sem confirmacao flutuante', () => {
  const routes = read('src/routes/notifications.routes.js');
  for (const route of ['/notifications/read-all','/notifications/clear-read','/notifications/:id/read','/notifications/:id/delete']) {
    assert.match(routes, new RegExp(`router\\.post\\('${route.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}', deps\\.ensureAuthenticated, csrfCheck,`));
  }
  assert.match(routes, /router\.get\('\/notifications\/preview', deps\.ensureAuthenticated/);
  const js = read('public/app.js');
  const part = js.slice(js.indexOf('  function setupNotificationCenter()'),js.indexOf("  document.addEventListener('DOMContentLoaded', () => {",js.indexOf('  function setupNotificationCenter()')));
  assert.match(part, /void submitNotificationAction\(form\)/);
  assert.match(part, /list\.innerHTML = data\.html/);
  assert.match(part, /data-notification-refresh/);
  assert.match(part, /clearConfirm\.hidden = false/);
  assert.doesNotMatch(part, /showAppToast|showAppAlert/);
});

test('8.4.5: PWA oferece uma unica acao contextual e versao real sem hardcode', () => {
  const header=read('views/partials/header.ejs');
  const footer=read('views/partials/footer.ejs');
  const js=read('public/app.js');
  const css=read('public/app.css');
  assert.match(header,/data-notification-read-count=/);
  assert.match(header,/data-notification-clear-read-form/);
  assert.match(header,/ap-alert-clear-label-mobile">Limpar todos/);
  assert.match(js,/clearForm\.dataset\.hideOnMobile = unread > 0 \? '1' : '0'/);
  assert.match(css,/body\.op-device-phone \.ap-alert-clear-label-mobile/);
  assert.match(footer,/op-mobile-more__version/);
  assert.match(footer,/typeof appVersion !== 'undefined' \? appVersion/);
});

test('8.4.5: selecao longa bloqueia texto nativo e garante espaco para ultima compra', () => {
  const month = read('views/month.ejs');
  assert.match(month, /-webkit-touch-callout: none/);
  assert.match(month, /document\.addEventListener\('selectstart'/);
  assert.match(month, /function syncSelectionClearance\(/);
  assert.match(month, /--op-month-selection-safety-space/);
  assert.match(month, /if \(initialIds\.length\) revealSelectionRow/);
  assert.match(month, /function revealSelectionRow\(/);
  assert.match(month, /function attachLongPress\(/);
  assert.match(month, /data-month-load-more/);
});
