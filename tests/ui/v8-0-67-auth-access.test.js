'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const login = read('views/login_oauth.ejs');
const lock = read('views/lock.ejs');
const css = read('public/auth-access.css');

function has(str, needle, label) { assert.ok(str.includes(needle), label || needle); }

test('8.0.67: Login reproduces approved visual hierarchy and retains only real Google OAuth', () => {
  for (const str of ['ap-access-panel--login','Bem-vindo ao AcerttaPay','Continuar com Google','href="/auth/google"','href="/privacy-policy"','/brand-mark.svg']) has(login, str);
  assert.doesNotMatch(login, /<form[^>]+action="\/login"|type="password"|href="\/register"/);
  has(login, '<%= error %>');
  has(login, '<%= notice %>');
  has(login, 'role="alert"');
});

test('8.0.67: Lock recognizes current user, uses configured PIN length and server-controlled actions', () => {
  for (const str of ['displayName','displayPhoto','op-lock-pin-input','name="pin"','name="next"','action="/lock/unlock"','maxlength="<%= pinMaxLength %>"','<%= pinMinLength %> a <%= pinMaxLength %>','appUnlockForm']) has(lock, str);
  const pinInputTagLine = lock.split('\n').find((line) => line.includes('id="lockPinInput"'));
  assert.match(pinInputTagLine, /type="password"/);
  has(lock, "passkeyUnlockEnabled ? '' : 'autofocus'");
  has(lock, 'unlockTemporarilyDisabled ?');
  has(lock, 'Digite seu PIN');
});

test('8.0.67: Passkey remains conditional, protected and separate from PIN', () => {
  assert.match(lock, /<% if \(passkeyUnlockEnabled\) \{ %>/);
  for (const str of ['id="lockPasskeyButton"','/lock/passkey/options','/lock/passkey/verify','handlePasskeyUnlock({ automatic: false })','handlePasskeyUnlock({ automatic: true })','!isInstalledPwa()']) has(lock, str);
  assert.doesNotMatch(lock, /href="\/auth\/google"/);
});

test('8.0.67: Recovery, logout and cooldown actions stay intact', () => {
  for (const str of ['Outras opções','href="/lock/reauth/google"','href="/logout"','action="/lock/recovery/setup"','action="/lock/recovery/disable"','name="pin_confirm"','name="pin_idle_seconds"','lockGuardNotice','data-lock-countdown','getInitialFocusTarget()']) has(lock, str);
});

test('8.0.67: PIN slots display only masked marks until explicit opt-in', () => {
  const start = lock.indexOf('      function normalizeDigits(');
  const end = lock.indexOf('      function bindSlotContainer(', start);
  assert.ok(start > 0 && end > start);
  class Element { constructor(id) {this.id=id;this.innerHTML='';} }
  class Input { constructor(value,type='password'){this.value=value;this.type=type;} }
  const ctx={HTMLElement:Element,HTMLInputElement:Input,pinMaxLength:6};
  const render=vm.runInNewContext(lock.slice(start,end) + '\nrenderSlots',ctx);
  const pin=new Input('12a34');const container=new Element('lockPinSlots');
  render(container,pin);
  assert.equal(pin.value,'1234');
  assert.equal((container.innerHTML.match(/op-pin-slot /g)||[]).length,6);
  assert.doesNotMatch(container.innerHTML,/>1<|>2<|>3<|>4</);
  pin.type='text';render(container,pin);
  assert.match(container.innerHTML,/>1</);
  assert.match(container.innerHTML,/>4</);
  assert.match(container.innerHTML,/is-revealed/);
  assert.match(container.innerHTML,/is-current/);
});

test('8.0.67: PIN visibility binds once and really updates the visual slots', () => {
  assert.equal((lock.match(/bindVisibilityToggle\(unlockToggle\)/g)||[]).length,0);
  has(lock, "document.querySelectorAll('[data-pin-visibility-toggle]')");
  has(lock, 'if (target === unlockInput) renderSlots(unlockSlots, unlockInput)');
  has(lock, "target.type = target.type === 'password' ? 'text' : 'password'");
});

test('8.0.67: Both screens use the same isolated, responsive theme without static real credentials', () => {
  for(const view of [login,lock]){
    has(view,'href="/auth-access.css"');
    has(view,'ap-access-panel');
    has(view,'ap-access-brand');
    has(view,'href="/rebrand.css"');
    has(view,'href="/design-system.css"');
    has(view,'<script defer src="/pwa-portrait.js"></script>');
  }
  for(const str of ['html.dark .ap-access-page','--access-panel-bg','@media (max-width: 640px)','@media (max-width: 360px)','env(safe-area-inset-bottom','prefers-reduced-motion','ap-access-panel::before','ap-access-panel::after','.ap-access-recovery-form']) has(css,str);
  assert.doesNotMatch(login + lock, /client_secret|google_client_secret|pin_hash/i);
});

test('8.0.70: current release preserves the auth stylesheet and rotates PWA cache', () => {
  assert.equal(JSON.parse(read('package.json')).version,'8.0.76');
  const pl=JSON.parse(read('package-lock.json'));
  assert.equal(pl.version,'8.0.76'); assert.equal(pl.packages[''].version,'8.0.76');
  has(read('public/sw.js'),"'/auth-access.css'");
  has(read('public/sw.js'),'v8.0.76-notification-pwa-fullscreen1');
  has(read('public/sw.js'),"'/final-screens.css'");
});
