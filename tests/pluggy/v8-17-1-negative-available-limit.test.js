'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createCardsService} = require('../../src/services/cards.service');

function cardWithLimits(totalCents, availableCents, linked=true) {
  const repo = {getCardsForPage: () => [{
    id: 17, user_id: 1, name: 'Cartão de teste', active: 1,
    pluggy_linked: linked, credit_limit_cents: totalCents,
    available_credit_limit_cents: availableCents,
    effective_last4: '0000', close_day: 30, due_day: 11
  }]};
  return createCardsService({repository:repo}).getCardsPage(1).cards[0];
}

test('8.17.1: negative available limit is preserved, with true utilization above 100%', () => {
  const card = cardWithLimits(1000000, -52500);
  assert.equal(card.credit_limit_complete, true);
  assert.equal(card.credit_limit_inconsistent, false);
  assert.equal(card.credit_available_negative, true);
  assert.equal(card.credit_limit_exceeded, true);
  assert.match(card.credit_total_label, /10\.000,00/);
  assert.match(card.available_limit_label, /-R\$\s*525,00/);
  assert.match(card.credit_used_label, /10\.525,00/);
  assert.match(card.credit_limit_overage_label, /525,00/);
  assert.equal(card.credit_used_percent, 105.25);
  assert.equal(card.credit_used_bar_percent, 100);
});

test('8.17.1: normal linked limit keeps proportional green bar and prior values', () => {
  const card = cardWithLimits(1000000, 350000);
  assert.equal(card.credit_used_percent, 65);
  assert.equal(card.credit_used_bar_percent, 65);
  assert.equal(card.credit_limit_exceeded, false);
  assert.equal(card.credit_available_negative, false);
  assert.equal(card.credit_limit_overage_label, '');
  assert.match(card.credit_used_label, /6\.500,00/);
  assert.match(card.available_limit_label, /3\.500,00/);
});

test('8.17.1: absent limit stays unknown, not a fabricated zero or utilization', () => {
  const card = cardWithLimits(null, -52500);
  assert.equal(card.credit_limit_complete, false);
  assert.equal(card.credit_used_percent, null);
  assert.equal(card.credit_used_bar_percent, null);
  assert.equal(card.credit_used_label, '');
  assert.equal(card.credit_total_label, '');
  assert.equal(card.credit_available_negative, true);
  assert.match(card.available_limit_label, /-R\$\s*525,00/);
});

test('8.17.1: no available limit stays partial; card without Pluggy does not show limits', () => {
  const partial = cardWithLimits(1000000, null);
  assert.equal(partial.credit_limit_complete, false);
  assert.equal(partial.credit_used_label, '');
  assert.equal(partial.available_limit_label, '');
  assert.equal(partial.credit_used_bar_percent, null);
  const local = cardWithLimits(1000000, -52500, false);
  assert.equal(local.credit_limit_complete, false);
  assert.equal(local.credit_available_negative, false);
  assert.equal(local.available_limit_label, '');
});

test('8.17.1: zero total with negative available fills bar without infinite or fake percent', () => {
  const card = cardWithLimits(0, -52500);
  assert.equal(card.credit_limit_complete, true);
  assert.equal(card.credit_limit_exceeded, true);
  assert.equal(card.credit_used_percent, null);
  assert.equal(card.credit_used_bar_percent, 100);
  assert.match(card.credit_used_label, /525,00/);
  assert.match(card.credit_total_label, /0,00/);
  const zero = cardWithLimits(0, 0);
  assert.equal(zero.credit_used_percent, 0);
  assert.equal(zero.credit_used_bar_percent, 0);
  assert.equal(zero.credit_limit_exceeded, false);
});

test('8.17.1: impossible available amount or unsafe cent difference is never used', () => {
  const mismatched = cardWithLimits(1000000, 1250000);
  assert.equal(mismatched.credit_limit_inconsistent, true);
  assert.equal(mismatched.credit_limit_complete, false);
  assert.equal(mismatched.credit_used_bar_percent, null);
  assert.equal(mismatched.credit_used_label, '');
  const unsafe = cardWithLimits(Number.MAX_SAFE_INTEGER, -Number.MAX_SAFE_INTEGER);
  assert.equal(unsafe.credit_limit_inconsistent, true);
  assert.equal(unsafe.credit_limit_complete, false);
  assert.equal(unsafe.credit_used_label, '');
});

test('8.17.1: view caps CSS width, shows overage, and marks negative available in both themes', () => {
  const root=path.join(__dirname,'..','..');
  const view=fs.readFileSync(path.join(root,'views/cards.ejs'),'utf8');
  const css=fs.readFileSync(path.join(root,'public/cards-wallet.css'),'utf8');
  const sw=fs.readFileSync(path.join(root,'public/sw.js'),'utf8');
  const head=fs.readFileSync(path.join(root,'views/partials/header.ejs'),'utf8');
  assert.match(view, /style="width:<%= c\.credit_used_bar_percent %>%"/);
  assert.doesNotMatch(view, /style="width:<%= c\.credit_used_percent %>%"/);
  assert.match(view, /credit_available_negative/);
  assert.match(view, /credit_limit_exceeded/);
  assert.match(view, /Limite excedido em/);
  assert.match(css, /\.ap-wallet-limit\.is-exceeded \.ap-wallet-limit-track>span\{background:var\(--ap-danger\)\}/);
  assert.match(css, /\.ap-wallet-limit-available\.is-negative\{color:var\(--ap-danger\)\}/);
  // Verify the active bundle version (also after subsequent compatible releases).
  const version = require('../../package.json').pwaAssetVersion;
  assert.ok(sw.includes(`acerttapay-static-v${version}-interface`));
  assert.ok(sw.includes(`/cards-wallet.css?v=${version}`));
  assert.ok(head.includes(`/cards-wallet.css?v=${version}`));
});
