'use strict';
/**
 * M5-A, read-only STAGING freshness gate.
 *
 * An M4 stage is a *historical* copy of SQLite. Even a successful durable
 * parity receipt does not mean that the running SQLite has not changed since.
 * This module compares a NEW, immutable, WAL-consistent source snapshot with
 * the existing isolated M4 stage, row-for-row and type-for-type. It never
 * modifies the stage, starts an app, or authorizes a cutover.
 */
const {validateSourceSnapshot}=require('./m3FullTransfer');
const {readCompareAll,verifyAutoIncrement,countRows,inspectSchema}=require('./m4StageMigration');

const CONTENT_DRIFT = new Set([
  'E08B_DESTINATION_ROW_COUNT_MISMATCH',
  'E08B_DESTINATION_CONTENT_MISMATCH',
  'E08B_DESTINATION_MISSING_PRIMARY_KEY'
]);

function countAsSafeInteger(value){
  const n = Number(value);
  if (!Number.isSafeInteger(n)||n<0) throw new Error('M5_UNSAFE_ROW_COUNT');
  return n;
}

async function assessStageReadOnly(db,plan,conn,{
  sourceManifest=validateSourceSnapshot,
  schemaInspector=inspectSchema,
  stageCounter=countRows,
  compareRows=readCompareAll,
  autoIncrementInspector=verifyAutoIncrement,
  batchSize=32
}={}){
  if (!db||typeof db.prepare!=='function'||!conn||typeof conn.query!=='function')
    throw new Error('M5_READONLY_INPUTS_REQUIRED');
  const manifest=sourceManifest(db,plan);
  if (!Array.isArray(manifest)||manifest.length!==93)throw new Error('M5_EXPECTED_93_TABLES');
  await schemaInspector(conn);
  let sourceRows=0,stageRows=0,countDriftTables=0;
  const countDriftTableNames=[];
  for(const spec of manifest){
    const source=countAsSafeInteger(spec.expectedRows);
    const target=countAsSafeInteger(await stageCounter(conn,spec));
    sourceRows+=source;stageRows+=target;
    if(source!==target){
      countDriftTables++;
      if(countDriftTableNames.length<10)countDriftTableNames.push(spec.table);
    }
  }
  if (!Number.isSafeInteger(sourceRows)||!Number.isSafeInteger(stageRows))
    throw new Error('M5_UNSAFE_TOTAL_COUNT');
  if(sourceRows!==countAsSafeInteger(plan?.counts?.total_rows))
    throw new Error('M5_SOURCE_PLAN_DRIFT');
  const report={tables:93,sourceRows,stageRows,comparedRows:0,comparedTables:0,
    countDriftTables,countDriftTableNames,contentDrift:false,stageOnly:true,readOnly:true,
    writes:0,engineSwitched:false};
  // Counts differ: stage is stale by definition. Do not need to read any
  // sensitive row contents to prove that cutover must remain blocked.
  if(countDriftTables)return Object.freeze({...report,status:'stale'});
  let comparedTables=0,fullyComparedRows=0;
  try{
    const compared=countAsSafeInteger(await compareRows(db,conn,manifest,{batchSize,
      onTable(tableName){
        const expected=manifest[comparedTables];
        if(!expected||expected.table!==tableName)throw new Error('M5_COMPARE_TABLE_ORDER');
        fullyComparedRows+=countAsSafeInteger(expected.expectedRows);
        comparedTables++;
      }
    }));
    if(compared!==sourceRows)throw new Error('M5_COMPARE_INCOMPLETE');
    const sequences=countAsSafeInteger(await autoIncrementInspector(conn));
    if(sequences!==56)throw new Error('M5_AUTO_INCREMENT_INCOMPLETE');
    return Object.freeze({...report,status:'match',comparedRows:compared,
      comparedTables:comparedTables||93,autoIncrementTablesVerified:sequences});
  }catch(error){
    if(CONTENT_DRIFT.has(error?.message))
      return Object.freeze({...report,status:'stale',contentDrift:true,
        comparedRows:fullyComparedRows,comparedTables,
        firstDifferentTable:manifest[comparedTables]?.table || null});
    throw error;
  }
}

function safeM5Error(error){
  const detail={code:'M5_READONLY_FAILED'};
  for(let err=error,i=0;err&&i<5;err=err.cause,i++){
    if(typeof err.message==='string'&&/^M5_[A-Z0-9_]{3,80}$/.test(err.message))detail.code=err.message;
    if(typeof err.message==='string'&&/^M4_[A-Z0-9_]{3,80}$/.test(err.message))detail.code=err.message;
    if(typeof err.code==='string'&&/^(ER_[A-Z0-9_]{3,70}|ECONNRESET|ETIMEDOUT|EPIPE)$/.test(err.code))
      detail.driverCode=err.code;
    if(Number.isInteger(err.errno)&&err.errno>=1&&err.errno<=999999)detail.driverErrno=err.errno;
  }
  return detail;
}
module.exports={assessStageReadOnly,countAsSafeInteger,safeM5Error};
