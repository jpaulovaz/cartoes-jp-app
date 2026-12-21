'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const summary = read('views/summary.ejs');
const month = read('views/month.ejs');
const pluggy = read('views/pluggy.ejs');
const lock = read('views/lock.ejs');
const css = read('public/app.css');
const theme = read('public/rebrand.css');

test('financial table headings keep autosave while using the current desktop column definitions', () => {
  assert.match(summary, /Faturas do período/);
  assert.match(summary, /Acertos por pessoa/);
  assert.match(summary, /Distribuição por pessoa e cartão/);
  assert.doesNotMatch(summary, /Como está cada parceria|Cartões do período/);
  assert.equal((summary.match(/font-semibold text-xs tracking-normal/g) || []).length, 3);
  assert.match(month, /dark:text-ap-neutral-400 font-semibold text-\[11px\] tracking-normal/);
  for (const field of ['data-summary-card-due', 'data-summary-card-paid', 'data-summary-person-paid', 'data-summary-autosave-root']) {
    assert.match(summary, new RegExp(field));
  }
  assert.match(css, /\.op-summary-cards-table \.op-summary-cards-col-card \{ width: 31%; \}/);
  assert.match(css, /\.op-summary-people-table \.op-summary-people-col-name \{ width: 25%; \}/);
});

