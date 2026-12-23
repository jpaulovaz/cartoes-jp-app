'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createMariaDbPersistence, ERROR_TAINTED } = require('../../src/persistence/mariadb/adapter');
const {readConfig, checkTwoConnections, exerciseIsolation, run, TABLE} = require('../../scripts/mariadb-e05c-live-isolation');
const {SCRATCH} = require('../../src/persistence/mariadb/scratchPool');

const env = {
  ACERTTAPAY_E05B_HOST:'db.lab.invalid',
  ACERTTAPAY_E05B_PORT:'3315',
  ACERTTAPAY_E05B_DATABASE:SCRATCH,
  ACERTTAPAY_E05B_USER:'synthetic_user',
  ACERTTAPAY_E05B_PASSWORD:'[synthetic-password-not-real]'
};

function connection(id, {failureSql}={}) {
  let created=false, rows=[], snapshot=[], nextId=1n;
  const calls=[];
  return {
    calls,
    get created(){return created;},
    async query(command,args=[]) {
      const sql = typeof command === 'string' ? command : command.sql;
      calls.push(sql);
      if (failureSql && failureSql.test(sql)) throw new Error('E05C_SYNTHETIC_SQL_FAILURE');
      if (/^SELECT CONNECTION_ID\(\)/i.test(sql)) return [{id:BigInt(id)}];
      if (/^SELECT DATABASE\(\)/i.test(sql)) return [{name:SCRATCH}];
      if (/^SHOW SESSION STATUS/i.test(sql)) return [{Value:'TLS_AES_256_GCM_SHA384'}];
      if (/^SELECT COUNT\(\*\) AS n FROM information_schema\./i.test(sql)) {
        if (/TABLE_TYPE=/i.test(sql)) return [{n:93n}];
        if (/TRIGGERS/i.test(sql)) return [{n:3n}];
        if (/COLUMNS/i.test(sql) && /COLLATION_NAME/i.test(sql)) return [{n:0n}];
        if (/COLUMNS/i.test(sql)) return [{n:1018n}];
        if (/CONSTRAINT_TYPE='FOREIGN KEY'/i.test(sql)) return [{n:85n}];
        if (/CONSTRAINT_TYPE='CHECK'/i.test(sql)) return [{n:38n}];
      }
      if (/^CREATE TEMPORARY TABLE/i.test(sql)) {created=true;return {affectedRows:0};}
      if (/^DROP TEMPORARY TABLE/i.test(sql)) {created=false;rows=[];return {affectedRows:0};}
      if (/^INSERT INTO/i.test(sql)) {
        if (!created) throw new Error('E05C_TABLE_NOT_CREATED');
        const [owner_id,amount_cents,note]=args;
        const item = {id:nextId++,owner_id,amount_cents,note};
        rows.push(item);
        return {affectedRows:1,insertId:item.id};
      }
      if (/^SELECT (?:owner_id, amount_cents, note|amount_cents) FROM/i.test(sql)) {
        const owner_id = Array.isArray(args) ? args[0] : args.owner;
        return rows.filter(r=>r.owner_id===owner_id).map(r=>
          /^SELECT amount_cents FROM/i.test(sql) ? {amount_cents:r.amount_cents} :
          {owner_id:r.owner_id,amount_cents:r.amount_cents,note:r.note});
      }
      throw new Error('E05C_UNKNOWN_SQL');
    },
    async beginTransaction() {calls.push('BEGIN');snapshot=rows.map(r=>({...r}));},
    async rollback() {calls.push('ROLLBACK');rows=snapshot;},
    async commit() {calls.push('COMMIT');},
    async release() {calls.push('RELEASE');}
  };
}

function driver(a=connection(10),b=connection(11)) {
  let idx=0;
  const actions=[];
  return {
    actions,a,b,
    createPool(opts) {
      actions.push('createPool');
      assert.equal(opts.database,SCRATCH);
      assert.equal(opts.ssl.rejectUnauthorized,true);
      assert.equal(opts.connectionLimit,2);
      return {
        async getConnection(){return [a,b][idx++];},
        async end(){actions.push('end');}
      };
    }
  };
}

test('E05-C: CLI requires explicit action and uses E05-B scratch-only credentials', () => {
  assert.equal(readConfig(env,['--check']).exercise,false);
  assert.equal(readConfig(env,['--exercise-isolation']).exercise,true);
  assert.throws(()=>readConfig(env,[]),/E05C_USAGE/);
  assert.throws(()=>readConfig(env,['--exercise-isolation','--force']),/E05C_USAGE/);
  assert.throws(()=>readConfig({...env,ACERTTAPAY_E05B_DATABASE:'acerttapay_lab'},['--check']),/SCRATCH_ONLY/);
});

test('E05-C: read-only mode checks two separate physical connections, TLS and schema', async () => {
  const d=driver(); const output=[];
  await run(readConfig(env,['--check']),{driver:d,output:s=>output.push(s)});
  assert.match(output.join('\n'),/E05C_READONLY_TWO_CONNECTIONS_PASS/);
  assert.ok(!d.a.calls.some(s=>/^(CREATE|DROP|INSERT|DELETE|UPDATE)/i.test(s)));
  assert.ok(!d.b.calls.some(s=>/^(CREATE|DROP|INSERT|DELETE|UPDATE)/i.test(s)));
  assert.equal(d.actions.at(-1),'end');
  assert.ok(d.a.calls.includes('RELEASE'));
  assert.ok(d.b.calls.includes('RELEASE'));
});

