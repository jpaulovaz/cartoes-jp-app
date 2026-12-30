'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRepository } = require('../../src/pluggy/repository');
const { migratePluggyV812 } = require('../../src/pluggy/schema-v812');
const {migratePluggyV814}=require('../../src/pluggy/schema-v814');
const { createItemIdReplacementService } = require('../../src/pluggy/item-id-replacement');
const { createPluggyWebhookRepository } = require('../../src/repositories/pluggyWebhook.repository');
const { createPluggyItemLifecycleService } = require('../../src/services/pluggyItemLifecycle.service');

const OLD='11111111-1111-4111-8111-111111111111';
const NEW='22222222-2222-4222-8222-222222222222';
const ACCOUNT='33333333-3333-4333-8333-333333333333';
const TRANS='44444444-4444-4444-8444-444444444444';
const BILL='55555555-5555-4555-8555-555555555555';
const STAMP='2026-12-28T00:00:00.000Z';
function database(storage=':memory:'){
  let db;
  try { const Better=require('better-sqlite3'); db=new Better(storage); }
  catch(_){
    const {DatabaseSync}=require('node:sqlite');db=new DatabaseSync(storage);
    db.transaction=callback=>{
      const immediate=()=>{
        db.exec('BEGIN IMMEDIATE');
        try{const out=callback();db.exec('COMMIT');return out;}
        catch(err){db.exec('ROLLBACK');throw err;}
      };
      // Only used as a fixture adapter; production uses better-sqlite3.
      const deferred=()=>{
        db.exec('BEGIN');
        try{const out=callback();db.exec('COMMIT');return out;}
        catch(err){db.exec('ROLLBACK');throw err;}
      };
      deferred.immediate=immediate;
      return deferred;
    };
  }
  if(storage!==':memory:')db.exec('PRAGMA journal_mode=WAL;');
  db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT);
    INSERT INTO users VALUES (1,'João'), (2,'Outro');
    CREATE TABLE pluggy_items (
      user_id INTEGER NOT NULL, item_id TEXT NOT NULL, label TEXT NOT NULL DEFAULT '',
      connector_name TEXT NOT NULL DEFAULT '',institution_name TEXT NOT NULL DEFAULT '',institution_custom_name TEXT DEFAULT '',owner_name TEXT NOT NULL DEFAULT '',
      connector_image_url TEXT NOT NULL DEFAULT '',remote_status TEXT NOT NULL DEFAULT '',
      execution_status TEXT NOT NULL DEFAULT '',consent_expires_at TEXT,remote_updated_at TEXT,last_checked_at TEXT,last_error TEXT,
      created_at TEXT NOT NULL,updated_at TEXT NOT NULL,
      auto_sync_enabled INTEGER NOT NULL DEFAULT 1, next_sync_at TEXT,
      PRIMARY KEY(user_id,item_id)
    );
    CREATE TABLE pluggy_accounts (user_id INTEGER,item_id TEXT,account_id TEXT,name TEXT,last4 TEXT,brand TEXT,PRIMARY KEY(user_id,item_id,account_id));
    CREATE TABLE pluggy_transactions (user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,transaction_date TEXT,description TEXT,amount_cents INTEGER,PRIMARY KEY(user_id,item_id,account_id,transaction_id));
    CREATE TABLE pluggy_bills (user_id INTEGER,item_id TEXT,account_id TEXT,bill_id TEXT,PRIMARY KEY(user_id,item_id,account_id,bill_id));
    CREATE TABLE pluggy_financial_links (user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,local_txn_id INTEGER,state TEXT,PRIMARY KEY(user_id,item_id,account_id,transaction_id));
    CREATE TABLE background_jobs (user_id INTEGER,scope_key TEXT,status TEXT);
    CREATE TABLE pluggy_sync_runs (user_id INTEGER,item_id TEXT,status TEXT);
    CREATE TABLE pluggy_bank_accounts (user_id INTEGER,item_id TEXT,account_id TEXT,enabled INTEGER,number_last4 TEXT,PRIMARY KEY(user_id,item_id,account_id));
    CREATE TABLE pluggy_bank_transactions (user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,transaction_date TEXT,amount_cents INTEGER,PRIMARY KEY(user_id,item_id,account_id,transaction_id));
    CREATE TABLE purchase_share_pluggy_rules (owner_user_id INTEGER,item_id TEXT,account_id TEXT,status TEXT);
    INSERT INTO pluggy_items(user_id,item_id,label,connector_name,institution_name,owner_name,remote_status,execution_status,created_at,updated_at)
      VALUES(1,'${OLD}','Banco Demo','Demo Banco','Banco Demo','João','UPDATED','SUCCESS','${STAMP}','${STAMP}');
    INSERT INTO pluggy_accounts VALUES(1,'${OLD}','${ACCOUNT}','Cartão', '1234', 'VISA');
    INSERT INTO pluggy_transactions VALUES(1,'${OLD}','${ACCOUNT}','${TRANS}','2026-12-28','Compra',10000);
    INSERT INTO pluggy_bills VALUES(1,'${OLD}','${ACCOUNT}','${BILL}');
    INSERT INTO pluggy_financial_links VALUES(1,'${OLD}','${ACCOUNT}','${TRANS}',123,'active');
    INSERT INTO purchase_share_pluggy_rules VALUES(1,'${OLD}','${ACCOUNT}','active');
  `);
  migratePluggyV812(db);
  migratePluggyV814(db);
  return db;
}
function fakeClient({connector='Demo Banco',owner='João',accountId=ACCOUNT,transId=TRANS,billId=BILL,
  transactionAmount=100,ready=true}={}){
  const a={id:accountId,type:'CREDIT',subtype:'CREDIT_CARD',name:'Cartão',number:'00001234',owner};
  const item=id=>({id,status:ready?'UPDATED':'WAITING_USER_INPUT',executionStatus:'SUCCESS',
    connector:{id:123,name:connector},clientUserId:'user-1',lastUpdatedAt:STAMP});
  return {
    item:async id=>item(id),
    allAccounts:async()=>({results:[a],pages:1}),
    bills:async()=>({results:[{id:billId,dueDate:'2027-01-10',totalAmount:100}],pages:1}),
    transactions:async()=>({results:[{id:transId,accountId,date:'2026-12-28',amount:transactionAmount,description:'Compra'}],pages:1})
  };
}
function fixture(options={}){
  const db=database(),repo=createRepository(db);
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'acerttapay-itemid-'));
  const service=createItemIdReplacementService({db,repo,clientFactory:async()=>fakeClient(options),
    backupRoot:temp,backupFn:async file=>fs.writeFileSync(file,'unit-test-backup-placeholder')});
  return {db,repo,service,temp,clean(){db.close();fs.rmSync(temp,{recursive:true,force:true});}};
}

// All comparisons use fictitious accounts. No live API, real bank or user data.
test('safe preview is read-only; commit switches remote ID, keeps financial/share keys and audit',async()=>{
  const x=fixture();try{
    const before=x.service.localEvidence(x.db,1,OLD);
    const plan=await x.service.preview(1,OLD,NEW);
    assert.equal(plan.ok,true,JSON.stringify(plan.blockers));
    assert.equal(plan.accountsVerified,1);assert.equal(plan.transactionsVerified,1);
    assert.deepEqual(x.service.localEvidence(x.db,1,OLD),before);
    const backup=await x.service.backup(1,OLD);
    const result=x.service.commit(1,OLD,plan,plan,backup.path);
    assert.equal(result.newRemoteItemId,NEW);
    assert.equal(x.repo.getItem(1,OLD).remote_item_id,NEW);
    assert.equal(x.repo.findCurrentItemByRemoteId(1,NEW).item_id,OLD);
    assert.equal(x.repo.findCurrentItemByRemoteId(1,OLD),undefined);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM pluggy_financial_links WHERE item_id=? AND local_txn_id=123').get(OLD).n,1);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM purchase_share_pluggy_rules WHERE item_id=?').get(OLD).n,1);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM pluggy_transactions WHERE item_id=?').get(OLD).n,1);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM pluggy_item_id_change_history').get().n,1);
    assert.ok(fs.existsSync(backup.path));
  }finally{x.clean();}
});

test('changed account ID with matching account evidence may map without changing local keys',async()=>{
  const x=fixture({accountId:'66666666-6666-4666-8666-666666666666'});
  try{
    const plan=await x.service.preview(1,OLD,NEW);
    assert.equal(plan.ok,true,JSON.stringify(plan.blockers));
    assert.equal(plan.reconciliation.accountAliases[0].localAccountId,ACCOUNT);
    const backup=await x.service.backup(1,OLD);
    x.service.commit(1,OLD,plan,plan,backup.path);
    assert.equal(x.db.prepare('SELECT account_id FROM pluggy_financial_links').get().account_id,ACCOUNT);
  }finally{x.clean();}
});
test('changed transaction IDs are mapped only when financial signature is unique',async()=>{
  const remoteId='77777777-7777-4777-8777-777777777777';
  const x=fixture({transId:remoteId});
  try{
    const plan=await x.service.preview(1,OLD,NEW);
    assert.equal(plan.ok,true);assert.equal(plan.reconciliation.transactionAliases.length,1);
    const backup=await x.service.backup(1,OLD);
    x.service.commit(1,OLD,plan,plan,backup.path);
    assert.equal(x.repo.getRemoteBridge(1,OLD).localTransaction(ACCOUNT,remoteId),TRANS);
  }finally{x.clean();}
});
test('mismatched connector or owner is blocked',async()=>{
  for(const options of [{connector:'Outro Banco'},{owner:'Outra Pessoa'}]){
    const x=fixture(options);try{const plan=await x.service.preview(1,OLD,NEW);assert.equal(plan.ok,false);assert.ok(plan.blockers.some(x=>['OWNER_MISMATCH','CONNECTOR_MISMATCH'].includes(x.code)));}finally{x.clean();}
  }
});
test('pending remote synchronization blocks preview',async()=>{
  const x=fixture();try{x.db.prepare('INSERT INTO background_jobs VALUES (?,?,?)').run(1,`pluggy:1:${OLD}`,'queued');
    const plan=await x.service.preview(1,OLD,NEW);assert.equal(plan.ok,false);assert.ok(plan.blockers.some(b=>b.code==='ACTIVE_OPERATION'));
  }finally{x.clean();}
});
test('concurrent financial change between preview and commit fails closed',async()=>{
  const x=fixture();try{
    const plan=await x.service.preview(1,OLD,NEW);
    x.db.prepare('UPDATE pluggy_transactions SET amount_cents=15000 WHERE item_id=?').run(OLD);
    const backup=await x.service.backup(1,OLD);
    assert.throws(()=>x.service.commit(1,OLD,plan,plan,backup.path),/PREVIEW_STALE/);
    assert.equal(x.repo.getItem(1,OLD).remote_item_id,null);
  }finally{x.clean();}
});
test('SQLite rolls back item switch if change history insert fails',async()=>{
  const x=fixture();try{
    const plan=await x.service.preview(1,OLD,NEW);
    const backup=await x.service.backup(1,OLD);
    x.db.exec(`CREATE TRIGGER test_block_history BEFORE INSERT ON pluggy_item_id_change_history BEGIN SELECT RAISE(ABORT,'BLOCK'); END`);
    assert.throws(()=>x.service.commit(1,OLD,plan,plan,backup.path));
    assert.equal(x.repo.getItem(1,OLD).remote_item_id,null);
  }finally{x.clean();}
});
test('remote item already claimed by another user is blocked',async()=>{
  const x=fixture();try{
    x.db.prepare(`INSERT INTO pluggy_items(user_id,item_id,label,created_at,updated_at) VALUES (?,?,?,?,?)`)
      .run(2,NEW,'Outra pessoa',STAMP,STAMP);
    const plan=await x.service.preview(1,OLD,NEW);
    assert.equal(plan.ok,false);assert.ok(plan.blockers.some(x=>x.code==='ITEM_CONFLICT'));
  }finally{x.clean();}
});
test('webhook repository resolves only current remote ID to stable local ID',()=>{
  const x=fixture();try{
    x.db.exec(`CREATE TABLE pluggy_credentials (user_id INTEGER,client_id TEXT,enabled INTEGER);
      CREATE TABLE pluggy_import_policies(user_id INTEGER,item_id TEXT,mode TEXT,activated_at TEXT);
      INSERT INTO pluggy_credentials VALUES (1,'client',1);
      INSERT INTO pluggy_import_policies VALUES (1,'${OLD}','auto','${STAMP}');

    `);
    require('../../src/pluggy/schema-v713').migratePluggyV713(x.db);
    x.db.prepare('UPDATE pluggy_items SET remote_item_id=? WHERE user_id=1 AND item_id=?').run(NEW,OLD);
    const r=createPluggyWebhookRepository({db:x.db});
    assert.equal(r.getSyncEligibility(1,NEW).item_id,OLD);
    assert.equal(r.getSyncEligibility(1,OLD),null);
    assert.equal(r.findItemOwners('client',NEW)[0].item_id,OLD);
    assert.equal(r.findItemOwners('client',OLD).length,0);
  }finally{x.clean();}
});
test('stale item/deleted webhook cannot deactivate replaced local Item',()=>{
  const x=fixture();try{
    x.db.prepare('UPDATE pluggy_items SET remote_item_id=? WHERE user_id=1 AND item_id=?').run(NEW,OLD);
    const lifecycle=createPluggyItemLifecycleService({db:x.db,repository:x.repo,
      bankAccountService:{handleItemRemoved(){throw new Error('must not remove');}}});
    assert.equal(lifecycle.handleDeleted({userId:1,itemId:OLD}).action,'not_registered');
    assert.equal(x.repo.getItem(1,OLD).remote_status,'UPDATED');
  }finally{x.clean();}
});

test('collector requests replacement remote Item but persists under stable local Item ID',async()=>{
  const {syncItem}=require('../../src/pluggy/collector');
  const requests=[];
  const mockFetch=async (url,options={})=>{
    const u=new URL(url),key=u.pathname+u.search;
    requests.push(key);
    let payload;
    if(u.pathname==='/auth')payload={apiKey:'test-key'};
    else if(u.pathname==='/items/'+NEW)payload={id:NEW,status:'UPDATED',executionStatus:'SUCCESS',connector:{name:'Demo Banco'}};
    else if(u.pathname==='/accounts'&&u.searchParams.get('itemId')===NEW)payload={results:[],totalPages:1};
    else if(u.pathname==='/identity')payload={results:[]};
    else throw new Error('Unexpected API path: '+key);
    return {ok:true,json:async()=>payload};
  };
  let snapshot=null;
  const repo={
    getItem:(_user,id)=>id===OLD?{item_id:OLD,remote_item_id:NEW}:null,
    privateCredentials:()=>({clientId:'fake',clientSecret:'fake'}),
    beginRun:()=>12,
    commitSnapshot:(userId,itemId)=>{snapshot={userId,itemId};return {accounts:0,bills:0,transactions:0};},
    failRun:()=>{throw new Error('Unexpected failure');}
  };
  await syncItem(repo,1,OLD,{fetchImpl:mockFetch});
  assert.ok(requests.includes('/items/'+NEW));
  assert.ok(requests.some(x=>x.includes('itemId='+NEW)));
  assert.deepEqual(snapshot,{userId:1,itemId:OLD});
});

test('v8.12 migration is additive and idempotent',()=>{
  const x=fixture();try{
    const before=x.db.prepare('SELECT COUNT(*) n FROM pluggy_items').get().n;
    migratePluggyV812(x.db);
    migratePluggyV812(x.db);
    const cols=x.db.prepare('PRAGMA table_info(pluggy_items)').all().map(r=>r.name);
    assert.ok(cols.includes('remote_item_id'));
    assert.ok(cols.includes('remote_item_changed_at'));
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM pluggy_items').get().n,before);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM pluggy_item_id_change_history').get().n,0);
  }finally{x.clean();}
});

test('missing date from new remote transaction cannot validate a dated old transaction',async()=>{
  const x=fixture();try{
    const original=x.service; // factory uses a remote client with a missing date
    const svc=createItemIdReplacementService({db:x.db,repo:x.repo,clientFactory:async()=>({
      ...fakeClient(),
      transactions:async()=>({results:[{id:TRANS,accountId:ACCOUNT,amount:100}],pages:1})
    }),backupFn:async file=>fs.writeFileSync(file,'test')});
    const plan=await svc.preview(1,OLD,NEW);
    assert.equal(plan.ok,true);
    assert.equal(plan.review.quarantined,1);
    assert.equal(plan.transactionsVerified,0);
  }finally{x.clean();}
});

test('retired remote Item cannot be re-registered after it was replaced',async()=>{
  const x=fixture();try{
    x.db.prepare('UPDATE pluggy_items SET remote_item_id=? WHERE user_id=1 AND item_id=?').run(NEW,OLD);
    assert.throws(()=>x.repo.addItem(1,OLD,{id:OLD,status:'UPDATED',executionStatus:'SUCCESS'},[]),/ITEM_ALREADY_LINKED/);
    const lifecycle=createPluggyItemLifecycleService({db:x.db,repository:x.repo,
      registerItem:async()=>{throw new Error('Retired ID should not be registered');}});
    const retired=await lifecycle.handleCreated({userId:1,itemId:OLD,autoSync:true});
    assert.equal(retired.action,'ignored_retired_item');
    assert.equal(x.repo.getItem(1,OLD).remote_item_id,NEW);
  }finally{x.clean();}
});

// The original 8.14.1 implementation used BEGIN (DEFERRED): an unrelated
// concurrent write after the first SELECT invalidated its WAL snapshot and
// raised SQLITE_BUSY_SNAPSHOT when the Item UPDATE started. The real commit
// must reserve the writer lock before accessing any local evidence.
test('WAL: commit reserves the writer lock before the first read (no SQLITE_BUSY_SNAPSHOT)',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'acerttapay-itemid-wal-'));
  const filename=path.join(dir,'shared.sqlite');
  const db=database(filename);
  let writer;
  try {
    try{writer=new (require('better-sqlite3'))(filename);}catch(_){writer=new (require('node:sqlite').DatabaseSync)(filename);}
    writer.exec('PRAGMA busy_timeout=0;');
    db.exec('CREATE TABLE unrelated_updates(id INTEGER PRIMARY KEY, note TEXT);');
    const repo=createRepository(db),originalGetItem=repo.getItem;
    let trigger=false,concurrentResult='not-called';
    repo.getItem=(...args)=>{
      const item=originalGetItem(...args); // Establishes a read snapshot with DEFERRED.
      if(trigger){
        trigger=false;
        try{
          writer.prepare('INSERT INTO unrelated_updates(note) VALUES (?)').run('different-user-update');
          concurrentResult='writer-succeeded';
        }catch(e){
          assert.match(String(e.code||'')+' '+String(e.message||''),/SQLITE_BUSY|database is locked/i);
          concurrentResult='writer-blocked';
        }
      }
      return item;
    };
    const service=createItemIdReplacementService({db,repo,clientFactory:async()=>fakeClient(),
      backupRoot:dir,backupFn:async file=>fs.writeFileSync(file,'fixture-backup')});
    const plan=await service.preview(1,OLD,NEW);
    assert.equal(plan.ok,true,JSON.stringify(plan.blockers));
    const backup=await service.backup(1,OLD);
    trigger=true;
    service.commit(1,OLD,plan,plan,backup.path);
    assert.equal(concurrentResult,'writer-blocked');
    assert.equal(repo.getItem(1,OLD).remote_item_id,NEW);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM pluggy_item_id_change_history').get().n,1);
    writer.prepare('INSERT INTO unrelated_updates(note) VALUES (?)').run('after-commit');
    assert.equal(db.prepare('SELECT COUNT(*) n FROM unrelated_updates').get().n,1);
  }finally{
    writer?.close(); db.close(); fs.rmSync(dir,{recursive:true,force:true});
  }
});
