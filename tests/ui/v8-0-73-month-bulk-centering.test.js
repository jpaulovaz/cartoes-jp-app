'use strict';
const { assertReleaseMetadata } = require('../helpers/releaseMetadata');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const view = (fs.readFileSync(path.join(root, 'views/month.ejs'), 'utf8') + fs.readFileSync(path.join(root, 'views/partials/month-ledger-rows.ejs'), 'utf8'));
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

const desktopStyle = view.slice(view.indexOf('  <style>'), view.indexOf('  </style>') + 10);
const distributionCell = view.slice(view.indexOf('<td class="op-month-row__meta'), view.indexOf('</td>', view.indexOf('<td class="op-month-row__meta')));

test('8.0.73: toolbar is centered in the desktop workspace, rather than the viewport behind the sidebar', () => {
  assert.match(view, /if \(toolbar && toolbar\.parentElement !== document\.body\)[\s\S]*?document\.body\.appendChild\(toolbar\)/);
  assert.match(desktopStyle, /body\.op-rebrand-v73\.op-device-large\[data-op-desktop-ui="v2"\]\s*>\s*\.op-month-selection-toolbar\s*\{/);
  assert.match(desktopStyle, /left:\s*calc\(50%\s*\+\s*\(var\(--op-desktop-v2-sidebar-w,\s*0px\)\s*\/\s*2\)\)/);
  assert.match(desktopStyle, /width:\s*min\(760px,\s*calc\(100vw\s*-\s*var\(--op-desktop-v2-sidebar-w,\s*0px\)\s*-\s*3rem\)\)/);
  assert.match(desktopStyle, /@media\s*\(min-width:\s*768px\)/);
  assert.match(read('public/rebrand.css'), /--op-desktop-v2-sidebar-w:\s*252px/);
  assert.match(read('public/rebrand.css'), /--op-desktop-v2-sidebar-w:\s*214px/);
});

test('8.0.73: desktop selection indicators are anchored to the table cell and vertically centered even without participants', () => {
  assert.match(distributionCell, /class="op-month-row__meta[^\"]*md:relative/);
  assert.match(distributionCell, /<div class="flex items-start gap-3">/);
  assert.doesNotMatch(distributionCell, /md:top-4/);
  assert.match(desktopStyle, /\.op-month-row__meta\s*\{\s*position:\s*relative/);
  assert.match(desktopStyle, /\.op-month-row__meta\s*\[data-selection-indicator\]\s*\{[^}]*position:\s*absolute;[^}]*top:\s*50%;[^}]*right:\s*1rem;[^}]*transform:\s*translateY\(-50%\);/);
});

test('8.0.73: existing bulk selection controls and mobile styling are unchanged', () => {
  for (const id of ['monthSelectionToolbar', 'monthSelectionCount', 'monthBulkPeopleBtn', 'monthBulkCategoryBtn', 'monthBulkMoveBtn', 'monthBulkShareBtn', 'monthBulkDeleteBtn', 'monthBulkCancelBtn']) {
    assert.match(view, new RegExp('id="' + id + '"'));
  }
  assert.match(view, /toolbar\.classList\.toggle\('is-visible', selectionMode\)/);
  assert.match(view, /selectedIds\.add\(String\(txnId\)\)/);
  assert.match(view, /\.op-month-selection-toolbar\s*\{\s*position:\s*fixed;\s*bottom:\s*calc\(var\(--op-mobile-bottom-clearance/);
  assert.match(view, /@media\s*\(max-width:\s*640px\)/);
});

test('8.0.73: package version, lock and SW cache agree', () => {
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  assertReleaseMetadata();
  assert.equal(lock.version, pkg.version);
  assert.equal(lock.packages[''].version, pkg.version);
  assertReleaseMetadata();
});
