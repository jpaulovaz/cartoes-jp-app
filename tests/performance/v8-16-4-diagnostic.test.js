'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { DatabaseSync } = require('node:sqlite');
const { createPerformanceMonitor } = require('../../src/observability/performance');
const { instrumentSqlite } = require('../../src/observability/sqliteMetrics');
const nextTurn = () => new Promise(resolve => setImmediate(resolve));
const records = logs => logs.map(line => JSON.parse(line.slice(line.indexOf('{'))));

function fixture(opts={}) {
  const lines = [];
  const perf = createPerformanceMonitor({ enabled:true, sqlEnabled:true, monitorEventLoop:false,
    workMinMs:0, requestMinMs:0, logger:{info:line => lines.push(line)}, ...opts });
  const db = new DatabaseSync(':memory:');
  instrumentSqlite(db,perf);
  db.exec('CREATE TABLE ledger (id INTEGER PRIMARY KEY, cents INTEGER NOT NULL)');
  return { perf, db, lines, close(){ db.close(); perf.stop(); } };
}

test('8.16.4: targeted/global reconciliation has exact stage labels (not other)', async () => {
  const f=fixture();
  const res=new EventEmitter(); res.statusCode=200;
  f.perf.middleware({requestId:'aaeeff001122',method:'POST',path:'/month/2027/1'},res,()=>{
    f.perf.measureSync('sharing.postResponse.targeted', () => {
      f.perf.measureSharing('targeted','http.targeted',()=>{
        f.db.prepare('INSERT INTO ledger(id,cents) VALUES(1,123456789)').run();
        return {sources:1,projectionsExamined:2,updated:1};
      },1);
    });
    res.emit('finish');
  });
  await nextTurn();await nextTurn();
  const items=records(f.lines);
  const sharing=items.find(x=>x.event==='sharing');
  assert.equal(sharing.mode,'targeted');assert.equal(sharing.origin,'http.targeted');
  assert.equal(sharing.scopedIds,1);assert.equal(sharing.sourceTransactions,1);
  assert.equal(sharing.projectionsExamined,2);assert.equal(sharing.updated,1);
  assert.ok(sharing.sqlCount>=2 && sharing.sqlMs>=0);
  const workNames=items.filter(x=>x.event==='work').map(x=>x.stage);
  assert.ok(workNames.includes('sharing.postResponse.targeted'));
  assert.ok(workNames.includes('sharing.reconcile.targeted'));
  assert.ok(!workNames.includes('other'));
  const http=items.find(x=>x.event==='http');
  assert.ok('sharing.postResponse.targeted' in http.work);
  assert.equal('sharing.reconcile.targeted' in http.work,false,'nested inclusive spans must not inflate total work');
  f.close();
});

test('8.16.4: post-response reconciliation is tagged and attributable to same request', async () => {
  const f=fixture();
  const res=new EventEmitter();res.statusCode=200;
  f.perf.middleware({requestId:'abcdef098765',method:'POST',path:'/txn/1199'},res,()=>{
    res.once('finish',f.perf.bind(()=>f.perf.measureSync('sharing.postResponse.global',()=>
      f.perf.measureSharing('global','http.fallback',()=>({sources:12,projectionsExamined:7,skipped:12})))));
    setImmediate(()=>res.emit('finish'));
  });
  await nextTurn();await nextTurn();
  const rows=records(f.lines);
  const sharing=rows.find(x=>x.event==='sharing');
  assert.equal(sharing.requestId,'abcdef098765');
  assert.equal(sharing.afterHttpFinish,true);
  assert.equal(sharing.mode,'global');
  assert.equal(sharing.sourceTransactions,12);
  assert.equal(sharing.projectionsExamined,7);
  assert.equal(rows.find(x=>x.event==='http').work['sharing.postResponse.global']>=0,true);
  f.close();
});

test('8.16.4: SQL counters are attributed to nested background stages and inclusive parents', () => {
  const f=fixture();
  f.perf.measureSync('recurrence.sweep',()=>{
    f.perf.measureSharing('global','recurrence.sweep',()=>{
      f.db.prepare('INSERT INTO ledger(id,cents) VALUES(1,2500)').run();
      return {sources:1,projectionsExamined:0,created:0};
    });
    f.db.prepare('SELECT cents FROM ledger WHERE id=1').get();
  });
  const rows=records(f.lines), sharing=rows.find(x=>x.event==='sharing');
  assert.equal(sharing.origin,'recurrence.sweep');
  assert.ok(sharing.sqlCount>=2);
  const parent=rows.find(x=>x.event==='work'&&x.stage==='recurrence.sweep');
  assert.ok(parent.sqlCount>sharing.sqlCount,'parent covers work after child too');
  assert.ok(parent.sqlMs>=sharing.sqlMs);
  assert.ok(!rows.some(x=>x.event==='http'));
  f.close();
});

