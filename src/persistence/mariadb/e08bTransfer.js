'use strict';
/**
 * E08-B - full 93-table transfer kernel (NO OPERATIONAL DESTINATION WIRING).
 *
 * This library validates and parameterizes the exact target columns, including
 * composite primary keys. The only shipped CLI uses a read-only SQLite scan
 * and a local wire-format round trip. A private, injected transaction rehearsal
 * is always rolled back. No CLI can write to MariaDB or activate its engine.
 */
const { createHash } = require('node:crypto');
const { candidateColumns, probeValue } = require('./e08aReadiness');
const { referenceMatrix, validatePlan } = require('./e07dMatrix');
const { SCRATCH } = require('./scratchPool');
const snapshot = require('./schema-snapshot.json');

const IDENTIFIER = /^[a-z][a-z0-9_]*$/;
const DEFAULT_BATCH_SIZE = 48;
const MAX_BATCH_SIZE = 128;
const MAX_BATCH_BYTES = 4 * 1024 * 1024;
const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);
const quote = name => {
  if (typeof name !== 'string' || !IDENTIFIER.test(name)) throw new Error('E08B_INVALID_IDENTIFIER');
  return '`' + name + '`';
};
const sqlQuote = name => '"' + name + '"';

function manifestFromPlan(plan, {matrix=referenceMatrix(),specs=candidateColumns(),ref=snapshot}={}) {
  validatePlan(plan,matrix);
  if (specs.size!==93 || ref.tables.length!==93) throw new Error('E08B_REFERENCE_NOT_COMPLETE');
  const refMap = new Map(ref.tables.map(table=>[table.name,table]));
  const manifest=[];
  for (const entry of plan.table_load_plan) {
    const spec=specs.get(entry.table), refTable=refMap.get(entry.table);
    if(!spec || !refTable || spec.cols.size!==refTable.columns.length) throw new Error('E08B_MISSING_TABLE_MAPPING');
    const columns=[...spec.cols.values()];
    const primaryKeys=refTable.columns.filter(c=>c.pk_order>0).sort((a,b)=>a.pk_order-b.pk_order).map(c=>c.name);
    if(!primaryKeys.length || primaryKeys.some(col=>!spec.cols.has(col)))throw new Error('E08B_PRIMARY_KEY_REQUIRED');
    for(const col of columns)quote(col.name);
    quote(entry.table);
    manifest.push(Object.freeze({table:entry.table,columns:Object.freeze(columns),
      primaryKeys:Object.freeze(primaryKeys),expectedRows:entry.rows,
      sensitive:spec.sensitive,dependsOn:Object.freeze(entry.depends_on.slice())}));
  }
  return Object.freeze(manifest);
}
function validateBatchSize(n) {
  if(!Number.isInteger(n)||n<1||n>MAX_BATCH_SIZE)throw new Error('E08B_INVALID_BATCH_SIZE');
  return n;
}
function cellBytes(value, col) {
  if (value===null) return {tag:'Z',bytes:Buffer.alloc(0),wire:null};
  const kind=col.target.kind;
  if(kind==='BIGINT')return {tag:'I',bytes:Buffer.from(value.toString(),'utf8'),wire:value};
  if(kind==='DOUBLE') {
    if (typeof value==='bigint') {
      if(value>MAX_SAFE||value< -MAX_SAFE)throw new Error('E08B_UNSAFE_REAL_INTEGER');
      value=Number(value);
    }
    if(!Number.isFinite(value))throw new Error('E08B_NONFINITE_DOUBLE');
    const buffer=Buffer.allocUnsafe(8);buffer.writeDoubleBE(value);
    return {tag:'F',bytes:buffer,wire:value};
  }
  if(kind==='MEDIUMBLOB') {
    const b=Buffer.from(value);
    return {tag:'B',bytes:b,wire:b};
  }
  return {tag:'T',bytes:Buffer.from(value,'utf8'),wire:value};
}
function normalizeRow(spec,row) {
  if(!row || typeof row!=='object'||Array.isArray(row)) throw new Error('E08B_INVALID_ROW');
  const fields=Object.keys(row);
  if(fields.length!==spec.columns.length ||
     fields.some(field=>!spec.columns.some(c=>c.name===field))) throw new Error('E08B_COLUMN_SHAPE_DRIFT');
  const result={};let size=0;
  for (const col of spec.columns) {
    const value=row[col.name];
    const issue=probeValue(col,value);
    if(issue)throw new Error(`E08B_VALUE_INCOMPATIBLE ${spec.table}.${col.name} ${issue}`);
    const enc=cellBytes(value,col);
    result[col.name]=enc.wire;
    size += enc.bytes.byteLength+5;
  }
  return {row:result,bytes:size};
}
function hashColumns(spec,row,columns) {
  const hash=createHash('sha256');
  for(const name of columns) {
    const col=spec.columns.find(c=>c.name===name);
    if(!col)throw new Error('E08B_UNKNOWN_COLUMN');
    const value=row[name];
    const issue=probeValue(col,value);
    if(issue)throw new Error('E08B_DIGEST_VALUE_INCOMPATIBLE');
    const {tag,bytes}=cellBytes(value,col);
    const len=Buffer.allocUnsafe(4);
    len.writeUInt32BE(bytes.length);
    hash.update(tag).update(len).update(bytes);
  }
  return hash.digest('hex');
}
const keyOf=(spec,row)=>hashColumns(spec,row,spec.primaryKeys);
const digestOf=(spec,row)=>hashColumns(spec,row,spec.columns.map(c=>c.name));

