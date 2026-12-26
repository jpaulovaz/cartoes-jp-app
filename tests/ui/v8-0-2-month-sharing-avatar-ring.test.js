'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (relative) => fs.readFileSync(path.join(__dirname, '..', '..', relative), 'utf8');
const month = (read('views/month.ejs') + read('views/partials/month-ledger-rows.ejs'));
const css = read('public/app.css');

test('8.0.2: sharing delivery status circles double from 2px to 4px while neutral stays 2px', () => {
  const expression = month.match(/const deliveryBorderWidth\s*=\s*([^;]+);/);
  assert.ok(expression, 'status ring width must be selected explicitly');
  const widthFor = new Function('deliveryStatus', `return (${expression[1]});`);
  for (const status of ['red', 'yellow', 'green', 'purple']) {
    assert.equal(widthFor(status), 'border-4', `status ${status} should use a 4px border`);
  }
  assert.equal(widthFor('neutral'), 'border-2');
  assert.match(month, /rounded-full <%= deliveryBorderWidth %> <%= deliveryBorders\[deliveryStatus\] %>/);
  assert.match(month, /class="inline-flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full/);
  assert.match(month, /data-month-participant-avatars/);
  assert.match(month, /title="<%= participantTitle %>" aria-label="<%= participantTitle %>"/);
  assert.ok(css.includes('[data-month-participant-avatars] > span > span:first-child { width: 1.55rem !important; height: 1.55rem !important; }'), 'original mobile avatar geometry retained');
});

test('8.0.2: shared status semantics and bank account reference are unchanged', () => {
  for (const status of ['red', 'yellow', 'green', 'purple', 'neutral']) {
    assert.ok(month.includes(`${status}:`), `missing ${status} palette mapping`);
  }
  assert.ok(read('views/bank-account.ejs').includes('data-bank-account-v2'));
});
