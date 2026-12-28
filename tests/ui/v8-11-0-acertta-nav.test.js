'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');
const file=f=>fs.readFileSync(path.join(__dirname,'../..',f),'utf8');
test('menu Desktop exibe Acertta IA, preserva rota e nome do assistente',()=>{
  const header=file('views/partials/header.ejs');
  assert.match(header,/href: '\/acertta', label: 'Acertta IA'/);
  const page=file('views/acertta.ejs');
  assert.match(page,/Sou o Acertta/);
  assert.doesNotMatch(page,/Sou o Acertta IA/);
});
test('menu + do Mobile e PWA exibe IA sem duplicar no Mais',()=>{
  const quick=file('public/finance-quick-add-v820.js');
  const footer=file('views/partials/footer.ejs');
  assert.match(quick,/Conversar com o Acertta IA/);
  assert.match(quick,/data-quick-action="acertta"/);
  assert.doesNotMatch(footer,/href="\/acertta"/);
});
test('PWA tem cache e JS incrementados sem invalidação global de outros fluxos',()=>{
  const sw=file('public/sw.js'),head=file('views/partials/header.ejs');
  assert.match(sw,/acerttapay-static-v8\.11\.1-acertta-scroll/);
  assert.ok(sw.includes('/finance-quick-add-v820.js?v=8.11.0'));
  assert.ok(head.includes('/finance-quick-add-v820.js?v=8.11.0'));
  assert.ok(sw.includes('/acertta-personagem.png?v=8.10.2'));
});
