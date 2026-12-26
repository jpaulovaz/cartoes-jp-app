'use strict';


const test=require('node:test');


const assert=require('node:assert/strict');


const fs=require('node:fs');


const path=require('node:path');


const root=path.resolve(__dirname,'../..');


const read=(file)=>fs.readFileSync(path.join(root,file),'utf8');





test('5.4.1 version and service worker cache are aligned',()=>{


  assert.equal(JSON.parse(read('package.json')).version,'8.0.50');


  assert.match(read('public/sw.js'),/acerttapay-static-v8\.0\.50-settings-prototype-complete1/);


  assert.match(read('public/sw.js'),/acerttapay-runtime-v8\.0\.50-settings-prototype-complete1/);


});





test('5.2.0 keeps rich picklists only where rich information is needed',()=>{


  const css=read('public/app.css');


  const month=(read('views/month.ejs') + read('views/partials/month-ledger-rows.ejs'));


  const account=read('views/pluggy-account.ejs');


  assert.match(css,/select:not\(\[multiple\]\)/);


  assert.match(css,/\.op-rich-select-toggle/);


  assert.match(month,/data-month-person-picker/);


  assert.match(month,/Minha Rede/);


  assert.match(account,/data-pluggy-card-picker/);


  assert.match(account,/Adicionar novo cartão/);


  assert.doesNotMatch(account,/Criar um cartão novo/);


});





test('5.2.0 uses official Pluggy favicon in month with local fallback behavior',()=>{


  const month=(read('views/month.ejs') + read('views/partials/month-ledger-rows.ejs'));


  assert.match(month,/https:\/\/www\.pluggy\.ai\/favicon\.ico/);


  assert.match(month,/data-pluggy-origin-logo/);


  assert.match(month,/\/institutions\/default\.svg/);


  assert.doesNotMatch(month,/>Via Pluggy</);


  assert.match(month,/Importada via Pluggy/);


});





test('5.2.0 simplifies detail, people and settings without removing underlying modules',()=>{


  const detail=read('views/detalhamento.ejs');


  const people=read('views/people.ejs');


  const settings=read('views/partials/settings/profile-section.ejs');


  assert.doesNotMatch(detail,/Saúde dos Cartões|Com terceiros|Radar do cartão/);


  assert.match(people,/if \(pendingRequests\.length\)/);


  assert.doesNotMatch(settings,/Resumo rápido/);


  assert.match(settings,/Foto do perfil/);


});





test('5.2.0 moves card creation into an app modal',()=>{


  const cards=read('views/cards.ejs');


  assert.match(cards,/data-wallet-add/);
  assert.match(cards,/data-wallet-panel="add"/);


  assert.match(cards,/role="dialog" aria-modal="true"/);


  assert.match(cards,/Adicionar cartão/);


  assert.doesNotMatch(cards,/form\.scrollIntoView/);


});





test('5.2.0 Gate removes the custom keypad and reduces login noise',()=>{


  const login=read('views/login_oauth.ejs');


  const lock=read('views/lock.ejs');


  assert.match(login,/Bem-vindo ao AcerttaPay/);
  assert.match(login,/ap-access-panel--login/);


  assert.match(login,/Continuar com Google/);


  assert.doesNotMatch(login,/Só entra aqui quem já recebeu convite/);


  assert.doesNotMatch(lock,/id="lockPinPad"/);


  assert.match(lock,/Digite seu PIN/);


  assert.match(lock,/Outras opções/);


  assert.match(lock,/inputmode="numeric"/);


});





test('5.2.0 Pluggy actions are compact and destructive removal is explicit',()=>{


  const list=read('views/pluggy.ejs');


  const item=read('views/pluggy-item.ejs');


  assert.match(list,/op-pluggy-connection-card/);


  assert.match(list,/ap-pluggy-connection-head/);


  assert.match(list,/ap-pluggy-connection-arrow/);


  assert.match(item,/op-btn-danger-soft op-btn--compact">Remover instituição/);


  assert.match(item,/op-btn-info op-btn--compact shrink-0(?: [^\"]+)*">Gerenciar vínculos/);


});


