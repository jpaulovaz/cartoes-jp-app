'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {TABLES,TEMP_DDL,syntheticSource,normalizedFixture,digest,reconcile,insertSQL,loadSynthetic}=require('../../src/persistence/mariadb/e07cSynthetic');
const {readConfig,exerciseTemporaryCopy,run}=require('../../scripts/mariadb-e07c-synthetic-parity');
const {SCRATCH}=require('../../src/persistence/mariadb/scratchPool');

const ENV={
  ACERTTAPAY_E05B_HOST:'db.invalid',ACERTTAPAY_E05B_PORT:'3315',
  ACERTTAPAY_E05B_DATABASE:SCRATCH,ACERTTAPAY_E05B_USER:'lab_mock',
  ACERTTAPAY_E05B_PASSWORD:'[fake-only]'
};
function clone(f){
  return Object.fromEntries(TABLES.map(spec=>[spec.name,f[spec.name].map(row=>
    Object.fromEntries(Object.entries(row).map(([k,v])=>[k,Buffer.isBuffer(v)?Buffer.from(v):v])))]));
}
function fakeConnection({failCreate='',failInsert=''}={}) {
  let temporary=new Map(), snapshot=null, isTx=false;
  const calls=[];
  function tableName(sql) {
    const m=sql.match(/`(e07c_[a-z]+)`/i);return m?.[1];
  }
  return {
    calls,
    get temporaryCount(){return temporary.size;},
    async query(command, params=[]) {
      const sql=typeof command==='string'?command:command.sql;
      calls.push(sql);
      if (/^SELECT DATABASE\(\)/i.test(sql)) return [{name:SCRATCH}];
      if (/^SHOW SESSION STATUS LIKE /i.test(sql)) return [{Value:'TLS_AES_256_GCM_SHA384'}];
      if (/^SELECT COUNT\(\*\) AS n FROM information_schema\.TABLES/i.test(sql) && /TABLE_NAME IN/i.test(sql)) return [{n:0n}];
      if (/^SELECT COUNT\(\*\) AS n FROM information_schema\./i.test(sql)) {
        if (/TABLE_TYPE=/i.test(sql)) return [{n:93n}];
        if (/TRIGGERS/i.test(sql)) return [{n:3n}];
        if (/COLUMNS/i.test(sql) && /COLLATION_NAME/i.test(sql)) return [{n:0n}];
        if (/COLUMNS/i.test(sql)) return [{n:1018n}];
        if (/CONSTRAINT_TYPE='FOREIGN KEY'/i.test(sql)) return [{n:85n}];
        if (/CONSTRAINT_TYPE='CHECK'/i.test(sql)) return [{n:38n}];
      }
      const name=tableName(sql);
      if (/^CREATE TEMPORARY TABLE /i.test(sql)) {
        if (name===failCreate) throw new Error('E07C_FAKE_CREATE_FAILED');
        if (temporary.has(name)) throw new Error('E07C_DUPLICATE_TEMP');
        temporary.set(name,[]);return {affectedRows:0};
      }
      if (/^DROP TEMPORARY TABLE /i.test(sql)) {
        temporary.delete(name);return {affectedRows:0};
      }
      if (/^INSERT INTO /i.test(sql)) {
        if (!temporary.has(name)) throw new Error('E07C_PERMANENT_WRITE_ATTEMPT');
        if (failInsert===name) throw new Error('E07C_FAKE_INSERT_FAILED');
        const columns=sql.match(/\(([^)]+)\) VALUES/i)?.[1].match(/`[^`]+`/g)?.map(c=>c.slice(1,-1));
        assert.ok(columns,'E07C_NO_COLUMN_LIST');
        const row=Object.fromEntries(columns.map((col,i)=>[col,params[i]]));
        if (temporary.get(name).some(r=>r.id===row.id)) throw new Error('E07C_FAKE_DUPLICATE_KEY');
        temporary.get(name).push(row);return {affectedRows:1,insertId:row.id};
      }
      if (/^UPDATE `e07c_transactions` SET /i.test(sql)) {
        const row=temporary.get('e07c_transactions').find(r=>r.id===params[1]);
        if (row) row.amount_cents=params[0];
        return {affectedRows:row?1:0};
      }
      if (/^SELECT .* FROM `e07c_[a-z]+` ORDER BY `id`/i.test(sql)) {
        const data=temporary.get(name);
        if (!data) throw new Error('E07C_PERMANENT_SELECT_ATTEMPT');
        return data.map(r=>({...r}));
      }
      throw new Error('E07C_FAKE_SQL_UNSUPPORTED '+sql);
    },
    async beginTransaction() {calls.push('BEGIN');assert.equal(isTx,false);isTx=true;
      snapshot=new Map([...temporary].map(([name,rows])=>[name,rows.map(row=>({...row}))]));},
    async rollback(){calls.push('ROLLBACK');assert.ok(isTx);temporary=snapshot;isTx=false;},
    async commit(){calls.push('COMMIT');assert.ok(isTx);snapshot=null;isTx=false;},
    async release(){calls.push('RELEASE');}
  };
}
function fakeDriver(lease=fakeConnection()) {
  const calls=[];
  return { lease,calls, createPool(options){
    assert.equal(options.database,SCRATCH);
    assert.equal(options.ssl.rejectUnauthorized,true);
    calls.push('POOL_CREATED');
    return {async getConnection(){calls.push('GET_CONNECTION');return lease;},
      async end(){calls.push('POOL_ENDED');}};
  }};
}

test('E07-C: source SQLite is exclusively in-memory, FK valid, all values typed and synthetic',()=>{
  const data=syntheticSource();
  assert.equal(reconcile(data,data).tables,6);
  assert.equal(reconcile(data,data).rows,12);
  assert.ok(data.e07c_transactions[1].amount_cents>BigInt(Number.MAX_SAFE_INTEGER));
  assert.equal(data.e07c_transactions[0].description,'Compra sintética  ');
  assert.equal(data.e07c_transactions[1].description,null);
  assert.equal(data.e07c_blobs[0].logo.length,70000);
  assert.equal(data.e07c_cards[1].close_day,31n);
});

test('E07-C: no operational database path, credentials, imports from app DB or source migration API',()=>{
  const source=fs.readFileSync(require.resolve('../../src/persistence/mariadb/e07cSynthetic'),'utf8');
  const script=fs.readFileSync(require.resolve('../../scripts/mariadb-e07c-synthetic-parity'),'utf8');
  assert.match(source,/new DatabaseSync\(':memory:'\)/);
  assert.doesNotMatch(source,/app\.db|data\/app\.db|sqlite3\.connect|\.env|new DatabaseSync\(process/);
  assert.doesNotMatch(script,/acerttapay_lab|DROP DATABASE|CREATE DATABASE|FOREIGN_KEY_CHECKS\s*=/i);
  assert.ok(TEMP_DDL.every(sql=>sql.startsWith('CREATE TEMPORARY TABLE')));
  assert.ok(TEMP_DDL.every(sql=>sql.includes('ENGINE=InnoDB')));
});

test('E07-C: only explicit --check or --exercise-temp, fixed TLS scratch config',()=>{
  assert.equal(readConfig(ENV,['--check']).exercise,false);
  assert.equal(readConfig(ENV,['--exercise-temp']).exercise,true);
  for (const args of [[],['--force'],['--exercise-temp','--write'],['--source','/opt/data/app.db']]) {
    assert.throws(()=>readConfig(ENV,args),/E07C_USAGE/);
  }
  assert.throws(()=>readConfig({...ENV,ACERTTAPAY_E05B_DATABASE:'acerttapay_lab'},['--check']),/SCRATCH_ONLY/);
});

test('E07-C: digest detects monetary values, UTF-8, NULL, trailing spaces and BLOB differences',()=>{
  const a=syntheticSource();
  for (const change of [
    b=>{b.e07c_transactions[0].amount_cents+=1n;},
    b=>{b.e07c_transactions[0].description=b.e07c_transactions[0].description.trimEnd();},
    b=>{b.e07c_transactions[1].description='';},
    b=>{b.e07c_blobs[0].logo[69999]=0;},
    b=>{b.e07c_cards[0].due_day=30n;},
    b=>{b.e07c_users[0].email+='x';}
  ]) {
    const b=clone(a);change(b);assert.throws(()=>reconcile(a,b),/E07C_PARITY_MISMATCH/);
  }
});

test('E07-C: validates count and all row IDs, not only aggregate totals',()=>{
  const a=syntheticSource();const b=clone(a);
  b.e07c_allocations.pop();
  assert.throws(()=>reconcile(a,b),/E07C_PARITY_MISMATCH/);
  const c=clone(a);c.e07c_transactions[0].id+=44n;
  assert.throws(()=>reconcile(a,c),/E07C_FOREIGN_KEY_MISMATCH|E07C_PARITY_MISMATCH/);
});

test('E07-C: rejects unsafe Number for BIGINT instead of silently losing cents',()=>{
  const a=syntheticSource();a.e07c_transactions[0].amount_cents=Number.MAX_SAFE_INTEGER+100;
  assert.throws(()=>normalizedFixture(a),/E07C_UNSAFE_INTEGER/);
});

test('E07-C: rejects missing foreign keys and cross-user card/allocations',()=>{
  const a=syntheticSource(), b=clone(a);
  b.e07c_allocations[0].person_id=5n;
  assert.throws(()=>normalizedFixture(b),/E07C_FOREIGN_KEY_MISMATCH/);
  const c=clone(a);c.e07c_transactions[0].card_id=c.e07c_cards[1].id;
  assert.throws(()=>normalizedFixture(c),/E07C_CROSS_USER_CARD/);
  const d=clone(a);d.e07c_allocations[0].person_id=d.e07c_people[1].id;
  assert.throws(()=>normalizedFixture(d),/E07C_CROSS_USER_ALLOCATION/);
});

test('E07-C: rejects duplicate IDs, bad columns and bad bind count',()=>{
  const a=syntheticSource(), b=clone(a);
  b.e07c_people.push({...b.e07c_people[0]});
  assert.throws(()=>normalizedFixture(b),/E07C_DUPLICATE_ID/);
  const c=clone(a);c.e07c_cards[0].unexpected=1;
  assert.throws(()=>normalizedFixture(c),/E07C_COLUMN_MISMATCH/);
  assert.match(insertSQL(TABLES[0]),/^INSERT INTO `e07c_users`/);
});

test('E07-C: default --check is genuinely read-only, without synthetic source or temp tables',async()=>{
  const d=fakeDriver(),messages=[];
  await run(readConfig(ENV,['--check']),{driver:d,output:s=>messages.push(s)});
  assert.match(messages.join('\n'),/E07C_READONLY_PASS/);
  assert.equal(messages.length,1);
  assert.ok(d.lease.calls.every(c=> !/^(CREATE|DROP|INSERT|UPDATE|DELETE)/i.test(c)));
  assert.equal(d.calls.at(-1),'POOL_ENDED');
});

test('E07-C: copies 12 typed rows in dependency order and reconciles after commit',async()=>{
  const d=fakeDriver(),messages=[];
  await run(readConfig(ENV,['--exercise-temp']),{driver:d,output:s=>messages.push(s)});
  assert.match(messages[1],/E07C_SYNTHETIC_PARITY_PASS/);
  assert.match(messages[1],/TEMP_ONLY_CLEANUP_COMPLETE/);
  assert.equal(d.lease.temporaryCount,0);
  assert.ok(d.lease.calls.includes('COMMIT'));
  assert.ok(d.lease.calls.filter(c=>c==='ROLLBACK').length>=2);
  const tempCreated=d.lease.calls.filter(c=>/^CREATE TEMPORARY TABLE /i.test(c));
  assert.equal(tempCreated.length,6);
  const firstInsert=d.lease.calls.findIndex(c=>/^INSERT INTO/i.test(c));
  assert.ok(firstInsert>d.lease.calls.findIndex(c=>/^CREATE TEMPORARY TABLE `e07c_blobs`/i.test(c)));
  assert.equal(d.calls.at(-1),'POOL_ENDED');
});

test('E07-C: schema mismatch blocks temporary DDL and always closes the pool',async()=>{
  const lease=fakeConnection();lease.query=async()=>[{n:0n}];
  const d=fakeDriver(lease);
  await assert.rejects(run(readConfig(ENV,['--check']),{driver:d}),/E05B_SCHEMA_MISMATCH|E05B_UNEXPECTED_SQL_RESULT/);
  assert.equal(d.calls.at(-1),'POOL_ENDED');
});

test('E07-C: failed TEMP creation never reaches INSERT and cleans all created TEMP tables',async()=>{
  const d=fakeDriver(fakeConnection({failCreate:'e07c_transactions'}));
  await assert.rejects(run(readConfig(ENV,['--exercise-temp']),{driver:d}),/E07C_FAKE_CREATE_FAILED/);
  assert.equal(d.lease.temporaryCount,0);
  assert.ok(!d.lease.calls.some(sql=>/^INSERT INTO /i.test(sql)));
  assert.equal(d.calls.at(-1),'POOL_ENDED');
});

test('E07-C: failing INSERT forces rollback and drops only temporary objects',async()=>{
  const d=fakeDriver(fakeConnection({failInsert:'e07c_cards'}));
  await assert.rejects(run(readConfig(ENV,['--exercise-temp']),{driver:d}),/E07C_FAKE_INSERT_FAILED/);
  assert.ok(d.lease.calls.includes('ROLLBACK'));
  assert.ok(!d.lease.calls.includes('COMMIT'));
  assert.equal(d.lease.temporaryCount,0);
  assert.equal(d.calls.at(-1),'POOL_ENDED');
});

test('E07-C: source immutable controls and batch range validation',async()=>{
  const x=syntheticSource();
  await assert.rejects(loadSynthetic({execute:async()=>({changes:1})},x,0),/INVALID_BATCH_SIZE/);
  await assert.rejects(loadSynthetic({execute:async()=>({changes:0})},x,2),/INSERT_NOT_EXACTLY_ONE/);
  assert.equal(TABLES.length,6);
});
