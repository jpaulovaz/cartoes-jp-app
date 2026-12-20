'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=(rel)=>fs.readFileSync(path.join(root,rel),'utf8');

test('UI-07A1 removes the retired Compras comigo entry points',()=>{
  const network=read('views/partials/people/network-list-section.ejs');
  const js=read('public/app.js');
  const css=read('public/app.css');
  assert.doesNotMatch(network,/compras-comigo|Compras comigo/i);
  assert.doesNotMatch(js,/data-compras-comigo|comprasComigo/i);
  assert.doesNotMatch(css,/Compras comigo hero actions|op-btn-accent-soft/i);
  assert.equal(fs.existsSync(path.join(root,'views/people-compras-comigo.ejs')),false);
});

test('UI-07A1 bumps PWA cache after removing legacy UI',()=>{
  const sw=read('public/sw.js');
  assert.match(sw,/acerttapay-static-v8\.0\.35-global-rich-select1/);
  assert.match(sw,/acerttapay-runtime-v8\.0\.35-global-rich-select1/);
});
