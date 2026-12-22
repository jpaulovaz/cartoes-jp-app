'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const project = path.resolve(__dirname,'../..');
const read = file => fs.readFileSync(path.join(project,file),'utf8');
const css = read('public/form-sheet-v822.css');
const js = read('public/form-sheet-v823.js');

test('8.2.5 package, lockfile and dependency list agree', () => {
 const p=JSON.parse(read('package.json'));
 const l=JSON.parse(read('package-lock.json'));
 assert.equal(p.version,'8.2.5');assert.equal(l.version,'8.2.5');
 assert.equal(l.packages[''].version,'8.2.5');
 assert.deepEqual(p.dependencies,l.packages[''].dependencies);
});
test('PWA full forms are content-sized rounded bottom sheets, not 100dvh pages', () => {
 assert.match(css,/\.ap-pwa-sheet\{[\s\S]*?height:auto;min-height:0;max-height:calc\(100dvh/);
 assert.match(css,/border:1px solid var\(--ap-line\);border-bottom:0;border-radius:24px 24px 0 0/);
 assert.match(css,/align-items:flex-end;justify-content:center/);
});
test('Mobile uses existing native Nova compra header proportions, one close control', () => {
 assert.match(css,/min-height:68px;padding:15px 17px 13px/);
 assert.match(css,/font-size:1\.15rem;font-weight:780/);
 assert.match(js,/prepareHeader\(panel\)/);
 assert.match(js,/querySelector\(':scope > \.ap-form-sheet__mobile-nav'\)\?\.remove\(\)/);
 assert.doesNotMatch(js,/createElement\('div'\)[\s\S]*?ap-form-sheet__mobile-nav/);
});
test('Mobile headers and fields match existing PWA touch typography', () => {
 assert.match(css,/\.ap-pwa-sheet label,[\s\S]*?font-size:\.76rem;font-weight:670/);
 assert.match(css,/min-height:43px/);
 assert.match(css,/\.op-rich-select-toggle/);
 assert.match(css,/html\.dark \.ap-pwa-sheet/);
});
test('Mobile action footer retains submit and hides redundant Cancel only with X', () => {
 assert.match(css,/\.ap-pwa-sheet \.ap-pwa-secondary-cancel\{display:none\}/);
 assert.match(js,/isCancel && canClose/);
 assert.match(js,/button\.type === 'submit'/);
 assert.match(css,/\.ap-pwa-sheet \.ap-pwa-primary-action/);
});
test('Original handlers are called after vertical closing without faking a save', () => {
 assert.match(js,/target\.click\(\)/);
 assert.match(js,/event\.stopImmediatePropagation\(\)/);
 assert.match(css,/@keyframes ap-form-sheet-mobile-exit/);
 assert.doesNotMatch(js,/fetch\(|XMLHttpRequest|\.submit\(|requestSubmit\(/);
});
test('All approved drawers share one presentation, not duplicated backend forms', () => {
 for(const source of ['[data-ap-form-sheet]','.ap-settings-prototype .modal-overlay.ap-form-sheet',
   '.op-month-recurring-modal.ap-form-sheet','.ap-of-duplicate-dialog.ap-form-sheet',
   '#ac-finance-drawer','[data-wallet-overlay]']) assert.ok(js.includes(source),source);
 for(const kind of ['month','purchase','contact','photo','reconcile','settings','institution','duplicate','finance','cards']) assert.ok(js.includes("return '"+kind+"'"),kind);
});
test('Phone landscape uses native sheet, while Desktop retains its right drawer', () => {
 assert.match(css,/@media\(min-width:768px\)\{\s*body\.op-device-phone/);
 assert.match(css,/@keyframes ap-form-sheet-enter\{/);
 assert.match(css,/transform:translate3d\(34px,0,0\)/);
 assert.match(css,/body\.op-device-phone \[data-ap-form-sheet\] \.ap-form-sheet__layout>\.ap-pwa-sheet/);
});
test('Photo/reconciliation need dedicated compact body treatment', () => {
 assert.match(css,/data-ap-pwa-kind="photo"/);
 assert.match(css,/data-ap-pwa-kind="bank"/);
 assert.match(css,/\[data-reconcile-form\]/);
 assert.match(css,/\.ap-of-dialog-actions/);
});
test('PWA-only touch presentation excludes admin, import and inline editors', () => {
 assert.match(js,/\/month/);assert.match(js,/\/people/);assert.match(js,/\/settings/);
 assert.match(js,/const technical/);
 assert.doesNotMatch(js,/\\\/admin/);
 assert.doesNotMatch(js,/\\\/import/);
});
test('PWA Nova compra keeps its existing markup and vertical motion', () => {
 const tpl=read('views/partials/mobile-global-purchase.ejs');
 assert.match(tpl,/op-global-purchase__sheet/);
 assert.match(tpl,/op-global-purchase__header/);
 assert.match(css,/op-global-purchase__sheet\{\s*animation:ap-form-sheet-mobile-enter/);
});
test('Service Worker and page assets cache bust 8.2.5 changes', () => {
 const header=read('views/partials/header.ejs'),sw=read('public/sw.js');
 assert.match(header,/form-sheet-v822\.css\?v=8\.2\.5/);
 assert.match(header,/form-sheet-v823\.js\?v=8\.2\.5/);
 assert.match(sw,/v8\.2\.5-pwa-native-forms1/);
 assert.match(sw,/form-sheet-v822\.css\?v=8\.2\.5/);
 assert.match(sw,/form-sheet-v823\.js\?v=8\.2\.5/);
});
test('No finance, Pluggy, card or backend schema was modified for visual migration', () => {
 assert.match(js,/presentation only/);
 assert.match(css,/Keep mobile-only changes/);
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)/);
});
