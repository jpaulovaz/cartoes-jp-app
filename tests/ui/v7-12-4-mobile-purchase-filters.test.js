'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

test('7.12.4 simplifies mobile purchase filters to one entry point and one active state', () => {
  const month = (read('views/month.ejs') + read('views/partials/month-ledger-rows.ejs'));
  const css = read('public/app.css');

  assert.match(month, /data-mobile-month-filter-toggle/);
  assert.match(month, /op-mobile-pro-filter-btn <%= activeMobileFilterCount > 0 \? 'is-active' : '' %>/);
  assert.match(month, /op-mobile-pro-filter-state/);
  assert.match(month, />Filtros aplicados</);
  assert.match(month, /href="<%= mobileClearFilterLink %>">Limpar</);
  assert.match(month, /mobileClearFilterQuery/);
  assert.match(month, /f_desc=.*encodeURIComponent\(filters\.f_desc\)/);

  assert.doesNotMatch(month, /op-mobile-pro-chip-row/);
  assert.doesNotMatch(month, /Atalhos de filtro/);
  assert.doesNotMatch(month, /Compras a revisar/);
  assert.doesNotMatch(month, /Filtre itens sem categoria ou distribui/);

  assert.match(css, /\.op-mobile-pro-filter-btn\.is-active/);
  assert.match(css, /\.op-mobile-pro-filter-state/);
  assert.doesNotMatch(css, /\.op-mobile-pro-chip-row/);
});

test('7.12.4 shows card name and ending in mobile purchase cards without changing desktop fields', () => {
  const month = (read('views/month.ejs') + read('views/partials/month-ledger-rows.ejs'));
  const css = read('public/app.css');

  assert.match(month, /class="op-month-cell-card block md:table-cell/);
  assert.match(month, /op-month-card-number-desktop/);
  assert.match(month, /op-month-card-number-mobile/);
  assert.match(month, /&bull;&bull;&bull;&bull;/);
  assert.match(month, /String\(t\.card_number\)\.slice\(-4\)/);

  assert.match(css, /\.op-month-cell-card \{ display: block !important; grid-column: 1; grid-row: 2/);
  assert.match(css, /\.op-month-cell-number \{ display: block !important; grid-column: 2; grid-row: 2/);
  assert.match(css, /\.op-month-cell-category \{ display: block !important; grid-column: 1; grid-row: 3/);
  assert.match(css, /\.op-month-cell-date \{ grid-column: 2; grid-row: 3/);
  assert.match(css, /\.op-month-row__meta \{ grid-column: 1 \/ -1; grid-row: 4/);
  assert.match(css, /\.op-month-cell-status \{ display: none !important; \}/);
  assert.match(css, /text-overflow: ellipsis; white-space: nowrap !important/);
});
