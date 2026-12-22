'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const view = read('views/analytics.ejs');
const css = read('public/rebrand.css');
const js = read('public/app.js');
const titles = [
  'analytics-overview-trend-title', 'analytics-overview-category-title',
  'analytics-spending-composition-title', 'analytics-spending-compare-title',
  'analytics-card-trend-title', 'analytics-card-list-title',
  'analytics-flow-chart-title', 'analytics-flow-history-title'
];

test('8.0.86: all eight existing panels retain their own title inside one surface', () => {
  assert.equal((view.match(/<section class="op-analytics-v7__chart-block">/g) || []).length, 8);
  for (const id of titles) {
    const headingIndex = view.indexOf(`id="${id}"`);
    assert.ok(headingIndex > 0, `${id} remains`);
    const scopeStart = view.lastIndexOf('<section class="op-analytics-v7__chart-block">', headingIndex);
    const snippet = view.slice(scopeStart, headingIndex);
    assert.match(snippet, /<(?:article|aside) class="op-analytics-v7__panel[^>]*>\s*<header class="op-analytics-v7__panel-head/);
  }
  assert.match(css, /\.op-analytics-v7__panel \{[^}]+background:var\(--ap-bank-panel-surface\)/);
  assert.match(css, /\.op-analytics-v7__chart-heading \{[^}]+border-bottom:1px solid var\(--ap-line\)/);
});

test('8.0.86: all filters, chart timelines, comparisons and ledger remain available', () => {
  for (const token of [
    'data-op-tab-target', 'data-analytics-range="3"', 'data-analytics-range="6"', 'data-analytics-range="12"',
    'data-analytics-spend-chart', 'data-analytics-go="spending"', 'data-analytics-category-search',
    'data-analytics-category-sort', 'data-analytics-card-stats', 'data-analytics-card-chart',
    'data-analytics-card-list', 'data-analytics-card-clear hidden', 'data-analytics-flow-chart',
    'flowHistory.slice().reverse()', 'financeAnalytics.totals', 'categoryComparisons',
  ]) assert.ok(view.includes(token), `missing ${token}`);
  assert.match(js, /function initAnalytics\(\)/);
  assert.match(js, /function renderAnalyticsCardComparison\(/);
});

test('8.0.86: bank-style spacing, mobile legibility and cache/version are consistent', () => {
  assert.match(css, /\.op-analytics-v7__two-column--overview \{[^}]+gap:1rem/);
  assert.match(css, /\.op-analytics-v7__flow-workspace \{[^}]+gap:1rem/);
  assert.match(css, /\.op-analytics-v7__card-workspace \{[^}]+gap:1rem/);
  assert.match(css, /\.op-analytics-v7__kpis \{[^}]+gap:1rem/);
  assert.match(css, /\.op-analytics-v7__flow-history > \.op-analytics-v7__chart-heading/);
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  assert.equal(pkg.version, '8.0.86');
  assert.equal(lock.version, pkg.version);
  assert.equal(lock.packages[''].version, pkg.version);
  assert.match(read('public/sw.js'), /v8\.0\.86-analytics-card-headings1/);
});
