'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname,'..','..');
const read = rel => fs.readFileSync(path.join(root,rel),'utf8');
const css = read('public/form-sheet-v822.css');
const mobile = read('public/form-sheet-v823.js');

test('8.2.3 metadata and lockfile root versions match',()=>{
 const pkg=JSON.parse(read('package.json'));const lock=JSON.parse(read('package-lock.json'));
 assert.equal(pkg.version,'8.2.3');assert.equal(lock.version,'8.2.3');assert.equal(lock.packages[''].version,'8.2.3');
});
test('contact editor is above app chrome and photo crop is above contact',()=>{
 assert.match(css,/#contactModal\[data-ap-form-sheet\]\{z-index:10090\}/);
 assert.match(css,/#profilePhotoCropModal\[data-ap-form-sheet\]\{z-index:10095\}/);
 assert.match(read('views/partials/people/contact-modal.ejs'),/id="contactModal" data-ap-form-sheet/);
});
test('reconciliation actions get gap outside the original Pluggy page container',()=>{
 assert.match(css,/\[data-reconcile-modal\]\.ap-of-modal-overlay \.ap-of-dialog-actions/);
 assert.match(css,/justify-content:flex-end;gap:12px/);
 assert.match(read('views/pluggy-shares.ejs'),/class="ap-of-dialog-actions"/);
});
test('mobile selection dialogs animate upward with rounded upper corners',()=>{
 assert.match(css,/@keyframes ap-form-choice-enter/);
 assert.match(css,/translate3d\(0,100%,0\)/);
 assert.match(css,/\[data-app-action-dialog\] \[data-dialog-surface\]/);
 assert.match(css,/border-radius:22px 22px 0 0/);
});
test('full mobile forms keep the right-to-left transition and render Back navigation',()=>{
 assert.match(css,/@keyframes ap-form-sheet-mobile-enter/);
 assert.match(css,/\.ap-form-sheet__mobile-nav\{/);
 assert.match(mobile,/aria-label="Voltar"/);
 assert.match(mobile,/panel\.insertBefore\(nav,panel\.firstChild\)/);
});
test('Back uses the existing dismiss control instead of changing submit business logic',()=>{
 assert.match(mobile,/closer\.click\(\)/);
 assert.match(mobile,/\[data-month-sheet-close\]/);
 assert.match(mobile,/\[data-reconcile-close\]/);
 assert.match(mobile,/\[data-action="close-modal"\]/);
 assert.doesNotMatch(mobile,/fetch\(|form\.submit\(|XMLHttpRequest|localStorage/);
});
test('the legacy global action-dialog changes are scoped to approved routes only',()=>{
 assert.match(mobile,/const allowed = /);
 for(const pathChunk of ['month','detalhamento','geral','people','settings','cards','pluggy']) assert.ok(mobile.includes('\\/'+pathChunk),pathChunk);
 assert.doesNotMatch(mobile,/\\\/import\(\?:/);
 assert.doesNotMatch(mobile,/\\\/admin\(\?:/);
});
test('new finance and existing wallet editors use the same mobile Back pattern',()=>{
 assert.match(mobile,/#ac-finance-drawer,\[data-wallet-overlay\]/);
 assert.match(mobile,/\[data-finance-dismiss\]/);
 assert.match(mobile,/\[data-wallet-close\]/);
 assert.match(css,/#ac-finance-drawer \.ap-form-sheet__mobile-nav/);
 assert.match(css,/\[data-wallet-overlay\] \.ap-form-sheet__mobile-nav/);
});
test('landscape phone uses mobile presentation even wider than 767 px',()=>{
 assert.match(mobile,/classList\.contains\('op-device-phone'\)/);
 assert.match(css,/@media\(min-width:768px\)\{\s*body\.op-device-phone/);
});
test('menu + keeps four approved actions and a visible dismiss affordance',()=>{
 const menu=read('public/finance-quick-add-v820.js');
 for(const action of ['purchase','receipt','fixed','variable']) assert.ok(menu.includes('data-quick-action="'+action+'"'),action);
 assert.match(menu,/class="ac-quick-dismiss" data-quick-close/);
 assert.match(menu,/classList\.add\('is-closing'\)/);
 assert.match(css+read('public/finance-quick-add-v820.css'),/prefers-reduced-motion:reduce/);
});
test('new assets and cache are versioned; no migration or dependency change',()=>{
 const header=read('views/partials/header.ejs');const sw=read('public/sw.js');
 assert.match(header,/form-sheet-v823\.js\?v=8\.2\.3/);
 assert.match(header,/form-sheet-v822\.css\?v=8\.2\.3/);
 assert.match(sw,/v8\.2\.3-mobile-sheets1/);
 assert.match(sw,/\/form-sheet-v823\.js\?v=8\.2\.3/);
 const pkg=JSON.parse(read('package.json'));const lock=JSON.parse(read('package-lock.json'));
 assert.deepEqual(pkg.dependencies,lock.packages[''].dependencies);
});
