'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const month = read('views/month.ejs');
const css = read('public/app.css');

function between(a, b) {
  const start = month.indexOf(a);
  const end = month.indexOf(b, start + 1);
  assert.ok(start >= 0 && end > start, `Marcos nao encontrados: ${a}, ${b}`);
  return month.slice(start, end);
}

test('8.0.20: navigation adopts /geral icon buttons without modifying Nova compra, export or filters', () => {
  const nav = between('op-month-hero-actions--grid', '<section class="op-mobile-pro-purchases"');
  assert.match(nav, /op-hero-link--summary[\s\S]*?<svg[\s\S]*?<span>Resumo<\/span>/);
  assert.match(nav, /op-hero-link--analytics[\s\S]*?<svg[\s\S]*?<span>Análises<\/span>/);
  assert.doesNotMatch(nav, />Insights<\/a>/);
  assert.doesNotMatch(nav, /data-manual-modal-open/);
  assert.match(month, /op-month-ledger-actions[\s\S]*?data-manual-modal-open[\s\S]*?op-btn-success/);
  assert.match(nav, /href="\/import"[\s\S]*?op-month-quick-link/);
  assert.match(nav, /href="\/month\/<%= year %>\/<%= month %>\/export\.csv"/);
  assert.match(nav, /op-month-quick-link[\s\S]*?<span>Exportar<\/span>/);
  assert.doesNotMatch(month, /Busca e filtros/);
  assert.match(month, /Filtrar lançamentos/);
  assert.match(month, /data-mobile-pro-purchases/);
  assert.match(css, /body\.op-mobile-pro-v72 \.op-screen--month > \.op-month-hero-v4\s*\{ display: none/);
});

test('8.0.20: desktop ledger header fills the last column without disabling overflow scrolling', () => {
  assert.match(css, /@media \(min-width: 768px\)\s*\{[\s\S]*?\.op-month-screen-v5 \.op-month-table-shell\s*\{\s*scrollbar-gutter: auto;/);
  assert.match(month, /op-table-shell op-month-table-shell overflow-x-auto xl:overflow-x-visible/);
  assert.match(month, /<th class="px-4 py-4 pr-8 text-left min-w-\[20rem\] xl:min-w-\[21rem\]">Resumo e ações<\/th>/);
});

test('8.0.20: compact recurrence entry replaces accordion and modal keeps original management semantics', () => {
  const recurring = between('<!-- Componente compacto:', '<div id="modalManual"');
  assert.doesNotMatch(recurring, /<details\b|<summary\b/);
  assert.match(recurring, /Recorrências programadas/);
  assert.match(recurring, /data-month-recurring-open/);
  assert.match(recurring, /role="dialog" aria-modal="true"/);
  assert.match(recurring, /recurringItemsForView\.forEach\(rule/);
  for (const field of ['rule.description','rule.card_name','rule.amount_cents','rule.preview_label','rule.purchase_day','rule.start_due_label','rule.active_from_label']) {
    assert.ok(recurring.includes(field), `Dado anterior preservado: ${field}`);
  }
  for (const action of ['pause', 'resume', 'end']) {
    assert.match(recurring, new RegExp('name="action" value="'+action+'"'));
  }
  assert.match(recurring, /data-confirm-prompt="Pausar/);
  assert.match(recurring, /data-confirm-prompt="Encerrar/);
  assert.match(recurring, /action="\/recurring\/<%= rule.id %>\/state"/);
  assert.match(css, /@media \(max-width: 899px\)\s*\{[\s\S]*?\.op-month-recurring-item/);
  assert.match(css, /env\(safe-area-inset-bottom\)/);
});

test('8.0.20: modal opens and closes with focus restoration and Esc', () => {
  const start = month.indexOf('const modal = document.querySelector(\'[data-month-recurring-modal]\')');
  const open = month.lastIndexOf('<script>', start);
  const close = month.indexOf('</script>', start);
  assert.ok(start > 0 && open >= 0 && close > start, 'Recurrence modal script is present');
  const code = month.slice(open + '<script>'.length, close);
  const events = {};
  class FakeElement {
    constructor() { this.handlers = {}; this.hidden = true; this.attrs = {}; this.classList = { values: new Set(), add(x){this.values.add(x)}, remove(x){this.values.delete(x)} }; }
    addEventListener(event, callback) { this.handlers[event] = callback; }
    setAttribute(name, value) { this.attrs[name] = value; }
    focus() { document.activeElement = this; }
  }
  class FakeButton extends FakeElement {}
  const opener = new FakeButton();
  const mobileOpener = new FakeButton();
  const closer = new FakeButton();
  const backdrop = new FakeElement();
  const dialog = new FakeElement();
  dialog.contains = el => el === closer || el === dialog;
  dialog.querySelectorAll = () => [closer];
  const modal = new FakeElement();
  modal.querySelector = selector => ({ '[role="dialog"]':dialog,'[data-month-recurring-close]':closer,'[data-month-recurring-backdrop]':backdrop })[selector];
  const appended=[];
  const docListeners={};
  const body = {appendChild(el){appended.push(el)},classList:{flags:new Set(),add(x){this.flags.add(x)},remove(x){this.flags.delete(x)}}};
  const document = {
    querySelector: selector => ({'[data-month-recurring-modal]':modal,'[data-month-recurring-open]':opener})[selector] || null,
    querySelectorAll: selector => selector === '[data-month-recurring-open]' ? [opener,mobileOpener] : [],
    body,
    activeElement:opener,
    contains: () => true,
    addEventListener: (evt,callback) => { docListeners[evt] = callback; }
  };
  vm.runInNewContext(code, { document, HTMLElement:FakeElement, HTMLButtonElement:FakeButton });
  assert.equal(appended.length, 1, 'dialog appended to body for predictable overlay layer');
  opener.handlers.click();
  assert.equal(modal.hidden, false);
  assert.equal(modal.attrs['aria-hidden'], 'false');
  assert.equal(document.activeElement, closer);
  assert.ok(body.classList.flags.has('op-month-recurring-modal-open'));
  docListeners.keydown({key:'Escape',preventDefault(){}});
  assert.equal(modal.hidden,true);
  assert.equal(document.activeElement,opener, 'focus restored to opener');
  mobileOpener.handlers.click();
  backdrop.handlers.click();
  assert.equal(modal.hidden,true, 'backdrop dismisses');
});

test('8.0.20: lockfile, version, cache and release documentation are consistent', () => {
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  assert.equal(pkg.version,'8.0.35');
  assert.equal(lock.version,'8.0.35');
  assert.equal(lock.packages[''].version,'8.0.35');
  assert.match(read('public/sw.js'), /v8\.0\.35-global-rich-select1/);
  assert.match(read('docs/releases/8.0.20.md'), /npm run migrate.*não/);
});
