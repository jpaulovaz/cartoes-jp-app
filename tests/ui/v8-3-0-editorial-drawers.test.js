'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file),'utf8');

test('release version and service worker cache are consistent', () => {
  const p=JSON.parse(read('package.json'));
  const l=JSON.parse(read('package-lock.json'));
  assert.equal(p.version,'8.3.0');assert.equal(l.version,p.version);assert.equal(l.packages[''].version,p.version);
  assert.match(read('public/sw.js'), /acerttapay-static-v8\.3\.0/);
  assert.match(read('views/partials/header.ejs'), /desktop-drawer-v830\.js\?v=8\.3\.0/);
});
test('desktop panel animations preserve mobile behavior and reduced motion', () => {
  const css=read('public/desktop-drawer-v830.css');
  assert.match(css, /@media \(min-width:768px\)/);
  assert.match(css, /prefers-reduced-motion:reduce/);
  assert.match(css, /apDesktopDrawerEnter \.36s/);
  assert.match(css, /apDesktopDrawerExit \.23s/);
  assert.match(css, /\[data-wallet-overlay\]/);
  assert.match(css, /#ac-finance-drawer/);
  const js=read('public/desktop-drawer-v830.js');
  assert.match(js, /event\.stopImmediatePropagation\(\)/);
  assert.match(js, /releasing\.add\(root\)/);
  assert.match(js, /closeWithMotion\(root/);
});
test('security message keeps warning, cooldown and reauthentication without informal language', () => {
  const server=read('server.runtime.js');
  assert.match(server, /PIN incorreto\. Aguarde \$\{guardState\.cooldownLabel\}/);
  assert.match(server, /bloqueará o acesso por 30 segundos/);
  assert.match(server, /Confirme sua conta Google para redefinir ou desativar/);
  assert.doesNotMatch(server, /PIN não bateu por aqui/);
});
test('visible period labels use month terms, not competência', () => {
  for (const file of ['views/partials/header.ejs','views/pluggy-import.ejs','views/detalhamento.ejs','views/month.ejs','public/manifest.json']) {
    const raw=read(file);
    assert.doesNotMatch(raw, /competência|competencia|compet&ecirc;ncia/i, `${file} still has an obsolete visible label`);
  }
  assert.match(read('src/messageCatalog.js'), /\{competencia\}/); // contractual dynamic placeholders retained
});
