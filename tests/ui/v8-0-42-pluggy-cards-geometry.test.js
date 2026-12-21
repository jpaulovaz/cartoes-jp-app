'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root=path.resolve(__dirname,'../..');
const read=(p)=>fs.readFileSync(path.join(root,p),'utf8');
const css=read('public/design-system.css');
const account=read('views/pluggy-account.ejs');
const cardFront=read('views/partials/credit-card-front.ejs');

test('8.0.42: compact ending cards retain shared physical face and classification actions',()=>{
  assert.match(account,/include\("partials\/credit-card-front",\s*\{\s*c:\s*pluggyVisualCard,\s*editable:\s*false,\s*enlargedLogos:\s*true\s*\}\)/);
  for(const token of ['data-pluggy-ending-card','data-pluggy-endings-batch','name="classification_<%= e.last4 %>"', 'name="person_id_<%= e.last4 %>"','data-pluggy-classification-picker','data-pluggy-person-picker','name="_csrf"'])assert.ok(account.includes(token),token);
  for(const token of ['op-credit-card-chip','op-credit-card-number','op-credit-card-bottomline','op-credit-card-brand'])assert.ok(cardFront.includes(token),token);
});

test('8.0.42: geometry uses card-face container, without global card overrides',()=>{
  assert.match(css,/\.ap-of\.ap-of-account \.ap-of-account-preview-grid\s*\{\s*grid-template-columns:repeat\(auto-fill,minmax\(min\(100%,290px\),1fr\)\)/);
  assert.match(css,/\.ap-of\.ap-of-account \.ap-of-account-endings \.op-credit-card-scene\s*\{\s*container-type:\s*inline-size/);
  const scopedSelectors=css.match(/\.ap-of\.ap-of-account \.ap-of-account-endings \.op-credit-card[^\{]*\{/g)||[];
  assert.ok(scopedSelectors.length>=10,'proporções de Pluggy devem ficar restritas ao contexto da conta');
  assert.match(css,/\.op-credit-card-number\s*\{[^}]*top:\s*calc\(50% \+ clamp\(/);
  assert.match(css,/\.op-credit-card-bottomline\s*\{[^}]*position:\s*absolute/);
  assert.match(css,/@container \(max-width: 230px\)/);
  assert.doesNotMatch(read('public/app.css'),/8\.0\.42.*Pluggy/i);
});

test('8.0.42: version, lockfile, PWA cache and release documentation align',()=>{
  const pkg=JSON.parse(read('package.json')), lock=JSON.parse(read('package-lock.json'));
  assert.equal(pkg.version,'8.0.50');assert.equal(lock.version,'8.0.50');assert.equal(lock.packages[''].version,'8.0.50');
  assert.match(read('public/sw.js'),/acerttapay-static-v8\.0\.50-settings-prototype-complete1/);
  assert.match(read('public/sw.js'),/acerttapay-runtime-v8\.0\.50-settings-prototype-complete1/);
  assert.match(read('README.md'),/8\.0\.42/);
  assert.match(read('docs/releases/8.0.42.md'),/8\.0\.41/);
});
