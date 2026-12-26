'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createMonthOverviewRepository } = require('../../src/repositories/monthOverview.repository');
const { calculateMonthPageKpis } = require('../../src/services/monthPageKpis.service');
const { createPurchaseSharingRepository } = require('../../src/sharing/repository');
const { createCardsService } = require('../../src/services/cards.service');
const root = path.resolve(__dirname, '../..');
const read = p => fs.readFileSync(path.join(root,p),'utf8');

test('KPIs da rota mensal preservam total, terceiros e pagamentos em centavos', () => {
  const calls=[];
  const db={prepare(sql) {
    calls.push(sql);
    if (sql.includes('SUM(t.amount_cents)')) return {get:(...args)=>{assert.deepEqual(args,[2,2,2027]);return {total_cents:29213}}};
    if (sql.includes('SUM(a.share_cents)')) return {all:(...args)=>{assert.deepEqual(args,[2,2,2027]);return [
      {person_id:1,total_cents:5000,profile_kind:'self',is_owner:1,person_status:'active'},
      {person_id:2,total_cents:13000,profile_kind:'contact',is_owner:0,person_status:'active'},
      {person_id:3,total_cents:2000,profile_kind:'self',is_owner:1,person_status:'deleted'},
      {person_id:4,total_cents:-1000,profile_kind:'contact',is_owner:0,person_status:'active'}
    ]}};
    if (sql.includes('FROM person_payments')) return {all:(...args)=>{assert.deepEqual(args,[2,2,2027]);return [{person_id:2,paid_cents:4000},{person_id:3,paid_cents:1000},{person_id:4,paid_cents:200}]}};
    throw Error('Query inesperada');
  }};
  const review=createMonthOverviewRepository(db).getKpiReview(2,2,2027);
  assert.deepEqual(calculateMonthPageKpis(review), {totalInvoiceCents:29213, myPartCents:15213, toReceiveCents:10000});
  assert.equal(calls.length,3);
  assert.ok(calls.slice(0,2).every(sql=>sql.includes('COALESCE(t.due_month,i.month)') && sql.includes('COALESCE(t.due_year,i.year)')));
});

test('inconsistencia financeira com cents fracionarios continua bloqueada',()=>{
  const db={prepare(sql){
    if(sql.includes('SUM(t.amount_cents)'))return {get:()=>({total_cents:99.9})};
    return {all:()=>[]};
  }};
  assert.throws(()=>calculateMonthPageKpis(createMonthOverviewRepository(db).getKpiReview(1,1,2027)),/centavos/);
});

test('metadados de recebimento consultados em lotes sem consultas por linha', () => {
  const calls=[];
  const db={ prepare(sql) {return {all(...args) {
    if (/^PRAGMA /i.test(sql.trim())) return [];
    assert.match(sql,/ORDER BY p\.id DESC/);
    calls.push(args);
    const ids=args.slice(1);
    if(ids.includes(7)) return [
      {txn_id:7,id:15,state:'active',owner_user_id:1,owner_name:'João',contestable:1},
      {txn_id:7,id:12,state:'removed',owner_user_id:1,owner_name:'João',contestable:0}
    ];
    return [];
  }}; }};
  const repo=createPurchaseSharingRepository({db});
  const ids=Array.from({length:501},(_,i)=>i+1).concat([7,7,-1,0]);
  const metadata=repo.listReceivedMetas(9,ids);
  assert.equal(calls.length,3);
  assert.deepEqual(calls.map(args=>args.length),[251,251,2]);
  assert.equal(metadata.get(7).projectionId,15);
  assert.equal(metadata.get(7).contestable,true);
});

test('bandeiras da lista mensal não expandem cartoes sinteticos nem alteram marca efetiva', () => {
  let syntheticCalls=0;
  const rows=[{id:1,effective_brand:'visa',synthetic_card:false}, {id:2,effective_brand:'',synthetic_card:true}];
  const service=createCardsService({repository:{getCardsForPage:()=>rows},purchaseSharingService:{getSyntheticCardView:()=>{syntheticCalls++;return {ownerCards:[]}}}});
  assert.deepEqual(service.getMonthCardBrands(1),[{id:1,display_brand:'visa'},{id:2,display_brand:''}]);
  assert.equal(syntheticCalls,0);
  assert.deepEqual(service.getCardsPage(1).cards.map(c=>({id:c.id,display_brand:c.display_brand})),service.getMonthCardBrands(1));
  assert.equal(syntheticCalls,1);
});

test('rota mensal usa metadados em lote, indicadores exclusivos e tempos por etapa',()=>{
  const runtime=read('server.runtime.js');
  const route=runtime.slice(runtime.indexOf('function renderMonthWithProgressiveRows'),runtime.indexOf('app.get("/txn/manual/options"'));
  assert.match(route,/getReceivedMetas\(/);
  assert.doesNotMatch(route,/getReceivedMeta\(/);
  assert.match(route,/calculateMonthPageKpis\(monthOverviewForKpis\(/);
  assert.doesNotMatch(route,/buildMonthlyReviewViewModel\(/);
  assert.match(route,/Server-Timing/);
  assert.match(route,/getMonthCardBrands/);
  assert.match(route,/monthLedgerRows,/);
  assert.match(read('views/partials/month-ledger-rows.ejs'),/data-month-row/);
});
