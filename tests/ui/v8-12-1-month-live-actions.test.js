'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const { MAX_LIVE_ROWS, parseLiveVisibleCount, liveMonthSlice } = require('../../src/services/monthLiveRefresh.service');
const { createPurchaseSharingController } = require('../../src/controllers/purchaseSharing.controller');
const month = read('views/month.ejs');
const runtime = read('server.runtime.js');
const app = read('public/app.js');

test('8.12.1: GET refresh preserva a janela exibida e rejeita valores abusivos', () => {
  assert.equal(MAX_LIVE_ROWS, 2000);
  for (const value of [undefined, null, '']) assert.equal(parseLiveVisibleCount(value), 40);
  for (const value of ['1', '39', '40']) assert.equal(parseLiveVisibleCount(value), 40);
  assert.equal(parseLiveVisibleCount('320'), 320);
  assert.equal(parseLiveVisibleCount('2000'), 2000);
  for (const value of ['-1', '0', '01', '40.2', '2001', '99999', '1;DROP', ['40'], {}]) assert.equal(parseLiveVisibleCount(value), null, String(value));
  const rows = Array.from({ length: 333 }, (_, index) => ({ txn: { id: index + 1 } }));
  const page = liveMonthSlice(rows, 121);
  assert.equal(page.rows.length, 121);
  assert.equal(page.total, 333);
  assert.equal(page.nextOffset, 121);
  assert.equal(page.hasMore, true);
  assert.deepEqual(page.rows.map(x => x.txn.id), Array.from({ length: 121 }, (_, i) => i + 1));
  const all = liveMonthSlice(rows, 500);
  assert.equal(all.rows.length, 333);
  assert.equal(all.hasMore, false);
  assert.throws(() => liveMonthSlice(rows, 3000), /LIVE_ROWS_INVALID/);
});

test('8.12.1: fragmento mantém escopo do usuário e GET somente leitura', () => {
  const start = runtime.indexOf('function renderMonthWithProgressiveRows');
  const refresh = runtime.slice(runtime.indexOf('if (isRefreshFragment)', start), runtime.indexOf('// Mesmo contrato financeiro de /summary', start));
  assert.ok(start > 0);
  assert.match(runtime.slice(start, start + 9500), /WHERE t\.user_id = \? AND/);
  assert.match(refresh, /setNoStoreHeaders\(res\)/);
  assert.match(refresh, /parseLiveVisibleCount\(req\.query\.visible_count\)/);
  assert.match(refresh, /liveMonthSlice\(monthLedgerRows, visibleCount\)/);
  assert.match(refresh, /currentEntries: txns\.map\(clientEntry\)/);
  assert.match(refresh, /monthOverviewForKpis\(userId, month, year\)/);
  assert.doesNotMatch(refresh, /\b(?:INSERT|UPDATE|DELETE|BEGIN TRANSACTION)\b/);
});

