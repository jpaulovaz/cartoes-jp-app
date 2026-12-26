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

test('8.5.x: header, versão, lockfile, PWA e service worker alinhados',()=>{
  assert.match(pkg.version,/^8\.5\.\d+$/);
  assert.equal(lock.version,pkg.version);
  assert.equal(lock.packages[''].version,pkg.version);
  const current=pkg.version.replace(/\./g,'\\.');
  const assets=['pwa-sheet-gestures-v850.css','pwa-sheet-gestures-v850.js','form-sheet-v823.js','app.js'];
  for(const asset of assets){
    const name=asset.replace(/\./g,'\\.');
    const regex=new RegExp(`${name}\\?v=${current}`);
    assert.match(header,regex,`HTML cache busting ausente: ${asset}`);
    assert.match(sw,regex,`Service Worker precisa da mesma URL: ${asset}`);
  }
  assert.match(sw,new RegExp(`acerttapay-static-v${current}`));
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
