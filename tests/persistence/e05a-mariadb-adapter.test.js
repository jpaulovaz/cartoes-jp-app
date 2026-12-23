'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createPersistence, createMariaDbPersistence, requireAsyncTransactionSupport } = require('../../src/persistence');
const { ERROR_NESTED, ERROR_SCOPE, ERROR_UNAWAITED, ERROR_INACTIVE } =
  require('../../src/persistence/mariadb/adapter');

function mockPool(handler = async (sql) => {
  if (/^SELECT/i.test(typeof sql === 'string' ? sql : sql.sql)) return [{ value: 1n }];
  return { affectedRows: 1, insertId: 87n };
}) {
  const events = [];
  const pool = {
    events,
    async getConnection() {
      events.push('getConnection');
      return {
        async query(...args) {
          events.push(['query', ...args]);
          return handler(...args);
        },
        async beginTransaction() { events.push('begin'); },
        async commit() { events.push('commit'); },
        async rollback() { events.push('rollback'); },
        async release() { events.push('release'); }
      };
    }
  };
  return pool;
}

function sequence(events) { return events.filter(x => typeof x === 'string'); }

// The exported opt-in factory may be imported from the runtime index, but never
// changes engine selection, installs drivers or touches the network by itself.
test('E05-A: factory is opt-in and opens no connection during import/creation', () => {
  const pool = mockPool();
  const db = createMariaDbPersistence({ pool });
  assert.equal(db.engine, 'mariadb');
  assert.deepEqual(pool.events, []);
  assert.equal(db.capabilities.asyncTransactions, true);
  assert.equal(db.capabilities.nonBlockingIO, true);
  assert.throws(() => createPersistence({ engine: 'mariadb' }), { code: 'ACERTTAPAY_DB_ENGINE_UNAVAILABLE' });
});

test('E05-A: invalid/missing pool fails before any connection', () => {
  assert.throws(() => createMariaDbPersistence(), /injected pool/);
  assert.throws(() => createMariaDbPersistence({pool: { query(){} }}), /getConnection/);
});

test('E05-A: queryOne/queryAll return rows, preserve BigInt and release connections', async () => {
  const pool = mockPool(async () => [{id: 9007199254740993n, amount_cents: -321n}, {id: 2n}]);
  const db = createMariaDbPersistence({ pool });
  assert.deepEqual(await db.queryOne('SELECT id FROM t WHERE user_id=?', [3]), {id:9007199254740993n,amount_cents:-321n});
  const rows = await db.queryAll('SELECT id FROM t', []);
  assert.equal(rows.length, 2);
  assert.equal(typeof rows[0].id, 'bigint');
  assert.equal(pool.events.filter(x => x === 'release').length, 2);
});

test('E05-A: missing SELECT row becomes null; no narrowing of money', async () => {
  const db = createMariaDbPersistence({pool:mockPool(async()=>[])});
  assert.equal(await db.queryOne('SELECT * FROM x WHERE id=?',[99]), null);
});

test('E05-A: named placeholders use driver option without modifying SQL', async () => {
  const pool = mockPool(async () => [{id: 3n}]);
  const db = createMariaDbPersistence({pool});
  const bindings = { userId: 3 };
  assert.deepEqual(await db.queryAll('SELECT id FROM t WHERE user_id=:userId', bindings), [{id: 3n}]);
  const q = pool.events.find(e => Array.isArray(e) && e[0]==='query');
  assert.deepEqual(q[1], {sql:'SELECT id FROM t WHERE user_id=:userId', namedPlaceholders:true});
  assert.equal(q[2], bindings);
});

test('E05-A: execute uses affectedRows/insertId and retains exact BigInt', async () => {
  const db = createMariaDbPersistence({pool:mockPool()});
  const res = await db.execute('INSERT INTO x (amount_cents) VALUES (?)',[9007199254740993n]);
  assert.deepEqual(res, {changes:1,lastInsertRowid:87n});
});

test('E05-A: execute also supports UPDATE without insertId', async () => {
  const db = createMariaDbPersistence({pool:mockPool(async()=>({ affectedRows:0 }))});
  assert.deepEqual(await db.execute('UPDATE x SET a=?',[0]), {changes:0,lastInsertRowid:null});
});

