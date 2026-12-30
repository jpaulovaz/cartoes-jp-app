'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {DatabaseSync}=require('node:sqlite');
const {migrateFinanceControlV820}=require('../../src/db/financeControlV820');
const {migrateFinanceReceiptReminderV831}=require('../../src/db/financeReceiptReminderV831');
const {createFinanceControlService}=require('../../src/services/financeControl.service');
const {createSummaryService}=require('../../src/services/summary.service');
function fixture(){
  const db=new DatabaseSync(':memory:');
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE users(id INTEGER PRIMARY KEY);
    CREATE TABLE purchase_categories(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,active INTEGER,sort_order INTEGER);
    CREATE TABLE closed_months(user_id INTEGER,year INTEGER,month INTEGER);
    CREATE TABLE pluggy_bank_accounts(user_id INTEGER,item_id TEXT,account_id TEXT,enabled INTEGER,remote_present INTEGER,marketing_name TEXT,name TEXT,institution_name TEXT,number_last4 TEXT);`);
  db.exec("INSERT INTO users VALUES(1),(2); INSERT INTO purchase_categories VALUES(1,1,'Serviços',1,1)");
  db.transaction=fn=>()=>{db.exec('BEGIN');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};
  migrateFinanceControlV820(db);
  migrateFinanceReceiptReminderV831(db);
  return {db,service:createFinanceControlService({db})};
}
const base={description:'Teste',category_id:'1',note:''};
test('Fluxo de caixa usa a data efetiva, sem antecipar despesas futuras ou incluir pendentes',()=>{
 const {service:s}=fixture();
 s.saveOneoff(1,'receipt',{...base,amount:'1.000,01',event_date:'2026-12-21'});
 const id=s.saveOneoff(1,'variable',{...base,amount:'251,22',event_date:'2026-12-28'});
 s.payOneoff(1,id,'2027-01-05');
 s.createFixed(1,{...base,description:'Seguro',amount:'100,00',day_of_month:31,start_month:'2027-01',duration:'months',duration_months:3});
 const data=s.cashFlow(1,2027,2);
 assert.equal(data.points.length,12);
 const december=data.points.find(p=>p.key==='2026-12');
 const january=data.points.find(p=>p.key==='2027-01');
 const february=data.points.find(p=>p.key==='2027-02');
 assert.equal(december.income_cents,100001);assert.equal(december.total_outflow_cents,0);
 assert.equal(december.pending_cents,0); // already paid in January, not pending now
 assert.equal(january.total_outflow_cents,25122);
 assert.equal(january.pending_cents,10000); // January fixed is still unpaid
 assert.equal(january.pending_fixed_cents,10000);
 assert.equal(january.pending_variable_cents,0);
 assert.equal(february.total_outflow_cents,0);
 assert.equal(february.pending_cents,10000);
 assert.equal(data.current.key,'2027-02');
 assert.equal(s.cashFlow(2,2027,2).points.reduce((n,p)=>n+p.income_cents+p.total_outflow_cents,0),0);
});
test('Fluxo financeiro separa pagamentos de despesas fixas por mês real',()=>{
 const {service:s}=fixture();
 const id=s.createFixed(1,{...base,amount:'249,99',day_of_month:31,start_month:'2026-11',duration:'until'});
 s.fixedCommand(1,id,'2026-11','pay','2026-12-04');
 const trend=s.cashFlow(1,2026,12).points;
 assert.equal(trend.find(p=>p.key==='2026-11').total_outflow_cents,0);
 assert.equal(trend.find(p=>p.key==='2026-12').total_outflow_cents,24999);
 assert.equal(trend.find(p=>p.key==='2026-12').pending_cents,24999);
});
test('Resumo de analytics inclui fluxo novo sem tocar nas outras fontes de gráficos',()=>{
 const flow={points:[{month:12,year:2026,income_cents:100,total_outflow_cents:50,pending_cents:20}]};
 const model={analyticsCharts:{kpis:{totalSpentCents:800},monthlyTrend:[]}};
 const repo={parseMonthYear:()=>({year:2026,month:12}),buildMonthlyReviewViewModel:()=>model};
 const service=createSummaryService({repository:repo,getFinanceCashFlow:()=>flow});
 const result=service.getAnalyticsPage(1,{month:12,year:2026});
 assert.notEqual(result.viewModel.financeCashFlow,flow);
 assert.equal(result.viewModel.financeCashFlow.current.total_outflow_cents,50);
 assert.equal(result.viewModel.financeCashFlow.current.paid_cards_cents,0);
 assert.equal(result.viewModel.financeCashFlow.current.result_cents,50);
 assert.equal(flow.points[0].total_outflow_cents,50); // módulo original não é modificado
 assert.deepEqual(result.viewModel.analyticsCharts,model.analyticsCharts);
});
