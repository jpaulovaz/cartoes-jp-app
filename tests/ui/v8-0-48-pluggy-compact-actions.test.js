'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const css = read('public/design-system.css');
const item = read('views/pluggy-item.ejs');
const actions = css.slice(css.lastIndexOf('/* 8.0.48 — ações compactas'));

test('8.0.48: actions stay compact and right-aligned, without stacking at mobile widths', () => {
  assert.match(actions, /\.ap-of-sync-actions\s*\{[\s\S]*?display:flex; flex-wrap:nowrap; justify-content:flex-end/);
  assert.match(actions, /\.ap-of-sync-actions \.op-btn\s*\{[\s\S]*?width:auto/);
  assert.match(actions, /min-height:36px/);
  assert.doesNotMatch(actions, /grid-template-columns|minmax\(0,1fr\)/);
  assert.doesNotMatch(actions, /flex-direction:column/);
});
test('8.0.48: functional Pluggy actions and pause control remain unchanged', () => {
  for (const token of ['/check" method="post"','/remove" method="post"','/sync/toggle" method="post"','name="_csrf"','data-confirm-prompt=','ap-of-sync-toggle','Verificar agora','Remover instituição']) assert.ok(item.includes(token),token);
  assert.match(item, /aria-label="<%= item\.auto_sync_enabled \? 'Pausar consultas automáticas' : 'Retomar consultas automáticas' %>"/);
});
