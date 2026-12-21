'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '../..');
const view = fs.readFileSync(path.join(root, 'views/lock.ejs'), 'utf8');
const css = fs.readFileSync(path.join(root, 'public/auth-access.css'), 'utf8');

function extract(start, end) {
  const i = view.indexOf(start);
  const j = view.indexOf(end, i + start.length);
  assert.ok(i !== -1 && j > i, 'missing client transition logic');
  return view.slice(i, j);
}

function harness(options = {}) {
  class Element {
    constructor() { this.hidden = true; this.dataset = {}; this.attributes = {}; this.textContent = ''; }
    setAttribute(k, v) { this.attributes[k] = v; }
    removeAttribute(k) { delete this.attributes[k]; }
  }
  class Input extends Element {
    constructor(value) { super(); this.value = value; this.focused = false; }
    focus() { this.focused = true; }
    blur() { this.focused = false; }
  }
  const input = new Input('1234');
  const transition = new Element();
  const feedback = new Element();
  const form = new Element(); form.action = '/lock/unlock';
  const title = new Element();
  const description = new Element();
  const rafs = [];
  const redirects = [];
  const broadcasts = [];
  let hiddenMarkerCleared = false;
  let disabled = false;
  const context = {
    HTMLElement: Element, FormData: class { constructor() { return new URLSearchParams([['pin', input.value], ['next', '/month/2026/12?f_card=3']]); } },
    URL, URLSearchParams,
    window: {
      location: { origin: 'https://pay.example', assign: v => redirects.push(v) },
      requestAnimationFrame: cb => rafs.push(cb),
      fetch: options.fetch
    },
    unlockTransition: transition, unlockTransitionTitle: title, unlockTransitionDescription: description,
    unlockFeedback: feedback, unlockForm: form, unlockInput: input, unlockComplete: false,
    unlockDisabled: false, unlockTransitionActive: false, requiresReauth: false,
    pinMinLength: 4, unlockSlots: {}, nextUrl: '/month/2026/12?f_card=3#compras', initialLockUrl: '/lock?reason=idle',
    normalizeDigits: () => input.value,
    renderSlots: () => {},
    setUnlockControlsDisabled: d => { disabled = d; context.unlockDisabled = d; },
    clearHiddenAtMarker: () => { hiddenMarkerCleared = true; },
    broadcastPinState: (type, extra) => broadcasts.push([type, extra]),
    console
  };
  vm.createContext(context);
  vm.runInContext(extract('      function setUnlockTransition(', '      function clearHiddenAtMarker()'), context);
  const preventions = [];
  return { ctx: context, transition, title, description, feedback, input, form, rafs, redirects, broadcasts,
    get disabled() { return disabled; }, get cleared() { return hiddenMarkerCleared; },
    event: { preventDefault: () => preventions.push(1) }, preventions };
}

test('8.0.77: PIN shows validation while request is pending; success only after confirmed response', async () => {
  let accept;
  const h = harness({ fetch: (_url, init) => {
    assert.equal(init.method, 'POST');
    assert.equal(init.headers['X-Requested-With'], 'XMLHttpRequest');
    assert.match(init.body, /pin=1234/);
    assert.match(init.body, /next=%2Fmonth%2F2026%2F12/);
    return new Promise(resolve => { accept = resolve; });
  }});
  const process = h.ctx.submitPinWithFeedback(h.event);
  assert.equal(h.preventions.length, 1);
  assert.equal(h.transition.hidden, false);
  assert.equal(h.transition.dataset.stage, 'loading');
  assert.equal(h.title.textContent, 'Verificando acesso');
  assert.equal(h.redirects.length, 0);
  assert.equal(h.cleared, false);
  accept({ ok: true, json: async () => ({ ok: true, redirect: '/month/2026/12?f_card=3#compras' }) });
  await process;
  assert.equal(h.transition.dataset.stage, 'success');
  assert.equal(h.title.textContent, 'Acesso liberado');
  assert.equal(h.cleared, true);
  assert.equal(h.broadcasts[0][0], 'unlocked');
  assert.equal(h.redirects.length, 0, 'navigation waits only for browser to paint success');
  h.rafs.shift()(); h.rafs.shift()();
  assert.equal(h.redirects[0], '/month/2026/12?f_card=3#compras');
});

