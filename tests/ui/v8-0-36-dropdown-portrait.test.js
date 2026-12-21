'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const orientationScript = read('public/pwa-portrait.js');

function simulate({ua = 'Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 Chrome/159 Mobile Safari/537.36',
    mobile = true, w = 393, h = 852, standalone = true, platform = 'Linux armv8l', touch = 5, lockFails = false} = {}) {
  const calls = [];
  const listeners = [];
  const page = {visibilityState: 'visible', readyState: 'complete', documentElement: {dataset: {}},
    addEventListener(name, fn) {listeners.push({name, fn});}};
  const fakeNavigator = {userAgent: ua, platform, maxTouchPoints: touch, userAgentData: {mobile}};
  const fakeScreen = {width:w,height:h,orientation:{lock(mode){calls.push(mode); return lockFails ? Promise.reject(new Error('NotAllowedError')) : Promise.resolve();}}};
  const fakeWindow = {screen:fakeScreen, matchMedia:() => ({matches:standalone}),
    addEventListener(name, fn) { listeners.push({name, fn}); }};
  vm.runInNewContext(orientationScript, {window:fakeWindow, document:page, navigator:fakeNavigator, Promise});
  return {calls, page, listeners};
}

test('8.0.36: searchable rich-select keeps search outside the independently scrollable list', () => {
  const app = read('public/app.js');
  const css = read('public/app.css');
  assert.match(app, /const searchable=select\.dataset\.richSearchable==='1'&&options\.length>6/);
  assert.match(app, /menu\.classList\.toggle\('op-rich-select-menu--searchable', searchable\)/);
  assert.match(app, /const optionsHost = searchable \? document\.createElement\('div'\) : menu/);
  assert.match(app, /optionsHost\.appendChild\(button\)/);
  assert.match(css, /\.op-rich-select-menu--searchable\{display:flex;flex-direction:column;overflow:hidden\}/);
  assert.match(css, /\.op-rich-select-options\{min-height:0;flex:1 1 auto;overflow-y:auto;/);
  assert.match(css, /\.op-rich-select-menu--floating\.op-rich-select-menu--searchable\{overflow:hidden!important\}/);
  assert.doesNotMatch(css, /\.op-rich-select-search\{position:sticky/);
});

test('8.0.36: installed phone requests portrait, without modifying manifest default', () => {
  const mobile = simulate();
  assert.deepEqual(mobile.calls, ['portrait']);
  const manifest = JSON.parse(read('public/manifest.json'));
  assert.ok(!Object.prototype.hasOwnProperty.call(manifest, 'orientation'));
  assert.equal(manifest.theme_color, '#000000');
});

test('8.0.36: installed tablets and convertibles keep free orientation', () => {
  const cases = [
    {ua:'Mozilla/5.0 (Linux; Android 14; Tablet) Chrome/159 Safari/537.36', mobile:false, w:800, h:1280},
    {ua:'Mozilla/5.0 (Linux; Android 14; Mobile) Chrome/159', mobile:true, w:800, h:1280},
    {ua:'Mozilla/5.0 (Linux; Android 14) Chrome/159', mobile:false, w:480, h:800},
    {ua:'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', mobile:false, w:800, h:1280, platform:'Win32'},
    {ua:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) Version/16 Safari', mobile:false, w:820, h:1180, platform:'MacIntel',touch:5},
  ];
  cases.forEach((c) => assert.deepEqual(simulate(c).calls, [], c.ua));
});

test('8.0.36: phone browser tab keeps orientation free and rejected lock is safely handled', async () => {
  assert.deepEqual(simulate({standalone:false}).calls, []);
  const failed = simulate({lockFails:true});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(failed.page.documentElement.dataset.opPortraitLock, 'unsupported');
});

test('8.0.36: all PWA shells and offline fallback load the conditional orientation policy', () => {
  const shells = ['views/partials/header.ejs','views/lock.ejs','views/login_oauth.ejs','views/setup.ejs','views/privacy-policy.ejs','public/offline.html'];
  shells.forEach(rel => assert.match(read(rel), /<script defer src="\/pwa-portrait\.js"><\/script>/, rel));
  const sw = read('public/sw.js');
  assert.match(sw, /'\/pwa-portrait\.js'/);
  assert.match(sw, /v8\.0\.50-settings-prototype-complete1/);
});

test('8.0.36: correct version, no migrations or finance changes required', () => {
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  assert.equal(pkg.version,'8.0.50');
  assert.equal(lock.version,'8.0.50');
  assert.equal(lock.packages[''].version,'8.0.50');
});
