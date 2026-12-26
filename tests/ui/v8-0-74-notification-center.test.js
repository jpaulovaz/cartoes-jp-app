'use strict';
const { assertReleaseMetadata } = require('../helpers/releaseMetadata');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const header = read('views/partials/header.ejs');
const app = read('public/app.js');
const css = read('public/app.css');
const notificationItems = read('views/partials/notification-center-items.ejs');
const block = header.slice(header.indexOf('  <% /* Central de alertas:'), header.indexOf('\n  <main class="op-app-main',header.indexOf('  <% /* Central de alertas:')))
  .replace("<%- include('notification-center-items', { recentNotificationItems, notificationCsrfToken }) %>", notificationItems);

// A mini-compilacao cobre a sintaxe EJS da area nova, sem depender de conexao
// com servidor, banco ou credenciais de notificacoes.
function renderAlertBlock(notifications, unread = 0, readCount = 0) {
  const rx = /<%([=-]?)([\s\S]*?)%>/g;
  let offset = 0;
  let js = 'let out="";\n';
  for (const match of block.matchAll(rx)) {
    js += 'out+=' + JSON.stringify(block.slice(offset, match.index)) + ';\n';
    if (match[1] === '=') js += 'out+=esc(' + match[2] + ');\n';
    else if (match[1] === '-') js += 'out+=String(' + match[2] + ');\n';
    else js += match[2] + '\n';
    offset = match.index + match[0].length;
  }
  js += 'out+=' + JSON.stringify(block.slice(offset)) + ';\nreturn out;';
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (ch) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  return new Function('recentNotificationItems','unreadNotifications','readNotifications','pushPublicKey','notificationCsrfToken','esc',js)(notifications, unread, readCount, 'test-key', 'csrf-sample', esc);
}

test('8.0.74: centra notificacoes no painel Desktop e preenche area PWA sem duplicar controles globais', () => {
  assert.match(block,/data-notification-center/);
  assert.match(css,/\.op-notification-center\.ap-alert-center\s*\{[\s\S]*?right:\s*14px;/);
  assert.match(css,/body\.op-device-phone \.ap-alert-overlay\s*\{\s*inset:\s*0;/);
  assert.match(css,/body\.op-device-phone \.ap-alert-device\s*\{\s*display:\s*none/);
  assert.doesNotMatch(app,/updateMobileBounds|--ap-alert-top|--ap-alert-bottom/);
});

test('8.0.74: agrupamento e filtro respeitam leitura e disponibilidade REAL da acao', () => {
  const date = new Date().toISOString();
  const markup = renderAlertBlock([
    { id: 11, title: 'Revisar duplicidade',body:'Ação autorizada.',type:'pluggy_duplicate_review',created_at:date,is_read:0,actionHref:'/pluggy?duplicidades=1' },
    { id: 12, title: 'Reenvio aceito',body:'Somente informação.',type:'purchase_share_resend_answer',created_at:date,is_read:1,actionHref:null }
  ],1,1);
  assert.match(markup,/Hoje/);
  assert.match(markup,/data-notification-action="1"/);
  assert.match(markup,/data-notification-action="0"/);
  assert.match(markup,/href="\/notifications\/11\/open"/);
  assert.doesNotMatch(markup,/href="\/notifications\/12\/open"/);
  assert.match(markup,/Aviso informativo/);
  assert.match(app,/entry\.dataset\.notificationAction === '1'/);
  assert.match(app,/entry\.dataset\.notificationRead === '0'/);
  assert.match(app,/group\.hidden = !Array\.from/);
});

test('8.0.74: acoes de leitura continuam distintas das decisoes financeiras', () => {
  const markup = renderAlertBlock([{id:21,title:'Compra retirada',body:'Foi retirada.',type:'purchase_share_removed',created_at:new Date().toISOString(),is_read:0,actionHref:null}],1,0);
  assert.match(markup,/\/notifications\/21\/read/);
  assert.match(markup,/Marcar como lida/);
  assert.doesNotMatch(markup,/\/notifications\/21\/open/);
  assert.match(markup,/\/notifications\/read-all/);
  assert.match(block,/\/notifications\/clear-read/);
  assert.match(read('src/services/notificationNavigation.service.js'),/resolve\(notification, userId\)/);
  assert.match(read('src/routes/notifications.routes.js'),/\/notifications\/:id\/open/);
});

test('8.0.74: texto de notificacao e escapado, preservando os dados sem injetar markup', () => {
  const html = renderAlertBlock([{id:30,title:'<img src=x onerror=alert(1)>',body:'<script>mensagem</script>',type:'pluggy_sync',created_at:new Date().toISOString(),is_read:0,actionHref:null}],1,0);
  assert.doesNotMatch(html,/<script>mensagem<\/script>/);
  assert.match(html,/&lt;script&gt;mensagem&lt;\/script&gt;/);
  assert.match(html,/&lt;img src=x onerror=alert\(1\)&gt;/);
});

test('8.0.74: interruptor Desktop usa o estado Push existente por aparelho', () => {
  assert.match(block,/role="switch" aria-checked="false"/);
  assert.match(block,/data-push-toggle-variant="switch"/);
  assert.match(block,/href="\/settings#alerts"/);
  assert.match(app,/button\.dataset\.pushToggleVariant === 'switch'/);
  assert.match(app,/button\.setAttribute\('aria-checked', enabled/);
  assert.match(app,/existingSubscription\.unsubscribe\(\)/);
  assert.match(app,/fetch\('\/push\/unsubscribe'/);
  assert.match(app,/fetch\('\/push\/subscribe'/);
});

test('8.0.74: foco, teclado e fechamento mantem o contexto do usuario', () => {
  assert.match(app,/if \(event\.key === 'Escape'\)/);
  assert.match(app,/opener\.focus\(\{ preventScroll: true \}\)/);
  assert.match(app,/event\.key !== 'Tab'/);
  assert.match(app,/event\.shiftKey && document\.activeElement === first/);
  assert.match(app,/event\.shiftKey && document\.activeElement === last/);
  assert.match(block,/data-notification-center-close/);
});

test('8.0.74: sem notificacoes a central exibe um estado vazio funcional', () => {
  const html = renderAlertBlock([],0,0);
  assert.match(html,/Nenhuma notificação/);
  assert.match(html,/Notificações/);
  assert.match(html,/data-notification-filter="actions"/);
});

test('8.0.74: versao, lockfile e cache PWA atualizados sem dependencias novas', () => {
  const pkg=JSON.parse(read('package.json'));
  const lock=JSON.parse(read('package-lock.json'));
  assertReleaseMetadata();
  assert.equal(lock.version,pkg.version);
  assert.equal(lock.packages[''].version,pkg.version);
  assertReleaseMetadata();
});
