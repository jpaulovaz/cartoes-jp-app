'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const month = fs.readFileSync(path.join(root, 'views/month.ejs'), 'utf8');
const runtime = fs.readFileSync(path.join(root, 'server.runtime.js'), 'utf8');

for (const [name, text] of [['month', month]]) {
  for (const old of [
    'Edi\u00e7\u00e3o segura',
    'Esta edi\u00e7\u00e3o vale s\u00f3 para esta parcela.',
    'buildImpactPanel',
    'refreshEditInsights',
    'refreshEditPurchaseInsights'
  ]) {
    assert.ok(!text.includes(old), `${name}: painel explicativo antigo ainda presente: ${old}`);
  }
}
assert.match(month, /function buildEditPurchaseForm\(item\)/);
assert.match(month, /title: 'Editar compra'/);
assert.match(month, /if \(!item\.import_id && \(item\.has_future_installments \|\| item\.recurring_rule_id\)\)/);
assert.match(month, /resolveSelectionScope\(\[item\],/);
assert.match(month, /const payload = new URLSearchParams\(new FormData\(form\)\)/);
for (const field of ['date', 'card_id', 'amount', 'first_due', 'description', 'purchase_category_id']) {
  assert.ok(month.includes(`.name = '${field}'`), `month: campo faltando ${field}`);
}
assert.match(month, /syncFirstDueSuggestion\(\);/);
assert.match(month, /function openReadOnlyPurchaseDetails\(txnId\)/);
assert.match(month, /function buildEditPurchaseForm\(item\)/);
assert.match(month, /resolveSelectionScope\(items, /);
assert.match(month, /!item\.import_id && \(item\.has_future_installments \|\| item\.recurring_rule_id\)/);
assert.match(month, /resolveSelectionScope\(\[item\],/);
assert.match(month, /syncFirstDueSuggestion\(\);/);
assert.ok(!fs.existsSync(path.join(root, 'views/txn.ejs')));
assert.match(runtime, /app\.post\("\/txn\/:id\/edit"/);
assert.ok(!month.includes('const insightsStack ='));
assert.ok(!month.includes('subtitle: item.recurring_rule_id'));

assert.match(runtime, /const applyScope = Number\(txn\.import_id \|\| 0\) > 0\s*\? 'single'/);
assert.match(runtime, /isMonthClosed\(userId, txn\.month, txn\.year\)/);
console.log('OK - modal simplificado; campos, escopo por parcela e protecoes mantidos.');
