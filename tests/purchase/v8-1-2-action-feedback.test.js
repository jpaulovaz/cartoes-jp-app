'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

function makeHarness() {
  const listeners = {};
  const pending = [];
  class FakeClassList {
    constructor() { this.items = new Set(); }
    add(x) { this.items.add(x); }
    remove(x) { this.items.delete(x); }
    contains(x) { return this.items.has(x); }
  }
  class FakeElement {
    constructor() {
      this.attributes = new Map();
      this.classList = new FakeClassList();
      this.dataset = {};
      this.disabled = false;
      this.textContent = '';
      this.innerHTML = '<b>Original</b>';
      this.children = [];
      this.isConnected = false;
    }
    setAttribute(k, v) { this.attributes.set(k, String(v)); }
    getAttribute(k) { return this.attributes.get(k) ?? null; }
    removeAttribute(k) { this.attributes.delete(k); }
    replaceChildren(...children) { this.children = children; this.innerHTML = children.map(c => c.textContent || '').join(''); }
    append(...children) { this.children.push(...children); children.forEach(c => { c.isConnected = true; }); }
    appendChild(child) { this.children.push(child); child.isConnected = true; return child; }
    remove() { this.isConnected = false; }
    querySelector(selector) { return selector === '[data-action-progress-label]' ? this.children.find(c => c.attributes.has('data-action-progress-label')) : null; }
  }
  class FakeButton extends FakeElement { constructor(name = '', value = '') { super(); this.type = 'submit'; this.name = name; this.value = value; } }
  class FakeInput extends FakeElement { constructor() { super(); this.type = 'submit'; this.value = 'Enviar'; } }
  class FakeForm extends FakeElement {
    constructor(action, buttons = []) { super(); this.elements = buttons; this.method = 'POST'; this.setAttribute('action', action); this.isWallet = false; }
    matches(selector) { return selector === '[data-wallet-edit-form]' && this.isWallet; }
  }
  const document = {
    readyState: 'complete',
    body: new FakeElement(),
    createElement: () => new FakeElement(),
    addEventListener: (name, cb) => { listeners['document:' + name] = cb; }
  };
  const window = {
    setTimeout: (callback) => { pending.push(callback); },
    addEventListener: (name, cb) => { listeners['window:' + name] = cb; }
  };
  const app = read('public/app.js');
  const first = app.indexOf('/* Feedback de ações financeiras:');
  const last = app.indexOf('(function () {\n  const LAST_VISIT_STORAGE_KEY', first);
  assert.ok(first > -1 && last > first);
  vm.runInNewContext(app.slice(first, last), { document, window, HTMLFormElement: FakeForm, HTMLButtonElement: FakeButton, HTMLInputElement: FakeInput, HTMLElement: FakeElement, Array, Map, String, Object });
  const feedback = window.AcPurchaseActionFeedback;
  const flush = () => { while (pending.length) pending.shift()(); };
  const submit = (form, submitter, overrides = {}) => {
    const event = { target: form, submitter, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...overrides };
    listeners['document:submit'](event);
    return event;
  };
  return { document, window, feedback, flush, submit, listeners, FakeButton, FakeInput, FakeForm };
}

test('8.1.2: native submitter decision is unchanged before the browser serializes form data', () => {
  const h = makeHarness();
  const keep = new h.FakeButton('decision', 'keep_existing');
  const both = new h.FakeButton('decision', 'show_both');
  const form = new h.FakeForm('/sharing/duplicates/88', [keep, both]);
  const ev = h.submit(form, both);
  assert.equal(ev.defaultPrevented, false);
  assert.equal(keep.disabled, false);
  assert.equal(both.disabled, false);
  assert.equal(both.value, 'show_both');
  assert.equal(both.name, 'decision');
  h.flush();
  assert.equal(keep.disabled, true);
  assert.equal(both.disabled, true);
  assert.equal(both.classList.contains('op-button-loading'), true);
  assert.equal(both.children[1].textContent, 'Resolvendo duplicidade…');
  h.feedback.stopForm(form);
  assert.equal(keep.disabled, false);
  assert.equal(both.disabled, false);
  assert.equal(both.innerHTML, '<b>Original</b>');
});

test('8.1.2: prevented submit after confirmation cancellation never becomes busy', () => {
  const h = makeHarness();
  const button = new h.FakeButton();
  const form = new h.FakeForm('/pluggy/duplicidades/7/resolve', [button]);
  const event = h.submit(form, button);
  event.preventDefault(); // A later bubble handler cancels the action.
  h.flush();
  assert.equal(button.disabled, false);
  assert.equal(button.classList.contains('op-button-loading'), false);
});

test('8.1.2: duplicate submit is blocked, and pageshow resets the busy state', () => {
  const h = makeHarness();
  const button = new h.FakeButton('action','accept');
  const form = new h.FakeForm('/sharing/contests/1/respond', [button]);
  h.submit(form, button);
  h.flush();
  assert.equal(button.children[1].textContent, 'Registrando decisão…');
  const second = h.submit(form, button);
  assert.equal(second.defaultPrevented, true);
  h.listeners['window:pageshow']();
  assert.equal(form.getAttribute('aria-busy'), null);
  assert.equal(button.disabled, false);
});

