#!/usr/bin/env node
'use strict';
/**
 * E08-C LAB: validate the real MariaDB connector against the E08-B 93-table
 * transfer kernel, using an exclusively synthetic SQLite :memory: source and
 * TEMPORARY e08c_* tables on the pinned disposable scratch schema.
 * --check is SELECT-only. --exercise-temp is explicit, never a real migration.
 * No operational SQLite path or MariaDB app credential is accepted.
 */
const fs = require('node:fs');
const path = require('node:path');
const { readConfig: scratchConfig, verifySchema } = require('./mariadb-e05b-live-smoke');
const { createScratchPool, assertScratchOptions, SCRATCH } = require('../src/persistence/mariadb/scratchPool');
const { referenceMatrix, validatePlan, compareTempStructure } = require('../src/persistence/mariadb/e07dMatrix');
const { createSyntheticSource, syntheticPlan } = require('../src/persistence/mariadb/e08cSynthetic');
const { manifestFromPlan, sourceRows, normalizeRow, insertAndCheckBatch,
  validateSourceStructure, checkSourceIntegrity, assertScratchLease,
  DEFAULT_BATCH_SIZE, MAX_BATCH_BYTES } = require('../src/persistence/mariadb/e08bTransfer');

const PREFIX = 'e08c_';
const LOCK = 'acerttapay:e08c:temporary:scratch';
const quote = value => {
  if (typeof value !== 'string' || !/^[a-z][a-z0-9_]*$/.test(value) || value.length > 64)
    throw new Error('E08C_INVALID_TABLE_IDENTIFIER');
  return '`' + value + '`';
};
const stageName = name => quote(PREFIX + name);

function readArgs(args = process.argv.slice(2), env = process.env) {
  if (args.length !== 3 || !['--check','--exercise-temp'].includes(args[0]) ||
      args[1] !== '--plan' || !path.isAbsolute(args[2]) ||
      path.basename(args[2]) !== 'E07B_Planejamento_Readonly.json') {
    throw new Error('E08C_USAGE: --check|--exercise-temp --plan /absolute/private/E07B_Planejamento_Readonly.json');
  }
  const st = fs.lstatSync(args[2]);
  if (!st.isFile() || st.isSymbolicLink() || (st.mode & 0o077) !== 0)
    throw new Error('E08C_PLAN_MUST_BE_PRIVATE_FILE');
  const plan = JSON.parse(fs.readFileSync(args[2], 'utf8'));
  validatePlan(plan, referenceMatrix());
  const { config } = scratchConfig(env, ['--check']);
  assertScratchOptions(config);
  return {config,plan,exercise:args[0] === '--exercise-temp'};
}
async function single(lease, sql, params = []) {
  const rows = await lease.query(sql, params);
  if (!Array.isArray(rows) || rows.length !== 1) throw new Error('E08C_INVALID_SELECT_RESULT');
  return rows[0];
}
async function checkScratchEmpty(lease, matrix = referenceMatrix()) {
  await assertScratchLease(lease);
  const expected = [...matrix.keys()];
  const tableRows = await lease.query("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME", [SCRATCH]);
  // INFORMATION_SCHEMA ordering follows MariaDB collation, not JS Array.sort().
  // Validate the exact 93-name set: order must not create false schema drift.
  const actual = Array.isArray(tableRows)
    ? tableRows.map(row => String(row?.TABLE_NAME ?? '')) : [];
  const names = new Set(actual);
  if (actual.length !== expected.length || names.size !== expected.length ||
      actual.some(name => !matrix.has(name)))
    throw new Error('E08C_SCRATCH_TABLE_DRIFT');
  const stages = [...matrix.keys()].map(name => PREFIX + name);
  const collisions = await single(lease,
    `SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_NAME IN (${stages.map(() => '?').join(',')})`,
    [SCRATCH,...stages]);
  if (Number(collisions.n) !== 0) throw new Error('E08C_PERMANENT_STAGE_COLLISION');
  for (const name of expected) {
    const row = await single(lease, `SELECT COUNT(*) AS n FROM ${quote(SCRATCH)}.${quote(name)}`);
    if (Number(row.n) !== 0) throw new Error('E08C_SCRATCH_NOT_EMPTY');
  }
  return {tables:expected.length,allScratchTablesEmpty:true,permanentStageTables:0};
}

