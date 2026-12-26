'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname,'../..');
const read = (p) => fs.readFileSync(path.join(root,p),'utf8');

test('service worker remapeia push antigo e preserva notificacao por ID', () => {
  const handlers = {};
  const sandbox = {self:{addEventListener(name, fn){handlers[name]=fn;}}};
  vm.runInNewContext(read('public/sw.js'),sandbox);
  assert.equal(typeof handlers.notificationclick,'function');
  const resolve = (raw) => vm.runInNewContext(`safePushNavigationHref(${JSON.stringify(raw)})`,sandbox);
  assert.equal(resolve('/notifications/123/open'),'/notifications/123/open');
  assert.equal(resolve('/sharing/contests/uuid'),'\/notifications/legacy/open?target=%2Fsharing%2Fcontests%2Fuuid');
  assert.equal(resolve('/sharing/resends/uuid'),'/notifications/legacy/open?target=%2Fsharing%2Fresends%2Fuuid');
  assert.equal(resolve('/month/2026/12'),'/notifications/legacy/open?target=%2Fmonth%2F2026%2F12');
  assert.equal(resolve('//evil.example'),'/geral');
  assert.equal(resolve('https://evil.example'),'/geral');
});

test('central de alertas so mostra seta quando ha uma acao validada', () => {
  const tpl=read('views/partials/notification-center-items.ejs');
  assert.match(tpl,/if \(notification\.actionHref\)/);
  assert.match(tpl,/Aviso informativo/);
  assert.match(tpl,/Marcar como lida/);
  assert.match(tpl,/\/notifications\/<%= notification\.id %>\/read/);
  assert.match(read('public/app.css'),/op-notification-item--informative:hover/);
});

test('notificacoes push persistidas apontam ao ID, nao ao href obsoleto', () => {
  const server=read('server.runtime.js');
  const block=server.slice(server.indexOf('function createNotification('),server.indexOf('const purchaseAttentionService'));
  assert.match(block,/href: `\/notifications\/\$\{result\.lastInsertRowid\}\/open`/);
  assert.match(server,/actionHref: notificationNavigationService\.resolve\(notification, userId\)\.href/);
  assert.match(server,/resolveNotificationDestination: \(notification, userId\)/);
});
