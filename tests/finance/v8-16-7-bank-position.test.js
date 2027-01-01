'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {DatabaseSync} = require('node:sqlite');
const {migrateFinanceControlV820} = require('../../src/db/financeControlV820');
const {migrateFinanceReceiptReminderV831} = require('../../src/db/financeReceiptReminderV831');
const {createFinanceControlService} = require('../../src/services/financeControl.service');

function loadBankService() {
  const file = path.resolve(__dirname,'../../src/services/bankAccounts.service.js');
  const module = {exports:{}};
  const stubs = {
    '../repositories/bankAccounts.repository': {createBankAccountsRepository:()=>{throw Error('UNEXPECTED_REPOSITORY');}},
    '../pluggy/repository': {createRepository:()=>{throw Error('UNEXPECTED_PLUGGY_REPOSITORY');}},
    '../pluggy/collector': {createClientForUser:async()=>{throw Error('UNEXPECTED_COLLECTOR');}},
    '../pluggy/client': {validateUuid:x=>x,safeError:()=>null},
    './financeControl.service': {createFinanceControlService:()=>{throw Error('USE_INJECTED_FINANCE_CONTROL');}}
  };
  const load = name => name === 'node:crypto' ? require('node:crypto') : (stubs[name] ?? (()=>{throw Error('UNKNOWN_REQUIRE: '+name);})());
  vm.runInNewContext(fs.readFileSync(file,'utf8'),{require:load,module,exports:module.exports},{filename:file});
  return module.exports;
}
function financeFixture(){
  const db=new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY);
    CREATE TABLE purchase_categories(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,active INTEGER,sort_order INTEGER);
    CREATE TABLE closed_months(user_id INTEGER,year INTEGER,month INTEGER);
    CREATE TABLE pluggy_bank_accounts(user_id INTEGER,item_id TEXT,account_id TEXT,enabled INTEGER,remote_present INTEGER,marketing_name TEXT,name TEXT,institution_name TEXT,number_last4 TEXT);
    INSERT INTO users VALUES(1),(2);
    INSERT INTO purchase_categories VALUES(1,1,'Casa',1,1);`);
  db.transaction=fn=>()=>{db.exec('BEGIN');try{const ret=fn();db.exec('COMMIT');return ret;}catch(err){db.exec('ROLLBACK');throw err;}};
  migrateFinanceControlV820(db);
  migrateFinanceReceiptReminderV831(db);
  return {db,finance:createFinanceControlService({db})};
}

const item=(description,amount,event_date='2027-01-15')=>({description,amount,event_date,category_id:1,note:''});
const fixed=(description,amount)=>({description,amount,start_month:'2027-01',day_of_month:31,duration:'months',duration_months:'3',category_id:1,note:''});

test('8.16.7: financial pending combines fixed and variable cents; receipts and paid entries excluded',()=>{
  const {db,finance}=financeFixture();
  const fx=finance.createFixed(1,fixed('Aluguel','300,00'));
  const paused=finance.createFixed(1,fixed('Servico pausado','90,00'));
  finance.fixedCommand(1,paused,'2027-01','pause');
  const paidFx=finance.createFixed(1,fixed('Seguro pago','20,00'));
  finance.fixedCommand(1,paidFx,'2027-01','pay','2027-01-02');
  finance.saveOneoff(1,'variable',item('Supermercado','120,33'));
  const paidVariable=finance.saveOneoff(1,'variable',item('Pago','50,00'));
  finance.payOneoff(1,paidVariable,'2027-01-03');
  finance.saveOneoff(1,'receipt',item('Salario','1000,00'));
  const {pendingControlsFromSummary}=loadBankService();
  const january=finance.monthView(1,2027,1);
  assert.equal(january.summary.fixed.pending,30000);
  assert.equal(january.summary.variables.pending,12033);
  assert.equal(pendingControlsFromSummary(january),42033);
  db.exec('INSERT INTO closed_months VALUES(1,2027,1)');
  assert.equal(pendingControlsFromSummary(finance.monthView(1,2027,1)),42033,'closed month is read-only, no suppression of pending obligations');
  assert.equal(pendingControlsFromSummary(finance.monthView(1,2027,2)),32000,'February correctly includes the recurring fixed plan that was paid only in January');
  assert.equal(pendingControlsFromSummary(finance.monthView(2,2027,1)),0,'other owner is independent');
  assert.equal(fx>0,true);
});

test('8.16.7: bank projection retains card formula and subtracts one consolidated pending amount',()=>{
  const {cardPositionFromSummary,pendingControlsFromSummary}=loadBankService();
  const monthly={
    cardsPanel:[{total_cents:2620392,paid_cents:0}],
    people:[{id:1,profile_kind:'self'},{id:2,profile_kind:'contact'}],
    personPanel:[{person_id:1,total_cents:30000,paid_cents:0},{person_id:2,total_cents:1695939,paid_cents:0}]
  };
  const pending=pendingControlsFromSummary({summary:{fixed:{pending:30000},variables:{pending:12033}}});
  const result=cardPositionFromSummary(monthly,961371,pending);
  assert.equal(result.cardsOpenCents,2620392);
  assert.equal(result.expectedReceivableCents,1695939);
  assert.equal(result.positionAfterCardsCents,36918);
  assert.equal(result.fixedVariablePendingCents,42033);
  assert.equal(result.positionAfterCommitmentsCents,-5115);
  assert.equal(cardPositionFromSummary(monthly,961371,0).positionAfterCommitmentsCents,36918);
  assert.throws(()=>pendingControlsFromSummary({summary:{fixed:{pending:-1},variables:{pending:0}}}),/INVALID_FINANCE/);
  assert.throws(()=>cardPositionFromSummary({},0,1.5),/INVALID_FINANCE/);
});

test('8.16.7: page view obtains pending for requested competence and user',()=>{
  const {createBankAccountsService}=loadBankService();
  const observed=[];
  const repository={
    listActive:()=>[],activePresentSummary:()=>({totalBalanceCents:961371}),
    monthMetrics:()=>({analytic_credits:0,analytic_debits:0,raw_credits:0,raw_debits:0}),
    listTransactions:()=>[],topDebits:()=>[],dailyFlow:()=>[],categories:()=>[],distinctCategories:()=>[],futurePending:()=>[]
  };
  const service=createBankAccountsService({db:{},repository,pluggyRepository:{},
    buildMonthlyReviewViewModel:(userId,month,year)=>({
      cardsPanel:[{total_cents:2620392,paid_cents:0}], people:[],
      personPanel:[{person_id:44,total_cents:1695939,paid_cents:0}]
    }),
    financeControlService:{monthView:(userId,year,month)=>{
      observed.push({userId,year,month});
      return {summary:{fixed:{pending:30000},variables:{pending:12033}}};
    }}
  });
  const page=service.pageView(1,{month:'2027-01'});
  assert.deepEqual(observed,[{userId:1,year:2027,month:1}]);
  assert.equal(page.month,'2027-01');
  assert.equal(page.positionAfterCommitmentsCents,-5115);
  assert.equal(page.fixedVariablePendingCents,42033);
});
