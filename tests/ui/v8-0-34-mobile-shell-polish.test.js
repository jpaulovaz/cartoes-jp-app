'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const app = read('public/app.css');
const rebrand = read('public/rebrand.css');
const header = read('views/partials/header.ejs');
const footer = read('views/partials/footer.ejs');
const bottom = rebrand.slice(rebrand.indexOf('/* 8.0.33: edge-to-edge bar'), rebrand.indexOf('/* Global purchase modal is rendered once'));
const mobile = app.slice(app.indexOf('AcerttaPay 7.2.0 — Mobile/PWA Professional'));

test('8.0.34: backdrop drops 4px without moving plus button or four navigation destinations', () => {
  assert.match(bottom, /\.op-bottom-nav::before \{[\s\S]*?inset: 4px 0 0;/);
  assert.match(bottom, /-webkit-mask: radial-gradient\(circle 39px at 50% 6px, transparent 38px, #000 39px\);/);
  assert.match(bottom, /mask: radial-gradient\(circle 39px at 50% 6px, transparent 38px, #000 39px\);/);
  assert.match(bottom, /padding: 10px max\(4px, env\(safe-area-inset-right, 0px\)\) calc\(7px \+ env\(safe-area-inset-bottom, 0px\)\)/);
  assert.match(bottom, /width: 58px;\s*height: 58px;/);
  assert.match(bottom, /margin-top: -29px;/);
  assert.match(bottom, /width: 54px; height: 54px; margin-top: -26px;/);
  const nav = footer.slice(footer.indexOf('<nav class="op-bottom-nav'), footer.indexOf('</nav>')+6);
  let last = -1;
  for (const marker of ['data-nav-key="painel"', 'data-nav-key="month"', 'data-global-purchase-open', 'data-nav-key="cards-overview"', 'data-mobile-more-open']) {
    const idx = nav.indexOf(marker);
    assert.ok(idx > last, `unchanged navigation: ${marker}`);
    last = idx;
  }
});

test('8.0.34: glass is still translucent without reducing opacity of text or tap targets', () => {
  assert.match(bottom, /background: color-mix\(in srgb, var\(--ap-surface\) 50%, transparent\);/);
  assert.match(bottom, /backdrop-filter: blur\(5px\);/);
  assert.match(bottom, /\.op-bottom-nav__inner \{[\s\S]*?background: transparent !important;/);
  assert.match(bottom, /\.op-bottom-nav__link \{[\s\S]*?min-height: 53px !important;/);
  assert.doesNotMatch(bottom, /opacity: 0\.5/);
});

test('8.0.34: mobile header paints full width instead of a centered pseudo-element', () => {
  assert.match(mobile, /body\.op-mobile-pro-v72 \[data-op-topbar\] \{[\s\S]*?linear-gradient\(90deg,[\s\S]*?width: 100%;/);
  assert.match(mobile, /body\.op-mobile-pro-v72 \.op-topbar-shell::after \{ content: none; \}/);
  assert.match(mobile, /body\.op-mobile-pro-v72 \.op-topbar-shell \{[\s\S]*?border-radius: 0 !important;[\s\S]*?background: transparent !important;/);
  assert.match(header, /<header[^>]*data-op-topbar>/);
  assert.match(rebrand, /body\.op-device-phone > header\[data-op-topbar\] \{ display: block !important;/);
});

test('8.0.34: larger mobile brand and proper actions spacing still keep 320px responsive safeguards', () => {
  assert.match(mobile, /\.op-mobile-pro-wordmark__logo \{ width: 2\.5rem; height: 2\.5rem; flex-shrink: 0;/);
  assert.match(mobile, /\.op-mobile-pro-topbar__actions \{ display: flex; align-items: center; gap: \.875rem; \}/);
  assert.match(mobile, /@media \(max-width: 355px\) \{[\s\S]*?\.op-mobile-pro-topbar__actions \{ gap: \.7rem; \}/);
  assert.match(rebrand, /\.op-mobile-pro-wordmark__logo \{ width: 40px; height: 40px; \}/);
  assert.match(rebrand, /\.op-mobile-pro-topbar__actions \{ display: flex; align-items: center; gap: 14px; \}/);
  assert.match(header, /data-push-center-open/);
  assert.match(header, /class="op-mobile-pro-avatar"/);
});

test('8.0.34: correct patch semver, lock and cache; manifest/native Android color remains untouched', () => {
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  const manifest = JSON.parse(read('public/manifest.json'));
  assert.equal(pkg.version, '8.0.50');
  assert.equal(lock.version, '8.0.50');
  assert.equal(lock.packages[''].version, '8.0.50');
  assert.equal(manifest.theme_color, '#000000');
  const sw = read('public/sw.js');
  assert.match(sw, /acerttapay-static-v8\.0\.50-settings-prototype-complete1/);
  assert.match(sw, /acerttapay-runtime-v8\.0\.50-settings-prototype-complete1/);
  assert.ok(fs.existsSync(path.join(root, 'docs/releases/8.0.34.md')));
});
