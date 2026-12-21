'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const item = read('views/pluggy-item.ejs');
const nav = read('views/partials/pluggy/page-nav.ejs');
const css = read('public/design-system.css');
const tabs = read('public/pluggy-tabs.js');

test('8.0.47: Mobile chooses a named section without a horizontal tab rail, Desktop keeps tabs', () => {
  for (const label of ['Visão geral','Cartões e vínculos','Importação','Transações','Histórico']) assert.ok(nav.includes(label), label);
  assert.match(nav, /<details class="ap-of-mobile-section-menu"/);
  assert.match(nav, /<summary class="ap-of-mobile-section-toggle"/);
  assert.match(nav, /<nav class="ap-of-page-nav"/);
  assert.match(css, /@media\s*\(max-width:820px\)[\s\S]*?\.ap-of-page-nav-shell\s*>\s*\.ap-of-page-nav\s*\{\s*display:none/);
  assert.match(css, /\.ap-of \.ap-of-mobile-section-options[\s\S]*?overflow-y:auto/);
  assert.match(tabs, /if \(currentSection\) currentSection\.textContent = shortNames\[tab\]/);
  assert.match(tabs, /if \(sectionMenu\) sectionMenu\.open = false/);
  assert.match(tabs, /key === 'Escape'/);
});

test('8.0.47: all five Mobile destinations stay canonical and can fall back to GET', () => {
  for (const dest of ['?tab=links','?tab=history','/importacao','/transacoes']) assert.ok(nav.includes(dest),dest);
  for (const token of ['history.pushState','X-Requested-With','window.location.assign','new AbortController','credentials: \'same-origin\'']) assert.ok(tabs.includes(token),token);
  assert.doesNotMatch(tabs, /method:\s*['"]POST['"]/);
  for (const page of ['views/pluggy-item.ejs','views/pluggy-import.ejs','views/pluggy-movements.ejs']) assert.match(read(page), /partials\/pluggy\/page-nav/);
});

test('8.0.47: automated pause and resume is an icon action in the sync heading, not a third action button', () => {
  assert.equal((item.match(/action="\/pluggy\/items\/<%= item\.item_id %>\/sync\/toggle"/g) || []).length, 1);
  assert.match(item, /if\(!remoteDeleted && importPolicy\?\.activated_at && importPolicy\?\.mode!=='manual'\)/);
  assert.match(item, /name="enabled" value="<%= item\.auto_sync_enabled \? '0' : '1' %>"/);
  assert.match(item, /class="op-btn op-btn-ghost ap-of-sync-toggle"/);
  assert.match(item, /aria-label="<%= item\.auto_sync_enabled \? 'Pausar consultas automáticas' : 'Retomar consultas automáticas' %>"/);
  assert.match(item, /data-sync-state=/);
  assert.match(item, /class="ap-of-sync-heading"/);
  assert.match(item, /class="ap-of-sync-actions"/);
  assert.ok(item.indexOf('class="ap-of-sync-toggle-form"') < item.indexOf('class="ap-of-sync-actions"'));
  assert.match(css, /\.ap-of-workspace \.ap-of-item-sync \.ap-of-sync-toggle:focus-visible/);
});

test('8.0.47: Check and Remove retain real POST/CSRF, destructive confirmation, and aligned actions', () => {
  for (const action of ['check', 'remove']) assert.match(item, new RegExp('action="/pluggy/items/<%= item\\.item_id %>/' + action + '" method="post"'));
  assert.match(item, /data-confirm-prompt="Remover <%= item\.institution_display_name %> do Pluggy/);
  const actionsSection = item.split('class="ap-of-sync-actions"')[1].split('</div>')[0];
  assert.match(actionsSection, /name="_csrf" value="<%= pluggyCSRF %>"/);
  assert.match(actionsSection, /Verificar agora/);
  assert.match(actionsSection, /Remover instituição/);
  assert.doesNotMatch(actionsSection, /Pausar consultas|Retomar consultas/);
  assert.match(css, /\.ap-of-workspace \.ap-of-item-sync \.ap-of-sync-actions\s*\{[\s\S]*?grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css, /@media \(max-width:520px\)[\s\S]*?\.ap-of-sync-actions\s*\{\s*grid-template-columns:minmax\(0,1fr\)/);
});

test('8.0.47: the release and PWA cache are coherent', () => {
  const pkg=JSON.parse(read('package.json'));
  const lock=JSON.parse(read('package-lock.json'));
  assert.equal(pkg.version,'8.0.47');
  assert.equal(lock.version,'8.0.47');
  assert.equal(lock.packages[''].version,'8.0.47');
  assert.match(read('public/sw.js'),/v8\.0\.47-pluggy-mobile-section1/);
  assert.match(nav,/pluggy-tabs\.js\?v=8\.0\.47/);
  assert.match(read('docs/releases/8.0.47.md'),/Pausar\/Retomar/);
});
