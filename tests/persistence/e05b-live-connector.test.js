'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { SCRATCH, assertScratchOptions, createScratchPool } = require('../../src/persistence/mariadb/scratchPool');
const { readConfig, verifySchema, run, exerciseTemporaryTransactions } = require('../../scripts/mariadb-e05b-live-smoke');

const options = {host:'db.lab.invalid',port:3315,database:SCRATCH,user:'scratch_account',password:'[FAKE]'};
const paths = [];

function fakeConn(overrides = {}) {
  const calls = [];
  const counts = [93,3,1018,85,38,0];
  let n = 0, ended = false;
  const c = {
    calls,
    async query(sql, binds) {
      const text = typeof sql === 'string' ? sql : sql.sql;
      calls.push({sql:text, binds});
      if (/^SELECT DATABASE\(\)/i.test(text)) return [{name:SCRATCH}];
      if (/^SHOW SESSION STATUS LIKE/i.test(text)) return [{Variable_name:'Ssl_cipher', Value:'TLS_AES_256_GCM_SHA384'}];
      if (/^SELECT COUNT\(\*\) AS n FROM information_schema/i.test(text)) return [{n:BigInt(counts[n++])}];
      if (overrides.query) return overrides.query(text,binds);
      return [{ok:1}];
    },
    async beginTransaction() { calls.push({op:'begin'}); },
    async rollback() { calls.push({op:'rollback'}); },
    async commit() { calls.push({op:'commit'}); },
    async release() {calls.push({op:'release'});},
  };
  return c;
}

function fakeDriver(conn=fakeConn()) {
  const calls = [];
  return { calls, createPool(options) { calls.push(options); return {
    async getConnection(){ return conn; },
    async end(){ calls.push('end'); }
  }; } };
}

test('E05-B: module is opt-in and import does not require driver', () => {
  assert.equal(typeof createScratchPool, 'function');
  assert.equal(SCRATCH,'acerttapay_e04c_scratch');
});
test('E05-B: reject real Lab DB and any non-scratch destination', () => {
  assert.throws(()=>assertScratchOptions({...options,database:'acerttapay_lab'}), /SCRATCH_ONLY/);
  assert.throws(()=>assertScratchOptions({...options,database:'mysql'}), /SCRATCH_ONLY/);
  assert.throws(()=>assertScratchOptions({...options,database:'acerttapay_e04_scratch'}), /SCRATCH_ONLY/);
});
test('E05-B: validate host, port, user and password without connecting', () => {
  assert.throws(()=>assertScratchOptions({...options,host:'foo@bar'}), /INVALID_HOST/);
  assert.throws(()=>assertScratchOptions({...options,port:0}), /INVALID_PORT/);
  assert.throws(()=>assertScratchOptions({...options,port:65536}), /INVALID_PORT/);
  assert.throws(()=>assertScratchOptions({...options,user:''}), /USER_REQUIRED/);
  assert.throws(()=>assertScratchOptions({...options,password:''}), /PASSWORD_REQUIRED/);
});
test('E05-B: factory forces TLS verification and exact big integers', () => {
  const d = fakeDriver();
  const pool = createScratchPool({...options,sslCa:Buffer.from('fake')},{driver:d});
  assert.equal(typeof pool.getConnection, 'function');
  assert.deepEqual(d.calls[0].ssl,{rejectUnauthorized:true,ca:Buffer.from('fake')});
  assert.equal(d.calls[0].bigIntAsNumber,false);
  assert.equal(d.calls[0].decimalAsNumber,false);
  assert.equal(d.calls[0].insertIdAsNumber,false);
  assert.equal(d.calls[0].multipleStatements,false);
  assert.equal(d.calls[0].database,SCRATCH);
});

test('M2 manual browser preview disables only client socket inactivity, keeps 20s query timeout and TLS', () => {
  const driver = fakeDriver();
  createScratchPool(options, {driver});
  createScratchPool(options, {driver,interactivePreview:true});
  const [normal,interactive] = driver.calls;
  assert.equal(normal.socketTimeout,20000);
  assert.equal(normal.queryTimeout,undefined);
  assert.equal(interactive.socketTimeout,0);
  assert.equal(interactive.queryTimeout,20000);
  for(const name of ['database','host','port','user','bigIntAsNumber','decimalAsNumber',
    'insertIdAsNumber','multipleStatements','connectionLimit','connectTimeout']) {
    assert.deepEqual(interactive[name],normal[name],name);
  }
  assert.equal(interactive.database,SCRATCH);
  assert.equal(interactive.ssl.rejectUnauthorized,true);
  assert.throws(()=>createScratchPool({...options,database:'acerttapay_lab'},
    {driver,interactivePreview:true}),/SCRATCH_ONLY/);
  assert.throws(()=>createScratchPool(options,{driver,interactivePreview:'true'}),
    /E05B_INTERACTIVE_PREVIEW_FLAG_INVALID/);
  assert.equal(driver.calls.length,2,'rejected pools are never created');
});

