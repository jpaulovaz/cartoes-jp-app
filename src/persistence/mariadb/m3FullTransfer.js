'use strict';
/**
 * M3: complete SQLite -> session TEMPORARY MariaDB rehearsal, never a live-data
 * migration. All row material remains exclusively in process memory and the
 * disposable MariaDB scratch session. No permanent INSERT/UPDATE/DDL or COMMIT.
 * The old SQLite source and any snapshot are opened read-only by the caller.
 */
const {SCRATCH}=require('./scratchPool');
const {referenceMatrix,validatePlan}=require('./e07dMatrix');
const {manifestFromPlan,validateSourceStructure,checkSourceIntegrity,sourceRows,
  normalizeRow,insertAndCheckBatch,MAX_BATCH_BYTES,validateBatchSize}=require('./e08bTransfer');

const LOCK='acerttapay:m3:full-copy:temp:scratch';
const NAME=/^[a-z][a-z0-9_]{0,63}$/;
const qi=name=>{if(!NAME.test(name))throw new Error('M3_IDENTIFIER_NOT_ALLOWED');return '`'+name+'`';};
function shadowName(name) {
  qi(name);
  const shadow='m3_shadow_'+name;
  qi(shadow);
  return shadow;
}
function assertManifest(manifest) {
  const matrix=referenceMatrix();
  if(!Array.isArray(manifest)||manifest.length!==93||
    new Set(manifest.map(x=>x.table)).size!==93||
    manifest.some(x=>!matrix.has(x.table)||!x.primaryKeys.length)||
    manifest.reduce((n,x)=>n+x.columns.length,0)!==1016)
    throw new Error('M3_MANIFEST_DRIFT');
  const shadows=new Set(manifest.map(x=>shadowName(x.table)));
  if(shadows.size!==93 || manifest.some(x=>shadows.has(x.table)))
    throw new Error('M3_SHADOW_COLLISION');
  for(const x of manifest){qi(x.table);if(x.columns.some(c=>!NAME.test(c.name)))throw new Error('M3_COLUMN_IDENTIFIER');}
}
function makeJournal(){return {shadows:[]};}
async function createShadows(lease,manifest,journal,onTable=()=>{}) {
  assertManifest(manifest);
  if(!journal||!Array.isArray(journal.shadows))
    throw new Error('M3_JOURNAL_REQUIRED');
  for(const spec of manifest) {
    const name=spec.table, shadow=shadowName(name);
    onTable(name);
    // Keep destination under an exclusive, non-existent-in-base prefix. A
    // dropped/reconnected TEMPORARY table can then NEVER expose a permanent
    // same-named table to INSERT/SELECT by accident: the query simply fails.
    await lease.query(`CREATE TEMPORARY TABLE ${qi(shadow)} LIKE ${qi(SCRATCH)}.${qi(name)}`);
    journal.shadows.push(shadow);
  }
}
async function removeShadows(lease,journal){
  let failure;
  for(const name of [...journal.shadows].reverse()){
    try {await lease.query(`DROP TEMPORARY TABLE IF EXISTS ${qi(name)}`);}catch(e){failure ||= e;}
  }
  if(failure)throw new Error('M3_TEMP_CLEANUP_FAILED',{cause:failure});
}
async function countShadow(lease,name){
  const rows=await lease.query(`SELECT COUNT(*) AS n FROM ${qi(name)}`);
  if(!Array.isArray(rows)||rows.length!==1)throw new Error('M3_SHADOW_COUNT_RESULT');
  const number=Number(rows[0]?.n);
  if(!Number.isSafeInteger(number)||number<0)throw new Error('M3_UNSAFE_SHADOW_COUNT');
  return number;
}
async function transferSnapshot(db,lease,manifest,{batchSize=32,stop=()=>false,onTable=()=>{},onTableDone=()=>{}}={}){
  validateBatchSize(batchSize);
  assertManifest(manifest);
  let begun=false,rows=0,batches=0,values=0,rollbackError,mainError,summary;
  let tableIndex=0,step='begin';
  try {
    await lease.beginTransaction();begun=true;
    for(const spec of manifest){
      tableIndex++;step='table';
      if(stop())throw new Error('M3_INTERRUPTED');
      onTable(spec.table);
      let chunk=[],bytes=0,seen=0;
      const flush=async()=>{
        if(!chunk.length)return;
        if(stop())throw new Error('M3_INTERRUPTED');
        step='batch_insert_and_compare';
        const result=await insertAndCheckBatch(lease,{...spec,table:shadowName(spec.table)},chunk);
        if(result.rows!==chunk.length)throw new Error('M3_BATCH_RECONCILIATION_FAILED');
        rows+=result.rows;batches++;values+=result.rows*spec.columns.length;
        chunk=[];bytes=0;
      };
      for(const raw of sourceRows(db,spec)){
        const normalized=normalizeRow(spec,raw);
        if(normalized.bytes>MAX_BATCH_BYTES)throw new Error('M3_ROW_EXCEEDS_PACKET');
        if(chunk.length&&(chunk.length===batchSize||bytes+normalized.bytes>MAX_BATCH_BYTES))await flush();
        chunk.push(normalized.row);bytes+=normalized.bytes;seen++;
      }
      await flush();
      step='table_count';
      if(seen!==spec.expectedRows||await countShadow(lease,shadowName(spec.table))!==spec.expectedRows)
        throw new Error('M3_TABLE_COUNT_MISMATCH');
      onTableDone(spec.table);
    }
    step='totals';
    const expected=manifest.reduce((n,x)=>n+x.expectedRows,0);
    if(rows!==expected)throw new Error('M3_TOTAL_COUNT_MISMATCH');
    summary={tables:93,rows,values,batches,comparedRows:rows,permanentWrites:0,
      committed:false,rollbackRequired:true,temporaryTables:93};
  }catch(e){
    mainError=e;
    if(e && typeof e==='object')e.m3Context={step,tableIndex};
  }
  finally{
    if(begun){try{await lease.rollback();}catch(e){rollbackError=e;}}
  }
  if(rollbackError){
    const err=new Error('M3_ROLLBACK_FAILED',{cause:rollbackError});
    err.m3Context={step:'rollback',tableIndex};
    throw err;
  }
  if(mainError)throw mainError;
  for(let i=0;i<manifest.length;i++){
    try{
      if(await countShadow(lease,shadowName(manifest[i].table))!==0)
        throw new Error('M3_ROLLBACK_RESIDUE');
    }catch(e){if(e&&typeof e==='object')e.m3Context={step:'rollback_verify',tableIndex:i+1};throw e;}
  }
  return summary;
}
function validateSourceSnapshot(db,plan){
  validatePlan(plan,referenceMatrix());
  const manifest=manifestFromPlan(plan);
  assertManifest(manifest);
  db.exec('PRAGMA query_only=ON');
  if(Number(db.prepare('PRAGMA query_only').get()?.query_only)!==1)
    throw new Error('M3_SQLITE_NOT_READONLY');
  db.exec('BEGIN');
  try {
    validateSourceStructure(db,manifest);
    checkSourceIntegrity(db);
    for(const spec of manifest){
      const n=Number(db.prepare(`SELECT COUNT(*) AS n FROM ${'"'+spec.table+'"'}`).get()?.n);
      if(n!==spec.expectedRows)throw new Error('M3_SNAPSHOT_STALE_PLAN');
    }
  }finally{db.exec('ROLLBACK');}
  return manifest;
}
module.exports={LOCK,qi,shadowName,assertManifest,makeJournal,createShadows,removeShadows,
  countShadow,transferSnapshot,validateSourceSnapshot};
