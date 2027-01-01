'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { DatabaseSync } = require('node:sqlite');
const { createPerformanceMonitor, routeGroup } = require('../../src/observability/performance');
const { instrumentSqlite } = require('../../src/observability/sqliteMetrics');

const nextTurn = () => new Promise(resolve => setImmediate(resolve));
const getRecords = logs => logs.map(line => JSON.parse(line.slice(line.indexOf('{'))));

test('diagnostic is disabled by default and does not alter database methods', () => {
  const perf = createPerformanceMonitor({enabled:false});
  const db = new DatabaseSync(':memory:');
  const prepare = db.prepare;
  instrumentSqlite(db,perf);
  assert.equal(db.prepare, prepare);
  let calls=0;
  assert.equal(perf.measureSync('sharing.postResponse', () => ++calls),1);
  assert.equal(calls,1);
  db.close();
  perf.stop();
});

test('route groups cannot include identities, querystrings or unknown paths', () => {
  assert.equal(routeGroup('/month/2026/10/79831?token=private'), 'month');
  assert.equal(routeGroup('/pluggy/items/secret-value'), 'pluggy');
  assert.equal(routeGroup('/month/2027/1/refresh?secret=token'), 'month.refresh');
  assert.equal(routeGroup('/month/2027/1/rows?secret=token'), 'month.rows');
  assert.equal(routeGroup('/private-name/4455'), 'other');
  assert.equal(routeGroup('/'), 'root');
});

test('opt-in HTTP, synchronous post-finish work and SQL metrics correlate without logging data', async () => {
  const logs=[];
  const perf=createPerformanceMonitor({enabled:true,sqlEnabled:true,monitorEventLoop:false,
    requestMinMs:0,workMinMs:0,logger:{info:msg=>logs.push(msg)}});
  const db=new DatabaseSync(':memory:');
  instrumentSqlite(db,perf);
  db.exec('CREATE TABLE txn (id INTEGER PRIMARY KEY, amount_cents INTEGER)');
  const res=new EventEmitter(); res.statusCode=200;
  const req={requestId:'abcdef123456',method:'POST',path:'/month/2027/1/42?private-value=1'};
  perf.middleware(req,res,()=>{
    db.prepare('INSERT INTO txn(id,amount_cents) VALUES (?,?)').run(42,13579);
    res.once('finish',()=>perf.measureSync('sharing.postResponse',()=>{
      assert.equal(db.prepare('SELECT amount_cents FROM txn WHERE id=?').get(42).amount_cents,13579);
    }));
    setImmediate(()=>res.emit('finish'));
  });
  await nextTurn(); await nextTurn();
  const items=getRecords(logs);
  const http=items.find(item=>item.event==='http');
  assert.ok(http,JSON.stringify(items));
  assert.equal(http.requestId,'abcdef123456');
  assert.equal(http.route,'month');
  assert.equal(http.method,'POST');
  assert.equal(http.status,200);
  assert.ok(http.sqlCount>=4); // prepare + insert + prepare + select
  assert.ok(http.postSqlCount>=2);
  assert.ok(http.sqlByVerb.SELECT>=1);
  assert.ok(http.sqlByVerb.INSERT>=1);
  assert.ok('sharing.postResponse' in http.work);
  const serialized=logs.join('\n');
  for (const secret of ['13579','private-value','SELECT amount_cents','/month/2027/1/42']) {
    assert.equal(serialized.includes(secret),false,secret);
  }
  db.close(); perf.stop();
});

test('statement chaining, iterators and failures are unchanged when SQL timing is enabled', () => {
  const perf=createPerformanceMonitor({enabled:true,sqlEnabled:true,monitorEventLoop:false,
    logger:{info(){}},workMinMs:60000});
  const db=new DatabaseSync(':memory:');
  instrumentSqlite(db,perf);
  db.exec('CREATE TABLE items (n INTEGER)');
  const insert=db.prepare('INSERT INTO items(n) VALUES (?)');
  insert.run(1);insert.run(2);
  const select=db.prepare('SELECT n FROM items ORDER BY n');
  assert.deepEqual([...select.iterate()].map(row=>row.n),[1,2]);
  assert.deepEqual(select.all().map(row=>row.n),[1,2]);
  assert.throws(()=>db.prepare('SELECT * FROM missing').all(),/missing/);
  assert.equal(db.prepare('SELECT count(*) as n FROM items').get().n,2);
  db.close();perf.stop();
});

