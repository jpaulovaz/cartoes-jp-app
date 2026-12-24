#!/usr/bin/env node
'use strict';

// E08-G LAB ONLY: teste do Controle Financeiro em tabelas TEMPORARY do scratch.
// Nenhum SQLite real, dados pessoais, DDL permanente, migracao ou corte.
const assert=require('node:assert/strict');
const {createScratchPool,assertScratchOptions}=require('../src/persistence/mariadb/scratchPool');
const {createMariaDbPersistence}=require('../src/persistence/mariadb/adapter');
const {createFinanceControlAsyncService}=require('../src/services/financeControlAsync.service');
const {readConfig:readScratch,verifySchema,singleLeasePool}=require('./mariadb-e05b-live-smoke');
const {checkScratchEmpty,single}=require('./mariadb-e08c-full-schema-live-rehearsal');
const {sessionIdentifier}=require('./mariadb-e05c-live-isolation');

const LOCK='acerttapay_e08g_finance_temp';
const TABLES=Object.freeze(['users','purchase_categories','closed_months','pluggy_bank_accounts',
  'fin_v2_oneoffs','fin_v2_fixed_plans','fin_v2_fixed_versions','fin_v2_fixed_overrides',
  'fin_v2_fixed_pauses','fin_v2_fixed_payments']);
