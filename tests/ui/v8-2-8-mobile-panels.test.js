'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

test('8.2.8: mobile theme button uses one SVG and two mutually exclusive drawings', () => {
  const html = read('views/partials/footer.ejs');
  const css = read('public/rebrand.css');
  const button = html.match(/<button[^>]*data-mobile-theme-toggle[^>]*>[\s\S]*?<\/button>/)?.[0];
  assert.ok(button, 'Mobile theme button');
  assert.equal((button.match(/<svg\b/g) || []).length, 1);
  assert.match(button, /data-mobile-theme-glyph="moon"/);
  assert.match(button, /data-mobile-theme-glyph="sun"/);
  assert.match(css, /html:not\(\.dark\) \[data-mobile-theme-glyph="sun"\]/);
  assert.match(css, /html\.dark \[data-mobile-theme-glyph="moon"\]/);
  assert.ok(read('public/app.js').includes('[data-mobile-appearance-mode-label]'));
});

test('8.2.8: More menu enters from bottom and exits before hiding, without horizontal shift', () => {
  const footer = read('views/partials/footer.ejs');
  const css = read('public/rebrand.css');
  assert.match(footer, /root\.classList\.add\('is-entering'\)/);
  assert.match(footer, /root\.classList\.add\('is-leaving'\)/);
  assert.match(footer, /closeTimer = window\.setTimeout\(finalizeClose/);
  assert.match(footer, /aria-expanded', 'false'/);
  assert.match(css, /@keyframes ap-more-sheet-rise\s*\{/);
  assert.match(css, /translate3d\(0, 38px, 0\)/);
  const menuPosition = css.split('\n').find((line) => line.includes('op-mobile-more__sheet { position: absolute;'));
  assert.ok(menuPosition, 'More sheet horizontal positioning');
  assert.match(menuPosition, /left: 0; right: 0; width: 100%; max-width: 600px; margin-inline: auto/);
  assert.doesNotMatch(css, /ap-more-sheet-rise-centered/);
  assert.doesNotMatch(read('public/pwa-sheet-gestures-v850.css'), /translate3d\(-50%/);
  assert.match(css, /prefers-reduced-motion: reduce/);
});

test('8.2.8: notifications are a rounded bottom sheet on phone but remain a desktop drawer', () => {
  const css = read('public/app.css');
  const html = read('views/partials/header.ejs');
  const phone = css.slice(css.indexOf('/* PWA: Central de Notificacoes no painel inferior'), css.indexOf('/* PWA: transicao vertical completa'));
  assert.match(phone, /body\.op-device-phone \.op-notification-center\.ap-alert-center/);
  assert.match(phone, /bottom:\s*0/);
  assert.match(phone, /max-height:\s*min\(90dvh, 800px\)/);
  assert.match(phone, /border-radius:\s*24px 24px 0 0/);
  assert.match(phone, /body\.op-device-phone \.ap-alert-backdrop\s*\{\s*display:\s*block/);
  assert.match(html, /<div class="ap-alert-grab" aria-hidden="true"><\/div>/);
  assert.doesNotMatch(html, /ap-alert-back" data-notification-center-close/);
  assert.match(html, /ap-alert-close" data-notification-center-close/);
  assert.match(css, /\.op-notification-center\.ap-alert-center\s*\{[\s\S]*?right: 14px/);
});

test('8.2.8: notification panel has vertical entry and exit with reduced motion', () => {
  const css = read('public/app.css');
  const js = read('public/app.js');
  assert.match(css, /@keyframes ap-notification-sheet-in/);
  assert.match(css, /@keyframes ap-notification-sheet-out/);
  assert.match(css, /ap-alert-overlay\.is-closing \.ap-alert-center/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(js, /function finishClose\(\)/);
  assert.match(js, /closeTimer = window\.setTimeout\(finishClose, 230\)/);
  assert.match(js, /center\.classList\.add\('is-closing'\)/);
  assert.match(js, /center\.querySelector\('\.ap-alert-close'\)/);
  assert.match(js, /document\.body\.classList\.add\('op-notification-center-open'\)/);
});

test('8.2.8: preserve notification filters, push switch, gestures and backend actions', () => {
  const html = read('views/partials/header.ejs') + read('views/partials/notification-center-items.ejs');
  const js = read('public/app.js');
  for (const action of ['data-notification-filter="all"','data-notification-filter="unread"','data-notification-mark-all-form','data-push-toggle','data-notification-delete-form']) {
    assert.ok(html.includes(action), action);
  }
  for (const action of ['setSwipeRevealed','setCounts(data.counts)','bindSwipeShells','applyFilter(button.dataset.notificationFilter)','fetch(form.action']) {
    assert.ok(js.includes(action), action);
  }
});

test('8.2.8: version, lockfile and PWA asset cache stay aligned', () => {
  const p=JSON.parse(read('package.json'));
  const lock=JSON.parse(read('package-lock.json'));
  const header=read('views/partials/header.ejs');
  const sw=read('public/sw.js');
  assert.equal(p.version,'8.2.8');
  assert.equal(lock.version,p.version);
  assert.equal(lock.packages[''].version,p.version);
  assert.deepEqual(lock.packages[''].dependencies,p.dependencies);
  assert.match(sw,/acerttapay-static-v8\.2\.8-notifications-more1/);
  for (const asset of ['app.css','app.js','rebrand.css']) {
    assert.ok(sw.includes(`/${asset}?v=8.2.8`), asset+' SW');
    assert.ok(header.includes(`/${asset}?v=8.2.8`), asset+' HTML');
  }
});
