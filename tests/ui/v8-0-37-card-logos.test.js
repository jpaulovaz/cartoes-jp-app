'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const front = read('views/partials/credit-card-front.ejs');
const cards = read('views/cards.ejs');
const geral = read('views/partials/geral-month-card.ejs');
const account = read('views/pluggy-account.ejs');
const css = read('public/app.css');

test('8.0.40: Pluggy account management also opts in to the approved enlarged card-face logos', () => {
  assert.match(front, /typeof enlargedLogos !== 'undefined' && !!enlargedLogos/);
  assert.match(front, /cardFaceEnlargedLogos \? 'op-credit-card-front--enlarged-logos' : ''/);
  assert.match(cards, /include\("partials\/credit-card-front", \{ c, editable: true, enlargedLogos: true \}\)/);
  const rows = read('views/partials/geral-card-rows.ejs');
  assert.match(rows, /getCardBrandMeta\(card\.display_brand/);
  assert.match(rows, /<img src="<%= brand\.asset %>" alt="<%= brand\.label %>"/);
  assert.match(account, /include\("partials\/credit-card-front", \{ c: pluggyVisualCard, editable: false, enlargedLogos: true \}\)/);
  assert.match(account, /ap-of-account-head-logos/);
});

test('8.0.37: Pluggy institution logo has transparent backdrop and no white plate only when opted-in', () => {
  assert.match(css, /\.op-credit-card-front--enlarged-logos \.op-credit-card-institution-logo\{width:4\.5rem;height:4\.5rem;flex:0 0 4\.5rem;border-radius:0;background:transparent;padding:0;box-shadow:none\}/);
  assert.match(css, /\.op-credit-card-front--enlarged-logos \.op-credit-card-institution-logo img\{display:block\}/);
  assert.match(css, /\.op-credit-card-institution-logo\{width:3\.05rem;height:3\.05rem;[^\n]*background:rgba\(255,255,255,\.95\)/);
  assert.match(front, /<img src="<%= cardFace\.pluggy_logo_path %>" alt="" loading="lazy">/);
  assert.match(front, /<img src="<%= cardFaceBrandMeta\.asset %>"/);
});

test('8.0.37: logos double real visual size with mobile and compact desktop limits', () => {
  assert.match(css, /\.op-credit-card-front--enlarged-logos \.op-credit-card-brand\{max-width:9rem;max-height:4\.4rem\}/);
  assert.match(css, /\.op-credit-card-front--enlarged-logos \.op-credit-card-brand\{max-width:7\.3rem;max-height:3\.5rem\}/);
  assert.match(css, /body\[data-op-desktop-ui="v2"\] \.op-credit-card-front--enlarged-logos \.op-credit-card-brand \{max-width:7\.2rem;max-height:3\.5rem\}/);
  assert.match(css, /\.op-credit-card-front--enlarged-logos \.op-credit-card-institution-logo\{width:3\.3rem;height:3\.3rem;flex-basis:3\.3rem\}/);
  assert.match(css, /\.op-credit-card-front--enlarged-logos \.op-credit-card-holder\{white-space:normal;overflow-wrap:anywhere;line-height:1\.15\}/);
  assert.match(css, /\.op-credit-card-front--enlarged-logos \.op-credit-card-institution-logo\{width:3\.62rem;height:3\.62rem;flex-basis:3\.62rem;border-radius:0;padding:0\}/);
});

test('8.0.37: no change in financial card data or card edit workflow', () => {
  for (const attr of ['cardFace.masked_number', 'cardFace.holder_name', 'cardFace.pluggy_linked', 'data-card-flip-open', 'op-credit-card-chip']) {
    assert.ok(front.includes(attr), `Original card data preserved: ${attr}`);
  }
  assert.ok(cards.includes('/cards/<%= c.id %>/update'));
  assert.ok(read('views/partials/geral-card-rows.ejs').includes('card.import_total')); 
});

test('8.0.37: package, lock and PWA cache are synchronized without new runtime dependencies', () => {
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  const sw = read('public/sw.js');
  assert.equal(pkg.version, '8.0.50');
  assert.equal(lock.version, '8.0.50');
  assert.equal(lock.packages[''].version, '8.0.50');
  assert.equal(pkg.dependencies.ejs, '^3.1.10');
  assert.match(sw, /acerttapay-static-v8\.0\.50-settings-prototype-complete1/);
  assert.match(sw, /acerttapay-runtime-v8\.0\.50-settings-prototype-complete1/);
});
