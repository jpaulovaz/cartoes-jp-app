'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
const css = read('public/rebrand.css');
const footer = read('views/partials/footer.ejs');
const block = css.slice(css.indexOf('/* AcerttaPay 8.0.30-8.0.31'),css.indexOf('/* Global purchase modal is rendered once'));
test('8.0.31: bottom navigation sits flush without exposing underlying content', () => {
  assert.match(block,/body\.op-rebrand-v73\.op-device-phone > \.op-bottom-nav \{[\s\S]*?bottom: 0 !important/);
  assert.doesNotMatch(block,/bottom: max\(7px, env\(safe-area-inset-bottom/);
  assert.match(block,/border-radius: 24px 24px 0 0 !important/);
  assert.match(block,/\.op-bottom-nav::before \{[\s\S]*?border-radius: 24px 24px 0 0/);
  assert.match(block,/\.op-bottom-nav::after \{[\s\S]*?background: var\(--ap-surface\)/);
});
test('8.0.31: safe area is painted below buttons while + notch and paths remain', () => {
  assert.match(block,/padding: 10px 4px calc\(7px \+ env\(safe-area-inset-bottom, 0px\)\) !important/);
  assert.match(block,/mask: radial-gradient\(circle 36px at 50% -6px/);
  const nav = footer.slice(footer.indexOf('<nav class="op-bottom-nav'),footer.indexOf('</nav>') + 6);
  for (const marker of ['data-nav-key="painel"','data-nav-key="month"','data-global-purchase-open','data-nav-key="cards-overview"','data-mobile-more-open']) assert.ok(nav.includes(marker));
  assert.match(css,/body:not\(\.op-device-phone\) \.op-bottom-nav__quick-add/);
});
test('8.0.31: version and PWA cache agree', () => {
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  assert.equal(pkg.version,'8.0.32');assert.equal(lock.version,'8.0.32');assert.equal(lock.packages[''].version,'8.0.32');
  assert.match(read('public/sw.js'),/v8\.0\.32-android-pwa-gesture-color1/);
});
