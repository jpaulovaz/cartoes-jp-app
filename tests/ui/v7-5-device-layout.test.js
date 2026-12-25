'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const header = read('views/partials/header.ejs');
const footer = read('views/partials/footer.ejs');
const detail = read('views/detalhamento.ejs');
const cardsOverview = read('views/cards-overview.ejs');
const month = read('views/month.ejs');
const summary = read('views/summary.ejs');
const appCss = read('public/app.css');
const rebrand = read('public/rebrand.css');
const app = read('public/app.js');

const detectorMatch = header.match(/function detectDeviceMode\(\) \{[\s\S]*?\n      \}/);
assert.ok(detectorMatch, 'detectDeviceMode not found in the early header script');
const detectSource = detectorMatch[0];

function detect({
  ua = '', platform = '', maxTouchPoints = 0, uaDataMobile = undefined,
  screenWidth = 1366, screenHeight = 768, innerWidth = screenWidth, innerHeight = screenHeight
} = {}) {
  const navigator = { userAgent: ua, platform, maxTouchPoints };
  if (typeof uaDataMobile === 'boolean') navigator.userAgentData = { mobile: uaDataMobile };
  const context = {
    navigator,
    window: { screen: { width: screenWidth, height: screenHeight }, innerWidth, innerHeight }
  };
  const fn = vm.runInNewContext(`(${detectSource})`, context, { timeout: 1000 });
  return fn();
}

const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1';
const ANDROID_PHONE_UA = 'Mozilla/5.0 (Linux; Android 15; Pixel 9 Pro) AppleWebKit/537.36 Chrome/159.0.0.0 Mobile Safari/537.36';
const IPAD_UA = 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
const ANDROID_TABLET_UA = 'Mozilla/5.0 (Linux; Android 15; SM-X710) AppleWebKit/537.36 Chrome/159.0.0.0 Safari/537.36';
const WINDOWS_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/159.0.0.0 Safari/537.36';

test('7.5.0 keeps real phones in the mobile shell after rotation', () => {
  const portrait = detect({ ua: IPHONE_UA, platform: 'iPhone', maxTouchPoints: 5, uaDataMobile: true, screenWidth: 390, screenHeight: 844, innerWidth: 390, innerHeight: 760 });
  const landscape = detect({ ua: IPHONE_UA, platform: 'iPhone', maxTouchPoints: 5, uaDataMobile: true, screenWidth: 390, screenHeight: 844, innerWidth: 844, innerHeight: 390 });
  assert.equal(portrait, 'phone');
  assert.equal(landscape, 'phone');
  assert.equal(detect({ ua: ANDROID_PHONE_UA, platform: 'Linux armv8l', maxTouchPoints: 5, uaDataMobile: true, screenWidth: 412, screenHeight: 915, innerWidth: 915, innerHeight: 412 }), 'phone');
  assert.equal(detect({ ua: ANDROID_TABLET_UA, platform: 'Linux armv8l', maxTouchPoints: 5, uaDataMobile: false, screenWidth: 412, screenHeight: 915, innerWidth: 915, innerHeight: 412 }), 'phone', 'Android phone in desktop-site mode must remain mobile');
});

test('8.3.3 routes tablets by orientation while preserving desktop monitors', () => {
  const cases = [
    {ua: IPAD_UA, platform: 'iPad', maxTouchPoints: 5, uaDataMobile: false, screenWidth: 820, screenHeight: 1180},
    {ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15', platform: 'MacIntel', maxTouchPoints: 5, uaDataMobile: false, screenWidth: 820, screenHeight: 1180},
    {ua: ANDROID_TABLET_UA, platform: 'Linux armv8l', maxTouchPoints: 10, uaDataMobile: false, screenWidth: 800, screenHeight: 1280},
    {ua: WINDOWS_UA, platform: 'Win32', maxTouchPoints: 10, uaDataMobile: false, screenWidth: 1280, screenHeight: 800}
  ];
  for (const c of cases) {
    assert.equal(detect({...c,innerWidth:800,innerHeight:1180}), 'phone', 'tablet portrait uses Mobile/PWA');
    assert.equal(detect({...c,innerWidth:1180,innerHeight:800}), 'large', 'tablet landscape uses Desktop');
  }
  assert.equal(detect({ua: WINDOWS_UA, platform:'Win32',maxTouchPoints:0,innerWidth:700,innerHeight:1200}), 'large', 'portrait PC remains Desktop');
});

test('7.5.0 has exactly the current phone and desktop shells, without legacy fallback', () => {
  assert.match(header, /root\.dataset\.opDevice = deviceMode/);
  assert.match(header, /class="op-desktop-v2-topbar"/);
  assert.match(header, /class="op-desktop-v2-sidebar"/);
  assert.match(header, /class="op-topbar-mobile/);
  assert.doesNotMatch(header, /op-topbar-desktop/);
  assert.doesNotMatch(header, /desktop=legacy|requested === 'legacy'|op-desktop-experience=legacy/);
  assert.doesNotMatch(detail, /op-dashboard-hero-v4|op-dashboard-kpi-strip|op-dashboard-kpi-card/);
  assert.match(detail, /class="op-screen op-screen--detalhamento[^"]*ap-dv80/);
  assert.doesNotMatch(detail, /op-mobile-pro-home md:hidden/);
  assert.doesNotMatch(month, /op-mobile-pro-purchases md:hidden/);
  assert.doesNotMatch(summary, /op-mobile-pro-summary md:hidden/);
  assert.doesNotMatch(footer, /op-bottom-nav[^\n]*md:hidden/);
});

test('7.5.0 device CSS no longer treats touch as a phone and styles both landscape routes', () => {
  assert.match(rebrand, /html\[data-op-device="large"\]\[data-op-desktop-experience="v2"\]/);
  assert.match(rebrand, /body\.op-device-large > \.op-bottom-nav[\s\S]*?display: none !important/);
  assert.match(rebrand, /body\.op-device-phone \.op-desktop-v2-chrome \{ display: none !important; \}/);
  assert.match(rebrand, /@media \(orientation: landscape\)/);
  assert.match(rebrand, /op-device-phone \.op-mobile-pro-home[\s\S]*?grid-template-columns: minmax\(0,1\.08fr\) minmax\(0,\.92fr\)/);
  assert.match(rebrand, /op-device-phone \.op-screen--cards-overview[\s\S]*?grid-template-columns: minmax\(0,\.88fr\) minmax\(0,1\.12fr\)/);
  assert.doesNotMatch(rebrand, /\(pointer: coarse\)|\(pointer: fine\)|\(hover: hover\)/);
  assert.match(appCss, /AcerttaPay 7\.2\.0[^]*?@media all \{/);
  assert.match(app, /body\.classList\.toggle\('op-mobile-pro-v72', isPhone\)/);
  assert.match(cardsOverview, /data-c83-page/);
});