test('background job metrics never expose job payload or user identifiers', () => {
  const logs=[];
  const perf=createPerformanceMonitor({enabled:true,monitorEventLoop:false,logger:{info:s=>logs.push(s)}});
  perf.jobFinished({kind:'manual_backup',status:'done',waitMs:400,handlerMs:150});
  const job=getRecords(logs)[0];
  assert.deepEqual([job.event,job.kind,job.status,job.waitMs,job.handlerMs],
    ['job','manual_backup','done',400,150]);
  assert.ok(!('userId' in job) && !('scopeKey' in job) && !('payload' in job));
  perf.stop();
});

test('two overlapping request contexts do not mix their SQL counters or request IDs', async () => {
  const logs=[];
  const perf=createPerformanceMonitor({enabled:true,sqlEnabled:true,monitorEventLoop:false,
    requestMinMs:0,workMinMs:10000,logger:{info:msg=>logs.push(msg)}});
  const db=new DatabaseSync(':memory:');
  instrumentSqlite(db,perf);
  db.exec('CREATE TABLE operation (id INTEGER PRIMARY KEY, cents INTEGER NOT NULL)');
  const execute=(requestId,route,delay,cents)=>new Promise(resolve=>{
    const res=new EventEmitter(); res.statusCode=200;
    perf.middleware({requestId,method:'POST',path:route},res,()=>{
      setTimeout(()=>{
        db.prepare('INSERT INTO operation(id,cents) VALUES (?,?)').run(cents,cents);
        res.emit('finish');resolve();
      },delay);
    });
  });
  await Promise.all([
    execute('aaaabbbbcccc','/month/2027/1',6,801),
    execute('dddd11112222','/cards/44',0,802)
  ]);
  await nextTurn();await nextTurn();
  const rows=getRecords(logs).filter(item=>item.event==='http');
  assert.equal(rows.length,2,JSON.stringify(rows));
  const first=rows.find(row=>row.requestId==='aaaabbbbcccc');
  const second=rows.find(row=>row.requestId==='dddd11112222');
  assert.equal(first.route,'month');assert.equal(second.route,'cards');
  assert.equal(first.sqlByVerb.INSERT,1);assert.equal(second.sqlByVerb.INSERT,1);
  assert.equal(db.prepare('SELECT count(*) as n FROM operation').get().n,2);
  db.close();perf.stop();
});


test('aborted requests are counted without recording URL or request body', () => {
  const logs=[];
  const perf=createPerformanceMonitor({enabled:true,monitorEventLoop:false,logger:{info:msg=>logs.push(msg)}});
  const res=new EventEmitter(); res.statusCode=200;
  perf.middleware({requestId:'eeeeffff0000',method:'POST',path:'/txn/banking-secret'},res,()=>{});
  res.emit('close');
  const rows=getRecords(logs);
  assert.equal(rows.length,1);
  assert.equal(rows[0].event,'http_abort');
  assert.equal(rows[0].route,'txn');
  assert.equal(logs[0].includes('banking-secret'),false);
  perf.stop();
});


test('read-only database methods cannot break application startup in diagnostic mode', () => {
  const warnings=[];
  const perf=createPerformanceMonitor({enabled:true,sqlEnabled:true,monitorEventLoop:false,
    logger:{info(){}}});
  const db=Object.freeze({prepare(){throw new Error('should not be called')}});
  assert.doesNotThrow(()=>instrumentSqlite(db,perf,{warn:message=>warnings.push(message)}));
  assert.equal(warnings.length,1);
  perf.stop();
});


test('SQLite busy counts are recorded without changing the thrown error', async () => {
  const logs=[];
  const perf=createPerformanceMonitor({enabled:true,sqlEnabled:true,monitorEventLoop:false,
    requestMinMs:0,workMinMs:60000,logger:{info:msg=>logs.push(msg)}});
  const res=new EventEmitter();res.statusCode=503;
  await new Promise(resolve=>perf.middleware({requestId:'123456abcdef',method:'POST',path:'/txn/1'},res,()=>{
    setImmediate(()=>{
      const err=Object.assign(new Error('private sqlite error'),{code:'SQLITE_BUSY'});
      assert.throws(()=>perf.measureSql('UPDATE',()=>{throw err}),e=>e===err);
      res.emit('finish'); resolve();
    });
  }));
  await nextTurn();await nextTurn();
  const record=getRecords(logs).find(x=>x.event==='http');
  assert.ok(record);
  assert.equal(record.sqliteBusyCount,1);
  assert.equal(logs.join('\n').includes('private sqlite error'),false);
  perf.stop();
});
