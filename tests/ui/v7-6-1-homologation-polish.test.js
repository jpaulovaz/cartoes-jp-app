'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const css = read('public/rebrand.css');
const appCss = read('public/app.css');
const detail = read('views/detalhamento.ejs');
const month = read('views/month.ejs');
const people = read('views/people.ejs');
const settings = read('views/partials/settings/profile-section.ejs');
const pluggyAccount = read('views/pluggy-account.ejs');
const sw = read('public/sw.js');

test('7.6.1 removes the remaining legacy fills from detail section headings', () => {
  assert.doesNotMatch(detail, /op-detalhamento-panel-head[^\n]*bg-ap-/);
  assert.doesNotMatch(detail, /ap-section-block__head[^\n]*bg-ap-neutral-/);
  assert.match(css, /op-detalhamento-finance-card \.op-detalhamento-panel-head,[\s\S]*?background:\s*transparent\s*!important;/);
  assert.match(appCss, /\.op-detalhamento-finance-card \.op-detalhamento-panel-head\s*\{[\s\S]*?background:\s*transparent\s*!important;[\s\S]*?border-bottom:\s*0\s*!important;/);
});

test('7.6.1 keeps the month heading outside the table surface without gradient residue', () => {
  assert.match(month, /class="op-month-ledger-section ap-section-block"/);
  assert.match(month, /class="op-month-ledger-head ap-section-block__head"/);
  assert.match(month, /class="op-month-ledger-card ap-section-block__surface"/);
  assert.ok(month.indexOf('op-month-ledger-head ap-section-block__head') < month.indexOf('op-month-ledger-card ap-section-block__surface'));
  assert.doesNotMatch(month, /op-month-ledger-section[^\n]*(?:bg-white|shadow-sm|border-ap-neutral)/);
  assert.doesNotMatch(appCss, /op-month-screen-v5 \.op-month-ledger-head\s*\{[^}]*linear-gradient/);
  assert.match(css, /op-month-screen-v5 \.op-month-ledger-head[\s\S]*?background-image:\s*none\s*!important;/);
});

test('Minha Rede retains global desktop/mobile navigation and uses compact filters', () => {
  const peopleCss = read('public/people-social.css');
  const header = read('views/partials/header.ejs');
  const footer = read('views/partials/footer.ejs');
  const list = read('views/partials/people/network-list-section.ejs');
  assert.match(people, /include\("partials\/header"/);
  assert.match(people, /include\("partials\/footer"\)/);
  assert.match(header, /href: '\/people'/);
  assert.match(footer, /href="\/people"/);
  assert.match(list, /data-network-filter="all"/);
  assert.match(list, /data-network-filter="friend"/);
  assert.match(peopleCss, /@container \(min-width:310px\)/);
  assert.match(peopleCss, /@container \(min-width:1100px\)/);
});

test('7.6.1 lets settings cards use the page width and reorganizes profile fields only on large screens', () => {
  assert.match(settings, /op-settings-identity-fields grid gap-4/);
  assert.match(settings, /op-settings-identity-field--phone/);
  assert.match(settings, /op-settings-identity-field--email/);
  assert.match(css, /op-device-large \.op-settings-content\s*\{[\s\S]*?max-width:\s*none\s*!important;/);
  assert.match(css, /op-device-large \.op-settings-content > :is\(section,form\)\[id\][\s\S]*?max-width:\s*none\s*!important;/);
  assert.match(css, /@media \(min-width:\s*1180px\)[\s\S]*?op-settings-identity-fields[\s\S]*?grid-template-columns:/);
  assert.doesNotMatch(css, /op-device-phone \.op-settings-identity-fields[^}]*grid-template-columns/);
});

test('7.6.1 renders Pluggy endings with the same physical credit-card front and preserves review controls', () => {
  assert.match(pluggyAccount, /const pluggyVisualCard=\{/);
  assert.match(pluggyAccount, /include\("partials\/credit-card-front", \{ c: pluggyVisualCard, editable: false \}\)/);
  assert.match(pluggyAccount, /masked_number:'XXXX XXXX XXXX '\+e\.last4/);
  assert.match(pluggyAccount, /pluggy_logo_path:itemBase\+'\/logo'/);
  assert.match(pluggyAccount, /class="op-pluggy-ending-controls space-y-3"/);
  for (const marker of ['data-pluggy-classification', 'data-pluggy-person', 'possibleAdministrative', '<summary class="cursor-pointer font-semibold">Detalhes</summary>']) {
    assert.ok(pluggyAccount.includes(marker), `Pluggy review control lost: ${marker}`);
  }
  assert.doesNotMatch(pluggyAccount, /<article class="op-wallet-card[^\n]*data-pluggy-ending-card/);
});

test('current release rotates PWA cache after homologation polish', () => {
  assert.match(sw, /acerttapay-static-v8\.0\.35-global-rich-select1/);
  assert.match(sw, /acerttapay-runtime-v8\.0\.35-global-rich-select1/);
});
