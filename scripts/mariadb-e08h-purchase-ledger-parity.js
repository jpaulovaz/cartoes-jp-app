#!/usr/bin/env node
'use strict';
// E08-H LAB ONLY: somente scratch descartavel, massa 100% sintetica e
// tabelas TEMPORARY na conexao da sessao. Nao acessa banco SQLite operacional.
const assert=require('node:assert/strict');
const {createScratchPool,assertScratchOptions}=require('../src/persistence/mariadb/scratchPool');
const {createMariaDbPersistence}=require('../src/persistence/mariadb/adapter');
const {createPurchaseLedgerAsyncService}=require('../src/services/purchaseLedgerAsync.service');
const {readConfig:readScratch,verifySchema,singleLeasePool}=require('./mariadb-e05b-live-smoke');
const {checkScratchEmpty,single}=require('./mariadb-e08c-full-schema-live-rehearsal');
const {sessionIdentifier}=require('./mariadb-e05c-live-isolation');

const LOCK='acerttapay_e08h_purchase_temp';
const TABLES=Object.freeze([
  'users','cards','people','purchase_categories','closed_months','purchase_share_synthetic_cards',
  'local_card_shares','person_app_links','pluggy_financial_links','pluggy_financial_write_guards',
  'purchase_share_projections','local_card_share_entries','recurring_rules','transactions','allocations'
]);
function readConfig(env=process.env,args=process.argv.slice(2)) {
  if(args.length!==1||!['--check','--exercise-temp'].includes(args[0]))throw Error('E08H_USAGE');
  const {config}=readScratch(env,['--check']);assertScratchOptions(config);
  return {config,exercise:args[0]==='--exercise-temp'};
}
const quote=name=>'`'+name+'`';
async function exerciseTemp(primary,secondary) {
  const created=[];let error,report;
  try {
    for(const table of TABLES) {
      await primary.query(`CREATE TEMPORARY TABLE ${quote(table)} LIKE ${quote(table)}`);
      created.push(table);
    }
    const db=createMariaDbPersistence({pool:singleLeasePool(primary)});
    const service=createPurchaseLedgerAsyncService({persistence:db});
    const userA=41,userB=42,t='2026-12-24T00:00:00.000Z';
    for(const id of [userA,userB])
      await db.execute('INSERT INTO users(id,email,created_at) VALUES(?,?,?)',[id,`e08h-${id}@example.invalid`,t]);
    for(const [id,user] of [[401,userA],[402,userB]])
      await db.execute(`INSERT INTO cards(id,user_id,name,due_day,close_day,holiday_scope,created_at)
        VALUES(?,?,?,?,?,?,?)`,[id,user,'Cartao ficticio',20,10,'BR',t]);
    for(const [id,user,self] of [[51,userA,true],[52,userA,false],[53,userB,true]])
      await db.execute(`INSERT INTO people(id,user_id,name,active,is_owner,profile_kind,status,created_at)
        VALUES(?,?,?,?,?,?,?,?)`,[id,user,`Pessoa ${id}`,1,self?1:0,self?'self':'contact','active',t]);
    await db.execute(`INSERT INTO purchase_categories
      (id,user_id,name,normalized_name,kind,active,sort_order,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?)`,[71,userA,'Teste','teste','custom',1,1,t,t]);
    const generated=await service.makeManual(userA,{card_id:401,date:'2026-12-09',
      description:'Compra de teste',amount:'100,01',installments:3,first_due:'2027-01',purchase_category_id:71});
    assert.equal(generated.created_ids.length,3,'E08H_THREE_INSTALLMENTS');
    const entries=[];
    for(const id of generated.created_ids)entries.push(await service.inspect(userA,id));
    assert.deepEqual(entries.map(v=>v.amount_cents),[3333,3333,3335],'E08H_EXACT_CENTS');
    assert.equal(await service.inspect(userB,generated.created_ids[0]),null,'E08H_CROSS_ACCOUNT_READ');
    await assert.rejects(service.setAllocation(userB,generated.created_ids[0],{person_ids:[53]}),/não encontrada/);
    await service.setAllocation(userA,generated.created_ids[0],{person_ids:[51,52],split_mode:'equal',apply_scope:'future'});
    assert.equal((await service.inspect(userA,generated.created_ids[2])).allocations
      .reduce((total,row)=>total+row.share_cents,0),3335,'E08H_SPLIT_CENTS');
    await service.move(userA,generated.created_ids[1],{target_month_key:'2027-04',apply_scope:'future'});
    assert.equal((await service.inspect(userA,generated.created_ids[2])).due_month,5,'E08H_FUTURE_SCOPE');
    await service.categorize(userA,generated.created_ids[0],{purchase_category_id:71,apply_scope:'future'});
    await db.execute('INSERT INTO closed_months(user_id,month,year) VALUES(?,?,?)',[userA,4,2027]);
    await assert.rejects(service.setAllocation(userA,generated.created_ids[1],{
      person_ids:[51,52],split_mode:'equal',apply_scope:'future'}),/fechado/);
    const independent=await service.makeManual(userA,{card_id:401,date:'2026-12-09',
      description:'Recorrencia ficticia',amount:'1,99',installments:1,is_recurring:'on',first_due:'2027-01'});
    assert.ok(independent.recurring_rule_id>0,'E08H_RECURRING_SEED');
    const pre=await db.queryOne('SELECT COUNT(*) AS total FROM allocations WHERE user_id=?',[userA]);
    await assert.rejects(db.withTransaction(async tx=>{
      await tx.execute('DELETE FROM allocations WHERE user_id=? AND transaction_id=?',[userA,generated.created_ids[0]]);
      throw new Error('E08H_SYNTHETIC_ROLLBACK');
    }),/E08H_SYNTHETIC_ROLLBACK/);
    const post=await db.queryOne('SELECT COUNT(*) AS total FROM allocations WHERE user_id=?',[userA]);
    assert.equal(Number(post.total),Number(pre.total),'E08H_ROLLBACK_DATA');
    const other=createMariaDbPersistence({pool:singleLeasePool(secondary)});
    assert.equal(await other.queryOne('SELECT id FROM users WHERE id=?',[userA]),null,'E08H_TEMP_ISOLATION');
    report={temporaryTables:TABLES.length,syntheticUsers:2,syntheticPurchases:4,syntheticInstallments:3,
      amountCents:10001,realRowsCopied:0,closedMonthGuard:true,perUser:true,
      splitExact:true,moveFuture:true,transactionRollback:true};
  }catch(err){error=err;}
  finally{
    for(const table of [...created].reverse()) {
      try{await primary.query(`DROP TEMPORARY TABLE IF EXISTS ${quote(table)}`);}
      catch(err){error ||= new Error('E08H_TEMP_CLEANUP_FAILED',{cause:err});}
    }
  }
  if(error)throw error;
  return report;
}
async function run(options,{driver,output=console.log}={}) {
  assertScratchOptions(options.config);
  if(!driver||typeof driver.createPool!=='function')throw Error('E08H_DRIVER_REQUIRED');
  const pool=createScratchPool(options.config,{driver});
  let primary,secondary,locked=false,operationError,closeError;
  try{
    primary=await pool.getConnection();
    await verifySchema(primary);await checkScratchEmpty(primary);
    output('E08H_READONLY_PASS '+JSON.stringify({tls:true,scratchOnly:true,tables:93,empty:true}));
    if(!options.exercise)return;
    secondary=await pool.getConnection();
    assert.notEqual(await sessionIdentifier(primary),await sessionIdentifier(secondary),'E08H_SAME_SESSION');
    await verifySchema(secondary);await checkScratchEmpty(secondary);
    const result=await single(primary,'SELECT GET_LOCK(?,0) AS acquired',[LOCK]);
    if(Number(result.acquired)!==1)throw Error('E08H_SCRATCH_LOCKED');
    locked=true;await checkScratchEmpty(primary);
    const report=await exerciseTemp(primary,secondary);
    await checkScratchEmpty(primary);
    output('E08H_PURCHASE_ASYNC_PARITY_PASS '+JSON.stringify(report)+' TEMP_ONLY_CLEANUP_COMPLETE');
  }catch(err){operationError=err;throw err;}
  finally{
    if(locked&&primary){
      try{const result=await single(primary,'SELECT RELEASE_LOCK(?) AS released',[LOCK]);
        if(Number(result.released)!==1)throw Error('E08H_LOCK_RELEASE_FAILED');}
      catch(err){closeError ||= err;}
    }
    if(secondary){try{await secondary.release();}catch(err){closeError ||= err;}}
    if(primary){try{if((operationError||closeError)&&typeof primary.destroy==='function')await primary.destroy();
      else await primary.release();}catch(err){closeError ||= err;}}
    try{await pool.end();}catch(err){closeError ||= err;}
    if(closeError)throw Error('E08H_SESSION_CLEANUP_FAILED',{cause:closeError});
  }
}
if(require.main===module)(async()=>{
  const options=readConfig();await run(options,{driver:require('mariadb')});
})().catch(err=>{
  const raw=String(err?.code||err?.message||'');const match=raw.match(/E08H_[A-Z_0-9]+/);
  console.error('E08H_FAIL',match?.[0]||'E08H_UNEXPECTED_FAILURE');process.exitCode=1;
});
module.exports={readConfig,exerciseTemp,run,LOCK,TABLES};
