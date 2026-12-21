'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createSecurityService } = require('../../src/services/security.service');

const root = path.resolve(__dirname, '../..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
const runtime = read('server.runtime.js');
const client = read('public/app.js');

function region(source, start, end) {
  const index = source.indexOf(start);
  const finish = source.indexOf(end, index + start.length);
  assert.ok(index !== -1 && finish > index, `Trecho ausente: ${start}`);
  return source.slice(index, finish);
}

test('8.0.72: resposta 423 utiliza pagina da aba, mesmo se chegou de uma API', () => {
  const code = region(runtime, 'function getAppLockRequestReturnTarget(', 'function handleAppPinGate(');
  const state = { unlocked: true, lockedAt: 0, returnTo: '', reason: '' };
  const writes = [];
  const handler = vm.runInNewContext(`${code}\nrespondWithAppLock`, {
    getAppSessionState: () => state,
    sanitizeInternalRedirectTarget: (raw, fallback) => String(raw || fallback || ''),
    isAjaxLikeRequest: (req) => req.ajax,
    lockAppSession: (_req, details) => {
      writes.push(details);
      Object.assign(state, { unlocked: false, lockedAt: 1000, reason: details.reason, returnTo: details.returnTo });
    },
    buildAppLockRedirectUrl: (_req, {reason, returnTo}) => `/lock?reason=${reason}&next=${encodeURIComponent(returnTo)}`,
    pinLockMessageForReason: () => 'Bloqueado',
    setNoStoreHeaders: () => {},
    Date
  });

  function invoke(req) {
    const response = { headers: {}, set(k, v) { this.headers[k] = v; }, status(code) { this.statusCode = code; return this; }, json(payload) { this.payload = payload; return this; }, redirect(path) { this.path = path; return this; } };
    handler(req, response, { reason: 'idle', returnTo: req.originalUrl });
    return response;
  }

  const first = invoke({ajax:true, originalUrl:'/api/finance/balance', get: () => '/month/2026/12?f_card=3#table'});
  assert.equal(first.statusCode, 423);
  assert.equal(writes.length, 1);
  assert.equal(state.returnTo, '/month/2026/12?f_card=3#table');
  assert.equal(decodeURIComponent(first.headers['X-App-Lock-Redirect'].split('next=')[1]), state.returnTo);

  // Operacoes automaticas que chegam depois nao podem sobrescrever returnTo.
  const late = invoke({ajax:true, originalUrl:'/api/pluggy/sync', get: () => '/people'});
  assert.equal(writes.length, 1);
  assert.equal(decodeURIComponent(late.headers['X-App-Lock-Redirect'].split('next=')[1]), '/month/2026/12?f_card=3#table');
});

test('8.0.72: rota tecnica sem cabecalho de contexto nao define destino do retorno', () => {
  const code = region(runtime, 'function getAppLockRequestReturnTarget(', 'function respondWithAppLock(');
  const target = vm.runInNewContext(`${code}\ngetAppLockRequestReturnTarget`, {
    sanitizeInternalRedirectTarget: (raw, fallback) => String(raw || fallback || ''),
    isAjaxLikeRequest: (req) => !!req.ajax
  });
  assert.equal(target({ ajax:true, originalUrl:'/lock/touch', get: () => '' }, '/lock/touch'), '');
  assert.equal(target({ ajax:false, originalUrl:'/month/2026/12?filter=1', get: () => '' }, ''), '/month/2026/12?filter=1');
});

test('8.0.72: abrir uma rota HTML durante o bloqueio preserva o destino explicitamente solicitado', () => {
  const code = region(runtime, 'function getAppLockRequestReturnTarget(', 'function handleAppPinGate(');
  const state = { unlocked:false, lockedAt:1000, returnTo:'/month/2026/12', reason:'idle' };
  const handler = vm.runInNewContext(`${code}\nrespondWithAppLock`, {
    getAppSessionState: () => state,
    sanitizeInternalRedirectTarget: (raw, fallback) => String(raw || fallback || ''),
    isAjaxLikeRequest: () => false,
    lockAppSession: () => { throw new Error('nao reengajar bloqueio'); },
    buildAppLockRedirectUrl: (_req, { returnTo }) => `/lock?next=${encodeURIComponent(returnTo)}`,
    pinLockMessageForReason: () => 'Bloqueado',
    setNoStoreHeaders: () => {}, Date
  });
  const response = { redirect(url) { this.url=url; return this; } };
  const req = { method:'GET', originalUrl:'/analytics/2026/12?tab=fluxo',
    get(header) { return header.toLowerCase() === 'accept' ? 'text/html,application/xhtml+xml' : ''; } };
  handler(req, response, { reason:'idle' });
  assert.equal(state.returnTo, '/analytics/2026/12?tab=fluxo');
  assert.equal(decodeURIComponent(response.url.split('next=')[1]), state.returnTo);
});

test('8.0.72: heartbeat que detecta inatividade prioriza a URL enviada pelo navegador', () => {
  const service = createSecurityService({
    repository: {
      getUserSecuritySettings: () => ({ pin_enabled: 1, pin_idle_seconds: 600 }),
      getAppSessionState: () => ({ unlocked: true, lastActiveAt: Date.now() - (700 * 1000), returnTo: '' })
    },
    normalizePinIdleSeconds: (s) => s,
    getUserAppPinGuardState: () => ({ requiresReauth: false })
  });
  const outcome = service.touchLock({
    user: { id: 1 },
    get: () => '/analytics/2026/12?tab=fluxo#chart'
  }, '/detalhamento/2026/12');
  assert.equal(outcome.type, 'respondWithAppLock');
  assert.equal(outcome.payload.returnTo, '/analytics/2026/12?tab=fluxo#chart');
});

test('8.0.72: URL de PIN e reconstruida por aba, com filtros e modo de recuperacao', () => {
  const code = region(client, '  function buildTabLockUrl(', '  function redirectToLock(');
  const fn = vm.runInNewContext(`${code}\nbuildTabLockUrl`, {
    URL, URLSearchParams,
    window: { location: { origin: 'https://acerttapay.example' } },
    currentRelativeUrl: () => '/month/2026/12?f_card=3#table'
  });
  const regular = new URL(fn('/lock?reason=idle&next=%2Fdetalhamento%2F2026%2F12'), 'https://acerttapay.example');
  assert.equal(regular.searchParams.get('reason'), 'idle');
  assert.equal(regular.searchParams.get('next'), '/month/2026/12?f_card=3#table');
  const recover = new URL(fn('/lock?mode=recover&reason=locked&next=%2Fsettings'), 'https://acerttapay.example');
  assert.equal(recover.searchParams.get('mode'), 'recover');
  assert.equal(recover.searchParams.get('next'), '/month/2026/12?f_card=3#table');
  const external = new URL(fn('https://attacker.example/lock?mode=recover'), 'https://acerttapay.example');
  assert.equal(external.searchParams.has('mode'), false);
  assert.equal(external.searchParams.get('next'), '/month/2026/12?f_card=3#table');
});

test('8.0.72: fetch/XHR enviam contexto da aba e broadcasts nunca usam next de outra aba', () => {
  assert.match(client, /headers\.set\('X-App-Return-To', currentRelativeUrl\(\)\)/);
  assert.match(client, /this\.setRequestHeader\('X-App-Return-To', currentRelativeUrl\(\)\)/);
  assert.match(client, /redirectToLock\(redirect, payload\.reason \|\| 'locked'\)/);
  assert.match(client, /let navigatingToLock = false/);
  assert.match(read('views/lock.ejs'), /name="next"/);
});

test('8.0.72: alternancia de tema no Mais reutiliza a funcao central e atualiza o texto do controle', () => {
  const footer = read('views/partials/footer.ejs');
  const header = read('views/partials/header.ejs');
  const css = read('public/app.css');
  assert.match(footer, /data-mobile-theme-toggle/);
  assert.match(footer, /data-mobile-appearance-mode-label/);
  assert.match(footer, /window\.toggleDarkMode\(\)/);
  assert.match(footer, /class="hidden dark:block"/);
  assert.match(header, /function toggleDarkMode\(\)/);
  assert.match(client, /window\.OPSyncThemeChrome = syncThemeChrome/);
  assert.doesNotMatch(header, /mobile-appearance-menu/);
  assert.doesNotMatch(css, /op-mobile-appearance-menu/);
});