function roundTripBatch(spec,rows) {
  // Local-only transport simulation: params -> independent wire values -> exact
  // canonical typed digest. It neither stores nor prints any source value/hash.
  let total=0;
  for(const source of rows){
    const first=normalizeRow(spec,source);
    const transported=Object.fromEntries(spec.columns.map(c=>[c.name,
      Buffer.isBuffer(first.row[c.name])?Buffer.from(first.row[c.name]):first.row[c.name]]));
    if(digestOf(spec,first.row)!==digestOf(spec,transported))throw new Error('E08B_WIRE_ROUNDTRIP_MISMATCH');
    total+=first.bytes;
  }
  return total;
}

function insertSql(spec,rows) {
  if(!Number.isInteger(rows)||rows<1||rows>MAX_BATCH_SIZE)throw new Error('E08B_INVALID_INSERT_ROWS');
  const cols=spec.columns.map(c=>quote(c.name));
  return `INSERT INTO ${quote(spec.table)} (${cols.join(',')}) VALUES `+
    Array.from({length:rows},()=>`(${cols.map(()=>'?').join(',')})`).join(',');
}
function primaryKeySelectSql(spec,rows) {
  if(!Number.isInteger(rows)||rows<1||rows>MAX_BATCH_SIZE)throw new Error('E08B_INVALID_SELECT_ROWS');
  const fields=spec.columns.map(c=>quote(c.name)).join(',');
  const match=`(${spec.primaryKeys.map(c=>quote(c)+'=?').join(' AND ')})`;
  return `SELECT ${fields} FROM ${quote(spec.table)} WHERE `+
    Array.from({length:rows},()=>match).join(' OR ');
}
function reconcileSelected(spec,input,selected) {
  if(!Array.isArray(selected)||selected.length!==input.length)throw new Error('E08B_DESTINATION_ROW_COUNT_MISMATCH');
  const source=new Map();
  for(const raw of input){
    const norm=normalizeRow(spec,raw).row,key=keyOf(spec,norm);
    if(source.has(key))throw new Error('E08B_SOURCE_DUPLICATE_PRIMARY_KEY');
    source.set(key,digestOf(spec,norm));
  }
  const seen=new Set();
  for(const raw of selected){
    const norm=normalizeRow(spec,raw).row,key=keyOf(spec,norm);
    if(seen.has(key)||!source.has(key)||source.get(key)!==digestOf(spec,norm))
      throw new Error('E08B_DESTINATION_CONTENT_MISMATCH');
    seen.add(key);
  }
  if(seen.size!==source.size)throw new Error('E08B_DESTINATION_MISSING_PRIMARY_KEY');
  return input.length;
}
async function insertAndCheckBatch(lease,spec,rows,{maxBytes=MAX_BATCH_BYTES}={}) {
  if(!Array.isArray(rows)||!rows.length||rows.length>MAX_BATCH_SIZE)throw new Error('E08B_BATCH_SIZE_INVALID');
  let bytes=0;
  const normalized=rows.map(raw=>{
    const n=normalizeRow(spec,raw);bytes+=n.bytes;return n.row;
  });
  if(bytes>maxBytes)throw new Error('E08B_BATCH_OVER_PACKET_BUDGET');
  const params=normalized.flatMap(row=>spec.columns.map(col=>row[col.name]));
  const result=await lease.query(insertSql(spec,rows.length),params);
  if(Number(result?.affectedRows)!==rows.length)throw new Error('E08B_INSERT_COUNT_MISMATCH');
  const keys=normalized.flatMap(row=>spec.primaryKeys.map(key=>row[key]));
  const selected=await lease.query(primaryKeySelectSql(spec,rows.length),keys);
  reconcileSelected(spec,normalized,selected);
  return {rows:rows.length,bytes};
}

