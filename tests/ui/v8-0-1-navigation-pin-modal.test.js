'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '../..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
const server = read('server.runtime.js');
const app = read('public/app.js');
const region = (text, start, end) => {
  const a = text.indexOf(start); const b = text.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, `region: ${start}`);
  return text.slice(a, b);
};

function fakeNode(tag = 'div') {
  return {
    tag, className: '', textContent: '', attributes: {}, children: [],
    classList: { add() {}, remove() {}, contains() { return false; } },
    replaceChildren(...children) { this.children = children; },
    appendChild(node) { this.children.push(node); },
    setAttribute(key, value) { this.attributes[key] = value; },
    addEventListener(name, fn) { this[`on${name}`] = fn; },
    focus() {}
  };
}

function progressFixture(run) {
  const state = {
    title: fakeNode(), message: fakeNode(), body: fakeNode(), buttons: fakeNode(),
    activeConfig: { closeOnBackdrop: true, closeOnEscape: true }
  };
  let options;
  let resolveDialog;
  const showActionDialog = (config) => {
    options = config.options;
    return new Promise((resolve) => { resolveDialog = resolve; state.close = resolve; });
  };
  const snippet = region(app, '  function showSharingExecutionDialog(', '  async function showAppAlert(');
  const helper = vm.runInNewContext(`${snippet}\nshowSharingExecutionDialog`, {
    document: { createElement: fakeNode, createTextNode: (text) => ({ textContent: text }) },
    window: { requestAnimationFrame: (callback) => callback() },
    showActionDialog, toneClasses: () => 'op-btn', applyDialogBadge: () => {}
  });
  const completion = helper({ title: 'Confirmar envio', run, successTitle: 'Envio concluído',
    summarize: (result) => `${result.count} enviada(s)` });
  return { state, options, completion };
}

test('8.0.1: gate de PIN sinaliza que já respondeu, mesmo com redirect sem retorno', () => {
  const code = region(server, 'function handleAppPinGate(', 'function normalizePinConfirmationPayload(');
  let responses = 0;
  const gate = vm.runInNewContext(`${code}\nhandleAppPinGate`, {
    clearAppLockSession() {}, clearExpiredPinReauthSession() {},
    getAppSessionState: () => ({ unlocked: false, reason: 'locked' }),
    normalizePinIdleSeconds: () => 600,
    respondWithAppLock: () => { responses += 1; return undefined; },
    touchAppSession() {}, Date
  });
  assert.equal(gate({ user: { id: 1 }, path: '/' }, {}, { pin_enabled: 1 }), true);
  assert.equal(responses, 1);
  assert.match(server, /if \(handleAppPinGate\(req, res, pinSettings\)\) \{\s*return;\s*\}/);
});

test('8.0.1: logo usa primeiro mês aberto sem alterar navegação normal', () => {
  const functionCode = region(server, 'function getPreferredDashboardMonth(', 'function occurrenceDateFromStart(');
  const closed = new Set(['2026-12','2027-1']);
  const preferred = vm.runInNewContext(`${functionCode}\ngetPreferredDashboardMonth`, {
    dayjs: () => ({ year: () => 2026, month: () => 11 }),
    isMonthClosed: (_user, month, year) => closed.has(`${year}-${month}`),
    shiftMonth: (year, month) => month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 }
  });
  assert.deepEqual(JSON.parse(JSON.stringify(preferred(1, 2026, 12))), { year: 2027, month: 2 });
  assert.deepEqual(JSON.parse(JSON.stringify(preferred(1, 2027, 2))), { year: 2027, month: 2 });
  const rootRoute = region(server, 'app.get("/", ensureAuthenticated,', 'app.get("/geral", ensureAuthenticated,');
  assert.match(rootRoute, /getPreferredDashboardMonth\(userId, today.year, today.month\)/);
  assert.match(rootRoute, /req\.session\.monthNavigationContext = target/);
  assert.match(rootRoute, /return res\.redirect\(`/);
});

test('8.0.1: diálogo permanece aberto, bloqueia fechamento durante o envio e só fecha no OK', async () => {
  let resolveAction;
  const action = new Promise((resolve) => { resolveAction = resolve; });
  let called = 0;
  const { state, options, completion } = progressFixture(() => { called += 1; return action; });
  assert.equal(called, 0, 'não enviar antes de confirmar');
  const processing = options[0].onSelect(state);
  assert.equal(called, 1);
  assert.equal(state.activeConfig.closeOnBackdrop, false);
  assert.equal(state.activeConfig.closeOnEscape, false);
  assert.equal(state.buttons.children.length, 0);
  assert.ok(state.body.children.length, 'spinner durante a requisição');
  await options[0].onSelect(state); // clique duplo ignorado
  assert.equal(called, 1);
  resolveAction({ count: 1 });
  await processing;
  assert.equal(state.buttons.children.length, 1);
  assert.equal(state.buttons.children[0].textContent, 'OK');
  assert.equal(state.message.textContent, '1 enviada(s)');
  state.buttons.children[0].onclick();
  assert.equal(await completion, true);
});

test('8.0.1: falha de envio mantém diálogo aberto para tentar novamente ou fechar', async () => {
  let attempts = 0;
  const { state, options, completion } = progressFixture(async () => {
    attempts += 1;
    if (attempts === 1) throw new Error('Falha temporária');
    return { count: 2 };
  });
  await options[0].onSelect(state);
  assert.equal(state.message.textContent, 'Falha temporária');
  assert.deepEqual(state.buttons.children.map((button) => button.textContent), ['Tentar novamente', 'Fechar']);
  await state.buttons.children[0].onclick();
  assert.equal(attempts, 2);
  assert.equal(state.buttons.children[0].textContent, 'OK');
  state.buttons.children[0].onclick();
  assert.equal(await completion, true);
});

test('8.0.1: diálogos específicos mantêm confirmação, progresso, resultado e controle de reentrada', () => {
  const month = (read('views/month.ejs') + read('views/partials/month-ledger-rows.ejs'));
  const pluggy = read('views/pluggy-shares.ejs');
  assert.match(month, /window\.showSharingExecutionDialog/);
  assert.match(month, /window\.showSharingExecutionDialog/);
  assert.match(pluggy, /data-reconcile-progress/);
  assert.match(pluggy, /data-reconcile-done/);
  assert.match(pluggy, /data-reconcile-retry/);
  assert.match(pluggy, /if \(busy\) return;/);
  assert.match(pluggy, /reconcile\/execute/);
  assert.match(month, /share_delivery_by_person/);
  assert.match(month, /deliveryBorders/);
  assert.match(read('src/sharing/repository.js'), /function listOwnerDeliveryRows/);
  const bank=read('views/bank-account.ejs');
  assert.match(bank,/bankTabHref\('overview'\)/);
  assert.match(bank,/data-bank-account-scope/);
  assert.match(bank,/data-confirm-prompt/);
  assert.match(bank,/name="_csrf" value="<%= bankCSRF %>"/);
});
