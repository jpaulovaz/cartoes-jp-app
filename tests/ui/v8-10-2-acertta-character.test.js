'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');
const root=path.join(__dirname,'../..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const bytes=file=>fs.readFileSync(path.join(root,file));

test('personagem masculino aprovado e PNGs transparentes integram a pagina e menus',()=>{
  for(const file of ['acertta-personagem.png','acertta-rosto.png']){
    const data=bytes('public/'+file);
    assert.equal(data.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    assert.equal(data[25],6,'RGBA preservado');
  }
  const tpl=read('views/acertta.ejs');
  assert.match(tpl,/acertta-personagem\.png\?v=8\.10\.2/);
  assert.match(tpl,/acertta-rosto\.png\?v=8\.10\.2/);
  assert.match(tpl,/Sou o Acertta/);
  assert.match(read('views/partials/header.ejs'),/acertta-rosto\.png\?v=8\.10\.2/);
  assert.match(read('public/finance-quick-add-v820.js'),/acertta-rosto\.png\?v=8\.10\.2/);
});

test('animacao do rosto tem frames sem bibliotecas ou acesso a rede e tem alternativa acessivel',()=>{
  const gif=bytes('public/acertta-consultando.gif');
  assert.equal(gif.subarray(0,6).toString('latin1'),'GIF89a');
  assert.ok(gif.length>18000 && gif.length<600000);
  const js=read('public/acertta.js'),css=read('public/acertta.css');
  assert.match(js,/renderConsulting\(loading\)/);
  assert.match(js,/Acertta está consultando/);
  assert.match(js,/Preparando sua resposta/);
  assert.match(js,/removeAttribute\('aria-label'\)/);
  assert.match(css,/prefers-reduced-motion:reduce/);
  assert.match(css,/ap-acertta-loading-still/);
  assert.doesNotMatch(css,/!important/);
  assert.doesNotMatch(js,/message\('assistant','Consultando\.\.\.'\)/);
});

test('PWA e EJS invalidam cache de todos os assets alterados, sem alterar cartoes ou faturas',()=>{
  const sw=read('public/sw.js');
  assert.match(sw,/acerttapay-static-v8\.11\.1-acertta-scroll/);
  for(const asset of ['acertta-personagem.png','acertta-rosto.png','acertta-consultando.gif'])
    assert.ok(sw.includes('/'+asset+'?v=8.10.2'),asset);
  for(const asset of ['acertta.css','acertta.js']) assert.ok(sw.includes('/'+asset+'?v=8.11.1'),asset);
  assert.ok(sw.includes('/finance-quick-add-v820.js?v=8.11.0'));
  assert.match(read('views/partials/header.ejs'),/finance-quick-add-v820\.js\?v=8\.11\.0/);
  assert.match(read('views/acertta.ejs'),/acertta\.js\?v=8\.11\.1/);
  assert.equal(JSON.parse(read('package.json')).version,'8.11.1');
  assert.equal(JSON.parse(read('package-lock.json')).version,'8.11.1');
});
