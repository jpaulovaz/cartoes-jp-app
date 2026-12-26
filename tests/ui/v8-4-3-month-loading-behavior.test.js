'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const view = fs.readFileSync(path.resolve(__dirname,'../../views/month.ejs'),'utf8');
const start = view.indexOf("const moreContainer = document.querySelector('[data-month-load-more]');");
const end = view.indexOf('enterSelectionBtn?.addEventListener',start);
assert.ok(start >= 0 && end > start);
const snippet = view.slice(start,end);

function setup({ supported = true, reply = 'network' }={}) {
  const button = { hidden: true, disabled: false, textContent: 'Mostrar mais compras',
    handlers: {}, addEventListener(type, callback) { this.handlers[type] = callback; }, click() { this.handlers.click(); } };
  const status = { textContent: '' };
  const container = { dataset: { offset: '40', total: '80', signature: 'abc' }, removed: false,
    querySelector(sel) { return sel.includes('button') ? button : status; }, remove() { this.removed = true; } };
  const tbody = { appendChild() {} };
  const document = { querySelector(sel) {return sel === '[data-month-load-more]' ? container :
    sel === '.op-month-ledger-table tbody' ? tbody : null; } };
  const window = { location: { pathname: '/month/2026/12', origin: 'https://example.test', search: '', reloadCount: 0,
    reload() { this.reloadCount++; } }, setTimeout(callback) {callback();}, __apMonthPendingScrollTarget: null };
  const observers=[];
  class Observer {constructor(cb) { this.cb=cb; this.disconnectCount=0; this.observeCount=0; observers.push(this); }
    observe() { this.observeCount++; } disconnect() {this.disconnectCount++;} trigger() {this.cb([{isIntersecting:true}]);} }
  if(supported) window.IntersectionObserver = Observer;
  let fetchCount=0;
  const fetch = async() => { fetchCount++; if(reply==='network') throw new Error('offline');
    if(reply==='conflict') return {status:409,ok:false};
    throw new Error('not configured'); };
  const initialize = new Function('document','window','rows','rowById','updateSelectionUI','bindMonthRow','fetch','URL','URLSearchParams','IntersectionObserver', snippet);
  initialize(document,window,[],new Map(),()=>{},()=>{},fetch,URL,URLSearchParams,Observer);
  const settle = () => new Promise(resolve => setImmediate(resolve));
  return { button, status, container, observers, window, get fetchCount(){return fetchCount;}, settle };
}

test('8.4.3: navegador moderno carrega por rolagem e esconde o botão até erro',async()=>{
  const fx=setup({supported:true,reply:'network'});
  assert.equal(fx.button.hidden,true);
  assert.equal(fx.observers.length,1);
  assert.equal(fx.observers[0].observeCount,1);
  fx.observers[0].trigger();
  await fx.settle();
  assert.equal(fx.fetchCount,1);
  assert.equal(fx.button.hidden,false);
  assert.equal(fx.button.textContent,'Tentar novamente');
  assert.equal(fx.observers[0].disconnectCount,1);
  fx.button.click();
  await fx.settle();
  assert.equal(fx.fetchCount,2); // explicit retry only, not an endless automatic loop
});

test('8.4.3: sem observador o usuário dispõe do fallback manual',async()=>{
  const fx=setup({supported:false,reply:'network'});
  assert.equal(fx.button.hidden,false);
  assert.equal(fx.observers.length,0);
  fx.button.click();
  await fx.settle();
  assert.equal(fx.fetchCount,1);
  assert.equal(fx.button.textContent,'Tentar novamente');
});

test('8.4.3: lista alterada mostra atualização explícita; não mistura lotes',async()=>{
  const fx=setup({supported:true,reply:'conflict'});
  fx.observers[0].trigger();
  await fx.settle();
  assert.equal(fx.button.hidden,false);
  assert.equal(fx.button.textContent,'Atualizar página');
  assert.equal(fx.observers[0].disconnectCount,1);
  fx.button.click();
  assert.equal(fx.window.location.reloadCount,1);
  assert.equal(fx.fetchCount,1);
});