function readConfig(env=process.env,args=process.argv.slice(2)) {
  if(args.length!==1||!['--check','--exercise-temp'].includes(args[0]))throw Error('E08G_USAGE');
  const {config}=readScratch(env,['--check']);
  assertScratchOptions(config);
  return {config,exercise:args[0]==='--exercise-temp'};
}
const quote=s=>'`'+s+'`';
async function exerciseTemp(primary,secondary) {
  const created=[];
  let error,report;
  try {
    for(const table of TABLES) {
      await primary.query(`CREATE TEMPORARY TABLE ${quote(table)} LIKE ${quote(table)}`);
      created.push(table);
    }
    const persistence=createMariaDbPersistence({pool:singleLeasePool(primary)});
    const service=createFinanceControlAsyncService({persistence});
    const userA=11,userB=12;
    for(const [id,email] of [[userA,'e08g-a@example.invalid'],[userB,'e08g-b@example.invalid']]) {
      await persistence.execute('INSERT INTO users(id,email,created_at) VALUES(?,?,?)',
        [id,email,'2026-12-24T00:00:00Z']);
    }
    for(const [id,user] of [[101,userA],[102,userB]]) {
      await persistence.execute(`INSERT INTO purchase_categories
        (id,user_id,name,normalized_name,kind,active,sort_order,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?)`,[id,user,'Teste','teste','custom',1,1,'2026-12-24','2026-12-24']);
    }
    await persistence.execute(`INSERT INTO pluggy_bank_accounts
      (user_id,item_id,account_id,first_discovered_at,last_discovered_at,created_at,updated_at,
       enabled,remote_present,marketing_name,name,institution_name,number_last4)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,[userA,'item_e08g','acc_e08g','2026-12-24','2026-12-24',
        '2026-12-24','2026-12-24',1,1,'Conta fictícia','Conta','Banco Teste','0001']);

    const receipt={description:'Recebimento fictício',amount:'1234,56',event_date:'2026-12-15',
      category_id:'101',note:'',bank_item_id:'item_e08g',bank_account_id:'acc_e08g'};
    const expense={description:'Despesa fictícia',amount:'180,00',event_date:'2026-12-13',category_id:'101',note:''};
    const fixed={description:'Despesa fixa fictícia',amount:'250,00',start_month:'2027-01',
      day_of_month:'31',duration:'months',duration_months:'12',category_id:'101',note:''};
    const receiptId=await service.saveOneoff(userA,'receipt',receipt);
    const expenseId=await service.saveOneoff(userA,'variable',expense);
    const planId=await service.createFixed(userA,fixed);
    assert.ok(receiptId>0&&expenseId>0&&planId>0,'E08G_INSERT_ID');
    assert.equal((await service.monthView(userA,2026,12)).summary.receipts.total,123456,'E08G_RECEIPT_CENTS');
    assert.equal((await service.monthView(userA,2026,12)).summary.variables.total,18000,'E08G_VARIABLE_CENTS');
    assert.equal((await service.monthView(userB,2026,12)).receipts.length,0,'E08G_CROSS_USER_READ');
    await assert.rejects(service.saveOneoff(userB,'receipt',receipt),/Categoria indisponível/);
    await assert.rejects(service.payOneoff(userB,expenseId,'2027-01-05'),/não encontrada/);
    assert.equal((await service.monthView(userA,2027,2)).fixed[0].event_date,'2027-02-28','E08G_DUE_CLAMP');
    await service.editFixed(userA,planId,'2027-02',{scope:'only',amount:'275,00'});
    assert.equal((await service.monthView(userA,2027,2)).fixed[0].amount_cents,27500,'E08G_OVERRIDE');
    assert.equal((await service.monthView(userA,2027,3)).fixed[0].amount_cents,25000,'E08G_FUTURE_UNCHANGED');
    await service.fixedCommand(userA,planId,'2027-01','pay','2027-01-05');
    await service.fixedCommand(userA,planId,'2027-01','pause');
    assert.equal((await service.monthView(userA,2027,1)).fixed[0].paid_at,'2027-01-05','E08G_PAID_SNAPSHOT');
    assert.equal((await service.monthView(userA,2027,2)).fixed[0].paused,true,'E08G_PAUSE_NEXT');
    await service.payOneoff(userA,expenseId,'2027-01-03');
    const trend=await service.cashFlow(userA,2027,2);
    assert.equal(trend.points.find(p=>p.key==='2026-12').income_cents,123456,'E08G_INCOME_DATE');
    assert.equal(trend.points.find(p=>p.key==='2027-01').total_outflow_cents,43000,'E08G_PAID_DATE');
    await persistence.execute('INSERT INTO closed_months(user_id,year,month) VALUES(?,?,?)',[userA,2027,1]);
    await assert.rejects(service.payOneoff(userA,expenseId,null),/fechado/i);
    const original=await service.monthView(userA,2027,1);
    assert.equal(original.isClosed,true,'E08G_CLOSED_FLAG');
    await assert.rejects(persistence.withTransaction(async tx=>{
      await tx.execute('INSERT INTO closed_months(user_id,year,month) VALUES(?,?,?)',[userB,2028,1]);
      throw Error('E08G_SYNTHETIC_ROLLBACK');
    }),/E08G_SYNTHETIC_ROLLBACK/);
    assert.equal(await persistence.queryOne('SELECT month FROM closed_months WHERE user_id=?',[userB]),null,'E08G_ROLLBACK');
    const isolated=createMariaDbPersistence({pool:singleLeasePool(secondary)});
    assert.equal(await isolated.queryOne('SELECT id FROM users WHERE id=?',[userA]),null,'E08G_TEMP_VISIBLE_OTHER_CONNECTION');
    report={temporaryTables:TABLES.length,syntheticUsers:2,receiptCents:123456,variableCents:18000,
      perUser:true,closedMonthGuard:true,dueDay31:true,actualPaymentDates:true,transactionRollback:true,realRowsCopied:0};
  }catch(err){error=err;}
  finally {
    for(const table of [...created].reverse()) {
      try{await primary.query(`DROP TEMPORARY TABLE IF EXISTS ${quote(table)}`);}
      catch(err){error ||= new Error('E08G_TEMP_CLEANUP_FAILED',{cause:err});}
    }
  }
  if(error)throw error;
  return report;
}
async function run(options,{driver,output=console.log}={}) {
  assertScratchOptions(options.config);
  if(!driver||typeof driver.createPool!=='function')throw Error('E08G_DRIVER_REQUIRED');
  const pool=createScratchPool(options.config,{driver});
  let primary,secondary,locked=false,operationError,closeError;
  try {
    primary=await pool.getConnection();
    await verifySchema(primary);await checkScratchEmpty(primary);
    output('E08G_READONLY_PASS '+JSON.stringify({tls:true,scratchOnly:true,tables:93,empty:true}));
    if(!options.exercise)return;
    secondary=await pool.getConnection();
    assert.notEqual(await sessionIdentifier(primary),await sessionIdentifier(secondary),'E08G_SAME_CONNECTION');
    await verifySchema(secondary);await checkScratchEmpty(secondary);
    const lock=await single(primary,'SELECT GET_LOCK(?,0) AS acquired',[LOCK]);
    if(Number(lock.acquired)!==1)throw Error('E08G_SCRATCH_LOCKED');
    locked=true;await checkScratchEmpty(primary);
    const report=await exerciseTemp(primary,secondary);
    await checkScratchEmpty(primary);
    output('E08G_FINANCE_ASYNC_PARITY_PASS '+JSON.stringify(report)+' TEMP_ONLY_CLEANUP_COMPLETE');
  }catch(err){operationError=err;throw err;}
  finally {
    if(locked&&primary){
      try{const result=await single(primary,'SELECT RELEASE_LOCK(?) AS released',[LOCK]);
        if(Number(result.released)!==1)throw Error('E08G_LOCK_RELEASE_FAILED');}
      catch(err){closeError ||= err;}
    }
    if(secondary){try{await secondary.release();}catch(err){closeError ||= err;}}
    if(primary){try{if((operationError||closeError)&&typeof primary.destroy==='function')await primary.destroy();
      else await primary.release();}catch(err){closeError ||= err;}}
    try{await pool.end();}catch(err){closeError ||= err;}
    if(closeError)throw Error('E08G_SESSION_CLEANUP_FAILED',{cause:closeError});
  }
}
if(require.main===module)(async()=>{
  const options=readConfig();
  await run(options,{driver:require('mariadb')});
})().catch(err=>{
  const raw=String(err?.code||err?.message||'');
  const match=raw.match(/E08G_[A-Z_0-9]+/);
  console.error('E08G_FAIL',match?.[0]||'E08G_UNEXPECTED_FAILURE');
  process.exitCode=1;
});
module.exports={readConfig,exerciseTemp,run,LOCK,TABLES};