test('8.1.2: external form buttons are supported while the /cards existing animation remains independent', () => {
  const h = makeHarness();
  const button = new h.FakeButton();
  const form = new h.FakeForm('/txn/manual', [button]); // form.elements contains associated external controls
  h.submit(form, button);
  h.flush();
  assert.equal(button.children[1].textContent, 'Salvando compra…');
  const walletForm = new h.FakeForm('/cards/5/update', [new h.FakeButton()]);
  walletForm.isWallet = true;
  h.submit(walletForm, walletForm.elements[0]);
  h.flush();
  assert.equal(walletForm.elements[0].disabled, false);
});

test('8.1.2: body progress is visible and cancel/error can remove it', () => {
  const h = makeHarness();
  h.feedback.showProgress('Registrando contestação…');
  assert.equal(h.document.body.children.length, 1);
  const div = h.document.body.children[0];
  assert.equal(div.querySelector('[data-action-progress-label]').textContent, 'Registrando contestação…');
  h.feedback.hideProgress();
  assert.equal(div.isConnected, false);
});

test('8.1.2: input submit restored after canceled / completed task', () => {
  const h = makeHarness();
  const input = new h.FakeInput();
  const form = new h.FakeForm('/import/confirm', [input]);
  h.feedback.beginForm(form, input);
  assert.equal(input.value, 'Importando compras…');
  h.feedback.stopForm(form);
  assert.equal(input.value, 'Enviar');
  assert.equal(input.disabled, false);
});

test('8.1.2: action labels cover core purchase flows without changing endpoints', () => {
  const h = makeHarness();
  const routes = [
    ['/txn/manual','Salvando compra…'],
    ['/month/2026/12/bulk/alloc','Salvando divisão…'],
    ['/month/2026/12/bulk/category','Salvando categoria…'],
    ['/month/2026/12/bulk/move','Movendo compras…'],
    ['/month/2026/12/bulk/delete','Excluindo compras…'],
    ['/txn/33/edit','Salvando alterações…'],
    ['/pluggy/duplicidades/12/resolve','Resolvendo duplicidade…'],
    ['/sharing/duplicates/88','Resolvendo duplicidade…'],
    ['/sharing/contests/group/resend','Reenviando compra…'],
    ['/sharing/projections/13/contest','Registrando contestação…'],
    ['/sharing/resends/group/respond','Registrando decisão…'],
    ['/recurring/20/state','Atualizando recorrência…'],
    ['/import/pdf','Enviando fatura…'],
    ['/import/confirm','Importando compras…'],
    ['/pluggy/items/1/importacao/aplicar','Importando compras…']
  ];
  for (const [route, expected] of routes) {
    assert.equal(h.feedback.inferLabel(new h.FakeForm(route), null), expected, route);
  }
});

test('8.1.2: month async actions show busy after deciding scope, not during confirmations', () => {
  const month = read('views/month.ejs');
  assert.match(month, /function beginMonthAction\(label\)/);
  assert.match(month, /function finishMonthAction\(success = false\)/);
  assert.ok(month.indexOf("payload.set('apply_scope', scope);") < month.indexOf("beginMonthAction('Salvando compra…');"));
  assert.match(month, /const scope = await resolveSelectionScope\(items/);
  assert.match(month, /beginMonthAction\(loadingLabel\);[\s\S]*?await fetch\(url/);
  assert.match(month, /finishMonthAction\(false\);[\s\S]*?showAllocMessage\(error.message/);
  assert.match(month, /monthSheetState\.busy\) return/);
  assert.match(month, /postSharingAction\([\s\S]*?'Registrando contestação…'/);
  assert.match(month, /postSharingAction\([\s\S]*?'Reenviando compra…'/);
});

test('8.1.2: programmed POST confirmation preserves chosen submitter and handles error rollback', () => {
  const app = read('public/app.js');
  assert.match(app, /const selectedSubmitter = event\.submitter \|\| null/);
  assert.match(app, /AcPurchaseActionFeedback\?\.beginForm\(form, selectedSubmitter\);\s*HTMLFormElement\.prototype\.submit\.call\(form\);/);
  assert.match(app, /AcPurchaseActionFeedback\?\.stopForm\(form\);/);
  assert.match(read('views/partials/mobile-global-purchase.ejs'), /data-no-submit-state="1"/);
  assert.match(app, /startButton\(submitButton, 'Salvando compra…'\)/);
});

test('8.1.2: release versions and PWA cache agree', () => {
  const pkg = require(path.join(root,'package.json'));
  const lock = require(path.join(root,'package-lock.json'));
  assert.equal(pkg.version, '8.1.4');
  assert.equal(lock.version, pkg.version);
  assert.equal(lock.packages[''].version, pkg.version);
  assert.match(read('public/sw.js'), /v8\.1\.4-tailwind-static1/);
  assert.match(read('public/app.css'), /\.op-action-progress/);
});
