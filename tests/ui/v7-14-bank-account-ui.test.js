'use strict';





const test = require('node:test');


const assert = require('node:assert/strict');


const fs = require('node:fs');


const path = require('node:path');





const root = path.resolve(__dirname, '../..');


const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');





test('7.14.3 UI: nova pagina mantem Visao geral, Fluxo e Contas bancarias', () => {


  const view = read('views/bank-account.ejs');


  assert.match(view, /data-bank-account-v2/);


  assert.match(view, />Visão geral</);


  assert.match(view, />Fluxo</);


  assert.match(view, />Contas bancárias</);


  assert.match(view, /Cartões x entradas/);


  assert.match(view, /Posição após cartões/);


  assert.doesNotMatch(view, /Patrimônio líquido/);


});





test('7.14.3 UI: detalhamento mostra Contas hoje fora da Visao financeira do mes', () => {


  const detail = read('views/detalhamento.ejs');


  const overview = detail.indexOf('dv80-overview');


  const bank = detail.indexOf('Contas hoje');


  const finance = detail.indexOf('id="grana-entra"');


  assert.ok(overview >= 0 && bank > overview && finance > bank,
    'Contas hoje deve permanecer independente da competência e antes dos controles do mês');


  assert.match(detail, /dv80-bank-inner/);


  assert.match(detail, /bankAccountsToday.accounts/);


  assert.match(detail, /href="\/bank-account\/<%= year %>\/<%= month %>"/);


});





test('7.14.3 UI: navegacao bancaria e condicional e Resumo move para Mais no telefone', () => {


  const header = read('views/partials/header.ejs');


  const footer = read('views/partials/footer.ejs');


  assert.match(header, /bankAccountsEnabled/);


  assert.match(header, /href: `\/bank-account\/\$\{yNav\}\/\$\{mNav\}`/);


  assert.match(footer, /bottomBankAccountsEnabled/);


  assert.match(footer, /href="\/bank-account\/<%= yFoot %>\/<%= mFoot %>"/);


  assert.match(footer, /href="\/summary\//);


  assert.match(footer, /Conta/);


});





test('7.14.3 UI: Items Pluggy permitem opt-in individual e nenhum checkbox nasce marcado', () => {


  const view = read('views/pluggy-item.ejs');


  assert.match(view, /Conta bancária disponível/);


  assert.match(view, /name="account_ids"/);


  assert.match(view, /Ativar selecionadas/);


  assert.match(view, /Agora não/);


  assert.doesNotMatch(view, /name="account_ids"[^>]*checked/i);


});





test('7.14.3 UI: bloco de despesas futuras e condicional', () => {


  const view = read('views/bank-account.ejs');


  assert.match(view, /bank\.futurePending\|\|\[\]\)\.length/);


  assert.match(view, /Despesas futuras/);


});





test('7.14.3 UI: phone e large device tem composicao distinta de Contas hoje', () => {


  const css = read('public/rebrand.css');


  assert.match(css, /html\.op-device-phone[\s\S]*?\.ap-bank-today__mobile/);


  assert.match(css, /html\.op-device-large[\s\S]*?\.ap-bank-today__desktop/);


});





test('7.14.3 UI: cache PWA e marker de shell foram atualizados', () => {


  assert.match(read('public/sw.js'), /v8\.0\.50-settings-prototype-complete1/);


  assert.match(read('views/partials/header.ejs'), /data-op-rebrand="v7\.14\.6"/);


});


