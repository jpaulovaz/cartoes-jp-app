'use strict';
/**
 * E07-F LAB ONLY. Batched synthetic transfer into fixed TEMPORARY tables.
 * The SQLite source is always :memory:. This module deliberately has no API
 * accepting source DB paths, operational DB credentials, or arbitrary SQL.
 */
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { TABLES: E07C_TABLES, SQLITE_DDL: E07C_SQLITE_DDL,
  TEMP_DDL: E07C_TEMP_DDL, normalizedFixture, digest } = require('./e07cSynthetic');

const TABLES = Object.freeze(E07C_TABLES.map(spec => Object.freeze({
  name: spec.name.replace(/^e07c_/, 'e07f_'),
  columns: spec.columns,
  refs: spec.refs.map(([col, target]) => [col, target.replace(/^e07c_/, 'e07f_')])
})));
const SQLITE_DDL = Object.freeze(E07C_SQLITE_DDL.map(sql => sql.replaceAll('e07c_', 'e07f_')));
const TEMP_DDL = Object.freeze(E07C_TEMP_DDL.map(sql => sql.replaceAll('e07c_', 'e07f_')));
const DEFAULT_PER_USER = 120;
const DEFAULT_BATCH_SIZE = 48;
const MAX_BATCH_SIZE = 128;

