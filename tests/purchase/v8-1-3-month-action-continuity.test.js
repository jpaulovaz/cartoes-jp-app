'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const script = read('public/month-action-continuity.js');

function fixture(storage = new Map(), url = '/month/2026/12', readyState = 'loading') {
  const events = new Map();
  const timers = [];
  const frames = [];
  const document = {
    readyState,
    body: { nodes: [], appendChild(node) { this.nodes.push(node); } },
    createElement() {
      const children = new Map();
      return {
        hidden: true,
        attrs: {},
        classList: { add() {}, remove() {} },
        setAttribute(key, val) { this.attrs[key] = val; },
        querySelector(sel) { if (!children.has(sel)) children.set(sel, { textContent: '' }); return children.get(sel); }
      };
    },
    screen: { setAttribute() {}, removeAttribute() {} },
    querySelector() { return this.screen; }
  };
  const location = { pathname: url, reloadCount: 0, assigned: null, reload() { this.reloadCount++; }, assign(v) { this.assigned = v; } };
  const window = {
    location,
    sessionStorage: {
      getItem(k) { return storage.has(k) ? storage.get(k) : null; },
      setItem(k, v) { storage.set(k, v); },
      removeItem(k) { storage.delete(k); }
    },
    setTimeout(callback, ms) { const x = { callback, ms }; timers.push(x); return x; },
    clearTimeout(x) { const index = timers.indexOf(x); if (index > -1) timers.splice(index, 1); },
    requestAnimationFrame(callback) { frames.push(callback); },
    addEventListener(name, callback) { events.set(name, callback); }
  };
  vm.runInNewContext(script, { window, document, Date, JSON, Number });
  const flushFrames = () => { while (frames.length) frames.shift()(); };
  const panel = () => document.body.nodes[0];
  const title = () => panel()?.querySelector('[data-month-action-transition-title]').textContent;
  return { storage, events, timers, frames, window, document, panel, title, flushFrames };
}

const KEY = 'acerttapay:month-action-transition:v1';

test('8.1.3: POST tradicional exibe salvando e nao afirma sucesso antecipado', () => {
  const fx = fixture();
  assert.equal(fx.window.AcMonthActionContinuity.beginSubmission('Salvando divisão…'), true);
  assert.equal(fx.title(), 'Salvando divisão…');
  assert.equal(JSON.parse(fx.storage.get(KEY)).phase, 'pending');
  assert.equal(fx.window.AcMonthActionContinuity.beginSubmission('Enviando…'), false);
  fx.window.AcMonthActionContinuity.cancel();
  assert.equal(fx.panel().hidden, true);
  assert.equal(fx.storage.has(KEY), false);
});

test('8.4.2: AJAX confirmado desaparece apos DOMContentLoaded e pintura, sem esperar imagens', () => {
  const fx = fixture();
  assert.equal(fx.window.AcMonthActionContinuity.confirmAndNavigate(), true);
  assert.equal(fx.title(), 'Alterações salvas');
  assert.equal(JSON.parse(fx.storage.get(KEY)).phase, 'confirmed');
  const navigate = fx.timers.find(t => t.ms === 16);
  assert.ok(navigate);
  navigate.callback();
  assert.equal(fx.window.location.reloadCount, 1);
  const next = fixture(fx.storage);
  assert.equal(next.title(), 'Alterações salvas');
  assert.equal(next.panel().hidden, false);
  next.events.get('DOMContentLoaded')();
  next.flushFrames();
  assert.equal(next.panel().hidden, true);
  assert.equal(next.storage.has(KEY), false);
});

test('8.1.3: POST tradicional retornado ao mes exibe texto neutro; BFCache cancela', () => {
  const fx = fixture();
  fx.window.AcMonthActionContinuity.beginSubmission('Atualizando recorrência…');
  const next = fixture(fx.storage);
  assert.equal(next.title(), 'Atualizando compras…');
  assert.doesNotMatch(next.title(), /salvas/i);
  next.events.get('pageshow')({ persisted: true });
  assert.equal(next.panel().hidden, true);
  assert.equal(next.storage.has(KEY), false);
});

test('8.1.3: estado expirado ou rota externa nao restaura overlay', () => {
  const storage = new Map([[KEY, JSON.stringify({ phase: 'confirmed', at: Date.now() - 150000 })]]);
  assert.equal(fixture(storage).panel(), undefined);
  assert.equal(storage.has(KEY), false);
  const other = fixture(new Map(), '/summary/2026/12');
  assert.equal(other.window.AcMonthActionContinuity, undefined);
});

test('8.1.3: todos os caminhos JSON em /month utilizam transicao depois do sucesso', () => {
  const month = read('views/month.ejs');
  assert.match(month, /await fetch\(url,[\s\S]*?finishMonthAction\(true\);[\s\S]*?AcMonthActionContinuity\.confirmAndNavigate\(\)/);
  assert.match(month, /await fetch\(`\/txn\/\$\{item\.id\}\/edit`[\s\S]*?finishMonthAction\(true\);[\s\S]*?AcMonthActionContinuity\.confirmAndNavigate\(data\.redirect/);
  assert.match(month, /if \(done\)[\s\S]*?AcMonthActionContinuity\.confirmAndNavigate\(\)/);
  assert.match(month, /window\.alert\('Envio concluído\.'\);[\s\S]*?AcMonthActionContinuity\.confirmAndNavigate\(\)/);
  assert.match(month, /else window\.location\.reload\(\)/);
  assert.match(month, /window\.location\.href = data\.redirect/);
  assert.doesNotMatch(month, /setTimeout\(\(\) => window\.location\.reload\(\), 450\)/);
  assert.match(month, /beginSubmission\('Registrando contestação…'\)/);
  assert.match(month, /beginSubmission\('Reenviando compra…'\)/);
});

test('8.1.3: formulario de compras usa feedback global sem alterar CSRF ou POST', () => {
  const app = read('public/app.js');
  assert.match(app, /function beginForm\(form, submitter = null, label = null\)[\s\S]*?AcMonthActionContinuity\?\.beginSubmission/);
  assert.match(app, /function stopForm\(form\)[\s\S]*?AcMonthActionContinuity\?\.cancel/);
  const month = read('views/month.ejs');
  assert.match(month, /<script defer src="\/month-action-continuity\.js\?v=8\.4\.2"><\/script>/);
  assert.match(month, /include\('partials\/manual-purchase-desktop'/);
  assert.match(read('views/partials/manual-purchase-desktop.ejs'), /<form action="\/txn\/manual" method="POST"/);
  assert.match(read('public/month-action-continuity.css'), /prefers-reduced-motion/);
});

test('8.1.3: versao, lockfile e cache com novos assets estao sincronizados', () => {
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  const sw = read('public/sw.js');
  assert.equal(pkg.version, '8.1.4');
  assert.equal(lock.version, pkg.version);
  assert.equal(lock.packages[''].version, pkg.version);
  assert.match(sw, /v8\.1\.4-tailwind-static1/);
  assert.match(sw, /'\/month-action-continuity\.js'/);
  assert.match(sw, /'\/month-action-continuity\.css'/);
});
