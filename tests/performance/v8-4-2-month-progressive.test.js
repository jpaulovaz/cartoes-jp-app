'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { MONTH_LEDGER_PAGE_SIZE, monthRowsSignature, parseOffset, monthPage, monthLedgerRowHelpers } = require('../../src/services/monthLedgerPaging.service');
const root=path.resolve(__dirname,'../..');
const read=filepath=>fs.readFileSync(path.join(root,filepath),'utf8');
const makeRows = (count) => Array.from({length:count}, (_,i)=>({
  kind:'own', id:`txn:${i+1}`,txn:{id:i+1,amount_cents:i*2,description:`Compra ${i+1}`,txn_date:'2026-12-01',alloc_count:i%4,card_id:7}
}));

test('lista de 338 compras entrega 40 inicialmente e lotes estáveis sem perdas ou duplicidades',()=>{
  assert.equal(MONTH_LEDGER_PAGE_SIZE,40);
  const rows=makeRows(338);
  let offset=0, seen=[];
  while(offset<rows.length) {
    const page=monthPage(rows,offset);
    assert.ok(page.rows.length>0 && page.rows.length<=40);
    assert.equal(page.total,338);
    seen=seen.concat(page.rows.map(r=>r.txn.id));
    assert.ok(page.nextOffset>offset);
    assert.equal(page.hasMore,page.nextOffset<338);
    offset=page.nextOffset;
  }
  assert.equal(offset,338);
  assert.equal(new Set(seen).size,338);
  assert.deepEqual(seen,rows.map(r=>r.txn.id));
  assert.deepEqual(monthPage(rows,0).rows,rows.slice(0,40));
  assert.deepEqual(monthPage(rows,400),{rows:[],nextOffset:338,total:338,hasMore:false});
  assert.deepEqual(monthPage([],0),{rows:[],nextOffset:0,total:0,hasMore:false});
});

test('filtro e ordenação ficam a cargo da consulta; a paginação preserva a ordem de entrada',()=>{
  const filtered=[makeRows(6)[4],makeRows(6)[2],makeRows(6)[0]];
  assert.deepEqual(monthPage(filtered,0).rows.map(r=>r.txn.id),[5,3,1]);
  assert.equal(monthRowsSignature(filtered).length,64);
  assert.notEqual(monthRowsSignature(filtered),monthRowsSignature(filtered.slice().reverse()));
});

test('assinatura detecta edição de compras, mudança de ordem ou exclusão durante a rolagem',()=>{
  const rows=makeRows(55);
  const first=monthRowsSignature(rows);
  assert.equal(first,monthRowsSignature(makeRows(55)));
  rows[50].txn.amount_cents++;
  assert.notEqual(first,monthRowsSignature(rows));
  const after=monthRowsSignature(rows);
  rows.pop();
  assert.notEqual(after,monthRowsSignature(rows));
});

test('offset aceita somente índices inteiros positivos delimitados',()=>{
  for(const value of ['0','40','9999999']) assert.equal(parseOffset(value),Number(value));
  for(const value of ['','-1','1.5','01','99999999','1 OR 1=1',[],null,undefined]) assert.equal(parseOffset(value),null);
});

