'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const partial = read('views/partials/geral-month-card.ejs');
const css = read('public/rebrand.css');

test('8.0.17: o resumo mensal tem área financeira e ações laterais independentes', () => {
  const summary = partial.slice(partial.indexOf('<summary '), partial.indexOf('</summary>'));
  const layout = summary.indexOf('op-radar-summary-v816__layout');
  const financial = summary.indexOf('op-radar-summary-v816__financial');
  const actions = summary.indexOf('op-radar-summary-v816__actions');
  assert.ok(layout > 0 && financial > layout && actions > financial);
  assert.ok(summary.indexOf('op-radar-summary-v816__progress') < actions);
  assert.ok(summary.includes('op-radar-summary-v816__state-area'));
  assert.ok(summary.includes('pluralizeRadar(sm.card_count'));
  assert.ok(!summary.includes('VISÃO CONSOLIDADA'));
  assert.match(css, /op-radar-summary-v816__layout\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\) 14rem/);
  assert.match(css, /op-radar-summary-v816__actions\s*\{[^}]*border-left:\s*1px solid var\(--ap-line\)/);
});

test('8.0.17: total menor que na 8.0.16, cinco KPIs e progresso preservados', () => {
  for (const metric of ['Total nas faturas', 'Pago', 'Restante', 'Já reunido',
    'Falta receber', 'Saldo em caixa', 'Cartões · acompanhamento']) {
    assert.ok(partial.includes(metric), `indicador ausente: ${metric}`);
  }
  assert.match(css, /op-radar-summary-v816__total > strong\s*\{[^}]*font-size:\s*clamp\(1\.25rem, 1\.6vw, 1\.55rem\)/);
  assert.match(css, /op-radar-summary-v816__metrics\s*\{[^}]*grid-template-columns:\s*repeat\(5, minmax\(0, 1fr\)\)/);
  assert.match(partial, /role="progressbar"/);
  assert.match(partial, /aria-valuenow="<%= sm.percent_paid %>"/);
  for (const metric of ['total_cents','paid_cents','remaining_cents','gathered_cents','receivable_cents','cash_cents']) {
    assert.ok(partial.includes(`sm.${metric}`));
  }
});

test('8.0.17: os quatro destinos e o modal delegado seguem funcionais no card', () => {
  for (const href of [
    '/month/<%= group.year %>/<%= group.month %>',
    '/summary/<%= group.year %>/<%= group.month %>',
    '/analytics/<%= group.year %>/<%= group.month %>'
  ]) assert.ok(partial.includes(href));
  for (const attr of ['data-monthly-summary-email-open', 'data-monthly-year', 'data-monthly-month', 'data-monthly-label']) {
    assert.ok(partial.includes(attr));
  }
  for (const label of ['Compras', 'Resumo', 'Análises', 'Resumo no e-mail']) {
    assert.ok(partial.includes(`<span>${label}</span>`));
  }
  assert.equal((partial.match(/op-hero-link--month/g) || []).length, 1);
  assert.equal((partial.match(/op-hero-link--summary/g) || []).length, 1);
  assert.equal((partial.match(/op-hero-link--analytics/g) || []).length, 1);
  assert.equal((partial.match(/op-hero-link--email-summary/g) || []).length, 1);
  assert.match(read('public/app.js'), /event\.target\.closest\('\[data-monthly-summary-email-open\]'\)/);
});

test('8.0.17: expansão e proteções de cartão permanecem, inclusive meses fechados', () => {
  assert.ok(partial.indexOf('op-radar-period__panel') > partial.indexOf('</summary>'));
  for(const text of [
    'Ver compras desse cartão', 'Apagar compras desse cartão',
    'data-confirm-prompt', 'data-confirm-phrase="Quero apagar"',
    'if (group.isClosed)', 'Cartões do mês', 'credit-card-front'
  ]) assert.ok(partial.includes(text), text);
  assert.match(partial, /<details data-radar-period=/);
});

test('8.0.17: responsividade preserva valores e 4 ações sem scroll obrigatório', () => {
  assert.match(css, /@media \(max-width: 1040px\)/);
  assert.match(css, /@media \(max-width: 720px\)/);
  assert.match(css, /@media \(max-width: 480px\)/);
  assert.match(css, /op-radar-summary-v816__metric > strong\s*\{[^}]*overflow-wrap: anywhere/);
  assert.match(css, /op-radar-summary-v816__actions \.op-radar-period__action-grid\s*\{[^}]*grid-template-columns: repeat\(2, minmax\(0,1fr\)\)/);
  const pwa=read('public/sw.js');
  assert.match(pwa,/v8\.0\.35-global-rich-select1/);
  assert.equal(require('../../package.json').version, '8.0.35');
});