test('8.0.77: wrong PIN restores the form and does not show success', async () => {
  const h = harness({fetch: async () => ({ok:false,status:422,json:async () => ({ok:false,message:'PIN incorreto'})})});
  await h.ctx.submitPinWithFeedback(h.event);
  assert.equal(h.transition.hidden, true);
  assert.equal(h.input.value, '');
  assert.equal(h.feedback.hidden, false);
  assert.equal(h.feedback.textContent, 'PIN incorreto');
  assert.equal(h.redirects.length, 0);
  assert.equal(h.cleared, false);
  assert.equal(h.disabled, false);
});

test('8.0.77: cooldown and recovery remain controlled by the server', async () => {
  for (const [status, body] of [
    [429, {ok:false,retryAfter:30,redirect:'/lock?reason=locked'}],
    [423, {ok:false,requiresReauth:true,redirect:'/lock?mode=recover'}]
  ]) {
    const h=harness({fetch:async()=>({ok:false,status,json:async()=>body})});
    await h.ctx.submitPinWithFeedback(h.event);
    assert.equal(h.redirects[0], body.redirect);
    assert.equal(h.cleared, false);
    assert.notEqual(h.transition.dataset.stage, 'success');
  }
});

test('8.0.77: network error and failed access do not claim success', async () => {
  const h=harness({fetch:async()=>{throw new Error('offline');}});
  await h.ctx.submitPinWithFeedback(h.event);
  assert.equal(h.transition.hidden,true);
  assert.equal(h.feedback.hidden,false);
  assert.equal(h.disabled,false);
  assert.equal(h.redirects.length,0);
});

test('8.0.77: traditional POST still works without fetch; invalid PIN is not sent', async () => {
  const h=harness();
  await h.ctx.submitPinWithFeedback(h.event);
  assert.equal(h.preventions.length,0,'form is not prevented without fetch');
  assert.equal(h.transition.dataset.stage,'loading');
  const other=harness({fetch:async()=>({})}); other.input.value='12';
  await other.ctx.submitPinWithFeedback(other.event);
  assert.equal(other.preventions.length,1);
  assert.equal(other.redirects.length,0);
  assert.equal(other.transition.hidden,true);
});

test('8.0.77: redirect validation never leaves the application', () => {
  const h=harness();
  for(const url of ['https://evil.example','//evil.example','/\\\\evil.example','javascript:alert(1)']) {
    assert.equal(h.ctx.safeUnlockRedirect(url),'/');
  }
  assert.equal(h.ctx.safeUnlockRedirect('/month/2026/12?a=1#movimentos'),'/month/2026/12?a=1#movimentos');
});

test('8.0.77: Passkey shares verified-success transition, not the PIN form', () => {
  assert.match(view,/setUnlockTransition\('loading', 'passkey'\);\s*const verifyResponse/);
  assert.match(view,/if \(!verifyResponse\.ok \|\| !verifyPayload\.ok\)/);
  assert.match(view,/completeUnlock\(redirectTo\)/);
  assert.match(view,/if \(!unlockComplete\) clearUnlockTransition\(\)/);
  assert.match(view,/id="lockPasskeyButton"/);
  assert.match(view,/action="\/lock\/recovery\/setup"/);
});

test('8.0.77: visual state and motion reduction work without fixed artificial wait', () => {
  assert.match(view,/id="lockUnlockTransition".*hidden>/);
  assert.match(view,/id="lockUnlockFeedback".*hidden>/);
  assert.match(css,/\.ap-access-transition\[hidden\]/);
  assert.match(css,/prefers-reduced-motion: reduce/);
  assert.match(css,/\[data-stage="success"\]/);
  assert.match(view,/window\.requestAnimationFrame/);
  assert.doesNotMatch(extract('      function completeUnlock(', '      async function submitPinWithFeedback('), /setTimeout|sleep\(/);
});

test('8.0.77: cache and metadata follow SemVer', () => {
  const pkg=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
  const lock=JSON.parse(fs.readFileSync(path.join(root,'package-lock.json'),'utf8'));
  assert.equal(pkg.version,'8.0.77'); assert.equal(lock.version,'8.0.77'); assert.equal(lock.packages[''].version,'8.0.77');
  assert.match(fs.readFileSync(path.join(root,'public/sw.js'),'utf8'),/v8\.0\.77-pin-unlock-transition1/);
});
