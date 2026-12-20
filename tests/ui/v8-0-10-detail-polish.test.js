'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const detail = read('views/detalhamento.ejs');
const summary = read('views/summary.ejs');
const css = read('public/rebrand.css');
const baseCss = read('public/app.css');

const paths = {
  pencil: 'M12 20h9M16.5 3.5a2.12',
  add: 'M12 5v14M5 12h14',
  replace: 'M5 9h14M5 15h14',
  zero: 'm20 20-6.5-6.5',
  cancel: 'M18 6 6 18M6 6l12 12',
  confirm: 'm5 12 4 4L19 6'
};

test('8.0.10: os cinco ícones de valor único reutilizam os caminhos do /summary, sem glifos de texto', () => {
  for (const kind of ['add','replace','zero','cancel']) {
    assert.equal((detail.match(new RegExp(`data-fixed-action="${kind}"`, 'g')) || []).length, 2);
    assert.ok(detail.includes(paths[kind]), `Ícone '${kind}' ausente`);
    assert.ok(summary.includes(paths[kind]), `Resumo não contém '${kind}'`);
  }
  assert.ok(detail.includes(paths.pencil) && summary.includes(paths.pencil));
  assert.doesNotMatch(detail, /data-fixed-action="[^"]+"[^>]*>[+=⌫×]<\/button>/);
  assert.doesNotMatch(detail, /class="ap-dashboard-pencil"[^>]*>✎<\/button>/);
  assert.match(css, /\.ap-dashboard-pencil svg \{ display: block; width: 18px; height: 18px;/);
});

test('8.0.10: valores e datas variáveis usam SVGs de lápis, confirmar e cancelar e ainda salvam no modal', () => {
  for (const kind of ['pencil','check','cancel']) {
    assert.match(detail, new RegExp(`financeFieldIcon\\('${kind}'\\)`));
  }
  assert.ok(detail.includes(paths.confirm));
  assert.doesNotMatch(detail, /data-finance-(?:delete-)?close aria-label="Fechar janela">✕<\/button>/);
  assert.match(detail, /decorateVariableField\(dateInput, 'date'\)/);
  assert.match(detail, /decorateVariableField\(amountInput, 'amount'\)/);
  assert.match(detail, /finance-save-btn/);
  assert.match(detail, /initialValue = input\.value/);
  assert.match(detail, /input\.value = initialValue/);
  assert.match(detail, /actions\.hidden = true/);
  assert.doesNotMatch(detail, /pencil\.textContent\s*=\s*'✎'/);
  assert.doesNotMatch(detail, /save\.textContent\s*=\s*'✓'/);
});

test('8.0.10: nenhum texto fica sobre a borda dos campos de Entradas e Saídas', () => {
  assert.equal((detail.match(/class="ap-dashboard-finance-description"/g)||[]).length,2);
  assert.match(css, /\.ap-finance-panel \.ap-dashboard-finance-description \{[\s\S]*?height: 44px; min-height: 44px; padding: 0 12px;[\s\S]*?font-family: inherit;/);
  assert.match(css, /\.ap-dashboard-finance-modal input:is\(\[type="date"\],\[type="text"\],\[type="number"\]\) \{ line-height: normal; \}/);
  for (const field of ['date','source','amount']) {
    assert.match(detail, new RegExp(`data-variable-item-${field} class="ap-dashboard-finance-input`));
  }
  assert.match(css, /display: block; box-sizing: border-box; width: 100%; min-width: 0;\s+height: 44px; min-height: 44px; line-height: normal; padding: 0 11px;/);
});

test('8.0.10: o seletor de data mantém ícone nativo e ações em linha própria com espaçamento', () => {
  assert.match(css, /\.ap-dashboard-variable-inline \{ display: grid; grid-template-columns: minmax\(0,1fr\); gap: 8px; width: 100%; \}/);
  assert.match(css, /\.ap-dashboard-variable-edit-actions \{ justify-content: flex-start; gap: 8px; \}/);
  assert.match(css, /\.ap-dashboard-variable-inline input\[type="date"\] \{ color-scheme: light; \}/);
  assert.match(css, /html\.dark body\.op-rebrand-v73 \.ap-dashboard-variable-inline input\[type="date"\] \{ color-scheme: dark; \}/);
  assert.match(detail, /<input type="date" data-variable-item-date/);
  assert.match(detail, /save\.addEventListener\('click'/);
  assert.match(detail, /cancel\.addEventListener\('click'/);
});

test('8.0.10: Pontos de atenção tem respiro sem trocar âncora ou links', () => {
  assert.equal((detail.match(/id="op-dashboard-alerts"/g)||[]).length,1);
  assert.match(detail, /href="#op-dashboard-alerts"/);
  assert.match(detail, /href="<%= alert\.href %>"/);
  assert.match(css, /body\.op-rebrand-v73\.op-device-large #op-dashboard-alerts \{ margin-block-start: 2rem; \}/);
  assert.match(css, /scroll-margin-top: calc\(var\(--op-topbar-height/);
});

test('8.0.10: logos de Contas hoje crescem sem afetar cartões e compras e permitem múltiplas instituições', () => {
  assert.match(css, /\.ap-dashboard-institution-logo \{[\s\S]*?width: 32px; height: 32px; min-width: 32px;/);
  assert.match(css, /\.ap-dashboard-bank-logo-group \{ display: flex; align-items: center; flex-wrap: wrap; gap: 5px;/);
  assert.match(css, /\.ap-dashboard-bank-logo-group \.ap-dashboard-institution-logo \{ width: 28px; height: 28px; min-width: 28px; \}/);
  assert.match(css, /\.op-mobile-pro-cardmark \.ap-dashboard-institution-logo,[\s\S]*?width: 32px; height: 32px;/);
});

test('8.0.10: apenas patch visual; contratos financeiros e temas mantidos', () => {
  assert.match(detail, /openFixedValueEditor\(this\)/);
  assert.match(detail, /\/finances\/value-action\//);
  assert.match(detail, /data-variable-item-paid/);
  assert.match(detail, /finance-delete-future-confirm/);
  assert.match(css, /var\(--ap-surface\)/);
  assert.match(css, /var\(--ap-line\)/);
  assert.match(baseCss, /\.op-summary-edit-action svg/);
  assert.equal(JSON.parse(read('package.json')).version,'8.0.35');
  assert.equal(JSON.parse(read('package-lock.json')).packages[''].version,'8.0.35');
  assert.match(read('public/sw.js'), /v8\.0\.35-global-rich-select1/);
});
