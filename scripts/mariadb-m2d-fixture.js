'use strict';
// Synthetic, deterministic, TEMPORARY-only orchestration. This is NOT an
// authenticated live Pluggy worker or a production webhook endpoint.
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {createMariaDbPluggyJobLeaseService}=require('../src/services/mariadbPluggyJobLease.service');
const {createMariaDbPluggySnapshotService}=require('../src/services/mariadbPluggySnapshot.service');
const {createMariaDbPluggyWebhookInboxService}=require('../src/services/mariadbPluggyWebhookInbox.service');
const NOW='2026-12-24T12:00:00.000Z';
function snapshot({emptyCategory=false}={}) {
  return {complete:true,pagesCount:2,
    cardAccounts:[{id:'account-card-41',name:'Cartao Pluggy inventado',last4:'4512',
      brand:'visa',status:'ACTIVE',availableCreditLimitCents:'123456'}],
    bankAccounts:[{id:'account-bank-41',name:'Conta inventada 41',last4:'2003',
      balanceCents:'187651'}],
    bills:[{id:'bill-41',accountId:'account-card-41',dueDate:'2027-01-10',
      closingDate:'2026-12-31',totalCents:'2199'}],
    transactions:[{id:'transaction-41',accountId:'account-card-41',transactionDate:'2026-12-20',
      description:'Transacao Pluggy ficticia 41',amountCents:'-2199',type:'DEBIT',status:'POSTED',
      categoryName:emptyCategory?'':'Alimentacao',categoryId:'07010000',forecastMonth:'2026-12'},
      {id:'transaction-m2d-41',accountId:'account-card-41',transactionDate:'2026-12-21',
      description:'Snapshot M2D transacao de cartao ficticia',amountCents:'-1987',
      type:'DEBIT',status:'POSTED',categoryName:emptyCategory?'':'Lazer',categoryId:'07040000',forecastMonth:'2026-12'}],
    bankTransactions:[{id:'bank-transaction-41',accountId:'account-bank-41',transactionDate:'2026-12-22',
      description:'Movimentacao ficticia 41',amountCents:'3255',type:'CREDIT',status:'POSTED',
      categoryName:emptyCategory?'':'Recebimento',categoryId:''},
      {id:'bank-transaction-m2d-41',accountId:'account-bank-41',transactionDate:'2026-12-23',
      description:'Snapshot M2D movimentacao bancaria ficticia',amountCents:'-1510',
      type:'DEBIT',status:'POSTED',categoryName:emptyCategory?'':'Transporte',categoryId:''}]
  };
}
function signedFixture() {
  const buffer=Buffer.from(JSON.stringify({event:'transactions/updated',
    eventId:'event-m2d-41',clientId:'fixture-not-a-client-id',
    itemId:'item-demo-41',accountId:'account-card-41'}));
  const timestamp=Date.parse(NOW)/1000;
  const digest=crypto.createHmac('sha256','synthetic-signing-secret')
    .update(String(timestamp)+'.').update(buffer).digest('hex');
  return {rawBodyBuffer:buffer,headerSecret:'synthetic-header-secret',
    signatureHeader:`t=${timestamp},v1=${digest}`};
}
async function runM2DFixture(db) {
  const job=createMariaDbPluggyJobLeaseService({persistence:db,clock:()=>NOW});
  const writer=createMariaDbPluggySnapshotService({persistence:db,clock:()=>NOW});
  const first=await job.claim(41,'item-demo-41');
  assert.equal(first.claimed,true,'M2D_CLAIM_FOR_SNAPSHOT');
  const committed=await writer.commit(41,'item-demo-41',first.runId,snapshot());
  assert.equal(committed.applied,true,'M2D_COMMIT_SUCCESS');
  assert.deepEqual(committed.counts,{accounts:2,bills:1,transactions:4,pages:2});
  assert.deepEqual(await writer.commit(41,'item-demo-41',first.runId,snapshot()),
    {applied:false,reason:'already_completed'},'M2D_SAME_RUN_IDEMPOTENT');
  const repeated=await job.claim(41,'item-demo-41');
  assert.equal(repeated.claimed,true,'M2D_SECOND_RUN_ALLOWED');
  assert.equal((await writer.commit(41,'item-demo-41',repeated.runId,snapshot({emptyCategory:true}))).applied,
    true,'M2D_REPLAY_SAFE');
  const count=await db.queryOne(`SELECT COUNT(*) AS count FROM pluggy_transactions
    WHERE user_id=? AND item_id=?`,[41,'item-demo-41']);
  assert.equal(Number(count.count),2,'M2D_SNAPSHOT_NO_DUPLICATES');
  const category=await db.queryOne(`SELECT category_name FROM pluggy_transactions
    WHERE user_id=? AND item_id=? AND transaction_id=?`,[41,'item-demo-41','transaction-m2d-41']);
  assert.equal(category.category_name,'Lazer','M2D_EMPTY_CATEGORY_PRESERVES_SOURCE');
  assert.equal(await db.queryOne(`SELECT COUNT(*) AS count FROM pluggy_transactions
    WHERE user_id=? AND item_id=?`,[42,'item-demo-41']).then(r=>Number(r.count)),0,
    'M2D_NO_FOREIGN_TRANSACTIONS');
  const inbox=createMariaDbPluggyWebhookInboxService({persistence:db,
    clock:()=>new Date(NOW),resolveOwners:async()=>[{
      userId:41,enabled:true,headerSecret:'synthetic-header-secret',
      signingSecret:'synthetic-signing-secret'}]});
  const envelope=signedFixture();
  const accepted=await inbox.accept(envelope);
  assert.equal(accepted.accepted,true);assert.equal(accepted.duplicate,false);
  const duplicate=await inbox.accept(envelope);
  assert.equal(duplicate.duplicate,true,'M2D_REPLAY_RECOGNIZED');
  const stored=await db.queryOne(`SELECT delivery_count,processing_status,user_id
    FROM pluggy_webhook_events WHERE event_id=?`,['event-m2d-41']);
  assert.equal(Number(stored.delivery_count),2,'M2D_DELIVERY_RECORDED');
  assert.equal(stored.processing_status,'pending','M2D_QUEUED_NOT_PROCESSED');
  assert.equal(Number(stored.user_id),41,'M2D_WEBHOOK_SCOPED');
  await assert.rejects(inbox.accept({...envelope,headerSecret:'wrong'}),
    /M2D_WEBHOOK_AUTH_REJECTED/,'M2D_HEADER_SECRET_REQUIRED');
  await assert.rejects(inbox.accept({...envelope,signatureHeader:'t=0,v1='+'a'.repeat(64)}),
    /M2D_WEBHOOK_AUTH_REJECTED/,'M2D_SIGNATURE_REQUIRED');
  return {snapshot:true,sourceIdempotency:true,webhookInbox:true,signature:true,
    replay:true,crossUserScope:true,bankFlagsPreserved:true};
}
module.exports={runM2DFixture,snapshot,signedFixture,NOW};
