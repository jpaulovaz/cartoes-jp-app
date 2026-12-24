#!/usr/bin/env node
'use strict';

/**
 * E07-D LAB ONLY: never reads SQLite operational data; no permanent DDL/DML.
 * --check: TLS, 93-table scratch and E07-B aggregate-only plan; read-only.
 * --exercise-temp: clone each of 93 scratch table *definitions* into session-only
 * e07d_* TEMPORARY tables, compare columns/indexes, execute E07-C's 12 SYNTHETIC
 * rows in its own temporary tables, and clean up. TEMPORARY LIKE omits FK/triggers.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {readConfig: readScratch,verifySchema} = require('./mariadb-e05b-live-smoke');
const {createScratchPool,assertScratchOptions,SCRATCH} = require('../src/persistence/mariadb/scratchPool');
const {exerciseTemporaryCopy,assertNoPermanentSyntheticTables} = require('./mariadb-e07c-synthetic-parity');
const {referenceMatrix,validatePlan,checkColumnCatalog,checkTableCatalog,compareTempStructure} = require('../src/persistence/mariadb/e07dMatrix');

function readConfig(env=process.env,args=process.argv.slice(2)) {
  if (args.length!==3 || !['--check','--exercise-temp'].includes(args[0]) || args[1]!=='--plan' ||
      !path.isAbsolute(args[2])) {
    throw new Error('E07D_USAGE: --check|--exercise-temp --plan /absolute/private/E07B_Planejamento_Readonly.json');
  }
  const planPath=args[2];
  if (path.basename(planPath)!=='E07B_Planejamento_Readonly.json' || fs.lstatSync(planPath).isSymbolicLink()) {
    throw new Error('E07D_INVALID_PLAN_PATH');
  }
  const plan=JSON.parse(fs.readFileSync(planPath,'utf8'));
  const matrix=referenceMatrix();
  const summary=validatePlan(plan,matrix);
  const {config}=readScratch(env,['--check']);
  return {config,exercise:args[0]==='--exercise-temp',matrix,summary,plan};
}

function aliases(matrix) {return [...matrix.values()].map(x=>x.temp);}
async function oneRow(lease,sql,params=[]) {
  const rows=await lease.query(sql,params);
  if (!Array.isArray(rows) || rows.length!==1) throw new Error('E07D_UNEXPECTED_RESULT');
  return rows[0];
}
async function assertNoPermanentStagingTables(lease,matrix) {
  const names=aliases(matrix);
  const row=await oneRow(lease,
    `SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_NAME IN (${names.map(()=>'?').join(',')})`,
    [SCRATCH,...names]);
  if (Number(row.n)!==0) throw new Error('E07D_PERMANENT_NAME_COLLISION');
}

async function checkMetadata(lease,matrix) {
  const tables=await lease.query("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME",[SCRATCH]);
  checkTableCatalog(tables,matrix);
  const columns=await lease.query('SELECT TABLE_NAME,COLUMN_NAME,DATA_TYPE,COLLATION_NAME,EXTRA FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? ORDER BY TABLE_NAME,ORDINAL_POSITION',[SCRATCH]);
  checkColumnCatalog(columns,matrix);
  await assertNoPermanentStagingTables(lease,matrix);
  await assertNoPermanentSyntheticTables(lease);
  return {tables:93,columns:1018,foreignKeys:85,indexesSourceSnapshot:191,generatedColumns:2,
    withoutPermanentWrites:true};
}

async function stageAllTemporary(lease,matrix,{syntheticRunner=exerciseTemporaryCopy}={}) {
  const created=[];
  let firstFailure;
  try {
    const selected=await oneRow(lease,'SELECT DATABASE() AS name');
    if (selected.name !== SCRATCH) throw new Error('E07D_SCRATCH_ONLY');
    await assertNoPermanentStagingTables(lease,matrix);
    // All names are static identifiers sourced from the pinned, verified snapshot.
    // Never use CREATE OR REPLACE or IF NOT EXISTS; collision must fail closed.
    for (const spec of matrix.values()) {
      const original='`'+SCRATCH+'`.`'+spec.name+'`';
      await lease.query(`CREATE TEMPORARY TABLE \`${spec.temp}\` LIKE ${original}`);
      created.push(spec.temp);
    }
    let comparedColumns=0, comparedIndexRows=0;
    for (const spec of matrix.values()) {
      const src='`'+spec.name+'`';
      const tmp='`'+spec.temp+'`';
      const srcColumns=await lease.query(`SHOW FULL COLUMNS FROM ${src}`);
      const tmpColumns=await lease.query(`SHOW FULL COLUMNS FROM ${tmp}`);
      const srcIndexes=await lease.query(`SHOW INDEX FROM ${src}`);
      const tmpIndexes=await lease.query(`SHOW INDEX FROM ${tmp}`);
      const r=compareTempStructure(srcColumns,tmpColumns,srcIndexes,tmpIndexes,spec.name);
      if (r.columns!==spec.columns.size) throw new Error(`E07D_STAGE_COLUMN_COUNT ${spec.name}`);
      comparedColumns+=r.columns;
      comparedIndexRows+=r.indexes;
    }
    if (comparedColumns!==1018) throw new Error('E07D_STAGE_TOTAL_COLUMNS');
    // No regular SQLite or MariaDB data has been copied into the 93 staged
    // clones. The six E07-C fixture tables are independently temporary.
    const synthetic=await syntheticRunner(lease);
    if (synthetic.rows!==12 || synthetic.tables!==6) throw new Error('E07D_SYNTHETIC_PARITY_INVALID');
    return {clonedTables:created.length,columnsCompared:comparedColumns,indexRowsCompared:comparedIndexRows,
      realRowsCopied:0,syntheticRows:12,temporaryClonesNoForeignKeys:true,
      transactionAndRollbackReusedFromE07C:true};
  } catch (err) {
    firstFailure=err;
    throw err;
  } finally {
    let cleanupFailure;
    for (const name of created.reverse()) {
      try {await lease.query(`DROP TEMPORARY TABLE IF EXISTS \`${name}\``);}
      catch (err) {cleanupFailure ||= err;}
    }
    if (cleanupFailure) {
      if (firstFailure) throw new Error('E07D_STAGE_AND_CLEANUP_FAILED',{cause:firstFailure});
      throw new Error('E07D_TEMP_CLEANUP_FAILED',{cause:cleanupFailure});
    }
  }
}

async function run(options,{driver,output=console.log,syntheticRunner}={}) {
  const {config,exercise,matrix,summary}=options;
  assertScratchOptions(config);
  if (!driver || typeof driver.createPool!=='function') throw new Error('E07D_DRIVER_REQUIRED');
  assert.deepEqual(validatePlan(options.plan,matrix),summary,'E07D_PLAN_CHANGED_OR_INVALID');
  const pool=createScratchPool(config,{driver});
  let lease;
  try {
    lease=await pool.getConnection();
    await verifySchema(lease);
    const metadata=await checkMetadata(lease,matrix);
    output('E07D_METADATA_PASS '+JSON.stringify({...metadata,aggregatePlanRows:summary.plannedRows}));
    if (exercise) {
      const result=await stageAllTemporary(lease,matrix,{syntheticRunner});
      await assertNoPermanentStagingTables(lease,matrix);
      await assertNoPermanentSyntheticTables(lease);
      output('E07D_TEMP_STAGE_PASS '+JSON.stringify(result)+' TEMP_ONLY_CLEANUP_COMPLETE');
    }
  } finally {
    try {if(lease) await lease.release();} finally {await pool.end();}
  }
}

if (require.main===module) {
  (async()=>{
    const opts=readConfig();
    let driver;
    try {driver=require('mariadb');}
    catch(err){if(err?.code==='MODULE_NOT_FOUND') throw new Error('E07D_LOCAL_DRIVER_REQUIRED');throw err;}
    await run(opts,{driver});
  })().catch(error=>{
    let msg=String(error?.message||error?.code||'E07D_FAILED');
    const pwd=process.env.ACERTTAPAY_E05B_PASSWORD;
    if(pwd)msg=msg.split(pwd).join('[REDACTED]');
    console.error('E07D_FAIL',msg);
    process.exitCode=1;
  });
}
module.exports={readConfig,aliases,oneRow,assertNoPermanentStagingTables,checkMetadata,stageAllTemporary,run};