test('7.3.3 removes the inner monthly ledger frame and navy filter surfaces', () => {
  assert.match(theme, /\.op-month-screen-v5 \.op-month-table-shell\s*\{[\s\S]*?padding: 0 !important;[\s\S]*?background: var\(--ap-surface\) !important;/);
  assert.match(css, /html\.dark \.op-rich-select-toggle \{ border-color: var\(--ap-line\); background: var\(--ap-surface\);/);
  assert.match(css, /html\.dark \.op-rich-select-menu \{ border-color: var\(--ap-line\); background: var\(--ap-surface\);/);
  assert.match(css, /html\.dark\[data-op-ui-stage="preprod"\] select:not\(\[multiple\]\) \{[\s\S]*?background-color: var\(--ap-surface\)/);
  assert.match(month, /op-month-ledger-card/);
  assert.match(month, /op-month-table-shell[^\"]*overflow-x-auto/);
});

test('7.3.3 uses stable mobile card grid areas and a fixed Pluggy chevron', () => {
  assert.match(theme, /grid-template-areas: "card card" "bill remaining" "due paid" !important/);
  assert.match(theme, /grid-template-areas: "person person" "total received" ". remaining" !important/);
  assert.match(theme, /\.op-summary-cards-table tbody td:nth-child\(2\) \{ grid-area: due; \}/);
  assert.match(theme, /\.op-summary-people-table tbody td:nth-child\(4\) \{ grid-area: remaining; \}/);
  assert.match(theme, /\.op-summary-cards-table tbody td:nth-child\(2\) \.op-summary-date-input,[\s\S]*?height: 44px/);
  assert.match(pluggy, /ap-pluggy-connection-head/);
  assert.match(pluggy, /ap-pluggy-connection-arrow/);
  assert.doesNotMatch(pluggy, /<span class="op-btn op-btn-info op-btn--compact">Gerenciar<\/span>/);
  assert.match(theme, /grid-template-columns: minmax\(0, 1fr\) 2\.25rem/);
  assert.match(pluggy, /href="\/pluggy\/items\/<%= item\.item_id %>"/);
});

test('7.3.3 automatic Passkey is PWA-only, single-attempt and preserves manual fallback', () => {
  assert.match(lock, /const isInstalledPwa = \(\) =>/);
  assert.match(lock, /display-mode: standalone/);
  assert.match(lock, /passkeyAutoAttempted = true/);
  assert.match(lock, /!isInstalledPwa\(\)/);
  assert.match(lock, /unlockDisabled \|\| requiresReauth \|\| passkeyRecoveryMode/);
  assert.match(lock, /document\.visibilityState !== 'visible'/);
  assert.match(lock, /handlePasskeyUnlock\(\{ automatic: true \}\)/);
  assert.match(lock, /handlePasskeyUnlock\(\{ automatic: false \}\)/);
  assert.match(lock, /id="lockPasskeyButton"/);
  assert.match(lock, /id="lockPinInput"/);
  assert.match(lock, /passkeyUnlockEnabled \? '' : 'autofocus'/);
  assert.match(lock, /\/lock\/passkey\/options/);
  assert.match(lock, /\/lock\/passkey\/verify/);
});

function buildPasskeyHarness({ cancel = false, gate = false } = {}) {
  const start = lock.indexOf('      async function handlePasskeyUnlock(');
  const end = lock.indexOf('      function openSyncChannel()', start);
  assert.ok(start >= 0 && end > start, 'WebAuthn handler exists');
  class Button {
    constructor() { this.disabled = false; this.textContent = 'Usar Passkey'; this.attrs = {}; }
    setAttribute(key, value) { this.attrs[key] = value; }
  }
  class Credential {}
  const button = new Button();
  const messages = [];
  const requests = [];
  const transitions = [];
  let credentialCalls = 0;
  const browser = { PublicKeyCredential: Credential, isSecureContext: true, location: { href: '/lock' } };
  const context = {
    HTMLButtonElement: Button,
    PublicKeyCredential: Credential,
    passkeyButton: button,
    passkeyUnlockInFlight: false,
    unlockTransitionActive: false,
    unlockComplete: false,
    passkeyButtonLabel: 'Usar Passkey',
    unlockDisabled: gate,
    requiresReauth: false,
    passkeyRecoveryMode: false,
    unlockInput: { value: '' },
    document: { visibilityState: 'visible' },
    canUsePasskey: () => true,
    window: browser,
    navigator: { credentials: { get: async () => {
      credentialCalls++;
      if (cancel) throw Object.assign(new Error('user cancelled'), { name: 'NotAllowedError' });
      return new Credential();
    } } },
    fetch: async (url, opts) => {
      requests.push({ url, opts });
      return { ok: true, json: async () => url.endsWith('/options')
        ? { ok: true, options: { challenge: 'dummy' } }
        : { ok: true, redirect: '/summary/2026/12' } };
    },
    nextUrl: '/summary/2026/12',
    decodeAuthenticationOptions: () => ({}),
    serializePublicKeyCredential: () => ({ id: 'credential' }),
    clearHiddenAtMarker: () => {},
    broadcastPinState: () => {},
    setUnlockTransition: (stage, method) => transitions.push({ stage, method }),
    clearUnlockTransition: () => transitions.push({ stage: 'clear' }),
    completeUnlock: (redirect) => { transitions.push({ stage: 'success' }); browser.location.href = redirect; },
    setPasskeyFeedback: (message, tone) => messages.push({ message, tone }),
    console: { warn: () => {} }
  };
  const handle = vm.runInNewContext(lock.slice(start, end) + '\nhandlePasskeyUnlock', context);
  return { handle, context, button, browser, messages, requests, transitions, get credentialCalls() { return credentialCalls; } };
}

test('7.3.3 WebAuthn automatic success keeps the existing server challenge and verification flow', async () => {
  const harness = buildPasskeyHarness();
  await harness.handle({ automatic: true });
  assert.equal(harness.credentialCalls, 1);
  assert.deepEqual(harness.requests.map(({url}) => url), ['/lock/passkey/options', '/lock/passkey/verify']);
  assert.equal(harness.browser.location.href, '/summary/2026/12');
  assert.deepEqual(harness.transitions, [{ stage: 'loading', method: 'passkey' }, { stage: 'success' }]);
  assert.equal(harness.button.disabled, false);
});

test('7.3.3 cancelled automatic prompt leaves Passkey button and PIN available', async () => {
  const harness = buildPasskeyHarness({ cancel: true });
  await harness.handle({ automatic: true });
  assert.equal(harness.credentialCalls, 1);
  assert.equal(harness.requests.length, 1);
  assert.equal(harness.button.disabled, false);
  assert.equal(harness.button.textContent, 'Usar Passkey');
  assert.equal(harness.transitions.some((entry) => entry.stage === 'success'), false);
  assert.match(harness.messages.at(-1).message, /toque em Usar Passkey ou digite seu PIN/);
  const blocked = buildPasskeyHarness({ gate: true });
  await blocked.handle({ automatic: true });
  assert.equal(blocked.requests.length, 0);
});

test('7.3.3 startup schedules exactly one automatic attempt only in installed PWA', () => {
  const begin = lock.indexOf('          window.requestAnimationFrame(() => {', lock.indexOf('if (passkeyButton instanceof HTMLButtonElement) {', lock.indexOf('function openSyncChannel()')));
  const end = lock.indexOf('          });', begin) + '          });'.length;
  assert.ok(begin > 0 && end > begin);
  const startup = lock.slice(begin, end);
  function simulate({ standalone, visible = true, typed = false } = {}) {
    let called = 0;
    const context = {
      window: { requestAnimationFrame: (callback) => callback() },
      passkeyAutoAttempted: false,
      isInstalledPwa: () => standalone,
      canUsePasskey: () => true,
      unlockDisabled: false,
      requiresReauth: false,
      passkeyRecoveryMode: false,
      document: { visibilityState: visible ? 'visible' : 'hidden' },
      unlockInput: { value: typed ? '1234' : '' },
      handlePasskeyUnlock: () => { called++; return Promise.resolve(); }
    };
    vm.runInNewContext(startup + '\n' + startup, context);
    return called;
  }
  assert.equal(simulate({ standalone: true }), 1);
  assert.equal(simulate({ standalone: false }), 0);
  assert.equal(simulate({ standalone: true, visible: false }), 0);
  assert.equal(simulate({ standalone: true, typed: true }), 0);
});
