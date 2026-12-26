'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const view=fs.readFileSync(path.join(root,'views/month.ejs'),'utf8');
const css=fs.readFileSync(path.join(root,'public/purchase-unified-v835.css'),'utf8');
test('8.4.4: grade 3/4/5 responsiva, fotos proporcionais e nomes em uma linha',()=>{
  assert.match(css,/grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(css,/@media\(min-width:390px\)[^\n]*repeat\(4,minmax\(0,1fr\)\)/);
  assert.match(css,/@media\(min-width:768px\)[^\n]*repeat\(5,minmax\(0,1fr\)\)/);
  assert.match(css,/\.ap-purchase-person-card\{min-height:108px;height:100%;width:100%/);
  assert.match(css,/white-space:nowrap;overflow-wrap:normal/);
  assert.match(view,/name\.textContent = firstName/);
  assert.match(view,/input\.setAttribute\('aria-label', displayName/);
});
test('8.4.4: modal bloqueia deslocamento externo; somente conteudo central rola',()=>{
  assert.match(css,/\[data-month-sheet-root\]\{height:100dvh;overflow:hidden\}/);
  assert.match(css,/\.ap-form-sheet__layout\{height:100%;min-height:0;max-height:100%;overflow:hidden;align-items:center\}/);
  assert.match(css,/\[data-month-sheet-body\]\{min-height:0;overflow-y:auto;overscroll-behavior:contain\}/);
  assert.match(view,/focus\(\{ preventScroll: true \}\)/);
  assert.doesNotMatch(view.slice(view.indexOf('function openMonthSheet'),view.indexOf('async function resolveSelectionScope')), /button\.focus\(\)/);
  assert.match(view,/const preservedScroll = sheetScroll\?\.scrollTop \?\? 0/);
  assert.match(view,/if \(sheetScroll\) sheetScroll\.scrollTop = preservedScroll/);
});
