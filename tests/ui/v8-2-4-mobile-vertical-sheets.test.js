'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');
const root=path.resolve(__dirname,'..','..');const read=r=>fs.readFileSync(path.join(root,r),'utf8');
const css=read('public/form-sheet-v822.css');

test('8.2.4 root and lock versions match without dependency changes',()=>{
 const pkg=JSON.parse(read('package.json')),lock=JSON.parse(read('package-lock.json'));
 assert.equal(pkg.version,'8.2.4');assert.equal(lock.version,'8.2.4');assert.equal(lock.packages[''].version,'8.2.4');
 assert.deepEqual(pkg.dependencies,lock.packages[''].dependencies);
});
test('form entrance is vertical bottom-up; old horizontal full-screen transform is gone',()=>{
 const entry=css.match(/@keyframes ap-form-sheet-mobile-enter\s*\{[\s\S]*?\n\}/)?.[0]||'';
 assert.match(entry,/translate3d\(0,100%,0\)/);
 assert.doesNotMatch(entry,/translate3d\(100%,0,0\)/);
});
test('form exit is vertical down instead of horizontal to the right',()=>{
 const exit=css.match(/@keyframes ap-form-sheet-mobile-exit\s*\{[^}]+\}[^}]+\}/)?.[0]||'';
 assert.match(exit,/translate3d\(0,100%,0\)/);
 assert.doesNotMatch(exit,/translate3d\(100%,0,0\)/);
});
test('all approved full-form sources retain the shared selector and mobile animation',()=>{
 assert.match(css,/\[data-ap-form-sheet\] \.ap-form-sheet__layout>\.ap-form-sheet__panel/);
 assert.match(css,/\.modal-overlay\.ap-form-sheet>\.dialog\.ap-form-sheet__panel/);
 assert.match(css,/\.op-month-recurring-modal\.ap-form-sheet>\.op-month-recurring-modal__surface/);
 assert.match(css,/\.ap-of-duplicate-dialog\.ap-form-sheet>\.ap-form-sheet__panel/);
 assert.match(css,/@media\(max-width:767px\)/);
});
test('finance and wallet receive specific overrides despite their later legacy styles',()=>{
 assert.match(css,/#ac-finance-drawer \.ac-finance-drawer,/);
 assert.match(css,/\[data-wallet-overlay\] \.ap-wallet-drawer\{animation:ap-form-sheet-mobile-enter/);
 assert.match(css,/body\.op-device-phone #ac-finance-drawer \.ac-finance-drawer/);
 assert.match(css,/body\.op-device-phone \[data-wallet-overlay\] \.ap-wallet-drawer/);
});
test('Nova compra mobile and phone landscape use the vertical animation',()=>{
 assert.match(css,/body\.op-device-phone \.op-global-purchase__sheet\{/);
 assert.match(css,/body\.op-device-phone \[data-ap-form-sheet\]/);
 assert.match(css,/body\.op-device-phone [\s\S]*?ap-form-sheet__panel--leaving,[\s\S]*?animation:ap-form-sheet-mobile-exit/);
});
test('Desktop stays horizontal and /admin /import remain outside selection',()=>{
 assert.match(css,/@keyframes ap-form-sheet-enter/);
 assert.match(css,/translate3d\(34px,0,0\)/);
 const js=read('public/form-sheet-v823.js');
 assert.match(js,/const allowed = /);assert.doesNotMatch(js,/\\\/admin\(/);
 assert.match(js,/const technical/);
});
test('new version is cache-busted in both header and PWA offline cache',()=>{
 const header=read('views/partials/header.ejs'),sw=read('public/sw.js');
 assert.match(header,/form-sheet-v822\.css\?v=8\.2\.4/);
 assert.match(header,/form-sheet-v823\.js\?v=8\.2\.4/);
 assert.match(sw,/v8\.2\.4-mobile-vertical1/);
 assert.match(sw,/form-sheet-v822\.css\?v=8\.2\.4/);
});
test('reduced-motion disables mobile animations',()=>{
 assert.match(css,/prefers-reduced-motion:reduce/);
 assert.match(css,/body\.op-device-phone \.op-global-purchase__sheet/);
});
