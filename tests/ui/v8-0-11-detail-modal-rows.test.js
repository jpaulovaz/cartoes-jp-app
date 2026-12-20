'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const detail = read('views/detalhamento.ejs');
const css = read('public/rebrand.css');

function part(from, until) {
  const first = detail.indexOf(from);
  const last = detail.indexOf(until, first + from.length);
  assert.ok(first !== -1 && last > first, `${from}: missing JS region`);
  return detail.slice(first, last);
}

// Minimal DOM-like inputs for verifying the actual event handler in isolation.
function draft(source = '', date = '2026-12-19', amount = '0,00') {
  const field = (value) => ({ value, focused: false, focus() { this.focused = true; } });
  const fields = {
    '[data-variable-item-source]': field(source),
    '[data-variable-item-date]': field(date),
    '[data-variable-item-amount]': field(amount)
  };
  return {
    dataset: { variableItemNew: '1' }, fields,
    querySelector: (selector) => fields[selector] || null,
    scrollIntoView() { this.scrolled = true; }
  };
}

const toCents = (value) => Math.round(Number(String(value || '0').replace(/\./g, '').replace(',', '.')) * 100) || 0;

test('8.0.11: hidden inputs, views, actions and pencils have an explicit CSS precedence fix', () => {
  const section = css.slice(css.indexOf('/* Hidden must win over authored input/view/button display rules'));
  for (const selector of [
    '.ap-dashboard-variable-inline > input[hidden]',
    '.ap-dashboard-variable-view[hidden]',
    '.ap-dashboard-variable-edit-actions[hidden]',
    '.ap-dashboard-pencil[hidden]',
    '[data-variable-item-remove][hidden]'
  ]) assert.ok(section.includes(selector), `Missing [hidden] treatment: ${selector}`);
  assert.match(section, /\[data-variable-item-remove\]\[hidden\] \{ display: none; \}/);
  assert.ok(css.indexOf('/* Hidden must win') > css.lastIndexOf('.ap-dashboard-finance-modal input:is([type="date"],[type="text"],[type="number"])'));
  assert.ok(css.indexOf('/* Hidden must win') > css.lastIndexOf('.ap-dashboard-variable-view { display: flex'));
  assert.doesNotMatch(section.slice(0, section.indexOf('/* A new item')), /!important/);
});

