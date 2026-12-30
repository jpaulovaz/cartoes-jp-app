'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {DatabaseSync} = require('node:sqlite');
const {resolveAnalyticsSelection} = require('../../src/services/analyticsSelection.service');
const {combineAnalyticsFlow} = require('../../src/services/analyticsFlow.service');
const {createSummaryRepository} = require('../../src/repositories/summary.repository');

function fixture(){
  const db=new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE cards(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT);
    CREATE TABLE transactions(id INTEGER PRIMARY KEY,user_id INTEGER,card_id INTEGER,purchase_category_id INTEGER,amount_cents INTEGER,due_month INTEGER,due_year INTEGER,import_id INTEGER);
    CREATE TABLE allocations(user_id INTEGER,transaction_id INTEGER,person_id INTEGER,share_cents INTEGER);
    CREATE TABLE imports(id INTEGER PRIMARY KEY,user_id INTEGER,month INTEGER,year INTEGER);
    CREATE TABLE purchase_categories(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT);
    CREATE TABLE card_statements(user_id INTEGER,card_id INTEGER,month INTEGER,year INTEGER,paid_cents INTEGER);
    CREATE TABLE people(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT);
    CREATE TABLE person_payments(user_id INTEGER,person_id INTEGER,month INTEGER,year INTEGER,paid_cents INTEGER);
    CREATE TABLE purchase_share_synthetic_cards(card_id INTEGER,recipient_user_id INTEGER);
    INSERT INTO cards VALUES(11,1,'Cartão A'),(12,1,'Cartão B'),(21,2,'Cartão B de outro usuário');
    INSERT INTO purchase_categories VALUES(1,1,'Mercado'),(2,1,'Transportes'),(3,2,'Outros');
    INSERT INTO transactions VALUES(100,1,11,1,10000,1,2027,NULL),(101,1,12,2,8500,1,2027,NULL),(102,1,11,NULL,1200,1,2027,NULL),(201,2,21,3,990000,1,2027,NULL);
    INSERT INTO allocations VALUES(1,100,2,4000),(1,100,3,6000),(1,101,2,8500),(2,201,200,990000);
    INSERT INTO card_statements VALUES(1,11,1,2027,4000),(1,12,1,2027,2500),(2,21,1,2027,888888);
    INSERT INTO people VALUES(2,1,'Você'),(3,1,'João'),(200,2,'Outro usuário');
    INSERT INTO person_payments VALUES(1,2,1,2027,2000),(1,3,1,2027,5000),(2,200,1,2027,999999);
  `);
  return db;
}
function analyticsFns(db){
  const text=fs.readFileSync(path.resolve(__dirname,'../../server.runtime.js'),'utf8');
  const from=text.indexOf('function getPersonShareCategoryDistribution(');
  const to=text.indexOf('function buildAnalyticsBreakdown(',from);
  const fromCard=text.indexOf('function getCardMonthlyTrend(');
  const toCard=text.indexOf('function buildMonthlyReviewViewModel(',fromCard);
  const context={
    db,
    EFFECTIVE_DUE_MONTH_SQL:'COALESCE(t.due_month, i.month)',
    EFFECTIVE_DUE_YEAR_SQL:'COALESCE(t.due_year, i.year)',
    shiftMonth:(year,month,offset)=>{const date=new Date(Date.UTC(year,month-1+offset,1));return {year:date.getUTCFullYear(),month:date.getUTCMonth()+1};},
    applyCardDisplayNames:()=>{}
  };
  vm.createContext(context);
  vm.runInContext(text.slice(from,to)+text.slice(fromCard,toCard),context);
  return context;
}
const people=[{id:2,name:'Você'},{id:3,name:'João'},{id:200,name:'Conta externa'}];

test('8.13: seleção inicia no próprio perfil, soma múltiplos e não permite IDs de outra conta',()=>{
  assert.deepEqual(resolveAnalyticsSelection(undefined,people,2).ids,[2]);
  assert.deepEqual(resolveAnalyticsSelection('2,3,2',people,2).ids,[2,3]);
  assert.equal(resolveAnalyticsSelection('all',people,2).mode,'all');
  for(const input of ['','1','-1','2,999','2,abc','2,3;DROP','all,2','2,,3']) {
    if(input==='')continue; // vazio equivale ao padrão
    assert.throws(()=>resolveAnalyticsSelection(input,people.filter(p=>p.id!==200),2));
  }
});

test('8.13: categorias por pessoa, combinação sem duplicar compra e todas integrais com não atribuídas',()=>{
  const f=analyticsFns(fixture());
  const single={mode:'people',ids:[2]},group={mode:'people',ids:[2,3]},all={mode:'all',ids:[]};
  const sum=rows=>rows.reduce((n,row)=>n+Number(row.total_cents),0);
  assert.equal(sum(f.getSelectedAnalyticsCategories(1,single,1,2027)),12500);
  assert.equal(sum(f.getSelectedAnalyticsCategories(1,group,1,2027)),18500);
  assert.equal(sum(f.getSelectedAnalyticsCategories(1,all,1,2027)),19700);
  assert.equal(f.getSelectedAnalyticsCategories(1,group,1,2027).find(c=>c.label==='Mercado').txn_count,1);
  assert.equal(sum(f.getSelectedAnalyticsCategories(2,all,1,2027)),990000);
  assert.equal(sum(f.getSelectedAnalyticsCategories(2,group,1,2027)),0);
});

test('8.13: curvas mensais e cartões usam mesmos filtros e contas isoladas',()=>{
  const f=analyticsFns(fixture());
  const group={mode:'people',ids:[2,3]},all={mode:'all',ids:[]};
  assert.equal(f.getSelectedAnalyticsTrend(1,group,1,2027,11).at(-1).total_cents,18500);
  assert.equal(f.getSelectedAnalyticsTrend(1,all,1,2027,11).at(-1).total_cents,19700);
  assert.equal(f.getCardMonthlyTrend(1,1,2027,12,{personIds:[2,3]}).cards.reduce((sum,c)=>sum+c.current_cents,0),18500);
  assert.equal(f.getCardMonthlyTrend(1,1,2027,12,{allPurchases:true}).cards.reduce((sum,c)=>sum+c.current_cents,0),19700);
  assert.equal(f.getCardMonthlyTrend(2,1,2027,12,{personIds:[2,3]}).cards.length,0);
});

test('8.13: pagamentos por competência não incluem cartões de outro usuário nem cartões sintéticos',()=>{
  const db=fixture();
  db.exec("INSERT INTO cards VALUES(13,1,'Sintético');INSERT INTO purchase_share_synthetic_cards VALUES(13,1);INSERT INTO card_statements VALUES(1,13,1,2027,4500);");
  const repo=createSummaryRepository({db});
  assert.equal(repo.getCardPaymentsForMonths(1,[{year:2027,month:1,key:'2027-01'}]).get('2027-01'),6500);
  assert.equal(repo.getCardPaymentsForMonths(2,[{year:2027,month:1,key:'2027-01'}]).get('2027-01'),888888);
});

test('8.13.1: resultado pessoal usa apenas atribuições ao titular, pagamentos integrais são informativos',()=>{
  const original={points:[{year:2027,month:1,key:'2027-01',income_cents:20000,total_outflow_cents:1200,pending_cents:500,pending_fixed_cents:300,pending_variable_cents:200}]};
  const combined=combineAnalyticsFlow(original,{
    ownCardExpenses:new Map([['2027-01',12500]]),
    cardPayments:new Map([['2027-01',6500]]),
    personReceipts:new Map([['2027-01',5000]]),
    cardsPanel:[
      {total_cents:10000,paid_cents:4000,is_synthetic:false},
      {total_cents:8500,paid_cents:2500,is_synthetic:false},
      {total_cents:3000,paid_cents:0,is_synthetic:true}
    ]
  });
  assert.equal(combined.current.paid_finance_cents,1200);
  assert.equal(combined.current.personal_cards_cents,12500);
  assert.equal(combined.current.paid_cards_cents,6500);
  assert.equal(combined.current.received_people_cents,5000);
  assert.equal(combined.current.total_outflow_cents,13700);
  assert.equal(combined.current.result_cents,6300);
  assert.equal(combined.current.pending_cards_cents,12000);
  assert.equal(combined.current.pending_cents,12500);
  assert.equal(combined.current.pending_fixed_cents,300);
  assert.equal(combined.current.pending_variable_cents,200);
  assert.equal(original.points[0].total_outflow_cents,1200);
  assert.equal(combineAnalyticsFlow({points:[{key:'2027-01',income_cents:0,total_outflow_cents:30000,pending_cents:0}]}).current.result_cents,-30000);
});

test('8.13.1: gastos pessoais independem do valor pago ao banco e seleção de outras pessoas',()=>{
  const flow={points:[{key:'2027-01',month:1,year:2027,income_cents:120000,total_outflow_cents:20000,pending_cents:0}]};
  const model={ownCardMonthlyTrend:[{key:'2027-01',total_cents:50000}],analyticsScope:{selfPersonId:2},analyticsCharts:{}};
  const {createSummaryService}=require('../../src/services/summary.service');
  const repository={parseMonthYear:()=>({year:2027,month:1}),buildMonthlyReviewViewModel:()=>model,
    getCardPaymentsForMonths:()=>new Map([['2027-01',2500000]]),
    getOtherPersonPaymentsForMonths:()=>new Map([['2027-01',60000]])};
  const service=createSummaryService({repository,getFinanceCashFlow:()=>flow});
  for (const participants of ['2','3','all']) {
    const row=service.getAnalyticsPage(1,{month:1,year:2027},{participants}).viewModel.financeCashFlow.current;
    assert.equal(row.result_cents,50000);
    assert.equal(row.personal_cards_cents,50000);
    assert.equal(row.paid_cards_cents,2500000);
    assert.equal(row.received_people_cents,60000);
    assert.equal(flow.points[0].total_outflow_cents,20000);
  }
});

test('8.13.1: acertos recebidos são escopados por usuário e excluem o titular',()=>{
  const repo=createSummaryRepository({db:fixture()});
  const point=[{year:2027,month:1,key:'2027-01'}];
  assert.equal(repo.getOtherPersonPaymentsForMonths(1,2,point).get('2027-01'),5000);
  assert.equal(repo.getOtherPersonPaymentsForMonths(2,200,point).get('2027-01'),undefined);
  assert.equal(repo.getOtherPersonPaymentsForMonths(2,0,point).get('2027-01'),999999);
});

test('8.13.1: entradas financeiras fora de centavos inteiros são rejeitadas, sem arredondar',()=>{
  assert.throws(()=>combineAnalyticsFlow({points:[{key:'2027-01',income_cents:1.5,total_outflow_cents:0}] }));
  assert.throws(()=>combineAnalyticsFlow({points:[{key:'2027-01',income_cents:Number.MAX_SAFE_INTEGER,total_outflow_cents:0}] },{ownCardExpenses:new Map([['2027-01',-2]])}),/limite/);
});
