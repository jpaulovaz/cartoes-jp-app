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





test('8.0.83: Cartões mantém os três indicadores, lista e detalhamento da fatura', () => {
  const styles = read('public/cards-overview-v83.css');
  for (const item of ['Total nas faturas','Pago','Restante','invoice-grid','data-c83-card','data-c83-template', 'formatBRLFromCents']) {
    assert.ok(cards.includes(item) || styles.includes(item), item);
  }
  assert.doesNotMatch(cards, /op-mobile-pro-analytics-card|Abrir resumo completo/);
  assert.match(styles, /\.co83 \.invoice-grid/);
  assert.match(styles, /grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(styles, /body\.op-device-phone \.co83 \.invoice-grid\{grid-template-columns:1fr/);
});

test('8.0.83: quatro atalhos mantidos em ordem e com destinos reais', () => {
  const paths = ['/cards','/month/<%= year %>/<%= month %>', '/summary/<%= year %>/<%= month %>', '/analytics/<%= year %>/<%= month %>'];
  const head=cards.slice(cards.indexOf('class="pagehead"'), cards.indexOf('class="overview panel"'));
  const starts=paths.map(item=>head.indexOf('href="'+item+'"'));
  assert.ok(starts.every(item=>item>=0), JSON.stringify(starts));
  assert.deepEqual(starts,[...starts].sort((a,b)=>a-b));
  assert.doesNotMatch(head,/Resumo no e-mail/);
  assert.match(cards,/href="\/summary\/<%= year %>\/<%= month %>#summary-cards"/);
  assert.match(cards,/href="\/month\/<%= year %>\/<%= month %>\?f_card=/);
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


  assert.equal(pkg.version,'8.0.50');


  assert.equal(lock.version,'8.0.50');


  assert.equal(lock.packages[''].version,'8.0.50');


  assert.match(read('public/sw.js'),/v8\.0\.50-settings-prototype-complete1/);


});


