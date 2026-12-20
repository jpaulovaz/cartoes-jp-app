'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const css = read('public/app.css');
const ejs = read('views/summary.ejs');

test('8.0.7: Já reunido ocupa duas linhas e centra apenas verticalmente em Mobile/PWA', () => {
  const rule = css.match(/body\.op-mobile-pro-v72 \.op-summary-screen-v5 \.op-mobile-pro-balance-card__cash > div:first-child \{([^}]*)\}/);
  assert.ok(rule, 'o seletor deve ser exclusivo do resumo mobile');
  assert.match(rule[1], /grid-column:\s*1\s*;/);
  assert.match(rule[1], /grid-row:\s*1\s*\/\s*span\s*2\s*;/);
  assert.match(rule[1], /align-self:\s*center\s*;/);
  assert.doesNotMatch(rule[1], /left:|top:|transform:|position:|margin-left:|text-align:/);
});

test('8.0.7: itens da direita e divisores continuam iguais, desktop permanece em tres colunas', () => {
  assert.match(css, /\.op-mobile-pro-balance-card__cash > div \+ div \{ padding-left: 1rem; border-left: 1px solid var\(--op-mobile-pro-line\); \}/);
  const right = css.match(/body\.op-mobile-pro-v72 \.op-summary-screen-v5 \.op-mobile-pro-balance-card__cash > \.op-summary-cash-balance \{([^}]*)\}/);
  assert.match(right?.[1] || '', /grid-column:\s*2/);
  assert.match(right?.[1] || '', /border-top: 1px solid var\(--op-mobile-pro-line\)/);
  assert.match(css, /body\.op-device-large \.op-summary-screen-v5 \.op-mobile-pro-balance-card__cash \{[^}]*grid-template-columns: repeat\(3,minmax\(0,1fr\)\)/);
  const names = ['data-summary-cash-inflow','data-summary-cash-pending','data-summary-cash-balance-value'];
  assert.ok(names.every(name => ejs.includes(name)));
  assert.ok(ejs.indexOf(names[0]) < ejs.indexOf(names[1]) && ejs.indexOf(names[1]) < ejs.indexOf(names[2]));
});

test('8.0.7: versão e cache PWA coerentes', () => {
  assert.equal(JSON.parse(read('package.json')).version, '8.0.35');
  assert.equal(JSON.parse(read('package-lock.json')).packages[''].version, '8.0.35');
  assert.match(read('public/sw.js'), /v8\.0\.35-global-rich-select1/);
  assert.match(read('docs/releases/8.0.7.md'), /Já reunido/);
});
