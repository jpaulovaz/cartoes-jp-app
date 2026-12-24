'use strict';
// Run only after the M2-D fixture on 40 session TEMPORARY tables. No API
// credentials, external network, scheduling, permanent tables or real data.
const assert=require('node:assert/strict');
const {createMariaDbPluggyWebhookWorker}=require('../src/services/mariadbPluggyWebhookWorker.service');
const {createMariaDbPluggyRemoteCollector}=require('../src/services/mariadbPluggyRemoteCollector.service');
const {NOW}=require('./mariadb-m2d-fixture');
function syntheticClient() {
  // Same deterministic rows as M2-D; never call the real Pluggy network.
  const accounts=[
    {id:'account-card-41',type:'CREDIT',subtype:'CREDIT_CARD',name:'Cartao Pluggy inventado',
      number:'4512',creditData:{brand:'visa',status:'ACTIVE',availableCreditLimit:1234.56}},
    {id:'account-bank-41',type:'BANK',subtype:'CHECKING',name:'Conta inventada 41',
      number:'2003',balance:1876.51}
  ];
  const creditTx=[
    {id:'transaction-41',accountId:'account-card-41',date:'2026-12-20',
      description:'Transacao Pluggy ficticia 41',amount:-21.99,type:'DEBIT',status:'POSTED',
      category:'Alimentacao',categoryId:'07010000',creditCardMetadata:{billForecastDate:'2026-12'}},
    {id:'transaction-m2d-41',accountId:'account-card-41',date:'2026-12-21',
      description:'Snapshot M2D transacao de cartao ficticia',amount:-19.87,type:'DEBIT',
      status:'POSTED',category:'Lazer',categoryId:'07040000',creditCardMetadata:{billForecastDate:'2026-12'}}
  ];
  const bankTx=[
    {id:'bank-transaction-41',accountId:'account-bank-41',date:'2026-12-22',
      description:'Movimentacao ficticia 41',amount:32.55,type:'CREDIT',status:'POSTED',category:'Recebimento'},
    {id:'bank-transaction-m2d-41',accountId:'account-bank-41',date:'2026-12-23',
      description:'Snapshot M2D movimentacao bancaria ficticia',amount:-15.10,type:'DEBIT',
      status:'POSTED',category:'Transporte'}
  ];
  return {
    async item(id){return {id,status:'UPDATED',executionStatus:'SUCCESS'};},
    async allAccounts(){return {results:accounts,pages:1};},
    async bills(){return {results:[{id:'bill-41',dueDate:'2027-01-10',
      billClosingDate:'2026-12-31',totalAmount:21.99}],pages:1};},
    async transactions(id){return {results:id==='account-card-41'?creditTx:bankTx,pages:1};}
  };
}
async function runM2EFixture(db) {
  let factoryCalls=0;
  const remote=createMariaDbPluggyRemoteCollector({getClient:async({userId})=>{
    assert.equal(userId,41,'M2E_OWNER_41');factoryCalls++;return syntheticClient();
  }});
  const worker=createMariaDbPluggyWebhookWorker({persistence:db,collector:remote,
    clock:()=>new Date(NOW)});
  const result=await worker.processOne();
  assert.equal(result.status,'processed','M2E_WORKER_PROCESSED');
  assert.equal(result.runId!=null,true,'M2E_WORKER_RUN_ID');
  assert.equal(factoryCalls,1,'M2E_EXACTLY_ONE_REMOTE_COLLECT');
  assert.deepEqual(await worker.processOne(),{processed:false,reason:'empty'},'M2E_INBOX_DRAINED');
  assert.equal(factoryCalls,1,'M2E_NO_DUPLICATE_REPROCESS');
  const row=await db.queryOne(`SELECT processing_status,delivery_count,sync_requested,
    sync_performed,attempt_count,sync_run_id FROM pluggy_webhook_events WHERE event_id=?`,
  ['event-m2d-41']);
  assert.equal(row.processing_status,'processed');
  assert.equal(Number(row.delivery_count),2,'M2E_REDELIVERY_COUNT_PRESERVED');
  assert.equal(Number(row.attempt_count),1);
  assert.equal(Number(row.sync_requested),1);
  assert.equal(Number(row.sync_performed),1);
  assert.equal(String(row.sync_run_id),result.runId);
  const run=await db.queryOne(`SELECT status,trigger_kind FROM pluggy_sync_runs
    WHERE id=? AND user_id=? AND item_id=?`,[BigInt(result.runId),41,'item-demo-41']);
  assert.equal(run.status,'SUCCESS');
  assert.equal(run.trigger_kind,'webhook');
  const untouched=await db.queryOne(`SELECT COUNT(*) AS count FROM pluggy_webhook_events WHERE user_id=?`,[42]);
  assert.equal(Number(untouched.count),0,'M2E_USER_42_EVENTS_UNTOUCHED');
  return {webhookConsumer:true,queuedProcessed:true,webhookRunCommitted:true,
    syntheticCollector:true,duplicateBlocked:true,replayPreserved:true,userIsolation:true};
}
module.exports={runM2EFixture,syntheticClient};
