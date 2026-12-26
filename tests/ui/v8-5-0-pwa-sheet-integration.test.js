'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=path=>fs.readFileSync(require('node:path').join(root,path),'utf8');
const header=read('views/partials/header.ejs');
const sw=read('public/sw.js');
const app=read('public/app.js');
const base=read('public/form-sheet-v823.js');
const css=read('public/pwa-sheet-gestures-v850.css');
const pkg=require('../../package.json');
const lock=require('../../package-lock.json');

test('8.5.0: header, versão, lockfile, PWA e service worker alinhados',()=>{
  assert.equal(pkg.version,'8.5.0');
  assert.equal(lock.version,'8.5.0');
  assert.equal(lock.packages[''].version,'8.5.0');
  assert.match(header,/pwa-sheet-gestures-v850\.css\?v=8\.5\.0/);
  assert.match(header,/pwa-sheet-gestures-v850\.js\?v=8\.5\.0/);
  assert.match(sw,/pwa-sheet-gestures-v850\.css\?v=8\.5\.0/);
  assert.match(sw,/pwa-sheet-gestures-v850\.js\?v=8\.5\.0/);
  assert.match(header,/form-sheet-v823\.js\?v=8\.5\.0/);
  assert.match(sw,/form-sheet-v823\.js\?v=8\.5\.0/);
  assert.match(sw,/acerttapay-static-v8\.5\.0/);
  assert.match(header,/app\.js\?v=8\.5\.0/);
  assert.match(sw,/app\.js\?v=8\.5\.0/);
});
test('8.5.0: formulário global não é descartado pelo gesto sem o tratamento de rascunho',()=>{
  assert.match(app,/function setupGlobalManualPurchaseModal\(\)/);
  assert.match(app,/persistManualPurchaseDraftFromForm\(form, \{ force: true \}\)/);
  assert.match(app,/modal\.dataset\.apGestureBusy = '1'/);
  assert.match(app,/delete modal\.dataset\.apGestureBusy/);
});
test('8.5.0: Central não fecha durante requisição de marcação/exclusão',()=>{
  assert.match(app,/center\.dataset\.apGestureBusy = '1'/);
  assert.match(app,/delete center\.dataset\.apGestureBusy/);
  assert.match(app,/function closeCenter\(\)/);
});
test('8.5.0: animação de fechamento preexistente não intercepta gestos já autorizados',()=>{
  assert.match(base,/root\.dataset\.apGestureClosing === '1'/);
});
test('8.5.0: Desktop não recebe alteração de altura ou drag',()=>{
  assert.match(css,/html\.ap-gesture-mobile \.ap-gesture-sheet--active/);
  assert.match(css,/\.ap-gesture-grip\{display:none\}/);
});