test('M3: long TEMPORARY transfer keeps the physical lease alive while bounding each query',()=>{
  const driver=fakeDriver();
  createScratchPool(options,{driver});
  createScratchPool(options,{driver,largeTransfer:true});
  const [normal,m3]=driver.calls;
  assert.equal(normal.socketTimeout,20000);
  assert.equal(normal.queryTimeout,undefined);
  assert.equal(m3.socketTimeout,0);
  assert.equal(m3.queryTimeout,180000);
  assert.equal(m3.ssl.rejectUnauthorized,true);
  assert.equal(m3.database,SCRATCH);
  assert.equal(m3.multipleStatements,false);
  assert.equal(m3.bigIntAsNumber,false);
  assert.throws(()=>createScratchPool(options,{driver,largeTransfer:'true'}),/E05B_LARGE_TRANSFER_FLAG_INVALID/);
  assert.throws(()=>createScratchPool(options,{driver,largeTransfer:true,interactivePreview:true}),/E05B_LARGE_TRANSFER_FLAG_INVALID/);
  assert.equal(driver.calls.length,2);
});

test('E05-B/8.3.11: TLS config permits driver normalization without weakening verification', () => {
  let seen;
  const driver = {createPool(options) {
    // mariaDB 3.5.6 adjusts ssl.rejectUnauthorized while normalizing TLS.
    // This assignment used to throw when the option was Object.freeze'd.
    options.ssl.rejectUnauthorized = true;
    seen = options;
    return {getConnection: async()=>null, end: async()=>{}};
  }};
  createScratchPool(options, {driver});
  assert.equal(seen.ssl.rejectUnauthorized, true);
  assert.equal(Object.isFrozen(seen.ssl), false);
  assert.equal(seen.database, SCRATCH);
});

test('E05-B/8.3.11: each pool receives a separate, mutable TLS config retaining the CA', () => {
  const suppliedCa = Buffer.from('synthetic-test-ca');
  const made = [];
  const driver = {createPool(opts) { made.push(opts); return {end: async()=>{}}; }};
  const withCa = {...options, sslCa:suppliedCa};
  createScratchPool(withCa, {driver});
  createScratchPool(withCa, {driver});
  assert.notEqual(made[0].ssl, made[1].ssl);
  assert.equal(made[0].ssl.rejectUnauthorized, true);
  assert.equal(made[1].ssl.rejectUnauthorized, true);
  assert.deepEqual(made[0].ssl.ca, suppliedCa);
  assert.deepEqual(made[1].ssl.ca, suppliedCa);
  made[0].ssl.rejectUnauthorized = true;
  assert.equal(made[1].ssl.rejectUnauthorized, true);
});

test('E05-B: missing official driver fails before pool use', () => {
  assert.throws(()=>createScratchPool(options),/DRIVER_REQUIRED/);
});
test('E05-B: default CLI mode is read-only and requires complete settings', () => {
  assert.throws(()=>readConfig({},['--check']),/SCRATCH_ONLY/);
  assert.equal(readConfig({
    ACERTTAPAY_E05B_HOST:options.host,ACERTTAPAY_E05B_PORT:'3315',
    ACERTTAPAY_E05B_DATABASE:SCRATCH,ACERTTAPAY_E05B_USER:options.user,
    ACERTTAPAY_E05B_PASSWORD:options.password
  },['--check']).exercise,false);
  assert.throws(()=>readConfig({},['--other']),/E05B_USAGE/);
});
test('E05-B: schema/TLS read-only probe checks exact structure', async () => {
  const conn = fakeConn();
  const result = await verifySchema(conn);
  assert.equal(result.tables,93);
  assert.equal(result.triggers,3);
  assert.equal(conn.calls.filter(x=>x.sql?.startsWith('SELECT')).length,7);
  assert.ok(!conn.calls.some(x=>/^(?:CREATE|DROP|UPDATE|DELETE|INSERT)\b/i.test(x.sql)));
});
test('E05-B: refuses TLS absence', async () => {
  const conn=fakeConn({query(){return [{Value:''}];}});
  const original=conn.query;
  conn.query=async(sql,binds)=>{
    if (/SHOW SESSION STATUS/i.test(sql)) return [{Value:''}];
    return original(sql,binds);
  };
  await assert.rejects(verifySchema(conn),/TLS_NOT_ACTIVE/);
});
test('E05-B: refuses wrong current database before structural reads', async () => {
  const conn=fakeConn();const original=conn.query;
  conn.query=async (sql,binds)=>/^SELECT DATABASE\(\)/i.test(sql)?[{name:'acerttapay_lab'}]:original(sql,binds);
  await assert.rejects(verifySchema(conn),/SCHEMA_MISMATCH/);
});
test('E05-B: refuses incomplete schema or mismatched collation', async () => {
  const conn=fakeConn();const original=conn.query;
  conn.query=async (sql,binds)=>/TABLE_SCHEMA=\? AND TABLE_TYPE/i.test(sql)?[{n:92n}]:original(sql,binds);
  await assert.rejects(verifySchema(conn),/E05B_SCHEMA_TABLES_MISMATCH/);
});
test('E05-B: no writes in default run; pool ends after check', async () => {
  const conn=fakeConn();const driver=fakeDriver(conn);const output=[];
  await run({config:options,exercise:false},{driver,output:(s)=>output.push(s)});
  assert.match(output.join('\n'),/E05B_READONLY_PASS/);
  assert.ok(!conn.calls.some(x=>/^(?:CREATE|DROP|UPDATE|DELETE|INSERT)\b/i.test(x.sql)));
  assert.equal(driver.calls.at(-1),'end');
  assert.ok(conn.calls.some(x=>x.op==='release'));
});
test('E05-B: errors close physical pool/lease', async () => {
  const conn=fakeConn();const original=conn.query;
  conn.query=async(sql,binds)=> /^SELECT DATABASE/i.test(sql) ? [{name:'wrong'}] : original(sql,binds);
  const driver=fakeDriver(conn);
  await assert.rejects(run({config:options,exercise:false},{driver}),/SCHEMA_MISMATCH/);
  assert.equal(driver.calls.at(-1),'end');
  assert.ok(conn.calls.some(x=>x.op==='release'));
});
test('E05-B: only --exercise-tx can create TEMPORARY table', () => {
  const { exercise } = readConfig({
    ACERTTAPAY_E05B_HOST:options.host,ACERTTAPAY_E05B_PORT:'3315',
    ACERTTAPAY_E05B_DATABASE:SCRATCH,ACERTTAPAY_E05B_USER:options.user,
    ACERTTAPAY_E05B_PASSWORD:options.password
  },['--exercise-tx']);
  assert.equal(exercise,true);
});

