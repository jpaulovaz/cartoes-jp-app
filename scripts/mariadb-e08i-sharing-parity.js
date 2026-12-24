#!/usr/bin/env node
'use strict';
// LAB ONLY / E08-I. Dados exclusivamente sinteticos em TEMPORARY tables.
// Nao carrega SQLite real, runtime nem seleciona motor operacional.
const assert=require('node:assert/strict');
const {createScratchPool,assertScratchOptions}=require('../src/persistence/mariadb/scratchPool');
const {createMariaDbPersistence}=require('../src/persistence/mariadb/adapter');
const {createPurchaseSharingAsyncService}=require('../src/services/purchaseSharingAsync.service');
const {readConfig:readScratch,verifySchema,singleLeasePool}=require('./mariadb-e05b-live-smoke');
const {checkScratchEmpty,single}=require('./mariadb-e08c-full-schema-live-rehearsal');
const {sessionIdentifier}=require('./mariadb-e05c-live-isolation');
const LOCK='acerttapay_e08i_sharing_temp';
const TABLES=Object.freeze(['app_settings','users','cards','people','friendships','person_app_links','imports','transactions','allocations',
  'purchase_categories','closed_months','purchase_share_projections','purchase_share_events',
  'purchase_share_synthetic_cards','purchase_share_card_mappings','purchase_share_future_blocks',
  'card_statements','notifications','local_card_shares','local_card_share_entries',
  'pluggy_financial_links','pluggy_financial_write_guards']);
