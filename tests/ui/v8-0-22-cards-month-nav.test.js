'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const cards = read('views/cards-overview.ejs');
const month = read('views/month.ejs');
const css = read('public/app.css');

test('8.0.22: cards overview removes only the redundant analytics card; financial amounts and invoices stay', () => {
  assert.doesNotMatch(cards, /op-mobile-pro-analytics-card|op-mobile-pro-analytics-grid|Resumo do período|Abrir resumo completo/);
  for (const text of ['op-mobile-pro-balance-card', 'Total nas faturas', 'op-mobile-pro-card-list', 'op-mobile-pro-invoice', 'formatBRLFromCents(totals.total)', 'formatBRLFromCents(totals.paid)', 'formatBRLFromCents(totals.remaining)']) assert.ok(cards.includes(text), text);
});

test('8.0.22: four card shortcuts in correct priority and with canonical month links', () => {
  const header = cards.slice(cards.indexOf('op-cards-overview-head'), cards.indexOf('<section class="op-mobile-pro-balance-card'));
  assert.ok(header.length > 0);
  assert.equal((header.match(/op-cards-overview-link/g)||[]).length, 4);
  const links = [...header.matchAll(/<a href="([^"]+)"[^>]*op-cards-overview-link[^>]*>[\s\S]*?<span>([^<]+)<\/span>\s*<\/a>/g)].map(m=>({url:m[1],label:m[2]}));
  assert.deepEqual(links,[
    {url:'/cards',label:'Gerenciar Cartões'},
    {url:'/month/<%= year %>/<%= month %>',label:'Compras'},
    {url:'/summary/<%= year %>/<%= month %>',label:'Resumo'},
    {url:'/analytics/<%= year %>/<%= month %>',label:'Análises'}
  ]);
  assert.doesNotMatch(header,/Resumo no e-mail|op-mobile-pro-quiet-action/);
  assert.match(css,/\.op-screen--cards-overview \.op-cards-overview-quick-grid[\s\S]*?grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(css,/body\.op-mobile-pro-v72 \.op-screen--cards-overview \.op-cards-overview-quick-grid/);
});

test('8.0.22: only one desktop Nova compra in ledger, before batch; mobile plus untouched', () => {
  const hero = month.slice(month.indexOf('op-month-hero-actions--grid'),month.indexOf('<section class="op-mobile-pro-purchases"'));
  assert.doesNotMatch(hero,/Nova compra|data-manual-modal-open/);
  const ledger = month.slice(month.indexOf('op-month-ledger-actions'),month.indexOf('<div class="op-month-ledger-card'));
  assert.ok(ledger.indexOf('Nova compra') < ledger.indexOf('Selecionar em lote'));
  assert.equal((ledger.match(/data-manual-modal-open/g)||[]).length,1);
  assert.match(ledger,/if \(isClosed\)[\s\S]*?disabled[\s\S]*?Nova compra/);
  assert.match(ledger,/if \(!isClosed\)[\s\S]*?monthEnterSelectionBtn/);
  assert.equal((month.match(/id="monthEnterSelectionBtn"/g)||[]).length,1);
  assert.match(month,/op-mobile-pro-add" data-manual-modal-open aria-label="Nova compra"/);
  assert.match(css,/body\.op-mobile-pro-v72 \.op-month-screen-v5 \.op-month-ledger-new-purchase \{ display: none; \}/);
});

test('8.0.22: version/cache synced with no schema or financial change', () => {
  const pkg=JSON.parse(read('package.json'));
  const lock=JSON.parse(read('package-lock.json'));
  assert.equal(pkg.version,'8.0.35');
  assert.equal(lock.version,'8.0.35');
  assert.equal(lock.packages[''].version,'8.0.35');
  assert.match(read('public/sw.js'),/v8\.0\.35-global-rich-select1/);
});
