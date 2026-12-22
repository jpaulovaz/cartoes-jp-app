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





test('8.0.84 replaces the historical fixed-layout hash with the approved functional reference', () => {
  assert.match(bank, /Contas e movimenta/);
  assert.match(bank, /data-bank-account-v2/);
  assert.match(bank, /ap-bank-kpi--featured/);
  assert.match(bank, /ap-bank-account-scope/);
  assert.match(bank, /bankCSRF/);
  assert.match(bank, /isAllAccountsSelected/);
  assert.match(bank, /bank.positionAfterCardsCents/);
  assert.match(bank, /bank.futurePending/);
  assert.match(bank, /bank.grouped/);
  assert.doesNotMatch(bank, /ap-ui-screen|ap-ui-card/);
});

test('7.16.1 keeps the extracted design system on other routes without reaching the bank reference', () => {


  assert.doesNotMatch(design, /body\.op-design-v716\s+\.ap-bank/);


  assert.match(design, /body\.op-design-v716 \.ap-ui-screen :where\([\s\S]*\.ap-bank-kpi/);


  for (const rel of ['views/detalhamento.ejs', 'views/month.ejs', 'views/people.ejs', 'views/import.ejs']) {


    assert.match(read(rel), /ap-ui-screen/, `${rel} lost the consolidated visual scope`);


  }


});





test('7.16.1 rotates the PWA cache for the bank reference hotfix', () => {


  assert.match(sw, /acerttapay-static-v8\.0\.50-settings-prototype-complete1/);


  assert.match(sw, /acerttapay-runtime-v8\.0\.50-settings-prototype-complete1/);


});