async function stageDefinitions(lease,matrix = referenceMatrix()) {
  const created = [];
  try {
    // Complete ALL 93 clones before permitting a single INSERT.
    for (const name of matrix.keys()) {
      const stage = stageName(name);
      await lease.query(`CREATE TEMPORARY TABLE ${stage} LIKE ${quote(SCRATCH)}.${quote(name)}`);
      created.push(name);
    }
    let columns=0, indexes=0;
    for (const name of created) {
      const stage = stageName(name);
      const originalColumns=await lease.query(`SHOW FULL COLUMNS FROM ${quote(name)}`);
      const copyColumns=await lease.query(`SHOW FULL COLUMNS FROM ${stage}`);
      const originalIndexes=await lease.query(`SHOW INDEX FROM ${quote(name)}`);
      const copyIndexes=await lease.query(`SHOW INDEX FROM ${stage}`);
      const outcome=compareTempStructure(originalColumns,copyColumns,originalIndexes,copyIndexes,name);
      if (outcome.columns !== matrix.get(name).columns.size) throw new Error('E08C_STAGE_COLUMN_DRIFT');
      columns += outcome.columns;indexes += outcome.indexes;
    }
    if (created.length !== 93 || columns !== 1018) throw new Error('E08C_INCOMPLETE_TEMP_STAGE');
    return {created,columns,indexes};
  } catch(error) {
    try { await cleanStages(lease,created); }
    catch(cleanupError) { throw new Error('E08C_STAGE_AND_CLEANUP_FAILURE',{cause:error}); }
    throw error;
  }
}
async function cleanStages(lease,created) {
  let failure;
  for (const name of [...created].reverse()) {
    try { await lease.query(`DROP TEMPORARY TABLE IF EXISTS ${stageName(name)}`); }
    catch(error) {failure ||= error;}
  }
  if (failure) throw new Error('E08C_TEMP_CLEANUP_FAILED',{cause:failure});
}
async function assertEmptyStages(lease,created) {
  for (const name of created) {
    const row=await single(lease,`SELECT COUNT(*) AS n FROM ${stageName(name)}`);
    if (Number(row.n)!==0) throw new Error('E08C_TEMP_ROLLBACK_RESIDUE');
  }
}

async function transferSynthetic(db,lease,plan,{batchSize=DEFAULT_BATCH_SIZE}={}) {
  const manifest=manifestFromPlan(plan);
  db.exec('PRAGMA query_only=ON');
  if (db.prepare('PRAGMA query_only').get()?.query_only !== 1)throw new Error('E08C_SOURCE_NOT_READ_ONLY');
  db.exec('BEGIN');
  let begun=false,mainError,rollbackError,summary;
  try {
    validateSourceStructure(db,manifest);
    checkSourceIntegrity(db);
    await assertScratchLease(lease);
    await lease.beginTransaction();begun=true;
    let rows=0,batches=0,compared=0;
    for(const spec of manifest) {
      // Every SQL identifier in this transfer is an e08c_* TEMPORARY clone.
      const destination=Object.freeze({...spec,table:PREFIX+spec.table});
      let chunk=[],bytes=0,seen=0;
      const flush=async()=>{
        if (!chunk.length) return;
        const result=await insertAndCheckBatch(lease,destination,chunk);
        if (result.rows!==chunk.length) throw new Error('E08C_BATCH_MISMATCH');
        rows += result.rows;compared += result.rows;batches++;chunk=[];bytes=0;
      };
      for(const raw of sourceRows(db,spec)) {
        const normalized=normalizeRow(spec,raw);
        if (normalized.bytes>MAX_BATCH_BYTES) throw new Error('E08C_OVERSIZE_ROW');
        if (chunk.length && (chunk.length===batchSize || bytes+normalized.bytes>MAX_BATCH_BYTES)) await flush();
        chunk.push(normalized.row);bytes+=normalized.bytes;seen++;
      }
      await flush();
      if (seen!==spec.expectedRows) throw new Error('E08C_SYNTHETIC_PLAN_STALE');
    }
    if (rows!==plan.counts.total_rows || compared!==rows)throw new Error('E08C_SYNTHETIC_TOTAL_MISMATCH');
    summary={rows,batches,exactRowsCompared:compared,rollback:true,neverCommitted:true};
  } catch(error){mainError=error;}
  finally {
    if(begun) {
      try {await lease.rollback();}
      catch(error){rollbackError=error;try{if(typeof lease.destroy==='function'){await lease.destroy();lease.__e08cDestroyed=true;}}catch(_){}}
    }
    try{db.exec('ROLLBACK');}catch(error){mainError ||= error;}
  }
  if (rollbackError) throw new Error('E08C_ROLLBACK_FAILED',{cause:rollbackError});
  if (mainError) throw mainError;
  return summary;
}

