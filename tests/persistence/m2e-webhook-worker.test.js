'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createMariaDbPluggyWebhookWorker}=require('../../src/services/mariadbPluggyWebhookWorker.service');
const {createMariaDbPluggyRemoteCollector,remoteMoney,remoteDate}=
  require('../../src/services/mariadbPluggyRemoteCollector.service');
const {syntheticClient}=require('../../scripts/mariadb-m2e-worker-fixture');
const NOW=new Date('2026-12-24T12:00:00.000Z');
function dbFixture({eventName='transactions/updated',authenticated=true,auto=true,
  hasCredentials=true,attemptCount=0}={}) {
  const sql=[],event={id:500n,user_id:41,item_id:'item-demo-41',event_name:eventName,
    processing_status:'pending',attempt_count:attemptCount,header_secret_verified:authenticated?1:0,
    signature_verified:authenticated?1:0},snapshots=[];
  let failFinish=false,failTake=false;
  const db={engine:'mariadb',capabilities:{asyncTransactions:true},
    queryOne:async(sqlText,params)=>{
      sql.push({op:'rootRead',sql:sqlText,params});
      if(sqlText.includes('FROM pluggy_items'))return {auto_sync_enabled:auto?1:0,credential_enabled:hasCredentials?1:0};
      throw Error('NO_UNEXPECTED_ROOT_QUERY');
    },queryAll:async()=>[],execute:async()=>{throw Error('ROOT_WRITE_FORBIDDEN');},
    withTransaction:async work=>{
      const staged={...event};
      const tx={queryOne:async(sqlText,params)=>{
        sql.push({op:'txRead',sql:sqlText,params});
        if(sqlText.includes('FROM pluggy_webhook_events'))return staged.processing_status==='pending'?staged:null;
        throw Error('UNEXPECTED_TX_QUERY');
      },execute:async(sqlText,params)=>{
        sql.push({op:'txWrite',sql:sqlText,params});
        if(failTake&&sqlText.includes('attempt_count=attempt_count+1'))throw Error('INJECTED_TAKE_FAILURE');
        if(failFinish&&sqlText.includes('processed_at=?'))throw Error('INJECTED_FINALIZE_FAILURE');
        if(staged.processing_status!=='pending'&&!sqlText.includes("processing_status='processing'"))
          throw Error('WRONG_PROCESSING_STATE');
        if(sqlText.includes('attempt_count=attempt_count+1')){
          staged.processing_status='processing';staged.attempt_count++;
        }else if(sqlText.includes('processing_status=?')){
          staged.processing_status=params[0];staged.next_attempt_at=params[1];
          staged.last_error=sqlText.includes('last_error=?')?params[5]:null;
        }else if(sqlText.includes('sync_run_id=?')){
          staged.sync_run_id=params[0];
        }
        return {changes:1n};
      }};
      const result=await work(tx);
      Object.assign(event,staged);
      return result;
    }};
  const state={db,event,sql,snapshots,setFailFinish:v=>{failFinish=v;},setFailTake:v=>{failTake=v;}};
  return state;
}
function components(state,{collect=async()=>({complete:true}),claim=async()=>({claimed:true,runId:'9007199254740993'}),
  commit=async()=>({applied:true,counts:{accounts:2,bills:1,transactions:4,pages:2}})}={}) {
  const calls=[];
  const worker=createMariaDbPluggyWebhookWorker({persistence:state.db,clock:()=>new Date(NOW),
    collector:{collect:async args=>{calls.push(['collect',args]);return collect(args);}},
    jobService:{claim:async(...args)=>{calls.push(['claim',args]);return claim(...args);},
      abandon:async(...args)=>{calls.push(['abandon',args]);return true;}},
    snapshotService:{commit:async(...args)=>{calls.push(['commit',args]);return commit(...args);}}});
  return {worker,calls};
}
test('M2-E worker reads a verified event with SKIP LOCKED and completes one atomic run',async()=>{
  const state=dbFixture(),{worker,calls}=components(state);
  assert.deepEqual(await worker.processOne(),{processed:true,status:'processed',reason:null,runId:'9007199254740993'});
  assert.equal(state.event.processing_status,'processed');
  assert.deepEqual(await worker.processOne(),{processed:false,reason:'empty'});
  assert.deepEqual(calls.map(x=>x[0]),['claim','collect','commit']);
  assert.equal(calls[0][1][2].triggerKind,'webhook');
  assert.equal(calls[2][1][2],9007199254740993n);
  assert.match(state.sql[0].sql,/FOR UPDATE SKIP LOCKED/);
  assert.equal(state.sql.filter(x=>x.op==='rootWrite').length,0);
  assert.ok(state.sql.filter(x=>x.op==='txWrite').every(x=>
    x.sql.startsWith('UPDATE pluggy_webhook_events')));
});
test('M2-E worker refuses signature missing and lifecycle events; never calls collector',async()=>{
  for(const options of [{authenticated:false},{eventName:'item/deleted'},
    {eventName:'item/created'},{eventName:'connector/status_updated'}]) {
    const state=dbFixture(options),{worker,calls}=components(state);
    const result=await worker.processOne();
    assert.equal(result.status,'ignored');assert.equal(calls.length,0);
  }
});
test('M2-E auto-sync or credential disabled cannot call remote',async()=>{
  for(const opt of [{auto:false},{hasCredentials:false}]) {
    const state=dbFixture(opt),{worker,calls}=components(state);
    assert.equal((await worker.processOne()).status,'ignored');
    assert.deepEqual(calls,[]);
  }
});
test('M2-E active run requeues with delay and no remote fetch',async()=>{
  const state=dbFixture(),{worker,calls}=components(state,{claim:async()=>({claimed:false,reason:'already_running'})});
  assert.deepEqual(await worker.processOne(),{processed:true,status:'pending',reason:'ALREADY_RUNNING'});
  assert.deepEqual(calls.map(x=>x[0]),['claim']);
  assert.equal(state.event.next_attempt_at,'2026-12-24T12:05:00.000Z');
});
test('M2-E collector failure abandons owned run, keeps event retryable but never marks success',async()=>{
  const state=dbFixture(),{worker,calls}=components(state,{collect:async()=>{throw Error('PRIVATE_API_ERROR');}});
  assert.deepEqual(await worker.processOne(),{processed:true,status:'pending',reason:'COLLECTOR_FAILED'});
  assert.deepEqual(calls.map(x=>x[0]),['claim','collect','abandon']);
  assert.equal(state.event.processing_status,'pending');
  assert.doesNotMatch(JSON.stringify(state.event,(_,v)=>typeof v==='bigint'?v.toString():v),/PRIVATE_API_ERROR/);
});
test('M2-E stops automatic retries after limit and preserves closed months by never importing finances',async()=>{
  const state=dbFixture({attemptCount:2}),{worker}=components(state,{collect:async()=>{throw Error('SECRET');}});
  assert.equal((await worker.processOne()).status,'failed');
  assert.equal(state.event.next_attempt_at,null);
  assert.ok(!state.sql.some(x=>/\b(?:cards|transactions|closed_months|categories)\b/i.test(x.sql)&&
    !/pluggy_/.test(x.sql)));
});
test('M2-E failed transaction cannot falsely claim event or commit success',async()=>{
  const state=dbFixture();state.setFailTake(true);
  const {worker,calls}=components(state);
  await assert.rejects(worker.processOne(),/INJECTED_TAKE_FAILURE/);
  assert.equal(state.event.processing_status,'pending');assert.equal(calls.length,0);
});
test('M2-E post-commit finalize failure requires manual reconciliation, never reruns remote',async()=>{
  const state=dbFixture();state.setFailFinish(true);
  const {worker,calls}=components(state);
  await assert.rejects(worker.processOne(),/M2E_POST_COMMIT_RECONCILIATION_REQUIRED/);
  assert.deepEqual(calls.map(x=>x[0]),['claim','collect','commit']);
  assert.equal(state.event.processing_status,'processing');
});
test('M2-E validates async MariaDB contract and fails closed without trusted collector',()=>{
  const state=dbFixture();
  assert.throws(()=>createMariaDbPluggyWebhookWorker({persistence:{...state.db,engine:'sqlite'},
    collector:{collect:async()=>({})}}),/MARIADB_REQUIRED/);
  assert.throws(()=>createMariaDbPluggyWebhookWorker({persistence:state.db}),/COLLECTOR_REQUIRED/);
  assert.throws(()=>createMariaDbPluggyWebhookWorker({persistence:state.db,
    collector:{collect:async()=>({})},retryDelayMs:0}),/RETRY_DELAY_INVALID/);
});
test('M2-E decimal currency conversion is exact and rejects hidden rounding',()=>{
  assert.equal(remoteMoney(1.23),'123');
  assert.equal(remoteMoney('-2.01'),'-201');
  assert.equal(remoteMoney(0),'0');
  assert.equal(remoteMoney('0.01'),'1');
  assert.equal(remoteMoney(null,{nullable:true}),null);
  for(const invalid of [1.234,0.001,Infinity,1e30,'10,11','1.234','NaN',null,{},'9223372036854775808'])
    assert.throws(()=>remoteMoney(invalid),/AMOUNT/);
});
test('M2-E collector builds complete two-account snapshot from bounded trusted client',async()=>{
  let userScoped=0;
  const collector=createMariaDbPluggyRemoteCollector({getClient:async({userId})=>{
    assert.equal(userId,41);userScoped++;return syntheticClient();
  }});
  const out=await collector.collect({userId:41,itemId:'item-demo-41'});
  assert.equal(userScoped,1);
  assert.equal(out.pagesCount,4);
  assert.deepEqual(out.cardAccounts.map(x=>x.id),['account-card-41']);
  assert.deepEqual(out.bankAccounts.map(x=>x.id),['account-bank-41']);
  assert.equal(out.transactions[0].amountCents,'-2199');
  assert.equal(out.bankTransactions[1].amountCents,'-1510');
});
test('M2-E collector rejects incomplete page, item mismatch, wrong account and non-cent precision',async()=>{
  const good=syntheticClient();
  for(const override of [
    {item:async()=>({id:'other',status:'UPDATED'})},
    {allAccounts:async()=>({results:[],pages:0})},
    {transactions:async()=>({results:[{id:'x',accountId:'foreign',amount:1,date:'2026-12-23'}],pages:1})},
    {transactions:async id=>({results:[{id:'x',accountId:id,amount:1.235,date:'2026-12-23'}],pages:1})}
  ]){
    const svc=createMariaDbPluggyRemoteCollector({getClient:async()=>({...good,...override})});
    await assert.rejects(svc.collect({userId:41,itemId:'item-demo-41'}));
  }
  assert.throws(()=>remoteDate('2026-02-30'),/REMOTE_DATE_INVALID/);
});
test('M2-E does not enable an HTTP endpoint, scheduler, credential extraction or SQLite runtime',()=>{
  const root=path.join(__dirname,'../..');
  const runner=fs.readFileSync(path.join(root,'scripts/mariadb-m2-operational-web.js'),'utf8');
  const worker=fs.readFileSync(path.join(root,'src/services/mariadbPluggyWebhookWorker.service.js'),'utf8');
  const collector=fs.readFileSync(path.join(root,'src/services/mariadbPluggyRemoteCollector.service.js'),'utf8');
  assert.match(runner,/M2E_OPERATIONAL_WEBHOOK_WORKER_PASS/);
  assert.match(runner,/runM2EFixture/);
  for(const src of [worker,collector]) {
    assert.doesNotMatch(src,/\.prepare\(|\.transaction\(|process\.env|setInterval\(|setTimeout\(/);
    assert.doesNotMatch(src,/server\.listen\(|fetch\(|axios\(/);
  }
});