function simulatedTemporaryLease({ failAfterCreate = false } = {}) {
  const calls=[]; let rows=[], before=null, created=false; let nextId=1n;
  return {
    calls,
    async query(sql, args=[]) {
      const text=typeof sql==='string'?sql:sql.sql;
      calls.push(text);
      if (/^CREATE TEMPORARY TABLE /i.test(text)) {created=true;return {affectedRows:0};}
      if (/^DROP TEMPORARY TABLE /i.test(text)) {created=false;rows=[];return {affectedRows:0};}
      if (failAfterCreate) throw new Error('synthetic query failure');
      if (/^SELECT 1 AS ok/i.test(text)) return [{ok:1}];
      if (/^INSERT INTO /i.test(text)) {
        const [owner_id,amount_cents,note]=args;
        const id=nextId++;
        rows.push({id,owner_id,amount_cents,note:note??null});
        return {affectedRows:1,insertId:id};
      }
      if (/^SELECT COUNT\(\*\) AS n FROM /i.test(text))return [{n:BigInt(rows.filter(x=>x.owner_id===args[0]).length)}];
      if (/^SELECT id FROM /i.test(text))return rows.filter(x=>x.owner_id===args[0]).map(x=>({id:x.id}));
      if (/^SELECT owner_id, amount_cents, note FROM /i.test(text))return rows.filter(x=>x.owner_id===args[0]).map(x=>({owner_id:x.owner_id,amount_cents:x.amount_cents,note:x.note}));
      if (/^SELECT amount_cents FROM /i.test(text))return rows.filter(x=>x.owner_id===(Array.isArray(args)?args[0]:args.owner)).map(x=>({amount_cents:x.amount_cents}));
      throw new Error('unexpected SQL '+text);
    },
    async beginTransaction() {calls.push('BEGIN'); before=rows.slice();},
    async rollback() {calls.push('ROLLBACK');rows=before;before=null;},
    async commit() {calls.push('COMMIT');before=null;},
    async release(){calls.push('RELEASE');}
  };
}
test('E05-B: temporary transactions exercise real async contract and cleanup', async()=>{
  const conn=simulatedTemporaryLease();
  const res=await exerciseTemporaryTransactions(conn);
  assert.deepEqual(res,{read:true,bigInt:true,insertId:true,rollback:true,commit:true});
  assert.ok(conn.calls.includes('ROLLBACK'));
  assert.ok(conn.calls.includes('COMMIT'));
  assert.ok(conn.calls.at(-1).startsWith('DROP TEMPORARY'));
  assert.equal(conn.calls.filter(x=>x.startsWith('CREATE TEMPORARY')).length,1);
});
test('E05-B: temporary table is dropped even when SQL fails', async()=>{
  const conn=simulatedTemporaryLease({failAfterCreate:true});
  await assert.rejects(exerciseTemporaryTransactions(conn),/synthetic query failure/);
  assert.ok(conn.calls.at(-1).startsWith('DROP TEMPORARY'));
});