function readConfig(env=process.env,args=process.argv.slice(2)) {
  if(args.length!==1||!['--check','--exercise-temp'].includes(args[0]))throw Error('E08I_USAGE');
  const {config}=readScratch(env,['--check']);assertScratchOptions(config);
  return {config,exercise:args[0]==='--exercise-temp'};
}
const q=name=>'`'+name+'`';
async function exerciseTemp(primary,secondary,{dueDate}={}){
  const created=[];let report,error;
  try {
    for(const name of TABLES){await primary.query(`CREATE TEMPORARY TABLE ${q(name)} LIKE ${q(name)}`);created.push(name);}
    const db=createMariaDbPersistence({pool:singleLeasePool(primary)});
    const service=createPurchaseSharingAsyncService({persistence:db,dueDate});
    const ts='2026-12-24T00:00:00.000Z';
    for(const [id,name] of [[41,'Titular fake'],[42,'Destinatario fake']])
      await db.execute('INSERT INTO users(id,email,name,created_at) VALUES(?,?,?,?)',[id,`${id}@example.invalid`,name,ts]);
    await db.execute(`INSERT INTO cards(id,user_id,name,due_day,close_day,holiday_scope,created_at,last4)
      VALUES(401,41,'Cartao inventado',20,10,'BR',?,'9911')`,[ts]);
    for(const [id,u,self] of [[51,41,1],[52,41,0],[53,42,1]])
      await db.execute(`INSERT INTO people(id,user_id,name,active,is_owner,profile_kind,status,created_at)
        VALUES(?,?,?,1,?,?, 'active',?)`,[id,u,`Pessoa ficticia ${id}`,self,self?'self':'contact',ts]);
    await db.execute(`INSERT INTO friendships(user_low_id,user_high_id,status,created_at,updated_at)
      VALUES(41,42,'active',?,?)`,[ts,ts]);
    await db.execute(`INSERT INTO person_app_links(owner_user_id,person_id,linked_user_id,created_at,updated_at)
      VALUES(41,52,42,?,?)`,[ts,ts]);
    await db.execute("INSERT INTO app_settings(key,value,updated_at) VALUES('purchase_sharing_effective_from',?,?)",['2026-01-01T00:00:00.000Z',ts]);
    await db.execute(`INSERT INTO purchase_categories(id,user_id,name,normalized_name,kind,created_at,updated_at)
      VALUES(71,41,'Testes','testes','custom',?,?)`,[ts,ts]);
    await db.execute(`INSERT INTO transactions(id,user_id,card_id,txn_date,description,amount_cents,
      due_month,due_year,purchase_category_id,created_at)
      VALUES(501,41,401,'2026-12-09','Compra sintética',10001,1,2027,71,?)`,[ts]);
    for(const [person,amount] of [[51,4999],[52,5002]])
      await db.execute(`INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at)
        VALUES(41,501,?,?,?)`,[person,amount,ts]);
    const received=await service.syncOne(41,501,42);
    assert.equal(received.status,'active','E08I_MATERIALIZED');
    const receipt=await db.queryOne('SELECT amount_cents,user_id,due_month,due_year,raw_json FROM transactions WHERE id=?',[received.recipientTxnId]);
    assert.equal(Number(receipt.amount_cents),5002,'E08I_EXACT_AMOUNT');
    assert.equal(Number(receipt.user_id),42,'E08I_OWNER_ISOLATION');
    assert.ok(!String(receipt.raw_json).includes('BANK_'),'E08I_RAW_SANITIZED');
    assert.equal(await service.syncOne(41,501,42).then(x=>x.unchanged),true,'E08I_IDEMPOTENT');
    assert.equal(await service.contest(42,received.projectionId).then(x=>x.status),'contested','E08I_CONTEST');
    assert.equal(await service.respondContest(41,received.projectionId,'accept').then(x=>x.status),'contest_accepted','E08I_OWNER_DECISION');
    const reallocated=await db.queryOne('SELECT share_cents FROM allocations WHERE user_id=41 AND transaction_id=501 AND person_id=51');
    assert.equal(Number(reallocated.share_cents),10001,'E08I_SELF_REALLOCATE');
    assert.equal(await db.queryOne('SELECT id FROM transactions WHERE id=? AND user_id=42',[received.recipientTxnId]),null,'E08I_RECEIPT_REMOVED');
    const before=await db.queryOne('SELECT COUNT(*) AS n FROM notifications WHERE user_id=42');
    await assert.rejects(db.withTransaction(async tx=>{
      await tx.execute(`INSERT INTO notifications (user_id,type,title,created_at,is_read)
        VALUES(42,'test','rollback',?,0)`,[ts]);
      throw Error('E08I_SYNTHETIC_ROLLBACK');
    }),/E08I_SYNTHETIC_ROLLBACK/);
    const after=await db.queryOne('SELECT COUNT(*) AS n FROM notifications WHERE user_id=42');
    assert.equal(Number(before.n),Number(after.n),'E08I_ROLLBACK');
    const secondaryDb=createMariaDbPersistence({pool:singleLeasePool(secondary)});
    assert.equal(await secondaryDb.queryOne('SELECT id FROM users WHERE id=?',[41]),null,'E08I_TEMP_ISOLATION');
    report={temporaryTables:TABLES.length,syntheticUsers:2,syntheticPurchases:1,
      recipientAmountCents:5002,eventsAndNotificationsAtomic:true,independentContestDecision:true,
      exactReallocation:true,transactionRollback:true,realRowsCopied:0};
  }catch(err){error=err;}
  finally{
    for(const name of [...created].reverse()) {
      try{await primary.query(`DROP TEMPORARY TABLE IF EXISTS ${q(name)}`);}
      catch(err){error ||= new Error('E08I_TEMP_CLEANUP_FAILED',{cause:err});}
    }
  }
  if(error)throw error;
  return report;
}
async function run(options,{driver,output=console.log}={}){
  assertScratchOptions(options.config);
  if(!driver||typeof driver.createPool!=='function')throw Error('E08I_DRIVER_REQUIRED');
  const pool=createScratchPool(options.config,{driver});let primary,secondary,locked=false,problem,cleanup;
  try{
    primary=await pool.getConnection();await verifySchema(primary);await checkScratchEmpty(primary);
    output('E08I_READONLY_PASS '+JSON.stringify({tls:true,scratchOnly:true,empty:true,tables:93}));
    if(!options.exercise)return;
    secondary=await pool.getConnection();
    assert.notEqual(await sessionIdentifier(primary),await sessionIdentifier(secondary),'E08I_SAME_SESSION');
    await verifySchema(secondary);await checkScratchEmpty(secondary);
    const l=await single(primary,'SELECT GET_LOCK(?,0) AS acquired',[LOCK]);
    if(Number(l.acquired)!==1)throw Error('E08I_SCRATCH_LOCKED');
    locked=true;await checkScratchEmpty(primary);
    const report=await exerciseTemp(primary,secondary);
    await checkScratchEmpty(primary);
    output('E08I_SHARING_PARITY_PASS '+JSON.stringify(report)+' TEMP_ONLY_CLEANUP_COMPLETE');
  }catch(err){problem=err;throw err;}
  finally{
    if(locked&&primary){try{const a=await single(primary,'SELECT RELEASE_LOCK(?) AS released',[LOCK]);
      if(Number(a.released)!==1)throw Error('E08I_LOCK_RELEASE_FAILED');}catch(e){cleanup ||=e;}}
    if(secondary){try{await secondary.release();}catch(e){cleanup ||=e;}}
    if(primary){try{if((problem||cleanup)&&typeof primary.destroy==='function')await primary.destroy();else await primary.release();}catch(e){cleanup ||=e;}}
    try{await pool.end();}catch(e){cleanup ||=e;}
    if(cleanup)throw Error('E08I_SESSION_CLEANUP_FAILED',{cause:cleanup});
  }
}
if(require.main===module)(async()=>{
  const options=readConfig();await run(options,{driver:require('mariadb')});
})().catch(err=>{
  const code=String(err?.code||err?.message||'').match(/E08I_[A-Z_0-9]+/);
  console.error('E08I_FAIL',code?.[0]||'E08I_UNEXPECTED_FAILURE');process.exitCode=1;
});
module.exports={readConfig,exerciseTemp,run,LOCK,TABLES};
