'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

test('7.12.5 aligns Pluggy invoice status with the left mobile content column', () => {
  const month = (read('views/month.ejs') + read('views/partials/month-ledger-rows.ejs'));
  assert.match(month, /op-month-pluggy-status mt-1 flex items-center justify-start/);
  assert.doesNotMatch(month, /op-month-pluggy-status[^"]*justify-end/);
  assert.match(month, /Fatura Aberta/);
  assert.match(month, /Fatura Fechada/);
});