test('E05-C: a pool returning same connection id fails closed and closes leases', async () => {
  const d=driver(connection(5),connection(5));
  await assert.rejects(run(readConfig(env,['--check']),{driver:d}),/E05C_PHYSICAL_CONNECTIONS_NOT_DISTINCT/);
  assert.equal(d.actions.at(-1),'end');
  assert.ok(d.a.calls.includes('RELEASE'));
  assert.ok(d.b.calls.includes('RELEASE'));
});

test('E05-C: different connections and full schema are required', async () => {
  const a=connection(1),b=connection(2);
  assert.deepEqual(await checkTwoConnections(a,b),{twoPhysicalConnections:true,tls:true,scratchOnly:true});
});

test('E05-C: two independent temporary tables isolate values, BigInt and rollback/commit', async () => {
  const a=connection(1),b=connection(2);
  const outcome=await exerciseIsolation(a,b);
  assert.deepEqual(outcome,{temporaryTables:true,sessionIsolation:true,bigInt:true,rollback:true,commit:true,namedParameters:true});
  assert.equal(a.created,false);assert.equal(b.created,false);
  assert.ok(a.calls.some(s=>s.startsWith('DROP TEMPORARY')));
  assert.ok(b.calls.some(s=>s.startsWith('DROP TEMPORARY')));
  assert.ok(a.calls.includes('ROLLBACK'));
  assert.ok(b.calls.includes('COMMIT'));
});

test('E05-C: SQL failure cleans temporary objects from both leases and ends pool', async () => {
  const a=connection(1),b=connection(2,{failureSql:/^INSERT INTO/});
  const d=driver(a,b);
  await assert.rejects(run(readConfig(env,['--exercise-isolation']),{driver:d}),/E05C_SYNTHETIC_SQL_FAILURE/);
  assert.equal(a.created,false);assert.equal(b.created,false);
  assert.equal(d.actions.at(-1),'end');
});

test('E05-C: no permanent DDL, only session TEMPORARY tables with a fixed name', () => {
  const script=require('node:fs').readFileSync(require.resolve('../../scripts/mariadb-e05c-live-isolation'),'utf8');
  assert.match(script,/CREATE TEMPORARY TABLE/);
  assert.match(script,/DROP TEMPORARY TABLE IF EXISTS/);
  assert.equal(TABLE,'acerttapay_e05c_session_probe');
  assert.doesNotMatch(script,/\bDROP\s+DATABASE\b/i);
});

function failingAdapter() {
  const calls=[];
  const conn={
    async query(sql) {
      calls.push(typeof sql === 'string' ? sql : sql.sql);
      if (/^INSERT/i.test(sql)) throw new Error('E05C_SQL_FAILURE');
      return [{ok:1}];
    },
    async beginTransaction(){calls.push('BEGIN');},
    async commit(){calls.push('COMMIT');},
    async rollback(){calls.push('ROLLBACK');},
    async release(){calls.push('RELEASE');}
  };
  return {calls,db:createMariaDbPersistence({pool:{getConnection:async()=>conn}})};
}

test('E05-C: swallowed SQL failure taints transaction and forces rollback', async () => {
  const {db,calls}=failingAdapter();
  await assert.rejects(db.withTransaction(async tx => {
    await assert.rejects(tx.execute('INSERT INTO x VALUES (?)',[1]),/E05C_SQL_FAILURE/);
    return 'callback incorrectly accepted SQL failure';
  }),error => error.code === ERROR_TAINTED && error.statementCause?.message==='E05C_SQL_FAILURE');
  assert.equal(calls.includes('COMMIT'),false);
  assert.ok(calls.includes('ROLLBACK'));
  assert.equal(calls.at(-1),'RELEASE');
});

test('E05-C: unawaited failed SQL cannot commit after callback catches a later error', async () => {
  const {db,calls}=failingAdapter();
  await assert.rejects(db.withTransaction(async tx=>{
    await tx.execute('INSERT INTO x VALUES (?)',[1]).catch(()=>{});
    return true;
  }),{code:ERROR_TAINTED});
  assert.ok(!calls.includes('COMMIT'));
});

test('E05-C: valid transactions still commit normally', async () => {
  const calls=[];
  const conn={
    async query(sql){calls.push(sql);return {affectedRows:1,insertId:123n};},
    async beginTransaction(){calls.push('BEGIN');},
    async commit(){calls.push('COMMIT');},
    async rollback(){calls.push('ROLLBACK');},
    async release(){calls.push('RELEASE');}
  };
  const db=createMariaDbPersistence({pool:{getConnection:async()=>conn}});
  await db.withTransaction(async tx=>{
    const res=await tx.execute('INSERT INTO x VALUES (?)',[10n]);
    assert.equal(res.lastInsertRowid,123n);
  });
  assert.ok(calls.includes('COMMIT'));
  assert.ok(!calls.includes('ROLLBACK'));
});
