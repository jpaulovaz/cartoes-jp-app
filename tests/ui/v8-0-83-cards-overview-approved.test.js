 'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=rel=>fs.readFileSync(path.join(root,rel),'utf8');
const view=read('views/cards-overview.ejs');
const css=read('public/cards-overview-v83.css');
const js=read('public/cards-overview-v83.js');
const header=read('views/partials/header.ejs');
const sw=read('public/sw.js');
const runtime=read('server.runtime.js');

test('8.0.83: design aprovado substitui a interface antiga e preserva os contratos',()=>{
  for (const marker of ['Cartões e faturas','Faturas por cartão','data-c83-filter="all"','data-c83-filter="pending"','data-c83-filter="paid"','data-c83-order','data-c83-template','data-c83-actions','isClosed','formatBRLFromCents']) assert.ok(view.includes(marker),marker);
  assert.doesNotMatch(view, /op-mobile-pro-invoice|op-mobile-pro-balance-card|op-cards-overview-quick-grid/);
  assert.match(view,/href="\/cards"/);
  assert.match(view,/href="\/analytics\//);
  assert.match(view,/href="\/summary\//);
  assert.match(view,/href="\/month\//);
  assert.match(view,/getCardBrandMeta\(card\.display_brand\)/);
  assert.match(view,/card\.display_last4/);
  assert.match(view,/remaining = Math\.max\(0, total - paid\)/);
});

test('8.0.83: comportamento do filtro/ordem e painel respeita frontend sem nova escrita financeira',()=>{
  for(const marker of ['aria-pressed','filter === \'paid\'','filter === \'pending\'','localeCompare','replaceChildren','focus()','Escape','previousOverflow']) assert.ok(js.includes(marker),marker);
  assert.doesNotMatch(js,/fetch\(|XMLHttpRequest|\.post\(/);
  assert.match(css,/html\.dark \.co83/);
  assert.match(css,/body\.op-device-phone \.co83 \.invoice-grid/);
  assert.match(css,/\.co83 \.overlay/);
});

test('8.0.83: cadastro visual de cartões é idêntico ao de /cards, sem inferência pelo nome',()=>{
  assert.match(runtime,/getCardsPage: userId => sharedCardVisualService\.getCardsPage\(userId\)/);
  const {createSummaryService}=require('../../src/services/summary.service');
  const samples=[{card_id:3,card_name:'Card',paid_cents:10,total_cents:300,due_date:'2027-01-15'}];
  const service=createSummaryService({
    repository:{parseMonthYear:()=>({month:12,year:2026}), buildMonthlyReviewViewModel:()=>({cardsPanel:samples,cards:[{id:3,brand:'visa',last4:'8888'}]})},
    getCardsPage:()=>({cards:[{id:3,display_brand:'mastercard',effective_last4:'1702',pluggy_linked:true}]})
  });
  const result=service.getCardsOverviewPage(1,{month:12,year:2026});
  assert.equal(result.viewModel.cardsPanel[0].display_brand,'mastercard');
  assert.equal(result.viewModel.cardsPanel[0].display_last4,'1702');
  assert.equal(result.viewModel.cardsPanel[0].pluggy_linked,true);
  assert.deepEqual(samples,[{card_id:3,card_name:'Card',paid_cents:10,total_cents:300,due_date:'2027-01-15'}]);
});

test('8.0.83: validação por usuário e dados sem imagem usam fallback',()=>{
  const {createSummaryService}=require('../../src/services/summary.service');
  const service=createSummaryService({repository:{parseMonthYear:()=>({month:12,year:2026}),buildMonthlyReviewViewModel:()=>({cardsPanel:[{card_id:9,total_cents:1000}],cards:[{id:9,brand:'',last4:'12ab'}]})}});
  const result=service.getCardsOverviewPage(1,{month:12,year:2026});
  assert.equal(result.viewModel.cardsPanel[0].display_last4,'');
  assert.equal(result.viewModel.cardsPanel[0].display_brand,'');
  assert.match(view,/Bandeira não informada/);
});

test('8.0.83: títulos relacionados ao menu, cache e versão consistentes',()=>{
  assert.match(read('views/month.ejs'),/Compras do mês/);
  assert.match(read('views/home.ejs'),/Panorama mensal/);
  assert.match(read('views/partials/geral-month-card.ejs'),/Cartões do mês/);
  assert.doesNotMatch(read('views/month.ejs'),/Compras da compet&ecirc;ncia/);
  const pkg=JSON.parse(read('package.json')); const lock=JSON.parse(read('package-lock.json'));
  assert.equal(pkg.version,'8.0.86');assert.equal(lock.version,pkg.version);assert.equal(lock.packages[''].version,pkg.version);
  for(const asset of ['/cards-overview-v83.css?v=8.0.83','/cards-overview-v83.js?v=8.0.83']) assert.ok(sw.includes(asset),asset);
  assert.match(header,/cards-overview-v83\.css\?v=8\.0\.83/);
  assert.match(sw,/v8\.0\.86-analytics-card-headings1/);
});