test('E05-A: invalid binding/SQL fails closed and releases connection', async () => {
  const pool = mockPool();
  const db = createMariaDbPersistence({pool});
  await assert.rejects(db.queryAll('', []), /string nao vazia/i);
  await assert.rejects(db.queryOne('SELECT ?',[1][0]), /positional array/);
  assert.equal(pool.events.filter(x=>x==='release').length, 2);
  assert.equal(pool.events.some(x=>Array.isArray(x) && x[0]==='query'), false);
});

test('E05-A: rejecting query propagates original error and releases connection', async () => {
  const failure = new Error('synthetic SQL rejection');
  const pool = mockPool(async ()=>{throw failure});
  const db = createMariaDbPersistence({pool});
  await assert.rejects(db.queryOne('SELECT 1'), e=>e===failure);
  assert.deepEqual(sequence(pool.events), ['getConnection','release']);
});

test('E05-A: a command result cannot silently be read as rows', async () => {
  const db = createMariaDbPersistence({pool:mockPool(async()=>({affectedRows:1}))});
  await assert.rejects(db.queryOne('SELECT 1'), /expected rows/);
  await assert.rejects(db.queryAll('SELECT 1'), /expected rows/);
});

test('E05-A: a SELECT result cannot silently be treated as a command', async () => {
  const db = createMariaDbPersistence({pool:mockPool(async()=>[{id:1}])});
  await assert.rejects(db.execute('INSERT INTO x VALUES (?)',[1]), /expected a command result/);
});

test('E05-A: transactions use one pinned connection and commit after awaiting work', async () => {
  const pool = mockPool();
  const db = createMariaDbPersistence({pool});
  const withTx = requireAsyncTransactionSupport(db);
  const output = await withTx(async tx => {
    assert.equal(tx.engine, 'mariadb');
    await new Promise(resolve=>setTimeout(resolve,1));
    assert.equal((await tx.queryOne('SELECT 1')).value, 1n);
    await tx.execute('INSERT INTO t VALUES (?)',[13]);
    return 'done';
  });
  assert.equal(output, 'done');
  assert.deepEqual(sequence(pool.events),['getConnection','begin','commit','release']);
  assert.equal(pool.events.filter(e=>Array.isArray(e) && e[0]==='query').length, 2);
});

test('E05-A: failed work rolls back, releases and preserves cause', async () => {
  const pool = mockPool();
  const db = createMariaDbPersistence({pool});
  const failure = new Error('synthetic failure');
  await assert.rejects(db.withTransaction(async tx=>{
    await tx.execute('INSERT INTO t VALUES (?)',[1]);
    throw failure;
  }), e=>e===failure);
  assert.deepEqual(sequence(pool.events),['getConnection','begin','rollback','release']);
});

test('E05-A: SQL rejection rolls back and never commits', async () => {
  const pool = mockPool(async()=>{throw new Error('bad SQL')});
  const db = createMariaDbPersistence({pool});
  await assert.rejects(db.withTransaction(async tx=>tx.execute('UPDATE t SET a=?',[1])), /bad SQL/);
  assert.deepEqual(sequence(pool.events),['getConnection','begin','rollback','release']);
});

test('E05-A: nested transactions fail closed and outer rolls back', async () => {
  const pool=mockPool(); const db=createMariaDbPersistence({pool});
  await assert.rejects(db.withTransaction(async()=>db.withTransaction(async()=>{})), {code: ERROR_NESTED});
  assert.deepEqual(sequence(pool.events),['getConnection','begin','rollback','release']);
});

test('E05-A: root queries are refused in active tx scope to prevent connection leaks', async () => {
  const pool=mockPool(); const db=createMariaDbPersistence({pool});
  await assert.rejects(db.withTransaction(async()=>db.queryOne('SELECT 1')), {code:ERROR_SCOPE});
  assert.deepEqual(sequence(pool.events),['getConnection','begin','rollback','release']);
});