test('8.0.11: each saved row swaps between the same field view and inline editor', () => {
  assert.match(detail, /function decorateVariableField\(input, kind\) \{\s+if \(!input \|\| isDraft\) return;/);
  assert.match(detail, /input\.before\(holder\);\s+holder\.append\(view, input, actions\);/);
  assert.match(detail, /const display = \(\) => \{[\s\S]*?input\.hidden = true;\s+actions\.hidden = true;\s+view\.hidden = false;/);
  assert.match(detail, /pencil\.addEventListener\('click',[\s\S]*?view\.hidden = true;\s+input\.hidden = false;\s+actions\.hidden = false;/);
  assert.match(detail, /cancel\.addEventListener\('click', \(\) => \{\s+input\.value = initialValue;\s+display\(\);/);
  assert.match(detail, /decorateVariableField\(dateInput, 'date'\);/);
  assert.match(detail, /decorateVariableField\(amountInput, 'amount'\);/);
  assert.match(detail, /pencil\.hidden = financeModalState\.readOnly;/);
});

test('8.0.11: new row is one editable draft, zeroed and not saved by its own button', () => {
  const source = part('function createVariableItemRow(item = {})', 'function syncVariableEmptyState()');
  assert.match(source, /const isDraft = !\(item\.id \|\| item\.item_id\);/);
  assert.match(source, /row\.dataset\.variableItemNew = isDraft \? '1' : '0';/);
  assert.match(source, /row\.insertBefore\(draftTitle, row\.querySelector\('\.grid'\)\);/);
  assert.match(source, /dateInput\.value = item\.item_date \|\| item\.date \|\| getDefaultItemDate\(\)/);
  assert.match(source, /moneyMask\.formatFromCents\(Number\(item\.amount_cents \|\| item\.amountCents \|\| 0\)\)/);
  assert.match(source, /sourceInput\.value = item\.item_source \|\| item\.source \|\| '';/);
  assert.match(source, /removeButton\.textContent = isDraft \? 'Descartar' : 'Remover';/);
  assert.match(source, /removeButton\.addEventListener\('click', \(\) => \{\s+row\.remove\(\);/);
  assert.doesNotMatch(source, /fetchJson\(|\/finances\/add-row|location\.reload/);
});

test('8.0.11: clicking add focuses draft and does not create another incomplete line', () => {
  const src = part('financeRefs.addItemButton?.addEventListener(\'click\'', 'financeRefs.saveButton?.addEventListener');
  const rows = [];
  const messages = [];
  const callbacks = {};
  const refs = {
    addItemButton: { addEventListener(name, callback) { callbacks[name] = callback; } },
    itemsList: {
      querySelectorAll(selector) { assert.equal(selector, '[data-variable-item-row][data-variable-item-new="1"]'); return rows; },
      appendChild(node) { rows.push(node); }
    }
  };
  let previewCalls = 0;
  vm.runInNewContext(src, {
    financeRefs: refs,
    financeModalState: { readOnly: false },
    getMoneyMaskApi: () => ({ toCents }),
    createVariableItemRow: () => draft(),
    detailToast: (...args) => messages.push(args),
    syncVariableEmptyState() {},
    refreshFinanceTotalPreview() { previewCalls++; }
  });
  callbacks.click();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].fields['[data-variable-item-source]'].focused, true);
  rows[0].fields['[data-variable-item-source]'].focused = false;
  callbacks.click();
  assert.equal(rows.length, 1);
  assert.equal(messages.length, 1);
  assert.equal(rows[0].fields['[data-variable-item-source]'].focused, true);
  rows[0].fields['[data-variable-item-source]'].value = 'Entrada extra';
  rows[0].fields['[data-variable-item-amount]'].value = '20,00';
  callbacks.click();
  assert.equal(rows.length, 2);
  assert.equal(previewCalls, 2);
});

test('8.0.11: zero and incomplete draft cannot pass the final save validation', () => {
  const src = part('function readVariableItems({ validate = false } = {})', 'function refreshFinanceTotalPreview()');
  const node = (value) => ({ value });
  const row = {
    fields: {
      '[data-variable-item-id]': node(''),
      '[data-variable-item-date]': node('2026-12-19'),
      '[data-variable-item-source]': node(''),
      '[data-variable-item-amount]': node('0,00'),
      '[data-variable-item-paid]': { checked: false }
    },
    querySelector(selector) { return this.fields[selector]; }
  };
  const context = { financeRefs: { itemsList: { querySelectorAll: () => [row] } }, getMoneyMaskApi: () => ({ toCents }) };
  vm.runInNewContext(src, context);
  assert.throws(() => vm.runInNewContext('readVariableItems({validate:true})', context), /preencha data, origem e valor/i);
  row.fields['[data-variable-item-source]'].value = 'Almoco';
  assert.throws(() => vm.runInNewContext('readVariableItems({validate:true})', context), /preencha data, origem e valor/i);
  row.fields['[data-variable-item-amount]'].value = '15,99';
  const items = vm.runInNewContext('readVariableItems({validate:true})', context);
  assert.equal(items.length, 1);
  assert.equal(items[0].amount_cents, 1599);
  assert.equal(items[0].item_source, 'Almoco');
});

test('8.0.11: month lock and endpoint paths remain intact under forward-name review', () => {
  assert.match(detail, /financeModalState\.readOnly \|\| !financeRefs\.itemsList/);
  assert.match(detail, /removeButton\.hidden = financeModalState\.readOnly;/);
  assert.match(detail, /if \(financeModalState\.readOnly\) return;/);
  assert.match(detail, /readVariableItems\(\{ validate: true \}\)/);
  assert.match(detail, /submitFinanceWithNameReview\(`\/finances\/variable\/\$\{financeModalState\.financeId\}`/);
  assert.match(detail, /location\.reload\(\);/);
  assert.match(detail, /data-variable-item-paid/);
  assert.equal(JSON.parse(read('package.json')).version, '8.0.35');
  assert.equal(JSON.parse(read('package-lock.json')).packages[''].version, '8.0.35');
  assert.match(read('public/sw.js'), /v8\.0\.35-global-rich-select1/);
});

test('8.0.11: embedded JavaScript still parses after server-side expressions are substituted', () => {
  const inline = detail.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(inline, 'inline script not found');
  const js = inline[1].replace(/<%[-=]?[\s\S]*?%>/g, '0');
  assert.doesNotThrow(() => new vm.Script(js));
});