function validateSourceStructure(db,manifest,{expectedTriggers=snapshot.triggers_not_converted}={}) {
  const real=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(r=>r.name);
  if(real.join('|')!==manifest.map(x=>x.table).sort().join('|'))throw new Error('E08B_SOURCE_TABLE_DRIFT');
  const triggers=db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' ORDER BY name").all().map(r=>r.name);
  if(expectedTriggers && triggers.join('|')!==[...expectedTriggers].sort().join('|'))throw new Error('E08B_SOURCE_TRIGGER_DRIFT');
  for(const spec of manifest){
    const pragma=db.prepare('PRAGMA table_xinfo('+sqlQuote(spec.table)+')').all().filter(r=>!Number(r.hidden));
    if(pragma.length!==spec.columns.length||pragma.some((c,i)=>c.name!==spec.columns[i].name||
      c.type.toUpperCase()!==spec.columns[i].declaredType))throw new Error('E08B_SOURCE_COLUMNS_DRIFT '+spec.table);
  }
  return true;
}
function sourceRows(db,spec) {
  const sql=`SELECT ${spec.columns.map(c=>sqlQuote(c.name)).join(',')} FROM ${sqlQuote(spec.table)} ORDER BY `+
    spec.primaryKeys.map(sqlQuote).join(',');
  const stmt=db.prepare(sql);stmt.setReadBigInts(true);
  return stmt.iterate();
}
function checkSourceIntegrity(db){
  const checked=db.prepare('PRAGMA quick_check(1)').get();
  if(checked?.quick_check!=='ok')throw new Error('E08B_SOURCE_INTEGRITY_FAIL');
  for(const _ of db.prepare('PRAGMA foreign_key_check').iterate())throw new Error('E08B_SOURCE_FK_VIOLATION');
}

function scanReadOnly(db,plan,{batchSize=DEFAULT_BATCH_SIZE,expectedTriggers=snapshot.triggers_not_converted}={}) {
  validateBatchSize(batchSize);
  const manifest=manifestFromPlan(plan);
  db.exec('PRAGMA query_only=ON');
  if(db.prepare('PRAGMA query_only').get()?.query_only!==1)throw new Error('E08B_QUERY_ONLY_NOT_SET');
  db.exec('BEGIN');
  try {
    validateSourceStructure(db,manifest,{expectedTriggers});
    checkSourceIntegrity(db);
    let rows=0,batches=0,values=0,bytes=0;
    for(const spec of manifest){
      let batch=[],seen=0,keys=new Set();
      for(const raw of sourceRows(db,spec)){
        const norm=normalizeRow(spec,raw);
        if(norm.bytes>MAX_BATCH_BYTES)throw new Error('E08B_SINGLE_ROW_OVER_PACKET_BUDGET');
        const key=keyOf(spec,norm.row);
        if(keys.has(key))throw new Error('E08B_SOURCE_DUPLICATE_PRIMARY_KEY');
        keys.add(key);
        if(batch.length===batchSize){bytes+=roundTripBatch(spec,batch);batches++;batch=[];}
        batch.push(norm.row);seen++;values+=spec.columns.length;
      }
      if(batch.length){bytes+=roundTripBatch(spec,batch);batches++;}
      if(seen!==spec.expectedRows)throw new Error('E08B_STALE_SOURCE_PLAN '+spec.table);
      rows+=seen;
    }
    if(rows!==plan.counts.total_rows)throw new Error('E08B_SOURCE_TOTAL_MISMATCH');
    return {result:'E08B_WIRE_DRYRUN_PASS',tables:manifest.length,rows,values,batches,
      bytesInMemory:bytes,SQLiteReadOnly:true,MariaDBConnections:0,SQLWrites:0,DataExport:0};
  } finally {db.exec('ROLLBACK');}
}