test('E05-A: transaction methods refuse operations after commit', async () => {
  const pool=mockPool(); const db=createMariaDbPersistence({pool});
  let leaked;
  await db.withTransaction(async tx=>{leaked=tx;await tx.queryAll('SELECT 1');});
  await assert.rejects(leaked.queryAll('SELECT 1'), {code:ERROR_INACTIVE});
  assert.deepEqual(sequence(pool.events),['getConnection','begin','commit','release']);
});

test('E05-A: pending SQL not awaited by callback cannot be committed', async () => {
  let releaseSQL;
  const pool = mockPool(()=>new Promise(resolve=>{ releaseSQL = resolve; }));
  const db = createMariaDbPersistence({pool});
  const transaction = db.withTransaction(async tx=>{
    tx.execute('INSERT INTO t VALUES (1)');
    return 'premature';
  });
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(pool.events.includes('commit'), false);
  releaseSQL({ affectedRows:1, insertId:1n });
  await assert.rejects(transaction, {code:ERROR_UNAWAITED});
  assert.deepEqual(sequence(pool.events),['getConnection','begin','rollback','release']);
});

test('E05-A: unsupported isolation/options are not silently ignored', async () => {
  const pool=mockPool(); const db=createMariaDbPersistence({pool});
  await assert.rejects(db.withTransaction(()=>{}, { isolation:'SERIALIZABLE' }), /not supported/);
  assert.deepEqual(pool.events, []);
});

test('E05-A: invalid connection fails without executing SQL', async () => {
  const pool={ async getConnection(){return {query(){}}} };
  const db=createMariaDbPersistence({pool});
  await assert.rejects(db.queryAll('SELECT 1'), /invalid connection/);
});

test('E05-A: no automatic retries after errors (idempotence gate)', async () => {
  let attempts=0; const pool=mockPool(async()=>{attempts++;throw new Error('deadlock');});
  const db=createMariaDbPersistence({pool});
  await assert.rejects(db.execute('UPDATE t SET a=?',[1]), /deadlock/);
  assert.equal(attempts,1);
});

test('E05-A: commit rejection attempts rollback on the pinned connection', async () => {
  const events=[];
  const pool={async getConnection(){
    events.push('acquire');
    return {
      async query(){return [];},
      async beginTransaction(){events.push('begin');},
      async commit(){events.push('commit');throw new Error('commit failed');},
      async rollback(){events.push('rollback');},
      async release(){events.push('release');}
    };
  }};
  await assert.rejects(createMariaDbPersistence({pool}).withTransaction(async()=>{}), /commit failed/);
  assert.deepEqual(events,['acquire','begin','commit','rollback','release']);
});

test('E05-A: release failure does not hide SQL error', async () => {
  const original=new Error('failed SQL');
  const secondary=new Error('release failed');
  const db=createMariaDbPersistence({pool:{async getConnection(){
    return {async query(){throw original;},async release(){throw secondary;}};
  }}});
  await assert.rejects(db.queryOne('SELECT 1'), err=>err===original && err.releaseCause===secondary);
});

test('E05-A: read methods cannot execute DELETE or multiple SQL statements', async () => {
  const pool=mockPool(); const db=createMariaDbPersistence({pool});
  await assert.rejects(db.queryOne('DELETE FROM transactions WHERE id=?',[1]), /read does not accept/);
  await assert.rejects(db.queryAll('SELECT 1; DELETE FROM transactions'), /separators/);
  assert.equal(pool.events.some(x=>Array.isArray(x) && x[0]==='query'),false);
});

test('E05-A: execute forbids DDL while allowing application DML', async () => {
  const pool=mockPool(); const db=createMariaDbPersistence({pool});
  await assert.rejects(db.execute('DROP TABLE users'), /write does not accept/);
  await assert.rejects(db.execute('ALTER TABLE users ADD COLUMN bad INT'), /write does not accept/);
  assert.deepEqual(await db.execute('UPDATE users SET active=? WHERE id=?',[1,3]), {changes:1,lastInsertRowid:87n});
  assert.equal(pool.events.filter(x=>Array.isArray(x) && x[0]==='query').length,1);
});
