'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const rootDir = path.resolve(__dirname, '../..');
const read = name => fs.readFileSync(path.join(rootDir, name), 'utf8');
const header = read('views/partials/header.ejs');
const app = read('public/app.js');
const headerStart = header.indexOf('    (function () {');
const headerEnd = header.indexOf('\n    })();', headerStart);
assert.ok(headerStart >= 0 && headerEnd > headerStart, 'early layout script in header');
const headerScript = header.slice(headerStart, headerEnd + '\n    })();'.length);

function classList() {
  const values = new Set();
  return {toggle(name, enabled) { if (enabled) values.add(name); else values.delete(name); },
    contains(name) { return values.has(name); }};
}
function tabletHarness({ ua, platform, touch = 5, w = 820, h = 1180, type = 'portrait-primary' }) {
  const windowListeners = new Map();
  const mediaListeners = new Map();
  const orientationListeners = new Map();
  const documentListeners = new Map();
  const raf = [];
  const timers = [];
  const root = { classList: classList(), dataset: {} };
  const body = { classList: classList(), dataset: {} };
  const query = { matches: w < h, addEventListener(name, handler) { mediaListeners.set(name, handler); } };
  const navigator = {userAgent: ua, platform, maxTouchPoints: touch, userAgentData: {mobile: false}};
  const window = {
    screen: { width: w, height: h, orientation: { type, addEventListener(name, cb) { orientationListeners.set(name, cb); } } },
    navigator, innerWidth: w, innerHeight: h,
    matchMedia(name) { return name === '(orientation: portrait)' ? query : { matches: false }; },
    addEventListener(name, cb) { windowListeners.set(name, cb); },
    requestAnimationFrame(cb) { raf.push(cb); }, setTimeout(cb) { timers.push(cb); },
  };
  const document = { documentElement: root, body, activeElement: null, addEventListener(name, cb) { documentListeners.set(name, cb); } };
  vm.runInNewContext(headerScript, {window, navigator, document, Number, String}, {timeout: 1000});
  documentListeners.get('DOMContentLoaded')();
  const input = {value:'Nao perder o formulario'};
  return {
    root, body, window, document, input, query,
    turn(w, h, {updateApi = false, signal = 'media'} = {}) {
      window.innerWidth = w; window.innerHeight = h;
      query.matches = h >= w;
      if (updateApi) window.screen.orientation.type = query.matches ? 'portrait-primary' : 'landscape-primary';
      if (signal === 'media') mediaListeners.get('change')();
      else if (signal === 'orientationchange') windowListeners.get('orientationchange')();
      else if (signal === 'physical') orientationListeners.get('change')();
      else windowListeners.get('resize')();
      while (raf.length) raf.shift()();
      while (timers.length) timers.shift()();
    }
  };
}

const ipad = 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) Mobile Safari/604.1';
const android = 'Mozilla/5.0 (Linux; Android 15; SM-X710) Chrome/159 Safari/537.36';
const windows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/159 Safari/537.36';

for (const device of [
  {label:'iPad', ua:ipad, platform:'iPad', touch:5},
  {label:'Android', ua:android, platform:'Linux armv8l', touch:10},
  {label:'Windows 2-em-1', ua:windows, platform:'Win32', touch:10}
]) {
  test(`8.3.4: ${device.label} changes shell with late ScreenOrientation.type, no reload or lost form`, () => {
    const h = tabletHarness(device);
    assert.equal(h.root.dataset.opDevice, 'phone');
    assert.ok(h.body.classList.contains('op-device-phone'));
    h.turn(1180, 820, {signal:'media'}); // ScreenOrientation.type deliberately remains portrait
    assert.equal(h.window.screen.orientation.type, 'portrait-primary');
    assert.equal(h.root.dataset.opDevice, 'large');
    assert.ok(h.body.classList.contains('op-device-large'));
    assert.ok(!h.body.classList.contains('op-mobile-pro-v72'));
    h.turn(820, 1180, {signal:'orientationchange'});
    assert.equal(h.root.dataset.opDevice, 'phone');
    assert.ok(h.body.classList.contains('op-device-phone'));
    assert.ok(h.body.classList.contains('op-mobile-pro-v72'));
    assert.equal(h.input.value, 'Nao perder o formulario');
  });
}
test('8.3.4: keyboard resize does not turn a portrait tablet into Desktop', () => {
  const h=tabletHarness({ua:android,platform:'Linux armv8l',touch:10});
  h.document.activeElement = {matches(){return true;}};
  h.window.visualViewport = {height: 370};
  h.turn(820, 500);
  assert.equal(h.root.dataset.opDevice, 'phone');
  assert.ok(h.body.classList.contains('op-device-phone'));
});
test('8.3.4: traditional desktop remains desktop in portrait', () => {
  const h=tabletHarness({ua:windows,platform:'Win32',touch:0});
  assert.equal(h.root.dataset.opDevice, 'large');
  h.turn(820,1180);
  assert.equal(h.root.dataset.opDevice, 'large');
  h.turn(1180,820);
  assert.equal(h.root.dataset.opDevice, 'large');
});
test('8.3.4: page sync is independent from route JS and PWA cache is bumped', () => {
  assert.match(headerScript, /orientationQuery\.addEventListener\('change', scheduleTabletShellSync\)/);
  assert.match(headerScript, /physicalOrientation\.addEventListener\('change', scheduleTabletShellSync\)/);
  assert.match(headerScript, /root\.dataset\.opDevice = next/);
  assert.match(headerScript, /body\.classList\.toggle\('op-mobile-pro-v72', phone\)/);
  assert.match(app, /window\.OPSyncPlatformState = syncPlatformState/);
  const pkg=JSON.parse(read('package.json'));
  const version=pkg.version;
  assert.match(version,/^8\.\d+\.\d+$/);
  assert.ok(read('public/sw.js').includes('acerttapay-static-v'+(pkg.pwaAssetVersion || version)+'-'));
  assert.equal(JSON.parse(read('package-lock.json')).version,version);
});