test('8.16.4: known Pluggy stages have independent SQL totals', () => {
  const f=fixture();
  f.perf.measureSync('pluggy.cardSharing',()=>f.db.prepare('SELECT 0').get());
  f.perf.measureSync('pluggy.installments',()=>f.db.prepare('SELECT 1').get());
  f.perf.measureSync('pluggy.localReconcile',()=>f.db.prepare('SELECT 2').get());
  f.perf.measureSync('pluggy.duplicates',()=>f.db.prepare('SELECT 3').get());
  f.perf.measureSync('pluggy.discovery',()=>f.db.prepare('SELECT 4').get());
  const rows=records(f.lines).filter(x=>x.event==='work');
  assert.deepEqual(rows.map(x=>x.stage),[
    'pluggy.cardSharing','pluggy.installments','pluggy.localReconcile','pluggy.duplicates','pluggy.discovery'
  ]);
  assert.ok(rows.every(x=>x.sqlCount>=2 && x.sqliteBusyCount===0));
  f.close();
});

test('8.16.4: throwing reconciliator propagates identical error, logs failure without secret', () => {
  const f=fixture();
  const secret='BANK-ACCOUNT-999999-secret';
  const error=Object.assign(new Error(secret),{code:'SHARE_FAIL'});
  assert.throws(()=>f.perf.measureSharing('global',secret,()=>{
    f.db.prepare('SELECT 1').get();
    throw error;
  }),e=>e===error);
  const sharing=records(f.lines).find(x=>x.event==='sharing');
  assert.equal(sharing.success,false);
  assert.equal(sharing.origin,'background.unknown');
  assert.ok(sharing.sqlCount>=2);
  assert.equal(f.lines.join('\n').includes(secret),false);
  f.close();
});

test('8.16.4: SQL busy within work span is counted and error unchanged', () => {
  const f=fixture();
  const original=Object.assign(new Error('private-value'),{code:'SQLITE_BUSY_SNAPSHOT'});
  assert.throws(()=>f.perf.measureSync('pluggy.localReconcile',()=>
    f.perf.measureSql('INSERT',()=>{throw original;})),e=>e===original);
  const span=records(f.lines).find(x=>x.event==='work');
  assert.equal(span.stage,'pluggy.localReconcile');
  assert.equal(span.sqliteBusyCount,1);assert.equal(span.success,false);
  assert.equal(f.lines.join('\n').includes('private-value'),false);
  f.close();
});

test('8.16.4: short measured work never logs raw parameters or user data', () => {
  const f=fixture();
  f.perf.measureSharing('targeted','itemId=top-secret',()=>{
    const value='PRIVATE 123 ABC';
    f.db.prepare('INSERT INTO ledger(id,cents) VALUES(1,?)').run(value.length);
    return {sources:1,projectionsExamined:1};
  },1);
  assert.equal(f.lines.join('\n').includes('top-secret'),false);
  assert.equal(f.lines.join('\n').includes('PRIVATE'),false);
  f.close();
});

test('8.16.4: diagnostic turned off never runs extra work nor emits events', () => {
  const logs=[];const perf=createPerformanceMonitor({enabled:false,sqlEnabled:true,
    logger:{info:row=>logs.push(row)}});
  let times=0;
  assert.deepEqual(perf.measureSharing('global','pluggy.sync',()=>{times++;return {sources:4}}),{sources:4});
  assert.equal(times,1);assert.equal(perf.sqlEnabled,false);
  assert.deepEqual(logs,[]);perf.stop();
});

test('8.16.4: CPU and GC aggregate fields exist without leaking process paths', async () => {
  const logs=[];
  const perf=createPerformanceMonitor({enabled:true,sqlEnabled:false,reportIntervalMs:600000,
    logger:{info:line=>logs.push(line)}});
  await new Promise(resolve=>setTimeout(resolve,60));
  perf.reportEventLoop();
  const row=records(logs).find(x=>x.event==='eventloop');
  assert.ok(row);
  for (const name of ['cpuUserMs','cpuSystemMs','gcCount','gcTotalMs','gcMaxMs']) {
    assert.equal(typeof row[name],'number',name);
    assert.ok(row[name]>=0,name);
  }
  assert.equal('pid' in row,false); assert.equal('cwd' in row,false);
  perf.stop();
});

test('8.16.4: late async queries are not counted inside a completed span', async () => {
  const f=fixture();
  let resolveLater;
  const later=new Promise(resolve=>{resolveLater=resolve;});
  await f.perf.measureAsync('background.handler',async()=>{
    setImmediate(()=>{
      f.db.prepare('SELECT 1').get();
      resolveLater();
    });
    return 'finished';
  });
  await later;
  const span=records(f.lines).find(x=>x.event==='work'&&x.stage==='background.handler');
  assert.ok(span);
  assert.equal(span.sqlCount,0);
  f.close();
});

test('8.16.4: Pluggy snapshot awaits external async work without exposing request secrets', async () => {
  const f=fixture();
  const output=await f.perf.measureAsync('pluggy.snapshot',async()=>{
    await new Promise(resolve=>setImmediate(resolve));
    return {privateItemId:'bank-sensitive-id'};
  });
  assert.equal(output.privateItemId,'bank-sensitive-id');
  const event=records(f.lines).find(x=>x.event==='work');
  assert.equal(event.stage,'pluggy.snapshot');
  assert.equal(f.lines.join('\n').includes('bank-sensitive-id'),false);
  f.close();
});
