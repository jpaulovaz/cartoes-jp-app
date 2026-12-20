'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const theme = read('public/rebrand.css');
const base = read('public/app.css');
const summary = read('views/summary.ejs');

test('7.4.1: faturas mobile apresentam valores acima e vencimento/pago na mesma linha', () => {
  assert.match(theme, /@media \(max-width: 767px\) \{[\s\S]*?grid-template-areas: "card card" "bill remaining" "due paid" !important/);
  for (const [position, area] of [[1, 'card'], [2, 'due'], [3, 'bill'], [4, 'paid'], [5, 'remaining']]) {
    assert.ok(theme.includes(`.op-summary-cards-table tbody td:nth-child(${position}) { grid-area: ${area}; }`));
  }
  assert.match(theme, /@media \(max-width: 359px\) \{[\s\S]*?grid-template-areas: "card card" "bill remaining" "due due" "paid paid" !important/);
});

test('8.0.3: data e valor pago preservam altura de edição e dica aparece somente ao editar', () => {
  assert.match(theme, /\.op-summary-cards-table tbody td:nth-child\(2\) \.op-summary-date-input,\s*body\.op-rebrand-v73 \.op-summary-cards-table tbody td:nth-child\(4\) \.op-summary-money-input \{[\s\S]*?height: 44px;[\s\S]*?min-height: 44px;[\s\S]*?font-size: 16px;/);
  assert.match(summary, /data-summary-edit-controls hidden/);
  assert.match(summary, /data-summary-edit-reset>Usar vencimento automático/);
  assert.match(summary, /name="override_due" type="date"/);
  assert.match(summary, /data-summary-card-due/);
  assert.match(summary, /name="paid" inputmode="numeric" type="text"/);
  assert.match(summary, /data-summary-card-paid/);
});

test('8.0.3: Total à esquerda e Já entrou/Restante à direita, sem duplicação', () => {
  assert.match(theme, /grid-template-areas: "person person" "total received" "\. remaining" !important/);
  assert.match(theme, /\.op-summary-people-table tbody td:nth-child\(3\),\s*body\.op-rebrand-v73 \.op-summary-people-table tbody td:nth-child\(4\),\s*body\.op-rebrand-v73 \.op-summary-people-table tbody td:nth-child\(3\) \[data-summary-person-combined\] \{\s*text-align: right !important;/);
  assert.doesNotMatch(summary, /<th[^>]*>Pagamento<\/th>/);
  assert.match(summary, /data-summary-person-paid/);
  assert.match(summary, /data-summary-person-combined/);
  assert.match(summary, /data-summary-person-remaining/);
});

test('7.6.3: novas larguras desktop preservam autosave; PWA recebe cache novo', () => {
  assert.match(base, /\.op-summary-cards-table \.op-summary-cards-col-card \{ width: 31%; \}/);
  assert.match(base, /\.op-summary-people-table \.op-summary-people-col-name \{ width: 25%; \}/);
  assert.match(summary, /data-summary-autosave-root/);
  assert.match(summary, /data-summary-card-row/);
  assert.match(summary, /data-summary-person-row/);
  assert.equal(JSON.parse(read('package.json')).version, '8.0.35');
  assert.match(read('public/sw.js'), /acerttapay-static-v8\.0\.35-global-rich-select1/);
  assert.match(read('public/sw.js'), /acerttapay-runtime-v8\.0\.35-global-rich-select1/);
});
