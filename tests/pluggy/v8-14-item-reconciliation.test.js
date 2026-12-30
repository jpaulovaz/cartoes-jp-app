'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');const os=require('node:os');const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {migratePluggyL1}=require('../../src/pluggy/schema');
const {migratePluggyL2}=require('../../src/pluggy/schema-l2');
const {migratePluggyL3}=require('../../src/pluggy/schema-l3');
const {migratePluggyL4}=require('../../src/pluggy/schema-l4');
const {migratePluggyL5}=require('../../src/pluggy/schema-l5');
const {migratePluggyV56}=require('../../src/pluggy/schema-v56');
const {migrateBankAccountsV714}=require('../../src/bank-accounts/schema-v714');
const {migratePluggyV812}=require('../../src/pluggy/schema-v812');
const {migratePluggyV814}=require('../../src/pluggy/schema-v814');
const {createRepository}=require('../../src/pluggy/repository');
const {createItemIdReplacementService}=require('../../src/pluggy/item-id-replacement');
const {createItemIdReviewService}=require('../../src/pluggy/item-id-review-v814');
const {syncItem}=require('../../src/pluggy/collector');
const {createBankAccountsRepository}=require('../../src/repositories/bankAccounts.repository');
const OLD='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const NEW='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const NEW2='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const OLD_C='11111111-1111-4111-8111-111111111111';
const OLD_B='22222222-2222-4222-8222-222222222222';
const NEW_C='33333333-3333-4333-8333-333333333333';
const NEW_B='44444444-4444-4444-8444-444444444444';
const UID=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const metadata={owner:'João',type:'CREDIT',subtype:'CREDIT_CARD',name:'Cartão',number:'00001234',creditData:{brand:'VISA',status:'ACTIVE'}};
const card=(id)=>({...metadata,id});
const bank=(id)=>({id,owner:'João',type:'BANK',subtype:'CHECKING_ACCOUNT',name:'Conta',number:'00004321',bankData:{transferNumber:'00004321'}});
const item=id=>({id,status:'UPDATED',executionStatus:'SUCCESS',connector:{name:'MeuPluggy',id:11},lastUpdatedAt:'2026-12-30T12:00:00Z'});
const bill=(n,due='2027-01-12',totalAmount=100)=>({id:UID(n),dueDate:due,billClosingDate:'2027-01-05',totalAmount});
const tx=(n,accountId,date,amount,description,type='DEBIT')=>({id:UID(n),accountId,date,amount,description,type,status:'POSTED',creditCardMetadata:{cardNumber:'1234',billForecastDate:'2027-01'}});
function dbFixture(){
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT);INSERT INTO users VALUES (1,'João'),(2,'Outro');
 CREATE TABLE cards(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1,close_day INTEGER,due_day INTEGER,holiday_scope TEXT,brand TEXT,created_at TEXT);
 CREATE TABLE people(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1,status TEXT DEFAULT 'active');
 CREATE TABLE transactions(id INTEGER PRIMARY KEY,user_id INTEGER,import_id INTEGER,card_id INTEGER,txn_date TEXT,description TEXT,amount_cents INTEGER,card_number TEXT,raw_json TEXT,due_month INTEGER,due_year INTEGER,parent_txn_id INTEGER,recurring_rule_id INTEGER,purchase_category_id INTEGER,created_at TEXT);
 CREATE TABLE allocations(id INTEGER PRIMARY KEY,user_id INTEGER,transaction_id INTEGER,person_id INTEGER,share_cents INTEGER,created_at TEXT);
 CREATE TABLE closed_months(user_id INTEGER,month INTEGER,year INTEGER);
 CREATE TABLE person_payments(id INTEGER PRIMARY KEY,user_id INTEGER,person_id INTEGER,month INTEGER,year INTEGER,paid_cents INTEGER,created_at TEXT,updated_at TEXT);
 INSERT INTO cards VALUES(1,1,'Cartão',1,5,12,'','VISA','x');
 INSERT INTO people VALUES(1,1,'Contato',1,'active');`);
 db.transaction=fn=>{const run=begin=>(...args)=>{db.exec(begin);try{const r=fn(...args);db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};const deferred=run('BEGIN');deferred.immediate=run('BEGIN IMMEDIATE');return deferred;};
 migratePluggyL1(db);migratePluggyL2(db);migratePluggyL3(db);migratePluggyL4(db);migratePluggyL5(db);
 migratePluggyV56(db);migrateBankAccountsV714(db);migratePluggyV812(db);migratePluggyV814(db);
 const repo=createRepository(db);
 repo.addItem(1,OLD,item(OLD),[card(OLD_C),bank(OLD_B)]);
 // Snapshot from original connection: one unique purchase, two equal purchases,
 // one old purchase that the recreated consent will never return.
 const oldTx=[tx(1,OLD_C,'2026-12-28',100,'COMPRA UNICA'),
   tx(2,OLD_C,'2026-12-29',11.77,'DUPLICADA'),tx(3,OLD_C,'2026-12-29',11.77,'DUPLICADA'),
   tx(4,OLD_C,'2025-10-02',19,'HISTORICA')];
 const run=repo.beginRun(1,OLD);
 repo.commitSnapshot(1,OLD,run,item(OLD),[{account:card(OLD_C),bills:[bill(90),bill(91,'2025-12-12',10311.56)],transactions:oldTx}],1,[card(OLD_C),bank(OLD_B)]);
 for(const [idx,t] of oldTx.entries()){
   const local=idx+10;
   db.prepare(`INSERT INTO transactions(id,user_id,card_id,txn_date,description,amount_cents,card_number,due_month,due_year,created_at)
     VALUES(?,1,1,?,?,?,'1234',1,2027,'x')`).run(local,t.date,t.description,Math.round(t.amount*100));
   db.prepare(`INSERT INTO pluggy_financial_links(user_id,item_id,account_id,transaction_id,local_txn_id,state,bank_status,kind,source_digest,imported_at,updated_at)
     VALUES(1,?,?,?,?,?,'POSTED','purchase','digest','x','x')`).run(OLD,OLD_C,t.id,local,'active');
   db.prepare("INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(1,?,1,?,'x')")
     .run(local,Math.round(t.amount*100));
 }
 const banks=createBankAccountsRepository({db});
 const stamp=new Date().toISOString();
 banks.upsertAccount(1,OLD,{accountId:OLD_B,institutionName:'MeuPluggy',subtype:'CHECKING_ACCOUNT',name:'Conta',numberLast4:'4321',currencyCode:'BRL'});
 banks.setEnabled(1,OLD,OLD_B,true,stamp);
 banks.replaceTransactions(1,OLD,OLD_B,[{transactionId:UID(5),transactionDate:'2026-12-28T00:00:00.000Z',amountCents:300,
   type:'DEBIT',status:'POSTED',description:'BANCO UNICO'}]);
 banks.disableItem(1,OLD);
 db.prepare("UPDATE pluggy_items SET remote_status='DELETED',auto_sync_enabled=0,last_error='ITEM_DELETED_REMOTE' WHERE user_id=1 AND item_id=?").run(OLD);
 const remoteCredit=[tx(11,NEW_C,'2026-12-28',100,'COMPRA UNICA'),
   tx(12,NEW_C,'2026-12-29',11.77,'DUPLICADA'),tx(13,NEW_C,'2026-12-29',11.77,'DUPLICADA'),
   tx(14,NEW_C,'2026-12-30',9,'COMPRA SEM HISTORICO')];
 const remoteBank=[tx(21,NEW_B,'2026-12-28',3,'BANCO UNICO'),tx(23,NEW_B,'2026-12-30',5,'BANCO SEM HISTORICO')];
 const current={accounts:[card(NEW_C),bank(NEW_B)],credit:remoteCredit,bank:remoteBank,bills:[bill(98)]};
 const api={
  item:async id=>item(id),allAccounts:async()=>({results:current.accounts,pages:1}),
  bills:async acc=>({results:acc===NEW_C?current.bills:[],pages:1}),
  transactions:async acc=>({results:acc===NEW_C?current.credit:acc===NEW_B?current.bank:[],pages:1})
 };
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'acerttapay814-'));
 const changer=createItemIdReplacementService({db,repo,clientFactory:async()=>api,backupRoot:temp,
   backupFn:async filename=>fs.writeFileSync(filename,'dry-run-unit-backup')});
 const cleanup=()=>{db.close();fs.rmSync(temp,{force:true,recursive:true});};
 return {db,repo,banks,changer,api,current,cleanup};
}

test('8.14 migration is additive, idempotent, and no financial ID changes',()=>{
  const f=dbFixture();try{
    migratePluggyV814(f.db);migratePluggyV814(f.db);
    assert.equal(f.db.prepare('SELECT COUNT(*) n FROM transactions').get().n,4);
    assert.equal(f.db.prepare('SELECT COUNT(*) n FROM pluggy_financial_links').get().n,4);
    assert.equal(f.db.prepare('SELECT COUNT(*) n FROM pluggy_item_account_aliases').get().n,0);
  }finally{f.cleanup();}
});

test('recreated Item: maps unique, holds duplicate pairs, retains historical absence and bank opt-in',async()=>{
  const f=dbFixture();try{
    const before=f.changer.localEvidence(f.db,1,OLD).sha256;
    const p=await f.changer.preview(1,OLD,NEW);
    assert.equal(p.ok,true,JSON.stringify(p.blockers));
    assert.equal(p.review.accountsMapped,2);
    assert.equal(p.review.transactionsMapped,2); // one card + one bank
    assert.equal(p.review.billsMapped,1);
    assert.equal(p.review.quarantined,4); // two ambiguous + card unknown + bank unknown
    assert.equal(p.review.unmatchedHistorical,3); // duplicate pair and historic card + bank old is matched
    assert.equal(p.review.unmatchedHistoricalBills,1);
    assert.equal(f.changer.localEvidence(f.db,1,OLD).sha256,before);
    const backup=await f.changer.backup(1,OLD),changed=f.changer.commit(1,OLD,p,p,backup.path);
    assert.equal(changed.autoSyncEnabled,false);
    assert.equal(f.repo.getItem(1,OLD).remote_item_id,NEW);
    assert.equal(f.db.prepare('SELECT auto_sync_enabled FROM pluggy_items').get().auto_sync_enabled,0);
    assert.equal(f.db.prepare('SELECT enabled FROM pluggy_bank_accounts WHERE account_id=?').get(OLD_B).enabled,0);
    assert.equal(f.db.prepare('SELECT remote_present FROM pluggy_bank_accounts WHERE account_id=?').get(OLD_B).remote_present,1);
    assert.equal(f.db.prepare('SELECT COUNT(*) n FROM transactions').get().n,4);
    assert.equal(f.db.prepare('SELECT COUNT(*) n FROM allocations').get().n,4);
    assert.equal(f.db.prepare('SELECT COUNT(*) n FROM pluggy_financial_links').get().n,4);
    assert.equal(f.db.prepare('SELECT COUNT(*) n FROM pluggy_item_replacement_holds WHERE reviewed_at IS NULL').get().n,4);
    assert.equal(f.db.prepare('SELECT COUNT(*) n FROM pluggy_item_id_change_history').get().n,1);
    const bridge=f.repo.getRemoteBridge(1,OLD);
    assert.equal(bridge.localAccount(NEW_C),OLD_C);
    assert.equal(bridge.localAccount(NEW_B),OLD_B);
    assert.equal(bridge.localTransaction(NEW_C,UID(11)),UID(1));
    assert.equal(bridge.localBill(NEW_C,UID(98)),UID(90));
    assert.equal(bridge.held(NEW_C,UID(12)),true);
    assert.equal(bridge.held(NEW_C,UID(14)),true);
  }finally{f.cleanup();}
});

test('collector exposes old unmatched remote IDs to native review without changing local purchases or bills',async()=>{
  const f=dbFixture();try{
    const p=await f.changer.preview(1,OLD,NEW),backup=await f.changer.backup(1,OLD);
    f.changer.commit(1,OLD,p,p,backup.path);
    f.repo.privateCredentials=()=>({clientId:'fake',clientSecret:'fake'});
    const requested=[];
    const fetchImpl=async (url)=>{
      const u=new URL(url),p=u.pathname;requested.push(p+u.search);
      let result;
      if(p==='/auth')result={apiKey:'fake-key'};
      else if(p==='/items/'+NEW)result=item(NEW);
      else if(p==='/accounts')result={results:f.current.accounts,totalPages:1};
      else if(p==='/bills')result={results:f.current.bills,totalPages:1};
      else if(p==='/v2/transactions')result={results:f.current.credit,next:null};
      else if(p==='/identity')result={results:[]};
      else throw new Error('unexpected '+url);
      return {ok:true,json:async()=>result};
    };
    const result=await syncItem(f.repo,1,OLD,{fetchImpl});
    // 8.15: all four remote entries are retained in the ordinary snapshot;
    // only mapped UID(11) may have a local financial link. Unknown historic
    // entries are per-row review, not silently discarded.
    assert.equal(result.transactions,4);
    assert.equal(f.db.prepare('SELECT COUNT(*) n FROM pluggy_transactions WHERE user_id=1 AND item_id=?').get(OLD).n,7);
    assert.equal(f.db.prepare('SELECT COUNT(*) n FROM pluggy_bills WHERE user_id=1 AND item_id=?').get(OLD).n,2);
    assert.ok(f.db.prepare('SELECT 1 FROM pluggy_transactions WHERE transaction_id=? AND account_id=?').get(UID(1),OLD_C));
    assert.ok(f.db.prepare('SELECT 1 FROM pluggy_transactions WHERE transaction_id=? AND account_id=?').get(UID(4),OLD_C));
    assert.ok(f.db.prepare('SELECT 1 FROM pluggy_transactions WHERE transaction_id=?').get(UID(12)));
    assert.ok(f.db.prepare('SELECT 1 FROM pluggy_transactions WHERE transaction_id=?').get(UID(14)));
    assert.equal(f.db.prepare('SELECT COUNT(*) n FROM pluggy_financial_links').get().n,4);
    assert.equal(f.db.prepare('SELECT COUNT(*) n FROM transactions').get().n,4);
    assert.ok(requested.some(x=>x.includes('accountId='+NEW_C)));
    assert.equal(f.db.prepare('SELECT last_seen_run_id FROM pluggy_item_replacement_legacy WHERE kind=\'credit\' AND local_record_id=?').get(UID(1)).last_seen_run_id,result.runId);
    assert.equal(f.db.prepare('SELECT last_seen_run_id FROM pluggy_item_replacement_legacy WHERE kind=\'credit\' AND local_record_id=?').get(UID(4)).last_seen_run_id,null);
  }finally{f.cleanup();}
});

test('review is owner-scoped and decisions only affect remote hold eligibility',async()=>{
  const f=dbFixture();try{
    const p=await f.changer.preview(1,OLD,NEW),b=await f.changer.backup(1,OLD);f.changer.commit(1,OLD,p,p,b.path);
    // 8.14.4 requires the current local card association before a hold can be
    // confirmed as new. This test exercises the valid mapped-card path.
    f.db.prepare(`INSERT OR REPLACE INTO pluggy_account_links(user_id,item_id,account_id,card_id,updated_at)
      VALUES(1,?,?,1,'test')`).run(OLD,OLD_C);
    const review=createItemIdReviewService(f.db,f.repo);
    assert.equal(review.listPending(1,OLD).total,4);
    assert.throws(()=>review.listPending(2,OLD),/ITEM_NOT_FOUND/);
    assert.throws(()=>review.decide(1,OLD,NEW_C,UID(12),'independent','no'),/REVIEW_CONFIRM_REQUIRED/);
    assert.throws(()=>review.decide(1,OLD,NEW_C,UID(11),'independent','REVISADO'),/REVIEW_NOT_PENDING/);
    review.decide(1,OLD,NEW_C,UID(14),'independent','REVISADO');
    assert.equal(f.repo.getRemoteBridge(1,OLD).held(NEW_C,UID(14)),false);
    review.decide(1,OLD,NEW_C,UID(12),'ignored','REVISADO');
    assert.equal(f.repo.getRemoteBridge(1,OLD).held(NEW_C,UID(12)),true);
    assert.equal(f.db.prepare('SELECT COUNT(*) n FROM transactions').get().n,4);
  }finally{f.cleanup();}
});

test('ambiguous old linked installments are never arbitrarily mapped',async()=>{
  const f=dbFixture();try{
    const p=await f.changer.preview(1,OLD,NEW);
    const all=p.reconciliation.transactionAliases.filter(x=>x.kind==='credit').map(x=>x.localTransactionId);
    assert.deepEqual(all,[UID(1)]);
    assert.ok(p.reconciliation.holds.some(x=>x.remoteTransactionId===UID(12)&&x.reason==='AMBIGUOUS_HISTORY'));
    assert.ok(p.reconciliation.holds.some(x=>x.remoteTransactionId===UID(13)&&x.reason==='AMBIGUOUS_HISTORY'));
  }finally{f.cleanup();}
});

test('future transactions after cutover are eligible; old historical backfills stay on hold',async()=>{
  const f=dbFixture();try{
    const p=await f.changer.preview(1,OLD,NEW),b=await f.changer.backup(1,OLD);
    f.changer.commit(1,OLD,p,p,b.path);
    const bridge=f.repo.getRemoteBridge(1,OLD);
    assert.equal(bridge.holdReason(NEW_C,tx(30,NEW_C,'2027-01-03',19.15,'NOVA FUTURA')),null);
    assert.equal(bridge.holdReason(NEW_C,tx(31,NEW_C,'2026-12-28',100,'COMPRA UNICA')),'LATE_HISTORICAL_MATCH');
    assert.equal(bridge.holdReason(NEW_C,tx(32,NEW_C,'2026-12-26',25,'ANTIGA DESCONHECIDA')),'LATE_HISTORICAL_BACKFILL');
  }finally{f.cleanup();}
});

test('second replacement with another regenerated set of IDs keeps the local identity and rejects old webhook IDs',async()=>{
  const f=dbFixture();try{
    const first=await f.changer.preview(1,OLD,NEW),b1=await f.changer.backup(1,OLD);
    f.changer.commit(1,OLD,first,first,b1.path);
    const review=createItemIdReviewService(f.db,f.repo);
    for(const h of review.listPending(1,OLD).rows)review.decide(1,OLD,h.remote_account_id,h.remote_transaction_id,'ignored','REVISADO');
    const NC='55555555-5555-4555-8555-555555555555',NB='66666666-6666-4666-8666-666666666666';
    f.current.accounts=[card(NC),bank(NB)];
    f.current.credit=[tx(41,NC,'2026-12-28',100,'COMPRA UNICA'),
      tx(42,NC,'2026-12-29',11.77,'DUPLICADA'),tx(43,NC,'2026-12-29',11.77,'DUPLICADA')];
    f.current.bank=[tx(44,NB,'2026-12-28',3,'BANCO UNICO')];
    f.current.bills=[bill(45)];
    const second=await f.changer.preview(1,OLD,NEW2);
    assert.equal(second.ok,true,JSON.stringify(second.blockers));
    const b2=await f.changer.backup(1,OLD);f.changer.commit(1,OLD,second,second,b2.path);
    assert.equal(f.repo.getItem(1,OLD).remote_item_id,NEW2);
    assert.equal(f.db.prepare('SELECT COUNT(*) n FROM pluggy_item_id_change_history').get().n,2);
    assert.equal(f.repo.getRemoteBridge(1,OLD).localAccount(NC),OLD_C);
    assert.equal(f.repo.wasRetiredRemoteItem(1,NEW),true);
    assert.throws(()=>f.repo.addItem(1,NEW,item(NEW),[]),/ITEM_ALREADY_LINKED/);
    assert.equal(f.db.prepare('SELECT COUNT(*) n FROM transactions').get().n,4);
    assert.equal(f.db.prepare('SELECT COUNT(*) n FROM allocations').get().n,4);
  }finally{f.cleanup();}
});

test('explicit reactivation leaves uncertain historical holds in per-row review and preserves purchases',async()=>{
  const {createL5Service}=require('../../src/pluggy/sync-l5');
  const f=dbFixture();try{
    const p=await f.changer.preview(1,OLD,NEW),b=await f.changer.backup(1,OLD);
    f.changer.commit(1,OLD,p,p,b.path);
    const l5=createL5Service(f.db,{bankAccountService:{processSnapshot:async()=>({})}});
    // 8.15 deliberately removes the global hold; reactivation is opt-in.
    // Each unresolved historic transaction is still blocked from auto import.
    const resumed=l5.setItemAutoSync(1,OLD,true);
    assert.equal(resumed.auto_sync_enabled,1);
    assert.equal(f.db.prepare('SELECT replacement_review_required FROM pluggy_items').get().replacement_review_required,0);
    assert.equal(f.db.prepare('SELECT COUNT(*) n FROM transactions').get().n,4);
    assert.equal(f.db.prepare('SELECT COUNT(*) n FROM pluggy_item_replacement_holds WHERE reviewed_at IS NULL').get().n,4);
  }finally{f.cleanup();}
});

test('manual Verificar agora after replacement collects safely without financial writes until reactivation',async()=>{
  const {createL5Service}=require('../../src/pluggy/sync-l5');
  const f=dbFixture();try{
    const p=await f.changer.preview(1,OLD,NEW),b=await f.changer.backup(1,OLD);
    f.changer.commit(1,OLD,p,p,b.path);
    const env={PLUGGY_ENCRYPTION_KEY:Buffer.alloc(32,7).toString('base64')};
    f.repo.saveCredentials(1,'fictitious-client','fictitious-secret',env);
    const fetchImpl=async (url)=>{
      const u=new URL(url),key=u.pathname;
      let body;
      if(key==='/auth')body={apiKey:'fictitious-key'};
      else if(key==='/items/'+NEW)body=item(NEW);
      else if(key==='/accounts')body={results:f.current.accounts,totalPages:1};
      else if(key==='/bills')body={results:f.current.bills,totalPages:1};
      else if(key==='/v2/transactions')body={results:f.current.credit,next:null};
      else if(key==='/categories')body={results:[],totalPages:1};
      else if(key==='/identity')body={results:[]};
      else throw new Error('unexpected mock route '+key);
      return {ok:true,json:async()=>body};
    };
    const l5=createL5Service(f.db,{fetchImpl,env,bankAccountService:{processSnapshot:async()=>({synced:0})}});
    // Even the card closing/due days must not be changed during a staged check.
    f.db.prepare('UPDATE cards SET close_day=NULL,due_day=NULL WHERE id=1').run();
    const before=f.db.prepare('SELECT COUNT(*) AS n FROM transactions').get().n;
    const result=await l5.syncAndReconcile(1,OLD,{triggerKind:'manual'});
    assert.equal(result.financialWritesPaused,true);
    assert.equal(result.imported,0);
    const days=f.db.prepare('SELECT close_day,due_day FROM cards WHERE id=1').get();
    assert.equal(days.close_day,null);assert.equal(days.due_day,null);
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM transactions').get().n,before);
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM allocations').get().n,4);
    assert.equal(f.db.prepare('SELECT status FROM pluggy_sync_runs WHERE id=?').get(result.runId).status,'SUCCESS');
    const review=createItemIdReviewService(f.db,f.repo);
    for(const h of review.listPending(1,OLD).rows)review.decide(1,OLD,h.remote_account_id,h.remote_transaction_id,'ignored','REVISADO');
    assert.equal(f.repo.getItem(1,OLD).replacement_review_required,0);
    l5.setItemAutoSync(1,OLD,true);
    assert.equal(f.repo.getItem(1,OLD).auto_sync_enabled,1);
  }finally{f.cleanup();}
});

test('subsequent Item change with unchanged remote Account/Transaction IDs preserves reviewed holds and aliases',async()=>{
  const f=dbFixture();try{
    const p=await f.changer.preview(1,OLD,NEW),b=await f.changer.backup(1,OLD);
    f.changer.commit(1,OLD,p,p,b.path);
    const review=createItemIdReviewService(f.db,f.repo);
    for(const h of review.listPending(1,OLD).rows)review.decide(1,OLD,h.remote_account_id,h.remote_transaction_id,'ignored','REVISADO');
    const p2=await f.changer.preview(1,OLD,NEW2);
    assert.equal(p2.ok,true,JSON.stringify(p2.blockers));
    const b2=await f.changer.backup(1,OLD);
    f.changer.commit(1,OLD,p2,p2,b2.path);
    assert.equal(f.repo.getItem(1,OLD).remote_item_id,NEW2);
    assert.equal(f.repo.getItem(1,OLD).replacement_review_required,0);
    assert.equal(f.db.prepare('SELECT COUNT(*) n FROM pluggy_item_replacement_holds').get().n,4);
    assert.equal(f.db.prepare('SELECT COUNT(*) n FROM pluggy_item_account_aliases').get().n,2);
    assert.equal(f.db.prepare('SELECT COUNT(*) n FROM pluggy_item_id_change_history').get().n,2);
  }finally{f.cleanup();}
});
