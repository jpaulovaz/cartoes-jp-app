'use strict';
// Runs only after M2-E, on 42 session TEMPORARY tables. All credentials,
// users, purchases and Pluggy responses are synthetic; no network calls.
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {encryptSecret}=require('../src/pluggy/crypto');
const {syntheticClient}=require('./mariadb-m2e-worker-fixture');
const {createMariaDbPluggyTrustedClientFactory}=require('../src/services/mariadbPluggyTrustedClient.service');
const {createMariaDbPluggyRemoteCollector}=require('../src/services/mariadbPluggyRemoteCollector.service');
const {createMariaDbPluggyScheduledSyncService}=require('../src/services/mariadbPluggyScheduledSync.service');
const {createMariaDbPluggyFinancialImportService}=require('../src/services/mariadbPluggyFinancialImport.service');
const NOW='2026-12-24T12:00:00.000Z';
async function runM2FFixture(db) {
  const env={PLUGGY_ENCRYPTION_KEY:crypto.randomBytes(32).toString('base64')};
  const encrypted=encryptSecret('fixture-secret-only',41,env);
  await db.execute(`UPDATE pluggy_credentials SET client_id=?,encrypted_secret=? WHERE user_id=41`,
    ['fixture-client-only',encrypted]);
  await db.execute(`INSERT INTO pluggy_import_policies
    (user_id,item_id,scope,mode,created_at,updated_at,activated_at,approved_at,approved_snapshot_at,approved_digest)
    SELECT 41,'item-demo-41','all','review',?, ?, ?, ?,last_success_at,?
    FROM pluggy_items WHERE user_id=41 AND item_id='item-demo-41'`,
    [NOW,NOW,NOW,NOW,'a'.repeat(64)]);
  let auth=0,api=0;
  const trusted=createMariaDbPluggyTrustedClientFactory({persistence:db,env,
    clientFactory:(cid,secret)=>{
      assert.equal(cid,'fixture-client-only');assert.equal(secret,'fixture-secret-only');
      const mock=syntheticClient();
      return {...mock,auth:async()=>{auth++;return true;},item:async (...a)=>{api++;return mock.item(...a);}};
    }});
  const collector=createMariaDbPluggyRemoteCollector({getClient:trusted.getClient});
  const scheduler=createMariaDbPluggyScheduledSyncService({persistence:db,collector,
    clock:()=>new Date(NOW)});
  const first=await scheduler.sweepOnce({limit:2});
  assert.equal(first.selected,1);
  assert.equal(first.processed,1);
  assert.equal(auth,1);assert.equal(api,1);
  const again=await scheduler.sweepOnce({limit:2});
  assert.equal(again.selected,0,'M2F_NEXT_SYNC_BLOCKS_REPEAT');
  const later=await db.queryOne(`SELECT next_sync_at FROM pluggy_items WHERE user_id=41 AND item_id='item-demo-41'`,[]);
  assert.equal(String(later.next_sync_at)>NOW,true);
  // A safe single import is exercised only after a previously approved
  // snapshot, explicit account mapping, owner classification and exact digest.
  const actual=await db.queryOne(`SELECT last_success_at FROM pluggy_items WHERE user_id=41 AND item_id='item-demo-41'`,[]);
  await db.execute(`UPDATE pluggy_import_policies SET approved_snapshot_at=? WHERE user_id=41 AND item_id='item-demo-41'`,
    [actual.last_success_at]);
  await db.execute(`INSERT INTO pluggy_account_links
    (user_id,item_id,account_id,card_id,updated_at)
    VALUES (41,'item-demo-41','account-card-41',401,?)`,[NOW]);
  await db.execute(`INSERT INTO pluggy_card_endings
    (user_id,item_id,account_id,last4,classification,person_id,updated_at)
    VALUES (41,'item-demo-41','account-card-41','4512','card',51,?)`,[NOW]);
  await db.execute(`INSERT INTO pluggy_transactions
    (user_id,item_id,account_id,transaction_id,transaction_date,description,
     amount_cents,type,status,operation_type,card_last4,forecast_month,category_name)
    VALUES (41,'item-demo-41','account-card-41','import-demo-41','2026-12-18',
     'Compra M2F ficticia',1234,'DEBIT','POSTED','PURCHASE','4512','2027-01','Mercado')`,[]);
  const importer=createMariaDbPluggyFinancialImportService({persistence:db,
    clock:()=>new Date(NOW)});
  const preview=await importer.inspect(41,'item-demo-41','account-card-41','import-demo-41');
  assert.equal(preview.eligible,true,'M2F_IMPORT_PREVIEW');
  assert.equal(preview.competence,'2027-01');
  await assert.rejects(importer.importOne({userId:41,itemId:'item-demo-41',
    accountId:'account-card-41',transactionId:'import-demo-41',expectedDigest:preview.digest}),
    /M2F_EXPLICIT_CONFIRMATION_REQUIRED/);
  const imported=await importer.importOne({userId:41,itemId:'item-demo-41',accountId:'account-card-41',
    transactionId:'import-demo-41',expectedDigest:preview.digest,confirmation:'IMPORTAR_COMPRA_UNICA'});
  assert.equal(imported.imported,true);
  assert.equal(imported.competence,'2027-01');
  const transaction=await db.queryOne(`SELECT t.amount_cents,t.purchase_category_id,pc.name,
    t.due_month,t.due_year FROM transactions t
    LEFT JOIN purchase_categories pc ON pc.id=t.purchase_category_id AND pc.user_id=t.user_id
    WHERE t.id=? AND t.user_id=41`,[imported.localId]);
  assert.equal(String(transaction.amount_cents),'1234');
  assert.equal(transaction.name,'Mercado');
  assert.equal(Number(transaction.due_month),1);assert.equal(Number(transaction.due_year),2027);
  const allocations=await db.queryOne(`SELECT COUNT(*) AS c,SUM(share_cents) AS cents
    FROM allocations WHERE user_id=41 AND transaction_id=?`,[imported.localId]);
  assert.equal(Number(allocations.c),1);assert.equal(String(allocations.cents),'1234');
  const foreign=await db.queryOne(`SELECT COUNT(*) AS c FROM pluggy_financial_links WHERE user_id=42`,[]);
  assert.equal(Number(foreign.c),0);
  assert.deepEqual(await importer.inspect(41,'item-demo-41','account-card-41','import-demo-41'),
    {eligible:false,reason:'EXISTING_LINK_REVIEW_REQUIRED'});
  return {realClientBridge:true,encryptedUserCredentials:true,manualTick:true,scheduledLease:true,
    noRepeat:true,exactImport:true,categoryFromTransaction:true,localDueMonth:true,
    selfAllocation:true,duplicateLinkBlocked:true,usersIsolated:true,
    // Independently read back from MariaDB after the scheduled tick so the
    // HTTP assertion never relies on the initial, already-consumed due date.
    nextSyncAt:String(later.next_sync_at)};
}
module.exports={runM2FFixture};