test('8.12.1: ações do mês deixam de navegar após POST confirmado', () => {
  const bulk = month.slice(month.indexOf('async function postBulkAction'), month.indexOf('function getUniformSelection'));
  const edit = month.slice(month.indexOf('fetch(`/txn/${item.id}/edit`'), month.indexOf('function buildSplitModeOption'));
  const share = month.slice(month.indexOf('async function openShareHistory'), month.indexOf('function openReadOnlyPurchaseDetails'));
  for (const code of [bulk, edit, share]) {
    assert.match(code, /refreshMonthInPlace\(/);
    assert.doesNotMatch(code, /location\.reload\(|confirmAndNavigate\(|location\.href\s*=/);
  }
  assert.match(bulk, /finishMonthAction\(true\)/);
  assert.match(edit, /response\.ok/);
  assert.match(share, /postSharingAction\(/);
  assert.match(share, /purchaseSharingCSRF/);
  assert.match(month, /params\.set\('visible_count', String\(Math\.max\(40, rows\.length\)\)\)/);
  assert.match(month, /existing\.outerHTML === fresh\.outerHTML/);
  assert.match(month, /tbody\.insertBefore/);
  assert.match(month, /rowById\.clear\(\)/);
  assert.match(month, /pendingTxnRefreshIds\.has\(txnId\)/);
  assert.match(month, /if \(epoch !== monthRefreshEpoch\) return false/);
  assert.match(month, /Atualize a página para conferir a lista/);
});

test('8.12.1: contestação e reenvio mantêm autenticação/CSRF e usam JSON só no XHR', () => {
  const calls = [];
  const controller = createPurchaseSharingController({
    service: {
      contest(...args) { calls.push(['contest', ...args]); },
      requestResend(...args) { calls.push(['resend', ...args]); }
    },
    setFlash() {}
  });
  const fakeRes = () => ({ statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; }, redirect(where) { this.redirectTo = where; return this; } });
  const ajax = { user: { id: 7 }, params: { id: '26', groupId: 'grp28' }, body: { scope: 'future' }, get: () => 'XMLHttpRequest', accepts: () => 'json' };
  const contest = fakeRes(); controller.contest(ajax, contest);
  assert.equal(contest.body.ok, true);
  assert.equal(contest.redirectTo, undefined);
  const resend = fakeRes(); controller.requestResend(ajax, resend);
  assert.equal(resend.body.ok, true);
  assert.deepEqual(calls, [['contest', 7, 26, 'future'], ['resend', 7, 'grp28']]);
  const traditional = { ...ajax, get: () => '', get headers() { return {}; }, body: { scope: 'single', return_to: '/month/2026/12' } };
  const redirect = fakeRes(); controller.contest(traditional, redirect);
  assert.equal(redirect.redirectTo, '/month/2026/12');
  const route = read('src/routes/purchaseSharing.routes.js');
  assert.match(route, /router\.post\('\/sharing\/projections\/:id\/contest', deps\.ensureAuthenticated, csrf/);
  assert.match(route, /router\.post\('\/sharing\/contests\/:groupId\/resend', deps\.ensureAuthenticated, csrf/);
});

test('8.12.1: erros de contestação retornam erro JSON sem confirmação falsa', () => {
  const controller = createPurchaseSharingController({ service: {
    contest() { const e = new Error('SHARE_MONTH_CLOSED'); e.code = 'SHARE_MONTH_CLOSED'; throw e; }, requestResend() { throw new Error('Operação não permitida'); }
  }});
  const req = { user: { id: 1 }, params: { id: '2', groupId: 'x' }, body: {}, get: () => 'XMLHttpRequest', accepts: () => 'json' };
  const res = () => ({ statusCode: 200, status(x) { this.statusCode=x; return this; }, json(x) { this.body=x; return this; } });
  const a=res(); controller.contest(req,a); assert.equal(a.statusCode,423); assert.equal(a.body.ok,false);
  const b=res(); controller.requestResend(req,b); assert.equal(b.statusCode,400); assert.equal(b.body.ok,false);
});

test('8.12.1: recorrências preservam os cálculos e têm retorno JSON independente', () => {
  const fragment = runtime.slice(runtime.indexOf('app.post("/recurring/:id/state"'),runtime.indexOf('app.post("/txn/:id/alloc"'));
  assert.match(fragment, /const jsonMode = req\.get\('X-Requested-With'\)/);
  assert.match(fragment, /return res\.json\(\{ ok: true, message, ruleId, state \}\)/);
  assert.match(fragment, /shouldKeepCurrentRecurringMonth\(rule, today\)/);
  assert.match(fragment, /removeFutureRecurringTransactions/);
  assert.match(fragment, /syncRecurringTransactions/);
  assert.match(fragment, /return res\.redirect\(redirectBackOr/);
  assert.match(app, /form\.dataset\.monthLiveRecurring === '1' && typeof window\.AcMonthLiveRecurring === 'function'/);
  assert.match(month, /data-month-live-recurring="1"/);
  assert.match(month, /applyRecurringState\(form, result\.state\)/);
});

test('8.12.1: UI mostra progresso discreto, sem bloquear tela; assets/versionamento conferem', () => {
  const css = read('public/month-live.css');
  assert.match(css, /position: fixed/);
  assert.match(css, /pointer-events: none/);
  assert.match(css, /safe-area-inset-bottom/);
  assert.match(css, /max-width: 767px/);
  assert.match(month, /id="monthLiveStatus"/);
  assert.match(month, /role="status" aria-live="polite"/);
  assert.match(month, /Salvo\. Lista ainda não atualizada/);
  assert.doesNotMatch(css, /!important/);
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  assert.match(pkg.version, /^8\.\d+\.\d+$/); // O contrato continua valido nos releases posteriores.
  assert.equal(lock.version, pkg.version);
  assert.equal(lock.packages[''].version, pkg.version);
  const sw = read('public/sw.js');
  const monthView = read('views/month.ejs');
  const header = read('views/partials/header.ejs');
  // Assets inalterados de /month podem manter a versao de origem; o precache
  // precisa corresponder EXATAMENTE a URL que a pagina solicita.
  for (const asset of ['/month-live.css', '/month-action-continuity.js']) {
    const hit = monthView.match(new RegExp(`${asset.replace('.', '\\.')}\\?v=([0-9.]+)`));
    assert.ok(hit, `O HTML deve carregar ${asset}`);
    assert.ok(sw.includes(`'${asset}?v=${hit[1]}'`), `Cache nao corresponde a versao de ${asset}`);
  }
  const assetsVersion = pkg.pwaAssetVersion || pkg.version;
  assert.ok(sw.includes(`'/app.js?v=${assetsVersion}'`));
  assert.ok(header.includes(`app.js?v=${assetsVersion}`));
});
