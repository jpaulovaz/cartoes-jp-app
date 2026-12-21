'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const page = read('views/month.ejs');
const css = read('public/app.css');

test('8.0.69: desktop tem quatro atalhos e acoes em destaque sem duplicar o fluxo de compra', () => {
  const start = page.indexOf('op-month-concept-hero');
  const end = page.indexOf('<section class="op-month-concept-desktop-kpis"', start);
  const hero = page.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(hero,/op-month-concept-quick/);
  const quick = hero.slice(hero.indexOf('<nav class="op-month-concept-quick"'));
  assert.equal((quick.match(/<a href="\/(?:summary|analytics|import|month)/g)||[]).length,4);
  assert.match(hero,/data-manual-modal-open/);
  assert.match(hero,/data-month-batch-proxy/);
  assert.match(page,/op-month-ledger-actions[\s\S]*?data-manual-modal-open/);
  assert.match(page,/id="monthEnterSelectionBtn"/);
  assert.match(read('public/month-concept.css'),/op-month-concept-kpis/);
});

test('8.0.21: mobile shortcuts are reachable and recurring overview comes before search, with one real dialog', () => {
  const mobile = page.slice(page.indexOf('<section class="op-mobile-pro-purchases"'),page.indexOf('<!-- Componente compacto:'));
  assert.ok(mobile.indexOf('op-mobile-pro-pagehead') < mobile.indexOf('op-month-recurring-mobile-entry'));
  assert.ok(mobile.indexOf('op-month-recurring-mobile-entry') < mobile.indexOf('op-mobile-pro-search'));
  assert.match(mobile,/op-month-mobile-shortcuts/);
  assert.match(mobile,/href="\/summary\/<%= year %>\/<%= month %>"/);
  assert.match(mobile,/href="\/analytics\/<%= year %>\/<%= month %>"/);
  assert.match(mobile,/href="\/import"/);
  assert.match(mobile,/export\.csv/);
  assert.equal((page.match(/id="monthRecurringDialog"/g)||[]).length,1);
  assert.equal((page.match(/data-month-recurring-open/g)||[]).length,3); // two buttons plus JS selector
  assert.match(css,/body\.op-mobile-pro-v72 \.op-screen--month \.op-month-recurring-card \{ display: none;/);
});

test('8.0.21: monthly sharing batch stays read-only and does not change filters, export or selection', () => {
  const service = read('src/sharing/service.js');
  const repo = read('src/sharing/repository.js');
  const runtime = read('server.runtime.js');
  assert.match(service,/repo\.getSendCapabilityInputs\(ownerUserId, ids\)/);
  assert.match(repo,/function getSendCapabilityInputs\(ownerUserId, txnIds\)/);
  assert.doesNotMatch(repo.slice(repo.indexOf('function getSendCapabilityInputs'),repo.indexOf('function getPersonLink')),/INSERT INTO|UPDATE |DELETE FROM/);
  assert.match(runtime,/purchaseSharingService\.getSendCapabilities\(userId, txns\.map/);
  assert.match(page,/data-mobile-month-filter-toggle/);
  assert.match(page,/id="monthBulkShareBtn"/);
  assert.match(page,/export\.csv/);
});
