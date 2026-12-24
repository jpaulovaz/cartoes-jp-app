'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createMariaDbPluggySnapshotService,parseSnapshot,cents}=require('../../src/services/mariadbPluggySnapshot.service');
const {createMariaDbPluggyWebhookInboxService}=require('../../src/services/mariadbPluggyWebhookInbox.service');
const {snapshot,signedFixture,NOW}=require('../../scripts/mariadb-m2d-fixture');
const {TABLE,TEMPLATE,createWebhookShadow,dropWebhookShadow}=require('../../scripts/mariadb-m2d-webhook-shadow');
const {TABLES:M1,createTemporaryShadows}=require('../../scripts/mariadb-m1-integrated-http');
const {ADDITIONAL_TABLES:M2C,createPluggyShadows}=require('../../scripts/mariadb-m2c-pluggy-shadows');
function fakeDb({item=true,status='RUNNING',rejectAt=-1,run=true}={}) {
  const calls=[], commits=[];let executed=0;
  const database={engine:'mariadb',capabilities:{asyncTransactions:true},
    queryOne:async()=>null,queryAll:async()=>[],execute:async()=>{throw Error('OUTSIDE_WRITE');},
    withTransaction:async work=>{
      const pending=[];
      const tx={queryOne:async(sql,args)=>{
        calls.push({op:'select',sql,args});
        if(sql.includes('FROM pluggy_items'))return item?{item_id:'item-demo-41'}:null;
        if(sql.includes('FROM pluggy_sync_runs'))return run?{id:'123',status}:null;
        return null;
      },execute:async(sql,args)=>{
        executed++;calls.push({op:'write',sql,args});
        if(executed===rejectAt)throw Error('SQL_INJECTED_FAILURE');
        pending.push({sql,args});return {changes:1n};
      }};
      const result=await work(tx);
      commits.push(pending);
      return result;
    }};
  return {database,calls,commits};
}
test('M2-D validates complete snapshots and rejects numeric currency, unsafe IDs and partial batches before SQL',async()=>{
  const right=snapshot();assert.equal(parseSnapshot(right).transactions.length,2);
  assert.equal(cents('9223372036854775807'),9223372036854775807n);
  for(const bad of [1,12.34,Number.MAX_SAFE_INTEGER,'9223372036854775808','-9223372036854775808','1.20','01','','+1'])
    assert.throws(()=>cents(bad),/M2D_MONEY_CENTS_INVALID/);
  for(const invalid of [null,{}, {...right,complete:false},{...right,pagesCount:0},
    {...right,cardAccounts:[...right.cardAccounts,...right.cardAccounts]},
    {...right,transactions:[{...right.transactions[0],accountId:'foreign-bank-account'}]},
    {...right,bankTransactions:[{...right.bankTransactions[0],amountCents:123.56}]},
    {...right,bills:[{...right.bills[0],id:'../bad'}]}])assert.throws(()=>parseSnapshot(invalid));
  let connected=false;
  const db=fakeDb();db.database.withTransaction=async()=>{connected=true;};
  const svc=createMariaDbPluggySnapshotService({persistence:db.database});
  await assert.rejects(svc.commit(41,'item-demo-41',123,{...right,complete:false}));
  assert.equal(connected,false);
});
test('M2-D commits all five Pluggy domains atomically, without changing local financial/categories tables',async()=>{
  const state=fakeDb();
  const svc=createMariaDbPluggySnapshotService({persistence:state.database,clock:()=>NOW});
  assert.deepEqual(await svc.commit(41,'item-demo-41','123',snapshot()),
    {applied:true,counts:{accounts:2,bills:1,transactions:4,pages:2}});
  assert.equal(state.commits.length,1);
  assert.equal(state.calls.filter(v=>v.op==='write').length,9);
  for(const entry of state.calls.filter(v=>v.op==='write')) {
    assert.match(entry.sql,/^(INSERT INTO pluggy_|UPDATE pluggy_)/);
    assert.doesNotMatch(entry.sql,/\b(?:cards|transactions|purchase_categories|closed_months)\b(?!\s*\()/);
    assert.ok(entry.args[0]===41 || entry.sql.startsWith('UPDATE pluggy_'));
  }
  const txn=state.calls.find(v=>v.sql.startsWith('INSERT INTO pluggy_transactions'));
  assert.match(txn.sql,/ON DUPLICATE KEY UPDATE/);
  assert.match(txn.sql,/WHEN VALUES\(category_name\)<>'' THEN VALUES\(category_name\)/);
  assert.equal(typeof txn.args[6],'bigint');
  const bank=state.calls.find(v=>v.sql.startsWith('INSERT INTO pluggy_bank_accounts'));
  assert.doesNotMatch(bank.sql,/\benabled\s*=VALUES\(/);
  const bankTxn=state.calls.find(v=>v.sql.startsWith('INSERT INTO pluggy_bank_transactions'));
  assert.doesNotMatch(bankTxn.sql,/is_self_transfer|is_credit_card_payment|first_seen_at=VALUES/);
  const item=state.calls.find(v=>v.sql.startsWith('UPDATE pluggy_items'));
  assert.ok(item && item.args.slice(-2).join(':')==='41:item-demo-41');
});
test('M2-D checks item/run ownership and status before any SQL writes',async()=>{
  for(const opts of [{item:false},{run:false},{status:'FAILED'}]){
    const fake=fakeDb(opts),svc=createMariaDbPluggySnapshotService({persistence:fake.database,clock:()=>NOW});
    await assert.rejects(svc.commit(41,'item-demo-41',123,snapshot()));
    assert.equal(fake.calls.filter(x=>x.op==='write').length,0);
    assert.ok(fake.calls.every(x=>x.op==='select'&&x.sql.includes('FOR UPDATE')));
  }
  const fake=fakeDb({status:'SUCCESS'});
  const svc=createMariaDbPluggySnapshotService({persistence:fake.database,clock:()=>NOW});
  assert.deepEqual(await svc.commit(41,'item-demo-41',123,snapshot()),{applied:false,reason:'already_completed'});
  assert.equal(fake.calls.filter(x=>x.op==='write').length,0);
  await assert.rejects(svc.commit(9007199254740993n,'item-demo-41',123,snapshot()),/AUTH_ID_INVALID/);
  await assert.rejects(svc.commit(41,'item/foreign',123,snapshot()),/ITEM_ID_INVALID/);
});
test('M2-D injected SQL failure aborts pinned transaction and cannot mark run SUCCESS',async()=>{
  const fake=fakeDb({rejectAt:3});
  const svc=createMariaDbPluggySnapshotService({persistence:fake.database,clock:()=>NOW});
  await assert.rejects(svc.commit(41,'item-demo-41',123,snapshot()),/SQL_INJECTED_FAILURE/);
  assert.equal(fake.commits.length,0);
  assert.equal(fake.calls.filter(x=>x.op==='write').some(x=>x.sql.startsWith('UPDATE pluggy_sync_runs')),false);
});
function webhookDb(){
  const calls=[],events=new Map(),transactions=[];
  return {calls,events,transactions,database:{engine:'mariadb',capabilities:{asyncTransactions:true},
    queryOne:async()=>null,queryAll:async()=>[],execute:async()=>{throw Error('NO_ROOT_WRITE');},
    withTransaction:async work=>{
      let inserted;
      const tx={queryOne:async(sql,args)=>{
        calls.push({op:'read',sql,args});
        if(sql.includes('FROM pluggy_items'))return {item_id:'item-demo-41'};
        if(sql.includes('FROM pluggy_webhook_events'))return inserted;
        return null;
      },execute:async(sql,args)=>{
        calls.push({op:'write',sql,args});
        const key=args[0];
        if(events.has(key)){
          inserted={...events.get(key),delivery_count:events.get(key).delivery_count+1};
          return {changes:2n};
        }
        inserted={id:1n,event_id:key,user_id:args[3],client_id:args[2],
          item_id:args[4],event_name:args[1],delivery_count:1,processing_status:'pending'};
        return {changes:1n};
      }};
      const result=await work(tx);
      if(inserted)events.set(inserted.event_id,inserted);
      transactions.push(result);
      return result;
    }}};
}
test('M2-D webhook verifies signature and secret BEFORE SQL, stores only redacted metadata',async()=>{
  const f=webhookDb(),svc=createMariaDbPluggyWebhookInboxService({persistence:f.database,
    clock:()=>new Date(NOW),resolveOwners:async()=>[{
      userId:41,enabled:true,headerSecret:'synthetic-header-secret',signingSecret:'synthetic-signing-secret'}]});
  const envelope=signedFixture();
  await assert.rejects(svc.accept({...envelope,headerSecret:'wrong'}),/AUTH_REJECTED/);
  await assert.rejects(svc.accept({...envelope,signatureHeader:'t=0,v1='+'a'.repeat(64)}),/AUTH_REJECTED/);
  assert.equal(f.calls.length,0);
  assert.deepEqual(await svc.accept(envelope),{accepted:true,duplicate:false,processing:'queued',eventId:'event-m2d-41'});
  assert.deepEqual(await svc.accept(envelope),{accepted:true,duplicate:true,processing:'queued',eventId:'event-m2d-41'});
  assert.equal(f.events.get('event-m2d-41').delivery_count,2);
  const writes=f.calls.filter(x=>x.op==='write');
  assert.equal(writes.length,2);
  assert.ok(writes.every(v=>v.sql.startsWith('INSERT INTO pluggy_webhook_events')));
  assert.ok(writes.every(v=>!v.args.some(arg=>String(arg).includes('synthetic-signing-secret'))));
  const payload=JSON.parse(writes[0].args[7]);
  assert.deepEqual(Object.keys(payload),['event','eventId','clientId','itemId','accountId','triggeredBy']);
});
test('M2-D webhook rejects ambiguous ownership, foreign item, event-id collision, unauthenticated deliveries',async()=>{
  const envelope=signedFixture();
  const base={userId:41,enabled:true,headerSecret:'synthetic-header-secret',signingSecret:'synthetic-signing-secret'};
  const f=webhookDb();
  const duplicateOwner=createMariaDbPluggyWebhookInboxService({persistence:f.database,
    clock:()=>new Date(NOW),resolveOwners:async()=>[base,{...base,userId:42}]});
  await assert.rejects(duplicateOwner.accept(envelope),/AUTH_REJECTED/);
  assert.equal(f.calls.length,0);
  const malformed=createMariaDbPluggyWebhookInboxService({persistence:f.database,
    clock:()=>new Date(NOW),resolveOwners:async()=>[base]});
  await assert.rejects(malformed.accept({...envelope,rawBodyBuffer:Buffer.from('{x')}),/WEBHOOK_JSON_INVALID/);
  await assert.rejects(malformed.accept({...envelope,rawBodyBuffer:Buffer.alloc(20000)}),/BODY_INVALID/);
  assert.equal(f.calls.length,0);
  const foreign=webhookDb();foreign.database.withTransaction=async work=>work({
    queryOne:async()=>null,execute:async()=>{throw Error('MUST_NOT_WRITE');}});
  const svc=createMariaDbPluggyWebhookInboxService({persistence:foreign.database,
    clock:()=>new Date(NOW),resolveOwners:async()=>[base]});
  await assert.rejects(svc.accept(envelope),/ITEM_OWNER_INVALID/);
  const collision=webhookDb();collision.database.withTransaction=async work=>work({
    queryOne:async sql=>sql.includes('FROM pluggy_items')?{item_id:'item-demo-41'}:
      {user_id:42,client_id:'fixture-not-a-client-id',item_id:'item-demo-41',event_name:'transactions/updated',delivery_count:2},
    execute:async()=>({changes:2n})});
  const checker=createMariaDbPluggyWebhookInboxService({persistence:collision.database,
    clock:()=>new Date(NOW),resolveOwners:async()=>[base]});
  await assert.rejects(checker.accept(envelope),/WEBHOOK_EVENT_COLLISION/);
});
test('M2-D extra temporary shadow is unique, strictly scratch-only and cleaned after failure',async()=>{
  const alive=new Set(),baseCreated=[],templates=[],pluggyCreated=[],pluggyTemplates=[],journal={};
  const lease={query:async sql=>{
    const create=/^CREATE TEMPORARY TABLE `?([a-z][a-z0-9_]*)`?(?:\s|$)/.exec(sql);
    const drop=/^DROP TEMPORARY TABLE(?: IF EXISTS)? `?([a-z][a-z0-9_]*)`?(?:\s|$)/.exec(sql);
    if(create){if(alive.has(create[1]))throw Error('ER_TABLE_EXISTS_ERROR');alive.add(create[1]);}
    else if(drop)alive.delete(drop[1]);
    else throw Error('NON_TEMP_DDL');
  }};
  await createTemporaryShadows(lease,{created:baseCreated,templates});
  await createPluggyShadows(lease,{created:pluggyCreated,templates:pluggyTemplates,baseCreated});
  await createWebhookShadow(lease,journal,{baseCreated,pluggyCreated});
  assert.equal(baseCreated.length+pluggyCreated.length+1,39);
  assert.equal(new Set([...baseCreated,...pluggyCreated,TABLE]).size,39);
  assert.equal(alive.has(TABLE),true);
  await dropWebhookShadow(lease,journal);
  assert.equal(alive.has(TABLE),false);
  assert.equal(alive.has(TEMPLATE),false);
  const journalFail={};await assert.rejects(createWebhookShadow({query:async sql=>{
    if(sql.startsWith('CREATE TEMPORARY TABLE `pluggy_webhook_events`'))throw Error('INJECTED_FAILURE');
  }},journalFail,{baseCreated,pluggyCreated}),/INJECTED_FAILURE/);
  assert.equal(Boolean(journalFail.table),false);
  assert.equal(journalFail.template,true);
  await dropWebhookShadow(lease,journalFail);
  const source=fs.readFileSync(path.resolve(__dirname,'../../scripts/mariadb-m2-operational-web.js'),'utf8');
  assert.match(source,/temporaryTablesPlanned:TABLES.length\+PLUGGY_ADDITIONAL_TABLES.length\+M2F_EXTRA.length\+2/);
  assert.match(source,/M2D_OPERATIONAL_SNAPSHOT_INBOX_PASS/);
  assert.doesNotMatch(source,/connectPluggyClient\(|api\.pluggy/);
});
