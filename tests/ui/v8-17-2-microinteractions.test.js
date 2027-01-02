'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const base = path.resolve(__dirname, '../..');
const read = rel => fs.readFileSync(path.join(base, rel), 'utf8');
const js = read('public/ac-microinteractions-v8172.js');
const css = read('public/ac-microinteractions-v8172.css');

test('8.17.2: version and PWA asset contract match package, lock and SW', () => {
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  const sw = read('public/sw.js');
  // A backend-only PATCH may advance package version without changing
  // the 8.17.2 microinteraction assets or their PWA cache revision.
  assert.match(pkg.version, /^8\.17\.\d+$/);
  assert.ok(Number(pkg.version.split('.')[2])>=2);
  assert.equal(pkg.pwaAssetVersion, '8.17.2');
  assert.equal(lock.version, pkg.version);
  assert.equal(lock.packages[''].version, pkg.version);
  assert.match(sw, /acerttapay-static-v8\.17\.2-interface/);
  for (const url of ['ac-microinteractions-v8172.css?v=8.17.2',
    'ac-microinteractions-v8172.js?v=8.17.2', 'settings-prototype.js?v=8.17.2',
    'pluggy-tabs.js?v=8.17.2', 'finance-quick-add-v820.js?v=8.17.2']) {
    assert.ok(sw.includes(url), `PWA cache missing ${url}`);
  }
});

test('8.17.2: global header, auth and setup all load one shared feedback style/script', () => {
  const required = [
    'views/partials/header.ejs', 'views/lock.ejs', 'views/login_oauth.ejs',
    'views/setup.ejs', 'views/privacy-policy.ejs'
  ];
  for (const file of required) {
    const src = read(file);
    assert.equal((src.match(/ac-microinteractions-v8172\.css\?v=8\.17\.2/g) || []).length, 1, file);
    assert.equal((src.match(/ac-microinteractions-v8172\.js\?v=8\.17\.2/g) || []).length, 1, file);
    assert.ok(src.indexOf('ac-microinteractions-v8172.css') > src.indexOf('design-system.css'), file);
  }
});

test('8.17.2: tactile effect covers real buttons and button-shaped links without overriding transforms', () => {
  assert.match(css, /input\[type="submit"\]/);
  assert.match(css, /a\[class\*="-btn"\]/);
  assert.match(css, /a\.btn/); // Legacy admin and period-action links are also buttons.
  assert.match(css, /a\[class\*="-action"\]/);
  assert.match(js, /\.is-disabled/);
  assert.match(css, /:not\(\[class\*="shade"\]\)/);
  assert.match(css, /scale: \.978/);
  assert.match(js, /Math\.hypot\(/);
  assert.match(js, /button\.animate\(/);
  assert.match(js, /reducedMotion\(\)/);
  assert.ok(!js.includes('button.style.transform'), 'must preserve existing animation transforms');
  assert.ok(!css.includes('!important'), 'new CSS must not layer !important');
});

test('8.17.2: all existing same-family segmented controls share slider logic', () => {
  const cases = [
    ['views/cards.ejs', '.ap-wallet-segmented', 'ap-wallet-segmented'],
    ['views/bank-account.ejs', '.ap-bank-segmented', 'ap-bank-segmented'],
    ['views/analytics.ejs', '.op-analytics-v7__range', 'op-analytics-v7__range'],
    ['views/analytics.ejs', '.ap-analytics-flow__chart-range', 'ap-analytics-flow__chart-range'],
    ['views/analytics.ejs', '.op-analytics-v7__tabs', 'op-analytics-v7__tabs'],
    ['views/partials/pluggy/page-nav.ejs', '.ap-of-page-nav', 'ap-of-page-nav']
  ];
  for (const [file, selector, htmlClass] of cases) {
    assert.ok(read(file).includes(htmlClass), file);
    assert.ok(js.includes(selector), `missing JS slider ${selector}`);
    assert.ok(css.includes(selector), `missing CSS slider ${selector}`);
  }
  assert.match(js, /ResizeObserver/);
  assert.match(js, /MutationObserver/);
  assert.match(js, /input:checked/);
  assert.match(css, /prefers-reduced-motion: reduce/);
});

test('8.17.2: visual progress does not submit or claim POST/redirect success', () => {
  const app = read('public/app.js');
  assert.match(app, /AcPurchaseActionFeedback = Object\.freeze/);
  assert.match(app, /!event\.defaultPrevented/);
  const micro = js.slice(js.indexOf('// Only a server-confirmed async result'));
  assert.doesNotMatch(micro, /\.submit\(|fetch\(|location\.assign\(|requestSubmit\(/);
  const settings = read('public/settings-prototype.js');
  const ok = settings.indexOf("if(!response.ok||!result.ok)throw");
  const success = settings.indexOf("AcMicroFeedback?.success");
  assert.ok(ok > -1 && success > ok, 'success is only shown after real response OK');
  assert.match(settings, /AcMicroFeedback\?\.reset\(saveButton\)/);
});

test('8.17.2: Pluggy placeholder appears only after existing delay, and is cleared', () => {
  const pluggy = read('public/pluggy-tabs.js');
  assert.match(pluggy, /feedbackTimer = setTimeout\(/);
  assert.match(pluggy, /\}, 120\);/);
  assert.match(pluggy, /data-ap-micro-skeleton/);
  assert.match(pluggy, /content\.querySelector\('\[data-ap-micro-skeleton\]'\)\?\.remove\(\)/);
  assert.match(pluggy, /content\.removeAttribute\('data-ap-micro-loading'\)/);
  assert.match(pluggy, /ap-micro-reveal/);
  assert.match(pluggy, /prefers-reduced-motion: reduce/);
  assert.match(pluggy, /inFlight\.abort\(\)/);
  assert.match(css, /data-ap-micro-loading="1"/);
});

test('8.17.2: quick sheet retains five actions, modal role and focus restore', () => {
  const sheet = read('public/finance-quick-add-v820.js');
  for (const action of ['purchase','receipt','fixed','variable','acertta']) {
    assert.ok(sheet.includes(`data-quick-action="${action}"`), action);
  }
  assert.match(sheet, /aria-modal="true"/);
  assert.match(sheet, /lastFocus\?\.focus/);
  assert.match(sheet, /aria-expanded','true'/);
  assert.match(sheet, /aria-expanded','false'/);
  assert.match(read('public/finance-quick-add-v820.css'), /env\(safe-area-inset-bottom/);
});
