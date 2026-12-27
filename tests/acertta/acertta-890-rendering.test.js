'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'../..');
test('Markdown de compras com asteriscos e entidades numericas nao executa HTML',()=>{
  const source=fs.readFileSync(path.join(root,'public/acertta.js'),'utf8');
  const start=source.indexOf('  const allowedLink=');
  const end=source.indexOf('  function message(role,content)',start);
  assert.ok(start>=0&&end>start);
  const made=[];
  const elt=tag=>{
    const node={tagName:tag.toUpperCase(),children:[],textContent:'',href:'',appendChild(item){this.children.push(item);}};
    made.push(node);return node;
  };
  const doc={createElement:elt,createTextNode:t=>({nodeType:3,textContent:String(t)})};
  const holder=elt('div');
  const raw='### Compras recentes\n\n**Uber UBER&#x20;*&#x54;RIP HELP.U**: R$ 10,93\n\n- Cigarro: R$ 40,00\n\n[Abrir Compras](/month/2027/1)\n\n[externo](https://example.org)\n\n<img src=x onerror=alert(1)>';
  vm.runInNewContext(`${source.slice(start,end)}\nrenderAnswer(holder,raw);`,{document:doc,holder,raw},{timeout:1500});
  assert.ok(made.some(x=>x.tagName==='STRONG'&&x.textContent.includes('UBER *TRIP')));
  assert.ok(made.some(x=>x.tagName==='H3'));
  assert.ok(made.some(x=>x.tagName==='UL'));
  const links=made.filter(x=>x.tagName==='A');
  assert.equal(links.length,1);assert.equal(links[0].href,'/month/2027/1');
  assert.equal(made.some(x=>['IMG','IFRAME','SCRIPT'].includes(x.tagName)),false);
  assert.ok(made.some(x=>x.tagName==='P'&&x.children.some(y=>y.textContent.includes('<img'))));
});
test('scripts e estilos da Acertta invalidam cache PWA na versao 8.10.2',()=>{
  const sw=fs.readFileSync(path.join(root,'public/sw.js'),'utf8');
  const ejs=fs.readFileSync(path.join(root,'views/acertta.ejs'),'utf8');
  const header=fs.readFileSync(path.join(root,'views/partials/header.ejs'),'utf8');
  assert.match(sw,/acerttapay-static-v8\.10\.2-acertta-mascote/);
  assert.match(sw,/acertta\.js\?v=8\.10\.2/);
  assert.match(sw,/acertta\.css\?v=8\.10\.2/);
  assert.match(ejs,/acertta\.js\?v=8\.10\.2/);
  assert.match(header,/acertta\.css\?v=8\.10\.2/);
});
