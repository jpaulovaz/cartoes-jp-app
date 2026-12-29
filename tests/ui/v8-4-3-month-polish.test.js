'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = name => fs.readFileSync(path.join(root,name),'utf8');
const view = read('views/month.ejs');
const css = read('public/purchase-unified-v835.css');

function makeCardFactory() {
  const part = view.slice(view.indexOf('function buildPersonCard'), view.indexOf('function buildEqualShareMapLocal'));
  assert.ok(part.startsWith('function buildPersonCard'));
  const document = {createElement(tag){return {
    tag, children:[], attrs:{},
    appendChild(child){this.children.push(child);},
    setAttribute(key,value){this.attrs[key]=value;}
  };}};
  return new Function('document','getParticipantPhotoUrlClient',part+'\nreturn buildPersonCard;')(document,person=>person?.photo_url||'');
}

test('8.4.3: apenas primeiro nome é visível; acessibilidade e IDs continuam integrais',()=>{
  const make=makeCardFactory();
  const aline=make({id:7,name:'Aline Veloso',photo_url:'/aline.jpg'},true);
  const input=aline.children[0];
  const card=aline.children[1];
  assert.equal(input.value,'7');
  assert.equal(input.checked,true);
  assert.equal(input.attrs['aria-label'],'Aline Veloso');
  assert.equal(aline.title,'Aline Veloso');
  assert.equal(card.children[0].alt,'Aline Veloso');
  assert.equal(card.children[1].textContent,'Aline');
  const self=make({id:1,name:'João Paulo de Mattos',is_self:true},false);
  assert.equal(self.children[1].children[1].textContent,'Eu');
  assert.equal(self.children[0].attrs['aria-label'],'Eu');
  const one=make({id:9,name:'  Ana   Maria  '},false);
  assert.equal(one.children[1].children[1].textContent,'Ana');
  const fallback=make({id:10,name:'Alexandrina Rodrigues'},false);
  assert.equal(fallback.children[1].children[1].textContent,'Alexandrina');
});

test('8.4.4: nomes não quebram; grade compacta 3/4/5 colunas e altura uniforme',()=>{
  assert.match(view,/grid.className = 'ap-purchase-person-grid grid items-stretch'/);
  assert.match(css,/\.ap-purchase-person-grid\{grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(css,/@media\(min-width:390px\)\{\.ap-purchase-person-grid\{grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
  assert.match(css,/@media\(min-width:768px\)\{\.ap-purchase-person-grid\{grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/);
  assert.match(css,/\.ap-purchase-person-card\{min-height:108px;height:100%;width:100%/);
  const nameRule=css.match(/\.ap-purchase-person-name\{([^}]*)\}/)?.[1];
  assert.ok(nameRule);
  for(const required of ['white-space:nowrap','overflow:hidden','text-overflow:ellipsis','overflow-wrap:normal']) {
    assert.ok(nameRule.includes(required),required);
  }
  assert.ok(!nameRule.includes('anywhere'));
  assert.doesNotMatch(view,/grid-cols-5 items-stretch/);
});

test('8.4.3: carregamento automático é o padrão e o botão fica apenas como recuperação',()=>{
  assert.match(view,/data-month-load-more-button hidden>Mostrar mais compras/);
  assert.match(view,/const hasAutoLoad = 'IntersectionObserver' in window/);
  assert.match(view,/moreButton\.hidden = hasAutoLoad/);
  assert.match(view,/if \(moreStatus\) moreStatus.textContent = 'Não foi possível carregar mais compras\.'/);
  assert.match(view,/moreButton\.textContent = 'Tentar novamente'/);
  assert.match(view,/moreButton\.textContent = 'Atualizar página'/);
  assert.match(view,/observer\?\.disconnect\(\);\s+if \(moreStatus\) moreStatus.textContent = 'Não foi possível carregar mais compras\.'/);
});

test('8.4.3: após rateio, rota mantém limite inicial de 40 e sem animação bloqueante',()=>{
  const runtime=read('server.runtime.js');
  assert.match(runtime,/monthInitialLimit: MONTH_LEDGER_PAGE_SIZE/);
  assert.match(view,/focusTxnId \? monthLedgerRowsForView : monthLedgerRowsForView\.slice\(0, monthInitialLimit\)/);
  assert.match(view,/await postBulkAction\(`\/month\/\$\{currentYear\}\/\$\{currentMonth\}\/bulk\/alloc`, payload\)/);
  assert.match(view,/void refreshMonthInPlace\(\{ successMessage: data\.message \|\| 'Compras atualizadas'/);
  assert.doesNotMatch(view,/month-action-continuity\.css/);
  assert.equal(fs.existsSync(path.join(root,'public/month-action-continuity.css')), false);
});
