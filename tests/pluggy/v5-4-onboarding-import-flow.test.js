'use strict';


const test=require('node:test');


const assert=require('node:assert/strict');


const fs=require('node:fs');


const path=require('node:path');


const root=path.resolve(__dirname,'../..');


const read=rel=>fs.readFileSync(path.join(root,rel),'utf8');





test('5.4 registration performs the first collection automatically without requiring an import policy',()=>{


  const routes=read('src/pluggy/routes.js');


  assert.match(routes,/await registerItem\(repo,req\.user\.id,itemId,clientOpts\);[\s\S]{0,260}syncAndReconcile\(req\.user\.id,itemId,\{triggerKind:'initial'\}\)/);


  assert.match(routes,/Instituicao adicionada e primeira consulta concluida/);


  assert.match(routes,/Instituicao adicionada, mas a primeira consulta nao pode ser concluida/);


  assert.match(routes,/A conexao foi preservada; use Verificar agora/);


});





test('5.4 institution page puts card/link setup before import policy',()=>{


  const view=read('views/pluggy-item.ejs');


  const cards=view.indexOf('Contas e cartões financeiros');


  const nav=read('views/partials/pluggy/page-nav.ejs');
  const cardsTab=nav.indexOf('data-tab="links"');
  const importTab=nav.indexOf('data-tab="import"');
  assert.ok(cards>=0&&cardsTab>=0&&importTab>cardsTab,'cartões/vínculos aparecem antes de importação nas abas');
  assert.match(read('views/pluggy-import.ejs'),/data-ap-of-tab-content/);
  assert.doesNotMatch(view,/ap-of-item-import/);


  assert.doesNotMatch(view,/Primeiro vincule os cartões encontrados/);


  assert.doesNotMatch(view,/Depois de organizar os cartões e vínculos/);


});





test('5.4 import policy progressively discloses month fields',()=>{


  const view=read('views/pluggy-import.ejs');


  assert.match(view,/data-import-initial-month/);


  assert.match(view,/A partir de qual fatura\?/);


  assert.match(view,/initialInput\.required=custom/);


  assert.match(view,/data-import-reference-month/);


  assert.match(view,/Primeira fatura considerada/);


  assert.match(view,/data-reference-month-toggle/);


  assert.match(view,/Usar mês atual automaticamente/);


  assert.match(view,/scope\.value==='current'\|\|scope\.value==='next'/);


  assert.match(view,/scope\.value==='custom'/);


});





test('5.4 version and PWA cache are aligned',()=>{


  assert.equal(JSON.parse(read('package.json')).version,'8.0.50');


  const sw=read('public/sw.js');


  assert.match(sw,/acerttapay-static-v8\.0\.50-settings-prototype-complete1/);


  assert.match(sw,/acerttapay-runtime-v8\.0\.50-settings-prototype-complete1/);


});