async function exercise(lease,plan,{matrix=referenceMatrix(),fixtureFactory=createSyntheticSource}={}) {
  const fixture=fixtureFactory();
  let stage=null, mainError, result;
  try {
    const synthetic=syntheticPlan(plan,fixture.db);
    if (synthetic.counts.total_rows !== fixture.rows) throw new Error('E08C_FIXTURE_ROW_COUNT');
    stage=await stageDefinitions(lease,matrix);
    const transferred=await transferSynthetic(fixture.db,lease,synthetic);
    await assertEmptyStages(lease,stage.created);
    result={clonedTables:stage.created.length,columnsCompared:stage.columns,indexRowsCompared:stage.indexes,
      fixtureTablesWithRows:fixture.tablesWithRows,syntheticRows:transferred.rows,batches:transferred.batches,
      exactRowsCompared:transferred.exactRowsCompared,rollback:true,realRowsCopied:0,
      temporaryOnly:true};
  }catch(error){mainError=error;}
  finally{
    try{fixture.db.close();}catch(error){mainError ||= error;}
    if(stage) {
      try{await cleanStages(lease,stage.created);}catch(error){mainError ||= error;}
    }
  }
  if(mainError)throw mainError;
  return result;
}

async function run(options,{driver,output=console.log}={}) {
  assertScratchOptions(options.config);
  validatePlan(options.plan,referenceMatrix());
  if(!driver || typeof driver.createPool!=='function') throw new Error('E08C_MARIADB_DRIVER_REQUIRED');
  const pool=createScratchPool(options.config,{driver});
  let lease,locked=false,failed=false;
  try {
    lease=await pool.getConnection();
    const schema=await verifySchema(lease);
    const empty=await checkScratchEmpty(lease);
    output('E08C_READONLY_PASS '+JSON.stringify({...schema,...empty,scratchOnly:true}));
    if (options.exercise) {
      const acquired=await single(lease,'SELECT GET_LOCK(?,0) AS acquired',[LOCK]);
      if (Number(acquired.acquired)!==1)throw new Error('E08C_SCRATCH_TEST_LOCKED');
      locked=true;
      await checkScratchEmpty(lease);
      const result=await exercise(lease,options.plan);
      await checkScratchEmpty(lease);
      output('E08C_FULL_SCHEMA_TEMP_PASS '+JSON.stringify(result)+' TEMP_ONLY_CLEANUP_COMPLETE');
    }
  }catch(error){failed=true;throw error;}
  finally{
    let cleanupError;
    if(locked && lease){try{const r=await single(lease,'SELECT RELEASE_LOCK(?) AS released',[LOCK]);
      if(Number(r.released)!==1)throw new Error('E08C_LOCK_RELEASE_FAILED');}catch(e){cleanupError=e;}}
    if(lease && !lease.__e08cDestroyed){try{
      if((cleanupError||failed) && typeof lease.destroy==='function')await lease.destroy();
      else await lease.release();
    }catch(e){cleanupError ||= e;}}
    try{await pool.end();}catch(e){cleanupError ||= e;}
    if(cleanupError)throw new Error('E08C_LEASE_OR_LOCK_CLEANUP_FAILED',{cause:cleanupError});
  }
}
if(require.main===module){(async()=>{
  const opts=readArgs();
  let driver;
  try{driver=require('mariadb');}catch(e){if(e?.code==='MODULE_NOT_FOUND')throw new Error('E08C_DRIVER_NOT_INSTALLED');throw e;}
  await run(opts,{driver});
})().catch(error=>{
  let msg=String(error?.message||'E08C_FAILED');
  const pwd=process.env.ACERTTAPAY_E05B_PASSWORD;
  if(pwd)msg=msg.split(pwd).join('[REDACTED]');
  // Discard arbitrary SQL/connector errors, which may contain bound data.
  if(!/^E08C_[A-Z_0-9]+/.test(msg)) msg='E08C_UNEXPECTED_FAILURE';
  console.error('E08C_FAIL',msg.split(' ')[0]);process.exitCode=1;
});}
module.exports={readArgs,quote,stageName,single,checkScratchEmpty,stageDefinitions,cleanStages,
  assertEmptyStages,transferSynthetic,exercise,run};
