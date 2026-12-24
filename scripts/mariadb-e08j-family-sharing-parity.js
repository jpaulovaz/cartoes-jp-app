#!/usr/bin/env node
'use strict';
// E08-J LAB ONLY: familia de parcelas inventadas, SOMENTE tables TEMPORARY
// na sessao MariaDB descartavel. Nunca usa SQLite operacional, cutover ou DDL permanente.
const assert=require('node:assert/strict');
const {createScratchPool,assertScratchOptions}=require('../src/persistence/mariadb/scratchPool');
const {createMariaDbPersistence}=require('../src/persistence/mariadb/adapter');
const {createPurchaseSharingAsyncService}=require('../src/services/purchaseSharingAsync.service');
const {readConfig:readScratch,verifySchema,singleLeasePool}=require('./mariadb-e05b-live-smoke');
const {checkScratchEmpty,single}=require('./mariadb-e08c-full-schema-live-rehearsal');
const {sessionIdentifier}=require('./mariadb-e05c-live-isolation');
const {TABLES}=require('./mariadb-e08i-sharing-parity');
const LOCK='acerttapay_e08j_family_temp';
function readConfig(env=process.env,args=process.argv.slice(2)) {
  if(args.length!==1||!['--check','--exercise-temp'].includes(args[0]))throw Error('E08J_USAGE');
  const {config}=readScratch(env,['--check']);assertScratchOptions(config);
  return {config,exercise:args[0]==='--exercise-temp'};
}
const q=name=>'`'+name+'`';
async function exerciseTemp(primary,secondary,{dueDate}={}) {
  const created=[];let report,issue;
  try {
    for(const name of TABLES){await primary.query(`CREATE TEMPORARY TABLE ${q(name)} LIKE ${q(name)}`);created.push(name);}
    const db=createMariaDbPersistence({pool:singleLeasePool(primary)});
    const service=createPurchaseSharingAsyncService({persistence:db,dueDate});
    const ts='2026-12-24T00:00:00.000Z';
    for(const [id,name] of [[41,'Titular inventado'],[42,'Destinatario inventado']])
      await db.execute('INSERT INTO users(id,email,name,created_at) VALUES(?,?,?,?)',[id,`${id}@example.invalid`,name,ts]);
    await db.execute(`INSERT INTO cards(id,user_id,name,due_day,close_day,holiday_scope,created_at,last4)
      VALUES(401,41,'Cartao ficticio',20,10,'BR',?,'9911')`,[ts]);
    for(const [id,u,self] of [[51,41,1],[52,41,0],[53,42,1]])
      await db.execute(`INSERT INTO people(id,user_id,name,active,is_owner,profile_kind,status,created_at)
        VALUES(?,?,?,1,?,?,'active',?)`,[id,u,`Pessoa fake ${id}`,self,self?'self':'contact',ts]);
    await db.execute(`INSERT INTO friendships(user_low_id,user_high_id,status,created_at,updated_at)
      VALUES(41,42,'active',?,?)`,[ts,ts]);
    await db.execute(`INSERT INTO person_app_links(owner_user_id,person_id,linked_user_id,created_at,updated_at)
      VALUES(41,52,42,?,?)`,[ts,ts]);
    await db.execute("INSERT INTO app_settings(`key`,`value`,updated_at) VALUES('purchase_sharing_effective_from',?,?)",['2026-01-01T00:00:00.000Z',ts]);
    await db.execute(`INSERT INTO purchase_categories(id,user_id,name,normalized_name,kind,created_at,updated_at)
      VALUES(71,41,'Ensaio','ensaio','custom',?,?)`,[ts,ts]);
    for(let i=0;i<3;i++){
      const total=[10001,10001,10005][i],share=[5002,5002,5003][i];
      await db.execute(`INSERT INTO transactions(id,user_id,card_id,txn_date,description,amount_cents,
        due_month,due_year,parent_txn_id,purchase_category_id,created_at)
        VALUES(?,41,401,'2026-12-09',?,?,?,?,?,71,?)`,
        [501+i,`Compra ficticia (${String(i+1).padStart(2,'0')}/03)`,total,i+1,2027,i===0?null:501,ts]);
      for(const [person,cents] of [[51,total-share],[52,share]])
        await db.execute('INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(41,?,?,?,?)',
          [501+i,person,cents,ts]);
    }
    const sent=await service.syncInstallments(41,501,42,{scope:'all'});
    assert.equal(sent.selectedCount,3,'E08J_GROUP_SIZE');
    assert.deepEqual(sent.results.map(r=>r.status),['active','active','active'],'E08J_GROUP_MATERIALIZED');
    const rows=await db.queryAll('SELECT amount_cents,user_id,due_month,raw_json FROM transactions WHERE user_id=? ORDER BY due_month',[42]);
    assert.deepEqual(rows.map(r=>Number(r.amount_cents)),[5002,5002,5003],'E08J_EXACT_CENTS');
    assert.ok(rows.every(r=>Number(r.user_id)===42 && !String(r.raw_json).includes('BANK_')),'E08J_SCOPE_SANITIZED');
    const again=await service.syncInstallments(41,501,42,{scope:'all'});
    assert.ok(again.results.every(r=>r.unchanged),'E08J_IDEMPOTENT');
    const projection=sent.results[1].projectionId;
    assert.equal((await service.contest(42,projection)).status,'contested','E08J_ONE_CONTEST');
    assert.equal((await service.respondContest(41,projection,'accept')).status,'contest_accepted','E08J_ONE_RESPONSE');
    const still=await db.queryAll('SELECT owner_txn_id,state FROM purchase_share_projections ORDER BY owner_txn_id');
    assert.deepEqual(still.map(v=>v.state),['active','contest_accepted','active'],'E08J_INDEPENDENT_DECISIONS');
    const changed=await db.queryOne('SELECT share_cents FROM allocations WHERE user_id=41 AND transaction_id=502 AND person_id=51');
    assert.equal(Number(changed.share_cents),10001,'E08J_ONE_INSTALLMENT_REALLOCATION');
    const before=await db.queryOne('SELECT COUNT(*) AS n FROM notifications');
    await assert.rejects(db.withTransaction(async tx=>{
      await tx.execute("INSERT INTO notifications(user_id,type,title,created_at,is_read) VALUES(42,'fake','rollback',?,0)",[ts]);
      throw Error('E08J_ROLLBACK_PROBE');
    }),/E08J_ROLLBACK_PROBE/);
    const after=await db.queryOne('SELECT COUNT(*) AS n FROM notifications');
    assert.equal(Number(before.n),Number(after.n),'E08J_ROLLBACK');
    const other=createMariaDbPersistence({pool:singleLeasePool(secondary)});
    assert.equal(await other.queryOne('SELECT id FROM users WHERE id=?',[41]),null,'E08J_TEMP_ISOLATION');
    report={temporaryTables:TABLES.length,syntheticUsers:2,installments:3,recipientAmountsCents:[5002,5002,5003],
      allOrNothing:true,independentContest:true,idempotent:true,isolatedConnections:true,
      rollback:true,realRowsCopied:0};
  }catch(err){issue=err;}
  finally {
    for(const name of [...created].reverse()){
      try{await primary.query(`DROP TEMPORARY TABLE IF EXISTS ${q(name)}`);}
      catch(err){issue ||= new Error('E08J_TEMP_CLEANUP_FAILED',{cause:err});}
    }
  }
  if(issue)throw issue;
  return report;
}
async function run(options,{driver,output=console.log}={}) {
  assertScratchOptions(options.config);
  if(!driver||typeof driver.createPool!=='function')throw Error('E08J_DRIVER_REQUIRED');
  const pool=createScratchPool(options.config,{driver});let primary,secondary,locked=false,issue,cleanup;
  try {
    primary=await pool.getConnection();await verifySchema(primary);await checkScratchEmpty(primary);
    output('E08J_READONLY_PASS '+JSON.stringify({tls:true,scratchOnly:true,empty:true,tables:93}));
    if(!options.exercise)return;
    secondary=await pool.getConnection();
    assert.notEqual(await sessionIdentifier(primary),await sessionIdentifier(secondary),'E08J_SAME_SESSION');
    await verifySchema(secondary);await checkScratchEmpty(secondary);
    const l=await single(primary,'SELECT GET_LOCK(?,0) AS acquired',[LOCK]);
    if(Number(l.acquired)!==1)throw Error('E08J_SCRATCH_LOCKED');
    locked=true;await checkScratchEmpty(primary);
    const report=await exerciseTemp(primary,secondary);
    await checkScratchEmpty(primary);
    output('E08J_FAMILY_PARITY_PASS '+JSON.stringify(report)+' TEMP_ONLY_CLEANUP_COMPLETE');
  }catch(err){issue=err;throw err;}
  finally {
    if(locked&&primary)try{
      const released=await single(primary,'SELECT RELEASE_LOCK(?) AS released',[LOCK]);
      if(Number(released.released)!==1)throw Error('E08J_LOCK_RELEASE_FAILED');
    }catch(err){cleanup ||=err;}
    if(secondary)try{await secondary.release();}catch(err){cleanup ||=err;}
    if(primary)try{
      if((issue||cleanup)&&typeof primary.destroy==='function')await primary.destroy();else await primary.release();
    }catch(err){cleanup ||=err;}
    try{await pool.end();}catch(err){cleanup ||=err;}
    if(cleanup)throw Error('E08J_SESSION_CLEANUP_FAILED',{cause:cleanup});
  }
}
if(require.main===module)(async()=>{
  await run(readConfig(),{driver:require('mariadb')});
})().catch(err=>{
  const code=String(err?.code||err?.message||'').match(/E08J_[A-Z_0-9]+/);
  console.error('E08J_FAIL',code?.[0]||'E08J_UNEXPECTED_FAILURE');process.exitCode=1;
});
module.exports={readConfig,exerciseTemp,run,TABLES,LOCK};