function validInt(n, lo, hi, label) {
  if (!Number.isInteger(n) || n < lo || n > hi) throw new Error(`E07F_INVALID_${label}`);
  return n;
}
function oldShape(fixture) {
  const data = {};
  for (const spec of TABLES) data[spec.name.replace(/^e07f_/, 'e07c_')] = fixture[spec.name];
  return data;
}
function normalize(fixture) {
  // Reuses the proven E07-C FK, cross-user, BigInt and exact-column gates.
  const normalized = normalizedFixture(oldShape(fixture));
  return Object.fromEntries(TABLES.map(spec => [spec.name,
    normalized[spec.name.replace(/^e07f_/, 'e07c_')]]));
}
function makeSyntheticSource(perUser = DEFAULT_PER_USER) {
  validInt(perUser, 1, 240, 'SYNTHETIC_VOLUME');
  const db = new DatabaseSync(':memory:');
  try {
    db.exec('PRAGMA foreign_keys=ON');
    SQLITE_DDL.forEach(sql => db.exec(sql));
    const stmt = new Map(TABLES.map(spec => [spec.name,db.prepare(
      `INSERT INTO \`${spec.name}\` (${spec.columns.map(([c])=>`\`${c}\``).join(',')}) VALUES (${spec.columns.map(()=>'?').join(',')})`
    )]));
    const add = (name, values) => stmt.get(name).run(...values);
    const users=[9007199254741001n,9007199254741002n];
    const cards=[9007199254742001n,9007199254742002n];
    const people=[[9007199254743001n,9007199254743002n],
      [9007199254743003n,9007199254743004n]];
    for (let u=0;u<2;u++) {
      add('e07f_users',[users[u],`e07f-user-${u}@example.invalid`,'active']);
      add('e07f_cards',[cards[u],users[u],`Cartão fictício ${u}`,u===0?28n:31n,u===0?5n:10n]);
      add('e07f_people',[people[u][0],users[u],`Pessoa fictícia ${u}A`]);
      add('e07f_people',[people[u][1],users[u],`Pessoa fictícia ${u}B`]);
      for(let i=0;i<perUser;i++) {
        const serial=BigInt(u*perUser+i+1);
        const id=9007199254744000n+serial;
        const cents=i%37===0?9007199254740997n:(i%17===0?-199n:BigInt(i+1)*137n);
        const part=cents/2n;
        add('e07f_transactions',[id,users[u],cards[u],cents,
          `2026-12-${String(i%28+1).padStart(2,'0')}`,
          i%11===0?null:`Compra fictícia ${u} • ${i}  `,
          i%9===0?null:JSON.stringify({source:'synthetic',item:i,user:u})]);
        add('e07f_allocations',[900719925474500000n+serial*2n,users[u],id,people[u][0],part]);
        add('e07f_allocations',[900719925474500000n+serial*2n+1n,users[u],id,people[u][1],cents-part]);
      }
    }
    add('e07f_blobs',[9007199254746001n,Buffer.alloc(70000,0x5a),'BLOB fictício A']);
    add('e07f_blobs',[9007199254746002n,Buffer.from([0,255,128,42]),null]);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
    const fixture = {};
    for (const spec of TABLES) {
      const statement = db.prepare(`SELECT * FROM \`${spec.name}\` ORDER BY \`id\``);
      statement.setReadBigInts(true);
      fixture[spec.name] = statement.all();
    }
    return normalize(fixture);
  } finally {db.close();}
}
function insertSql(spec, count) {
  validInt(count,1,MAX_BATCH_SIZE,'BATCH_SIZE');
  if(!TABLES.includes(spec)) throw new Error('E07F_UNRECOGNIZED_TABLE');
  const cols=spec.columns.map(([c])=>`\`${c}\``).join(',');
  const binds=`(${spec.columns.map(()=>'?').join(',')})`;
  return `INSERT INTO \`${spec.name}\` (${cols}) VALUES ${Array(count).fill(binds).join(',')}`;
}
function transferPlan(fixture,batchSize=DEFAULT_BATCH_SIZE) {
  validInt(batchSize,1,MAX_BATCH_SIZE,'BATCH_SIZE');
  const src=normalize(fixture);
  return TABLES.flatMap(spec => {
    const result=[];
    for(let i=0;i<src[spec.name].length;i+=batchSize) {
      const rows=src[spec.name].slice(i,i+batchSize);
      result.push({spec, rows,sql:insertSql(spec,rows.length),
        params:rows.flatMap(row=>spec.columns.map(([column])=>row[column]))});
    }
    return result;
  });
}
async function transferChunks(lease,fixture,batchSize=DEFAULT_BATCH_SIZE,{onBatch}={}) {
  const batches=transferPlan(fixture,batchSize);
  let rows=0;
  for(let i=0;i<batches.length;i++) {
    const batch=batches[i];
    const result=await lease.query(batch.sql,batch.params);
    if (!result || BigInt(result.affectedRows)!==BigInt(batch.rows.length)) {
      throw new Error(`E07F_INSERT_COUNT_MISMATCH ${batch.spec.name}`);
    }
    rows+=batch.rows.length;
    if(onBatch) await onBatch(i+1,batch);
  }
  return {rows,batches:batches.length,chunkSize:batchSize};
}
async function reconcileChunks(lease,fixture,batchSize=DEFAULT_BATCH_SIZE) {
  validInt(batchSize,1,MAX_BATCH_SIZE,'BATCH_SIZE');
  const source=normalize(fixture);
  let rows=0,comparedBatches=0;
  for (const spec of TABLES) {
    const expected=source[spec.name];
    const cnt=await lease.query(`SELECT COUNT(*) AS n FROM \`${spec.name}\``);
    if (!Array.isArray(cnt)||cnt.length!==1||BigInt(cnt[0].n)!==BigInt(expected.length))
      throw new Error(`E07F_ROW_COUNT_MISMATCH ${spec.name}`);
    const cols=spec.columns.map(([c])=>`\`${c}\``).join(',');
    for(let start=0;start<expected.length;start+=batchSize) {
      const chunk=expected.slice(start,start+batchSize);
      const observed=await lease.query(
        `SELECT ${cols} FROM \`${spec.name}\` ORDER BY \`id\` LIMIT ? OFFSET ?`,
        [chunk.length,start]);
      if (!Array.isArray(observed)||observed.length!==chunk.length||
          digest(spec,chunk)!==digest(spec,observed)) {
        throw new Error(`E07F_BATCH_PARITY_MISMATCH ${spec.name} offset=${start}`);
      }
      rows+=chunk.length;comparedBatches++;
    }
  }
  return {tables:TABLES.length,rows,comparedBatches,exactContent:true};
}
function verifyAllocations(fixture) {
  const data=normalize(fixture);
  const sums=new Map();
  for(const a of data.e07f_allocations) sums.set(a.transaction_id.toString(),
    (sums.get(a.transaction_id.toString())||0n)+a.share_cents);
  for(const t of data.e07f_transactions) {
    if(sums.get(t.id.toString())!==t.amount_cents)
      throw new Error('E07F_ALLOCATION_CENTS_MISMATCH');
  }
  return {transactions:data.e07f_transactions.length,allocations:data.e07f_allocations.length,
    sumsExact:true};
}
module.exports={TABLES,TEMP_DDL,DEFAULT_PER_USER,DEFAULT_BATCH_SIZE,MAX_BATCH_SIZE,
  makeSyntheticSource,normalize,insertSql,transferPlan,transferChunks,reconcileChunks,verifyAllocations};
