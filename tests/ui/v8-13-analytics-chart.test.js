'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const code = fs.readFileSync(path.resolve(__dirname, '../../public/app.js'), 'utf8');
const start = code.indexOf('  function renderFlow(node, points) {');
const end = code.indexOf('  // Only the selected card series', start);

test('8.13: gráfico de fluxo preserva meses positivos e negativos com as cores corretas', () => {
  assert.ok(start > 0 && end > start, 'O gráfico de fluxo deve existir');
  const sandbox = {
    numericValue: (row, key) => Math.max(0, Number(row?.[key] || 0)),
    emptyChart: () => { throw new Error('O histórico está presente'); },
    monthLabel: p => `${p.month}/${p.year}`,
    compactMoney: value => String(value),
    money: value => `R$ ${value}`,
    window: { matchMedia: () => ({ matches: false }) },
    requestAnimationFrame: fn => fn()
  };
  const render = vm.runInNewContext(code.slice(start, end) + '\nrenderFlow;', sandbox);
  const node = { innerHTML: '', querySelector: () => null, querySelectorAll: () => [] };
  render(node, [
    { year: 2027, month: 1, result_cents: -25000, income_cents: 10000, paid_finance_cents: 5000, personal_cards_cents: 30000 },
    { year: 2027, month: 2, result_cents: 12000, income_cents: 20000, paid_finance_cents: 8000, personal_cards_cents: 0 }
  ]);
  assert.match(node.innerHTML, /op-analytics-v7__flow-negative/);
  assert.match(node.innerHTML, /op-analytics-v7__flow-positive/);
  assert.match(node.innerHTML, /Resultado pessoal R\$ -25000/);
  assert.match(node.innerHTML, /Resultado pessoal R\$ 12000/);
  assert.match(node.innerHTML, /aria-label="Evolução mensal do resultado pessoal"/);
});

test('8.13: seletor multiplo e fluxo pessoal preservam contratos do template', () => {
  const template = fs.readFileSync(path.resolve(__dirname,'../../views/analytics.ejs'), 'utf8');
  for (const item of ['data-analytics-participant-filter','data-analytics-participant-option','data-analytics-participant-apply',
    'data-op-tab-panel="flow"','pending_fixed_cents','pending_variable_cents','pending_cards_cents',
    'data-analytics-flow-chart']) assert.ok(template.includes(item), `Falta ${item}`);
  assert.ok(code.includes("filter.hidden = targetId === 'flow'"));
  assert.ok(code.includes('getAttribute(\'data-op-tab-panel\')'));
});

test('8.13.1: HTML explica resultado pessoal e separa pagamentos integrais e acertos', () => {
  const template = fs.readFileSync(path.resolve(__dirname,'../../views/analytics.ejs'), 'utf8');
  assert.match(template, /Seus gastos nos cartões/);
  assert.match(template, /Faturas pagas ao banco/);
  assert.match(template, /Acertos recebidos de pessoas/);
  assert.match(template, /gastos atribuídos a você/i);
  assert.doesNotMatch(template, /<th>Cartões pagos<\/th>/);
});