test('fragmentos requerem autenticação, assinatura e nao recebem totais da pagina inicial',()=>{
  const runtime=read('server.runtime.js');
  const fragment=runtime.slice(runtime.indexOf('function renderMonthWithProgressiveRows'),runtime.indexOf('app.get("/txn/manual/options"'));
  assert.match(runtime,/app\.get\("\/month\/:year\/:month\/rows", ensureAuthenticated, renderMonthWithProgressiveRows\)/);
  assert.match(fragment,/setNoStoreHeaders\(res\)/);
  assert.match(fragment,/requestedSignature !== monthPagingSignature/);
  assert.match(fragment,/res\.status\(409\)/);
  assert.match(fragment,/monthPage\(monthLedgerRows, offset\)/);
  assert.match(fragment,/res\.render\('partials\/month-ledger-rows'/);
  assert.ok(fragment.indexOf('if (isRowFragment)')<fragment.indexOf('calculateMonthPageKpis(monthOverviewForKpis'));
  assert.match(fragment,/monthInitialLimit: MONTH_LEDGER_PAGE_SIZE/);
});

test('HTML inicial é limitado; compras restantes usam a mesma partial EJS',()=>{
  const view=read('views/month.ejs');
  const partial=read('views/partials/month-ledger-rows.ejs');
  assert.match(view,/focusTxnId \? monthLedgerRowsForView : monthLedgerRowsForView\.slice\(0, monthInitialLimit\)/);
  assert.match(view,/include\('partials\/month-ledger-rows'/);
  assert.match(partial,/monthLedgerRowsForView\.forEach/);
  for (const token of ['data-month-row','data-txn-id','share_delivery_by_person','participantPeople.slice(0, 4)','purchase_category_name','card_number','amount_cents']) {
    assert.ok(partial.includes(token),`Partial não preserva ${token}`);
  }
  assert.match(view,/loadMoreMonthRows\(\)/);
  assert.match(view,/bindMonthRow\(row\)/);
  assert.match(view,/observer\.observe\(moreContainer\)/);
  assert.match(view,/data-month-load-more-button hidden>Mostrar mais compras/);
  assert.match(view,/moreButton\.hidden = hasAutoLoad/);
  assert.match(view,/moreButton.hidden = false; moreButton.textContent = 'Tentar novamente'/);
  assert.match(view,/moreButton.hidden = false; moreButton.textContent = 'Atualizar página'/);
  assert.match(view,/const hasAutoLoad = 'IntersectionObserver' in window/);
  assert.match(read('public/app.js'),/monthRoot\.addEventListener\('click'/);
});

test('identificação dos participantes continua seguindo a regra visual anterior',()=>{
  const self={id:1,name:'João Vaz',is_owner:1};
  const contact={id:2,name:'Ana Mendes',profile_kind:'contact'};
  assert.equal(monthLedgerRowHelpers.getParticipantDisplayName(self),'Eu');
  assert.equal(monthLedgerRowHelpers.getParticipantChipLabel(self,1),'Só eu');
  assert.equal(monthLedgerRowHelpers.getParticipantChipLabel(self,2),'Eu');
  assert.equal(monthLedgerRowHelpers.getParticipantDisplayName(contact),'Ana Mendes');
  assert.equal(monthLedgerRowHelpers.getParticipantChipLabel(contact,2),'Ana');
  assert.equal(monthLedgerRowHelpers.getParticipantInitials(contact),'AM');
  assert.equal(monthLedgerRowHelpers.getParticipantPhotoUrl({linked_user_photo_url:'/a.jpg'}),'/a.jpg');
});

test('imagens de origem Pluggy não atrasam o load; removido overlay após salvar',()=>{
  assert.match(read('views/partials/month-ledger-rows.ejs'),/loading="lazy" decoding="async" data-pluggy-origin-logo/);
  const js=read('public/month-action-continuity.js');
  assert.doesNotMatch(js,/DOMContentLoaded|ap-month-action-transition__spinner/);
  assert.match(js,/window\.location\.reload\(\)/);
});


test('retorno de edicao recupera compra que esta num lote posterior',()=>{
  const app=read('public/app.js');
  const view=read('views/month.ejs');
  assert.match(app,/restoredMonthPosition = restorePageScrollState\('op-month-scroll'\)/);
  assert.match(app,/__apMonthPendingScrollTarget = restoredMonthPosition\.selector/);
  assert.match(view,/window\.__apMonthPendingScrollTarget/);
  assert.match(view,/restoreTarget\.scrollIntoView\(\{ block: 'center', behavior: 'auto' \}\)/);
  assert.match(view,/window\.setTimeout\(\(\) => loadMoreMonthRows\(\), 0\)/);
});
