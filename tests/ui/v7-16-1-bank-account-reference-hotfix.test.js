'use strict';





const test = require('node:test');


const assert = require('node:assert/strict');


const fs = require('node:fs');


const path = require('node:path');


const crypto = require('node:crypto');





const root = path.resolve(__dirname, '../..');


const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');


const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');





const bank = read('views/bank-account.ejs');


const design = read('public/design-system.css');


const sw = read('public/sw.js');





test('8.0.85 retains the approved bank layout and core elements while moving titles inside cards', () => {
  assert.match(bank, /class="op-screen ap-bank-page mx-auto max-w-7xl space-y-4 pb-28" data-bank-account-v2/);
  assert.doesNotMatch(bank, /ap-ui-screen|ap-ui-card/);
  for (const icon of ['ap-bank-heading__icon','ap-bank-kpi__icon','ap-bank-account-logo']) assert.ok(bank.includes(icon), icon);
  for (const section of ['ap-bank-kpis','ap-bank-balance-grid','ap-bank-overview-grid','ap-bank-flow-kpis','ap-bank-account-summary']) assert.ok(bank.includes(section), section);
  assert.match(bank, /<article class="ap-bank-distribution op-surface-card">\s*<div class="ap-bank-section-title">/);
  assert.match(bank, /<article class="ap-bank-flow-card op-surface-card">\s*<div class="ap-bank-section-title/);
  assert.match(bank, /name="_csrf" value="<%= bankCSRF %>"/);
});

test('7.16.1 keeps the extracted design system on other routes without reaching the bank reference', () => {


  assert.doesNotMatch(design, /body\.op-design-v716\s+\.ap-bank/);


  assert.match(design, /body\.op-design-v716 \.ap-ui-screen :where\([\s\S]*\.ap-bank-kpi/);


  for (const rel of ['views/detalhamento.ejs', 'views/month.ejs', 'views/people.ejs', 'views/import.ejs']) {


    assert.match(read(rel), /ap-ui-screen/, `${rel} lost the consolidated visual scope`);


  }


});





test('7.16.1 rotates the PWA cache for the bank reference hotfix', () => {


  assert.match(sw, /acerttapay-static-v8\.0\.86-analytics-card-headings1/);


  assert.match(sw, /acerttapay-runtime-v8\.0\.86-analytics-card-headings1/);


});


