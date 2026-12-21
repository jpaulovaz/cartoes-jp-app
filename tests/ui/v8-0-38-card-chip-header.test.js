'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const css = read('public/app.css');
const rebrand = read('public/rebrand.css');
const header = read('views/partials/header.ejs');

test('8.0.38: shared desktop header keeps one title on every route, without the redundant breadcrumb', () => {
  assert.doesNotMatch(header, /Seu espaço\s*<span/);
  assert.match(header, /<div class="ap-desktop-context">\s*<strong><%= currentSectionLabel %><\/strong>\s*<\/div>/);
  for (const route of ['/geral','/month','/cards','/detalhamento','/people','/analytics','/settings']) {
    assert.ok(header.includes(route), `Shared route label remains: ${route}`);
  }
  for (const action of ['data-push-center-open', 'toggleDarkMode()', 'class="ap-desktop-user"', 'class="ap-desktop-month-nav"']) {
    assert.ok(header.includes(action), `Desktop action preserved: ${action}`);
  }
});

test('8.0.38: header title is vertically centered without changing toolbar placement', () => {
  assert.match(rebrand, /\.ap-desktop-context \{ display: flex; align-items: center; align-self: stretch; min-width: 0; \}/);
  assert.match(rebrand, /\.op-desktop-v2-topbar\s*\{[\s\S]*?justify-content: space-between;/);
  assert.match(rebrand, /\.op-desktop-v2-topbar__actions \{ display: flex; align-items: center;/);
  assert.doesNotMatch(rebrand, /\.ap-desktop-context > span/);
});

test('8.0.38: physical-card chip is centered and number separated below only on opted-in faces', () => {
  assert.match(css, /\.op-credit-card-front--enlarged-logos \.op-credit-card-chip\{top:50%\}/);
  assert.match(css, /\.op-credit-card-front--enlarged-logos \.op-credit-card-number\{position:absolute;left:1\.45rem;right:1\.45rem;top:calc\(50% \+ 1\.175rem \+ \.55rem\);margin:0;padding:0;line-height:1\.2\}/);
  assert.match(css, /body\[data-op-desktop-ui="v2"\] \.op-credit-card-front--enlarged-logos \.op-credit-card-chip \{top:50%\}/);
  assert.match(css, /body\[data-op-desktop-ui="v2"\] \.op-credit-card-front--enlarged-logos \.op-credit-card-bottomline \{margin-top:auto\}/);
  assert.match(css, /\.op-credit-card-chip\{position:absolute;left:1\.45rem;top:47%/); // Technical views still use base chip.
});

test('8.0.38: mobile/intermediate number, holder and card network have dedicated collision safeguards', () => {
  assert.match(css, /@media \(min-width:481px\) and \(max-width:1179px\)/);
  assert.match(css, /\.op-credit-card-front--enlarged-logos \.op-credit-card-bottomline > \.min-w-0\{transform:translateY\(\.875rem\)\}/);
  assert.match(css, /@media \(max-width:340px\)/);
  assert.match(css, /\.op-credit-card-front--enlarged-logos \.op-credit-card-holder\{font-size:\.67rem/);
  assert.match(css, /\.op-credit-card-front--enlarged-logos \.op-credit-card-source\{margin-top:\.13rem/);
});

test('8.0.40: physical card geometry is also used in Pluggy account management', () => {
  const front = read('views/partials/credit-card-front.ejs');
  assert.match(front, /op-credit-card-front--enlarged-logos/);
  assert.match(front, /class="op-credit-card-chip"/);
  assert.match(front, /class="op-credit-card-number"/);
  assert.match(read('views/cards.ejs'), /enlargedLogos: true/);
  // /geral usa linhas compactas no novo conceito; mantém as bandeiras reais em vez da face de cartão.
  assert.match(read('views/partials/geral-card-rows.ejs'), /getCardBrandMeta/);
  assert.match(read('views/partials/geral-card-rows.ejs'), /brand\.asset/);
  assert.match(read('views/pluggy-account.ejs'), /enlargedLogos: true/);
});

test('8.0.38: version and cache keys are in sync', () => {
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  const sw = read('public/sw.js');
  assert.equal(pkg.version, '8.0.50');
  assert.equal(lock.version, '8.0.50');
  assert.equal(lock.packages[''].version, '8.0.50');
  assert.match(sw, /acerttapay-static-v8\.0\.50-settings-prototype-complete1/);
  assert.match(sw, /acerttapay-runtime-v8\.0\.50-settings-prototype-complete1/);
});