async function assertScratchLease(lease) {
  const db=await lease.query('SELECT DATABASE() AS name');
  if(!Array.isArray(db)||db.length!==1||db[0]?.name!==SCRATCH)throw new Error('E08B_SCRATCH_ONLY');
  const tls=await lease.query("SHOW SESSION STATUS LIKE 'Ssl_cipher'");
  if(!Array.isArray(tls)||tls.length!==1||!String(tls[0].Value||''))throw new Error('E08B_TLS_REQUIRED');
  return true;
}

async function rehearseRollbackOnly(db,lease,plan,{batchSize=DEFAULT_BATCH_SIZE,
  expectedTriggers=snapshot.triggers_not_converted}={}) {
  validateBatchSize(batchSize);
  if(!lease||lease.e08bSyntheticOnly!==true)throw new Error('E08B_SYNTHETIC_LEASE_ONLY');
  if(typeof lease.query!=='function'||typeof lease.beginTransaction!=='function'||
     typeof lease.rollback!=='function')throw new Error('E08B_TRANSACTION_LEASE_REQUIRED');
  const manifest=manifestFromPlan(plan);
  db.exec('PRAGMA query_only=ON');db.exec('BEGIN');
  let started=false,mainError=null,rollbackError=null,summary;
  try {
    validateSourceStructure(db,manifest,{expectedTriggers});checkSourceIntegrity(db);
    await assertScratchLease(lease);
    await lease.beginTransaction();started=true;
    let rows=0,batches=0;
    for(const spec of manifest){
      let batch=[],size=0,tableRows=0;
      const flush=async()=>{
        if(!batch.length)return;
        await insertAndCheckBatch(lease,spec,batch);
        batches++;batch=[];size=0;
      };
      for(const raw of sourceRows(db,spec)){
        const norm=normalizeRow(spec,raw);
        if(norm.bytes>MAX_BATCH_BYTES)throw new Error('E08B_SINGLE_ROW_OVER_PACKET_BUDGET');
        if(batch.length&&(batch.length===batchSize||size+norm.bytes>MAX_BATCH_BYTES))await flush();
        batch.push(norm.row);size+=norm.bytes;tableRows++;
      }
      await flush();
      if(tableRows!==spec.expectedRows)throw new Error('E08B_STALE_SOURCE_PLAN '+spec.table);
      rows+=tableRows;
    }
    if(rows!==plan.counts.total_rows)throw new Error('E08B_SOURCE_TOTAL_MISMATCH');
    summary={tables:manifest.length,rows,batches,reconciled:true,rolledBack:true};
  } catch(e){mainError=e;}
  finally {
    if(started) {
      try {await lease.rollback();}
      catch(e){rollbackError=e;try{if(typeof lease.destroy==='function')await lease.destroy();}catch(_){}}
    }
    db.exec('ROLLBACK');
  }
  if(rollbackError)throw new Error('E08B_ROLLBACK_FAILED',{cause:rollbackError});
  if(mainError)throw mainError;
  return summary;
}
module.exports={DEFAULT_BATCH_SIZE,MAX_BATCH_SIZE,MAX_BATCH_BYTES,manifestFromPlan,validateBatchSize,
  normalizeRow,hashColumns,keyOf,digestOf,roundTripBatch,insertSql,primaryKeySelectSql,
  reconcileSelected,insertAndCheckBatch,validateSourceStructure,checkSourceIntegrity,sourceRows,scanReadOnly,assertScratchLease,rehearseRollbackOnly};
