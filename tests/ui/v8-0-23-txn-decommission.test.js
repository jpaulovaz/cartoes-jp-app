'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const nav = require('../../src/services/transactionNavigation.service');
const runtime = read('server.runtime.js');
const month = read('views/month.ejs');

function legacyHandler() {
  const start = runtime.indexOf('app.get("/txn/:id", ensureAuthenticated,');
  const end = runtime.indexOf('app.post("/txn/:id/edit",', start);
  assert.ok(start > 0 && end > start);
  const registrations = [];
  const ctx = { app: { get: (url, middleware, cb) => registrations.push({url,cb}) },
    ensureAuthenticated: () => {}, Number,
    getOwnedTransactionMonthHref: (user,id) => user === 1 && id === 25 ? '/month/2026/10?focus_txn=25' : null };
  vm.runInNewContext(runtime.slice(start,end), ctx, {timeout: 1000});
  assert.equal(registrations.length, 1);
  return registrations[0].cb;
}

test('8.0.23: canonical month focus uses the owned competence, rejects invalid IDs', () => {
  assert.equal(nav.buildMonthTransactionHref({id: 25, month: 10, year: 2026}), '/month/2026/10?focus_txn=25');
  for (const bad of [null,{}, {id:25,month:13,year:2026}, {id:0,month:1,year:2026}, {id:25,month:0,year:2026}]) {
    assert.equal(nav.buildMonthTransactionHref(bad), null);
  }
  assert.equal(nav.parseFocusedTransactionId('25'), 25);
  for (const bad of ['0','-2','25x','1%20','1&x=1','9007199254740993',null,{},'01']) {
    assert.equal(nav.parseFocusedTransactionId(bad), null);
  }
});

test('8.0.23: old GET /txn/:id only redirects authorized purchases and never renders legacy page', () => {
  const handler=legacyHandler();
  function run(user,id) {
    const result={};
    handler({user:{id:user},params:{id:String(id)}},
      {redirect:(status,url)=>{result.redirect={status,url};},status:(code)=>({send:(text)=>{result.error={code,text};}})});
    return result;
  }
  assert.deepEqual(run(1,25).redirect,{status:302,url:'/month/2026/10?focus_txn=25'});
  assert.equal(run(2,25).error.code,404);
  assert.equal(run(1,999).error.code,404);
  assert.equal(fs.existsSync(path.join(root,'views/txn.ejs')),false);
  assert.doesNotMatch(runtime,/safeRenderView\(res, ["']txn["']/);
  for (const route of ['/txn/manual','/txn/:id/alloc','/txn/:id/edit','/txn/:id/category','/txn/:id/delete']) {
    assert.ok(runtime.includes(`app.post("${route}"`),`POST financial route preserved: ${route}`);
  }
});

test('8.0.23: /month validates transaction owner and competence before accepting focus or filters', () => {
  assert.match(runtime,/const focusTxnId = focusRaw == null \? null : parseFocusedTransactionId\(focusRaw\)/);
  assert.match(runtime,/const scoped = getTransactionScopeRow\(userId, focusTxnId\)/);
  assert.match(runtime,/Number\(scoped.month\) !== month \|\| Number\(scoped.year\) !== year/);
  assert.match(runtime,/Object.keys\(req.query\).some\(key => key !== 'focus_txn'\)/);
  assert.match(runtime,/return res.redirect\(302, canonicalHref\)/);
  assert.match(month,/focusTxnId: <%- JSON.stringify\(focusTxnId \|\| null\)\.replace\(/);
  assert.match(month,/focusedRow\.scrollIntoView\(\{ block: 'center'/);
  assert.match(read('views/detalhamento.ejs'),/\/month\/<%= year %>\/<%= month %>\?focus_txn=<%= row.id %>/);
});

test('8.0.23: closed month opens read-only sheet, purchase details and historical participants', () => {
  const start = month.indexOf('      function openReadOnlyPurchaseDetails(txnId) {');
  const end = month.indexOf('      async function openSingleActionMenu(txnId)',start);
  assert.ok(start>0 && end>start);
  const selected={id:25,description:'Loja <x>',amount_cents:8650,month:10,year:2026,txn_date:'2026-09-26',card_name:'Black',card_number:'1234',purchase_category_name:'Restaurantes',selected_ids:[1,40],selected_shares:{1:4325,40:4325},received_share:false};
  let opened=null;
  const ctx={
    isClosed:true, getTxnItem:id=>String(id)==='25'?selected:null,
    people:[{id:1,name:'Titular',is_self:true,status:'active'},{id:40,name:'Contato removido 40',status:'deleted'}],
    Map,Number,String,
    escapeHtml:x=>String(x||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'),
    formatMoney:x=>`R$ ${(x/100).toFixed(2)}`,
    openMonthSheet:options=>{opened=options;}
  };
  vm.runInNewContext(month.slice(start,end),ctx,{timeout:1000});
  vm.runInNewContext('openReadOnlyPurchaseDetails(25)',ctx,{timeout:1000});
  assert.ok(opened);
  assert.match(opened.body,/R\$ 86\.50/);
  assert.match(opened.body,/Contato removido 40/);
  assert.match(opened.body,/Exclu\u00eddo/);
  assert.equal(opened.title,'Loja <x>');
  assert.doesNotMatch(opened.body,/<x>/);
  assert.doesNotMatch(opened.body,/<form|data-month-sheet-edit|Editar compra|Excluir compra/i);
  assert.equal(opened.actions[0].label,'Fechar');
  opened=null;
  ctx.isClosed=false;
  vm.runInNewContext('openReadOnlyPurchaseDetails(25)',ctx,{timeout:1000});
  assert.equal(opened,null);
  assert.match(month,/if \(isClosed\) \{\s*openReadOnlyPurchaseDetails\(txnId\)/);
});

test('8.0.23: only requested desktop nav colors change, cards and mobile are preserved', () => {
  const cards=read('views/cards-overview.ejs');
  assert.match(cards,/class="page-buttons"/);
  assert.match(cards,/href="\/summary\//);
  assert.doesNotMatch(month,/op-month-(?:import|export)-btn/);
  assert.match(month,/op-month-concept-quick/);
  assert.match(month,/op-month-mobile-shortcuts/);
  assert.match(read('public/app.css'),/\.op-month-historical-detail__participants/);
  assert.match(read('public/app.css'),/\.op-month-row--focused/);
  assert.match(runtime,/getOwnedTransactionMonthHref\(recipient.id, first.localId/);
  assert.match(runtime,/getOwnedTransactionMonthHref\(targetUserId,localId/);
});
