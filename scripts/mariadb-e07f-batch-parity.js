#!/usr/bin/env node
'use strict';
/**
 * E07-F LAB: synthetic SQLite :memory: -> 6 fixed MariaDB TEMPORARY tables.
 * Explicit --check is SELECT only. Explicit --exercise-temp is synthetic only.
 * Never reads application data, writes permanent tables or switches DB engine.
 */
const assert = require('node:assert/strict');
const {createScratchPool,assertScratchOptions,SCRATCH} = require('../src/persistence/mariadb/scratchPool');
const {readConfig:readE05B,verifySchema} = require('./mariadb-e05b-live-smoke');
const {TABLES,TEMP_DDL,DEFAULT_PER_USER,DEFAULT_BATCH_SIZE,MAX_BATCH_SIZE,
  makeSyntheticSource,transferChunks,reconcileChunks,verifyAllocations}=require('../src/persistence/mariadb/e07fBatch');
function readConfig(env=process.env,args=process.argv.slice(2)) {
  const action=args[0];
  if(!['--check','--exercise-temp'].includes(action) || args.length!==1 &&
     !(action==='--exercise-temp'&&args.length===3&&args[1]==='--batch-size'))
    throw new Error('E07F_USAGE: --check OR --exercise-temp [--batch-size 1..128]');
  const batchSize=args.length===3?Number(args[2]):DEFAULT_BATCH_SIZE;
  if(!Number.isInteger(batchSize)||batchSize<1||batchSize>MAX_BATCH_SIZE)
    throw new Error('E07F_INVALID_BATCH_SIZE');
  const {config}=readE05B(env,['--check']);
  return {config,exercise:action==='--exercise-temp',batchSize};
}
async function assertNoPermanentNames(lease) {
  const names=TABLES.map(t=>t.name);
  const rows=await lease.query(`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_NAME IN (${names.map(()=>'?').join(',')})`,[SCRATCH,...names]);
  if(!Array.isArray(rows)||rows.length!==1||BigInt(rows[0].n)!==0n)
    throw new Error('E07F_PERMANENT_TABLE_NAME_COLLISION');
}
async function verifyTransactedRollback(lease,fixture,batchSize) {
  const target=fixture.e07f_transactions[0];
  let started=false,originalErr;
  try {
    await lease.beginTransaction();started=true;
    const result=await lease.query('UPDATE `e07f_transactions` SET `amount_cents`=? WHERE `id`=?',[777777n,target.id]);
    if(BigInt(result.affectedRows)!==1n)throw new Error('E07F_MUTATION_NOT_APPLIED');
  } catch(err){originalErr=err;}
  finally {
    if(started) {
      try {await lease.rollback();}
      catch(err) {
        if (typeof lease.destroy==='function') {try{await lease.destroy();}catch(_){}}
        throw new Error('E07F_ROLLBACK_FAILED',{cause:err});
      }
    }
  }
  if(originalErr)throw originalErr;
  await reconcileChunks(lease,fixture,batchSize);
  return true;
}
async function exerciseTemporary(lease,{batchSize=DEFAULT_BATCH_SIZE,onBatch}={}) {
  const created=[];
  try {
    for(let i=0;i<TEMP_DDL.length;i++) {
      await lease.query(TEMP_DDL[i]);
      created.push(TABLES[i].name);
    }
    const fixture=makeSyntheticSource(DEFAULT_PER_USER);
    const sums=verifyAllocations(fixture);
    let started=false,copy;
    try {
      await lease.beginTransaction();started=true;
      copy=await transferChunks(lease,fixture,batchSize,{onBatch});
      const within=await reconcileChunks(lease,fixture,batchSize);
      if(copy.rows!==within.rows)throw new Error('E07F_PARITY_COUNT_DIFF');
      await lease.commit();started=false;
    } catch(err) {
      if(started) {
        try {await lease.rollback();}
        catch(rollbackErr) {
          if(typeof lease.destroy==='function'){try{await lease.destroy();}catch(_){}}
          throw new Error('E07F_COPY_ROLLBACK_FAILED',{cause:rollbackErr});
        }
      }
      throw err;
    }
    const persisted=await reconcileChunks(lease,fixture,batchSize);
    await verifyTransactedRollback(lease,fixture,batchSize);
    assert.equal(copy.rows,persisted.rows);
    return {...copy,...persisted,...sums,rollback:true,temporaryOnly:true};
  } finally {
    let cleanupError;
    for(const name of created.reverse()) {
      try{await lease.query(`DROP TEMPORARY TABLE IF EXISTS \`${name}\``);}
      catch(err){cleanupError ||= err;}
    }
    if(cleanupError)throw new Error('E07F_TEMP_CLEANUP_FAILED',{cause:cleanupError});
    // Cleanup failure always prevents a success report.
  }
}
async function run(options,{driver,output=console.log}={}) {
  assertScratchOptions(options.config);
  if(!driver||typeof driver.createPool!=='function')throw new Error('E07F_MARIADB_DRIVER_REQUIRED');
  const pool=createScratchPool(options.config,{driver});let lease;
  try {
    lease=await pool.getConnection();
    const meta=await verifySchema(lease);
    await assertNoPermanentNames(lease);
    output('E07F_READONLY_PASS '+JSON.stringify({tls:meta.tls,onlyScratch:true,structureTables:meta.tables,permanentNameCollisions:0}));
    if(options.exercise) {
      const result=await exerciseTemporary(lease,{batchSize:options.batchSize});
      await assertNoPermanentNames(lease);
      output('E07F_BATCH_PARITY_PASS '+JSON.stringify(result)+' TEMP_ONLY_CLEANUP_COMPLETE');
    }
  } finally {
    try{if(lease)await lease.release();}finally{await pool.end();}
  }
}
if(require.main===module) {
  (async()=>{
    const opts=readConfig();const driver=require('mariadb');
    await run(opts,{driver});
  })().catch(err=>{
    const secret=process.env.ACERTTAPAY_E05B_PASSWORD;
    let msg=String(err?.message||'E07F_FAILED');
    if(secret)msg=msg.split(secret).join('[REDACTED]');
    console.error('E07F_FAIL',msg);process.exitCode=1;
  });
}
module.exports={readConfig,assertNoPermanentNames,verifyTransactedRollback,exerciseTemporary,run};
