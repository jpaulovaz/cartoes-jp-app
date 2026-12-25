'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const get = rel => fs.readFileSync(path.join(root, rel), 'utf8');

test('8.3.6: indicador reutilizavel usa faixas apenas em KPIs e preserva cards verdes', () => {
  const css = get('public/financial-indicators-v836.css');
  assert.match(css, /\.ap-indicator:not\(\.ap-indicator--solid\)::before\s*\{/);
  assert.match(css, /height:4px/);
  assert.match(css, /\.ap-indicator--solid::before\s*\{\s*display:none/);
  assert.match(css, /\.ap-indicator--solid \.ap-indicator__icon\s*\{[^}]*color:#fff/);
  for (const tone of ['income','expense','paid','pending','card','forecast','wallet'])
    assert.match(css, new RegExp('\\.ap-indicator--'+tone+'\\s*\\{'));
});

test('8.3.6: Icones relacionados a informacao, SVG estatico e sem texto redundante', () => {
  const icon = get('views/partials/financial-indicator-icon.ejs');
  for (const kind of ['income','expense','paid','pending','wallet','card','forecast'])
    assert.match(icon, new RegExp('\\b'+kind+':'));
  assert.match(icon, /aria-hidden="true"/);
  assert.doesNotMatch(icon, /\beval\s*\(/);
});

test('8.3.6: KPI de detalhamento, geral, resumo, month, faturas e analises usam padrao semantico', () => {
  const expected = [
    ['views/detalhamento.ejs','dv80-metric ap-indicator'],
    ['views/partials/geral-month-card.ejs','metric ap-indicator'],
    ['views/summary.ejs','ap-summary-kpi ap-indicator'],
    ['views/partials/month-concept-kpis.ejs','ap-indicator ap-indicator--card'],
    ['views/cards-overview.ejs','stat ap-indicator'],
    ['views/analytics.ejs','op-analytics-v7__kpi ap-indicator']
  ];
  for (const [f, marker] of expected) assert.ok(get(f).includes(marker), `${f}: ${marker}`);
});

test('8.3.6: indicadores verdes conservam gradiente e nao recebem fita', () => {
  assert.match(get('views/detalhamento.ejs'), /dv80-balance ap-indicator ap-indicator--solid/);
  assert.match(get('views/partials/geral-month-card.ejs'), /primary-metric ap-indicator ap-indicator--solid/);
  assert.match(get('views/summary.ejs'), /ap-summary-kpi--total ap-indicator ap-indicator--solid/);
  assert.match(get('views/cards-overview.ejs'), /stat featured ap-indicator ap-indicator--solid/);
  assert.match(get('public/detalhamento-v80.css'), /linear-gradient\(120deg,#075d57/);
  assert.match(get('public/summary-v82.css'), /linear-gradient\(125deg, #006a61/);
});

test('8.3.6: /bank-account sem indicador com fita e superficies brancas; /analytics graficos brancos', () => {
  const bank = get('views/bank-account.ejs');
  assert.ok(!bank.includes('ap-indicator--'), 'bank account nunca deve ter fita');
  const css = get('public/rebrand.css');
  assert.match(css,/--ap-bank-panel-surface:\s*#ffffff/);
  assert.match(css,/html\.dark\s*\{[^}]*--ap-bank-panel-surface:\s*#17282e/s);
  assert.match(css,/\.op-analytics-v7__panel\s*\{[^}]*background:var\(--ap-bank-panel-surface\)/);
  assert.match(css,/\.op-analytics-v7__card-kpis>div\s*\{[^}]*background:var\(--ap-bank-panel-surface\)/);
});

test('8.3.6: dois fundos coloridos em /month removidos, preservando dados financeiros', () => {
  const css = get('public/month-concept.css');
  assert.match(css,/\.op-month-concept-kpi--invoice\s*\{[^}]*background:\s*var\(--month-surface\)/);
  assert.match(css,/\.op-month-concept-kpi--receivable\s*\{[^}]*background:\s*var\(--month-surface\)/);
  const view=get('views/partials/month-concept-kpis.ejs');
  for (const item of ['monthFinancialKpis.totalInvoiceCents','monthFinancialKpis.myPartCents','monthFinancialKpis.toReceiveCents'])
    assert.ok(view.includes(item));
});

test('8.3.6: CSS somente nas sete paginas acordadas e cache PWA versionado', () => {
  const header=get('views/partials/header.ejs');
  const current=require('../../package.json').version;
  assert.ok(header.includes('/financial-indicators-v836.css?v='+current));
  for(const page of ['detalhamento','geral','summary','month','cards-overview','bank-account','analytics'])
    assert.ok(header.includes(page));
  const sw=get('public/sw.js');
  assert.ok(sw.includes('acerttapay-static-v'+current+'-'));
  assert.ok(sw.includes('/financial-indicators-v836.css?v='+current));
  const [major,minor,patch]=current.split('.').map(Number);
  assert.equal(major,8);
  assert.ok(minor>3 || (minor===3 && patch>=8));
  assert.equal(require('../../package-lock.json').version,require('../../package.json').version);
});
