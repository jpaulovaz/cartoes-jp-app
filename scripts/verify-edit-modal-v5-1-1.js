'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const month = fs.readFileSync(path.join(root, 'views/month.ejs'), 'utf8');
const detail = fs.readFileSync(path.join(root, 'views/txn.ejs'), 'utf8');
const runtime = fs.readFileSync(path.join(root, 'server.runtime.js'), 'utf8');

for (const [name, text] of [['month', month], ['txn', detail]]) {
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
  assert.ok(detail.includes(`name="${field}"`), `txn: campo faltando ${field}`);
}
assert.match(month, /syncFirstDueSuggestion\(\);/);
assert.match(detail, /id="txn-edit-form"/);
assert.match(detail, /data-edit-txn-submit/);
assert.match(detail, /data-installment-scope-form="delete"/);
assert.match(detail, /!txn\.import_id && \(hasFutureInstallments \|\| txn\.recurring_rule_id\)/);
assert.match(detail, /scope = await window\.resolveInstallmentScope\(editForm,/);
assert.match(detail, /syncSuggestedDue\(\);/);
assert.ok(!detail.includes('id="txn-edit-summary"'));
assert.ok(!detail.includes('id="txn-edit-insights"'));
assert.ok(!month.includes('const insightsStack ='));
assert.ok(!month.includes('subtitle: item.recurring_rule_id'));
assert.ok(!detail.includes('Sem excluir e lan\u00e7ar de novo, ufa.'));
assert.match(runtime, /const applyScope = Number\(txn\.import_id \|\| 0\) > 0\s*\? 'single'/);
assert.match(runtime, /isMonthClosed\(userId, txn\.month, txn\.year\)/);
console.log('OK - modal simplificado; campos, escopo por parcela e protecoes mantidos.');
