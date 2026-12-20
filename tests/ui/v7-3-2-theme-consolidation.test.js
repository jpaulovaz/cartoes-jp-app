'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const detail = read('views/detalhamento.ejs');
const base = read('public/app.css');
const theme = read('public/rebrand.css');
const palette = read('views/partials/theme-palette.ejs');

test('7.3.2 shares one semantic palette across the shell and independent pages', () => {
  assert.equal(JSON.parse(read('package.json')).version, '8.0.35');
  for (const family of ['ap-neutral', 'ap-accent', 'ap-positive']) assert.ok(palette.includes(`'${family}'`));
  for (const file of ['views/partials/header.ejs','views/login_oauth.ejs','views/setup.ejs','views/lock.ejs','views/privacy-policy.ejs']) {
    assert.match(read(file), /include\(['"](?:partials\/)?theme-palette['"]\)/, file);
  }
  assert.match(read('public/sw.js'), /acerttapay-static-v8\.0\.35-global-rich-select1/);
});

test('7.3.2 financial cards use neutral surfaces without obsolete header gradients', () => {
  for (const type of ['income','expense','calc','notes']) {
    assert.ok(detail.includes(`op-detalhamento-finance-card--${type} ap-finance-panel`), type);
  }
  assert.match(detail, /ap-attention-card/);
  assert.match(detail, /ap-attention-item/);
  assert.match(detail, /data-tone="<%= alert\.type === 'warning'/);
  assert.match(theme, /\.ap-finance-head__icon/);
  assert.match(theme, /\.ap-finance-head__action/);
  assert.match(theme, /\.ap-finance-panel #calc-result/);
  assert.doesNotMatch(base, /op-detalhamento-finance-card--calc \.op-detalhamento-panel-head\s*\{[^}]*gradient/s);
  assert.doesNotMatch(base, /op-detalhamento-finance-card--income \.op-detalhamento-panel-head\s*\{[^}]*gradient/s);
});

test('7.3.2 keeps all monthly financial actions and autosave unchanged', () => {
  for (const operation of [
    "openFinanceCreator('income')", "openFinanceCreator('expense')", 'openFixedEditor(',
    'openVariableEditor(', 'saveMath(', "saveNotes('math'", "saveNotes('text'",
    'updateRow(', 'deleteRow(', 'data-fixed-finance-paid-toggle'
  ]) assert.ok(detail.includes(operation), operation);
  assert.match(detail, /<%= isClosed \? 'disabled' : '' %>/);
  assert.match(detail, /<%= isClosed \? 'hidden' : '' %>/);
});

test('7.3.2 replaces legacy navy dark surfaces in source CSS and templates', () => {
  for (const legacy of ['#0b1220', '#0f172a', '#132c4a', '#0e7490']) assert.ok(!base.includes(legacy), legacy);
  assert.match(base, /--op-preprod-surface: var\(--ap-surface\)/);
  assert.match(base, /--op-panel-bg-dark: var\(--ap-surface/);
  assert.match(theme, /--ap-bg: #0b1519/);
  assert.match(theme, /--ap-surface: #142128/);
  const oldUtility = /(?:bg|border|text|ring|divide)-(?:slate|cyan|blue|sky|indigo)-\d{2,3}/;
  for (const file of ['views/detalhamento.ejs','views/summary.ejs','views/month.ejs','views/home.ejs','views/import.ejs','views/pluggy-account.ejs','public/app.js']) {
    assert.doesNotMatch(read(file), oldUtility, file);
  }
});

test('7.3.2 keeps the financial editor usable on narrow mobile screens', () => {
  assert.match(theme, /\.ap-finance-panel \.ap-finance-row \{ display: grid;/);
  assert.match(theme, /@media \(max-width: 639px\)/);
  assert.match(theme, /\.ap-finance-row__value \{ grid-column: 1 \/ -1; grid-row: 2; \}/);
  assert.match(theme, /\.ap-finance-row__delete \{ grid-column: 2; grid-row: 1; \}/);
  assert.match(theme, /\.ap-finance-panel :is\(textarea,input\[data-money-mask\]/);
  assert.match(theme, /:focus-visible/);
  assert.match(theme, /:disabled/);
  assert.match(theme, /\.ap-finance-head__action\[hidden\]/);
});
