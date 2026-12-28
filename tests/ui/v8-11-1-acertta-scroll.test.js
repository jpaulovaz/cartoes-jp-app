'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const at=f=>fs.readFileSync(path.join(__dirname,'../..',f),'utf8');
const source=at('public/acertta.js');
function target(view,mode){
  const start=source.indexOf('  function scrollTargetForMessage(');
  const end=source.indexOf('  function queueChatScroll(',start);
  assert.ok(start>0 && end>start);
  return vm.runInNewContext(`${source.slice(start,end)}\nscrollTargetForMessage(view,mode)`,{view,mode},{timeout:1000});
}

test('apos montar animacao, rolagem usa altura atual da lista de mensagens',()=>{
  const v={scrollTop:0,scrollHeight:950,viewportHeight:360,viewportTop:100,messageTop:800,messageHeight:85};
  assert.equal(target(v,'end'),590);
  assert.match(source,/renderConsulting\(loading\);queueChatScroll\(loading,'end',true\)/);
  assert.match(source,/requestAnimationFrame\(\(\)=>/);
});

test('resposta curta fica integralmente visivel e resposta longa exibe o inicio',()=>{
  const v={scrollTop:270,scrollHeight:1000,viewportHeight:360,viewportTop:100,messageTop:420,messageHeight:250};
  assert.equal(target(v,'answer'),640); // ultima mensagem cabe inteira
  assert.equal(target({...v,messageHeight:600},'answer'),578); // mostra o inicio da mensagem longa
  assert.match(source,/renderAnswer\(loading,result\.answer\);queueChatScroll\(loading,'answer'\)/);
});

test('interacao do usuario bloqueia retorno forcado e somente area interna rola',()=>{
  assert.match(source,/box\.addEventListener\('wheel',markUserMoved/);
  assert.match(source,/box\.addEventListener\('touchmove',markUserMoved/);
  assert.match(source,/box\.addEventListener\('pointerdown',markUserMoved/);
  assert.match(source,/!force && busy && userMovedDuringRequest/);
  assert.match(source,/box\.scrollTop=scrollTargetForMessage/);
  assert.doesNotMatch(source,/\.scrollIntoView\(/);
  assert.doesNotMatch(source,/window\.scrollTo\(/);
});

test('teclado no celular preserva composer e mensagens, nao afeta permissao financeira',()=>{
  const css=at('public/acertta.css');
  assert.match(source,/fitMobileChat\(\)/);
  assert.match(source,/visualViewport\?\.addEventListener\('resize'/);
  assert.match(source,/userMovedDuringRequest/);
  assert.match(css,/\.ap-acertta-messages \{min-height:0;overflow-y:auto/);
  assert.match(css,/\.ap-acertta-compose \{flex:0 0 auto/);
  assert.match(css,/prefers-reduced-motion:reduce/);
  const sw=at('public/sw.js');
  assert.match(sw,/acerttapay-static-v8\.11\.1-acertta-scroll/);
  assert.match(sw,/acertta\.js\?v=8\.11\.1/);
  assert.match(at('views/acertta.ejs'),/acertta\.js\?v=8\.11\.1/);
});
