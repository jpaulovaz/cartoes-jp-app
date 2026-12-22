 'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = rel => fs.readFileSync(path.join(root,rel),'utf8');
const period = read('views/partials/geral-month-card.ejs');
const cards = read('views/partials/geral-card-rows.ejs');
const actions = read('views/partials/geral-period-actions.ejs');
const css = read('public/geral-v81.css');

test('8.0.81: mês principal usa card real com seis indicadores e ações fora dos números',()=>{
  assert.ok(period.includes('class="featured"'));
  assert.ok(period.includes('class="feature-numbers"'));
  assert.ok(period.includes('class="feature-actions"'));
  assert.ok(period.indexOf('class="feature-numbers"') < period.indexOf('class="feature-actions"'));
  for (const metric of ['Total nas faturas','Pago','Restante','Já reunido','Falta receber',
    'Saldo em caixa','Cartões · acompanhamento']) assert.ok(period.includes(metric),metric);
  assert.match(css,/\.ap-g81 \.feature-numbers\{/);
  assert.match(css,/grid-template-columns:minmax\(225px,1\.15fr\) repeat\(5,minmax\(100px,1fr\)\)/);
});

test('8.0.81: os totais continuam nas seis fontes financeiras reais, com progresso',()=>{
  for(const column of ['total_cents','paid_cents','remaining_cents','gathered_cents',
    'receivable_cents','cash_cents']) assert.ok(period.includes(`sm.${column}`),column);
  assert.ok(period.includes('sm.percent_paid'));
  assert.ok(period.includes('role="progressbar"'));
  assert.ok(period.includes('aria-valuenow="<%= sm.percent_paid %>"'));
  assert.ok(period.includes('formatBRLFromCents(sm.remaining_cents)'));
});

test('8.0.81: quatro destinos continuam operacionais, e-mail usa o listener existente',()=>{
  for (const href of ['/month/<%= group.year %>/<%= group.month %>',
    '/summary/<%= group.year %>/<%= group.month %>',
    '/analytics/<%= group.year %>/<%= group.month %>']) assert.ok(actions.includes(href),href);
  for(const attr of ['data-monthly-summary-email-open','data-monthly-year',
    'data-monthly-month','data-monthly-label']) assert.ok(actions.includes(attr),attr);
  for(const label of ['Compras','Resumo','Análises','Resumo no e-mail']) assert.ok(actions.includes(label),label);
  assert.match(read('public/app.js'),/event\.target\.closest\('\[data-monthly-summary-email-open\]'\)/);
});

test('8.0.81: cartões expansíveis mantêm bandeira, contexto, exclusão e meses fechados',()=>{
  assert.match(period,/<details class="period-card" data-radar-period/);
  assert.match(period,/class="period-expanded"/);
  assert.match(period,/<details class="g81-feature-disclosure"/);
  for(const term of ['getCardBrandMeta','card.display_brand','card.card_name','card.txn_count',
    'card.import_total','data-confirm-prompt','data-confirm-phrase="Quero apagar"',
    'if (group.isClosed)','Ver compras','Apagar compras']) assert.ok(cards.includes(term),term);
  assert.ok(cards.includes('card.card_id'));
  assert.ok(cards.includes('encodeURIComponent(card.card_name)'));
  assert.match(css,/\.ap-g81 \.period-card\[open\]/);
});

test('8.0.81: quebra progressiva do Desktop ao PWA preserva valores e ações completas',()=>{
  for(const rule of ['(max-width:1330px)','(max-width:1070px)','(max-width:820px)',
    '(max-width:620px)','(max-width:365px)','overflow-wrap:anywhere']) {
    assert.ok(css.includes(rule),rule);
  }
  assert.match(css,/\.ap-g81 \.feature-actions\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css,/\.ap-g81 \.cards-list\{grid-template-columns:1fr\}/);
  const sw=read('public/sw.js');
  assert.ok(sw.includes('v8.0.86-analytics-card-headings1'));
  assert.ok(sw.includes('/geral-v81.css?v=8.0.81'));
  assert.equal(require('../../package.json').version,'8.0.86');
});
