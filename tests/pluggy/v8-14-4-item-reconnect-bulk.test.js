'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {createItemIdReviewService}=require('../../src/pluggy/item-id-review-v814');
const OLD='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ACCOUNT='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const LOCAL='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const ID=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
function fixture(){
  const db=new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE pluggy_items(user_id INTEGER,item_id TEXT,remote_item_id TEXT,replacement_review_required INTEGER,auto_sync_enabled INTEGER);
    CREATE TABLE pluggy_item_replacement_holds(user_id INTEGER,local_item_id TEXT,remote_account_id TEXT,
      remote_transaction_id TEXT,kind TEXT,reason TEXT,transaction_date TEXT,amount_cents INTEGER,
      description TEXT,status TEXT,reviewed_at TEXT,review_decision TEXT,
      PRIMARY KEY(user_id,local_item_id,remote_account_id,remote_transaction_id));
    CREATE TABLE pluggy_item_account_aliases(user_id INTEGER,local_item_id TEXT,remote_account_id TEXT,local_account_id TEXT,kind TEXT);
    CREATE TABLE pluggy_account_links(user_id INTEGER,item_id TEXT,account_id TEXT,card_id INTEGER);
    CREATE TABLE cards(id INTEGER,user_id INTEGER,name TEXT,active INTEGER);
    CREATE TABLE transactions(id INTEGER,user_id INTEGER,card_id INTEGER,txn_date TEXT,description TEXT,amount_cents INTEGER,
      due_month INTEGER,due_year INTEGER,import_id INTEGER,parent_txn_id INTEGER);
    CREATE TABLE pluggy_financial_links(user_id INTEGER,local_txn_id INTEGER,state TEXT);
    CREATE TABLE pluggy_item_transaction_aliases(user_id INTEGER,local_item_id TEXT,remote_account_id TEXT,remote_transaction_id TEXT);
    CREATE TABLE allocations(user_id INTEGER,transaction_id INTEGER,share_cents INTEGER);
    INSERT INTO cards VALUES(10,1,'Cartão local',1);
    INSERT INTO cards VALUES(20,2,'Cartão alheio',1);
    INSERT INTO transactions VALUES(300,1,10,'2026-12-30','COMPRA MANUAL',1099,1,2027,NULL,NULL);
    INSERT INTO transactions VALUES(301,1,10,'2026-12-29','COMPRA PARCELADA (02/04)',11977,1,2027,NULL,299);
    INSERT INTO allocations VALUES(1,300,1099);
    INSERT INTO transactions VALUES(400,2,20,'2026-12-31','OUTRA PESSOA',8790,1,2027,NULL,NULL);`);
  db.prepare('INSERT INTO pluggy_items VALUES(?,?,?,?,?)').run(1,OLD,'dddddddd-dddd-4ddd-8ddd-dddddddddddd',1,0);
  db.prepare('INSERT INTO pluggy_item_account_aliases VALUES(?,?,?,?,?)').run(1,OLD,ACCOUNT,LOCAL,'credit');
  db.prepare('INSERT INTO pluggy_account_links VALUES(?,?,?,?)').run(1,OLD,LOCAL,10);
  const insert=db.prepare(`INSERT INTO pluggy_item_replacement_holds
    (user_id,local_item_id,remote_account_id,remote_transaction_id,kind,reason,transaction_date,amount_cents,description,status)
    VALUES(?,?,?,?,?,?,?,?,?,?)`);
  function hold(n,amount,description,reason='UNMATCHED_AT_REPLACEMENT',date='2026-12-30'){
    insert.run(1,OLD,ACCOUNT,ID(n),'credit',reason,date,amount,description,'POSTED');
  }
  hold(1,1099,'COMPRA MANUAL'); // Exact manual transaction, previously shown as no-old-match.
  hold(2,8790,'OUTRA PESSOA'); // Must not leak user 2 or block unrelated new purchase.
  hold(3,11977,'COMPRA PARCELADA','AMBIGUOUS_HISTORY','2026-12-29');
  hold(4,2500,'COMPRA NOVA');
  function tx(fn){return db.transaction=(func)=>{const run=mode=>(...args)=>{
    db.exec(mode);try{const r=func(...args);db.exec('COMMIT');return r;}
    catch(e){db.exec('ROLLBACK');throw e;}
  };const deferred=run('BEGIN');deferred.immediate=run('BEGIN IMMEDIATE');return deferred;};}
  tx();
  const review=createItemIdReviewService(db,{});
  const list=()=>review.listPending(1,OLD,{limit:40});
  const decide=(data,decision,scope,entries=[])=>review.decideBatch(1,OLD,
    {decision,scope,entries,confirm:'yes',expectedDigest:data.digest});
  return {db,review,list,decide,hold,close:()=>db.close()};
}
test('review classifies manual, unrelated user, ambiguous installment and genuinely unmatched without changing money',()=>{
  const f=fixture();try{
    const data=f.list();assert.deepEqual(data.summary,{total:4,clear:2,existing:1,ambiguous:1,capped:false});
    const man=data.rows.find(r=>r.remote_transaction_id===ID(1));
    assert.equal(man.group,'existing');assert.equal(man.can_confirm_new,false);
    assert.equal(man.candidates[0].origin,'manual');assert.equal(man.candidates[0].competence,'01/2027');
    assert.ok(!data.rows.some(r=>r.candidates.some(c=>c.id===400)));
    assert.equal(data.rows.find(r=>r.remote_transaction_id===ID(3)).group,'ambiguous');
    assert.equal(f.db.prepare('SELECT SUM(share_cents) s FROM allocations').get().s,1099);
  }finally{f.close();}
});
test('safe new all skips manual and ambiguous; never auto-imports, auto-sync stays off',()=>{
  const f=fixture();try{
    const d=f.list(),result=f.decide(d,'independent','clear');
    assert.equal(result.processed,2);assert.equal(result.pending,2);
    assert.equal(f.db.prepare("SELECT COUNT(*) n FROM pluggy_item_replacement_holds WHERE review_decision='independent'").get().n,2);
    assert.equal(f.db.prepare('SELECT COUNT(*) n FROM transactions').get().n,3);
    assert.equal(f.db.prepare('SELECT COUNT(*) n FROM allocations').get().n,1);
    assert.equal(f.db.prepare('SELECT auto_sync_enabled FROM pluggy_items WHERE user_id=1').get().auto_sync_enabled,0);
    assert.equal(f.db.prepare('SELECT replacement_review_required FROM pluggy_items WHERE user_id=1').get().replacement_review_required,1);
  }finally{f.close();}
});
test('maintain all existing protects manual purchase and historical decisions',()=>{
  const f=fixture();try{
    const d=f.list(),r=f.decide(d,'ignored','existing');
    assert.equal(r.processed,1);assert.equal(r.pending,3);
    assert.equal(f.db.prepare('SELECT description FROM transactions WHERE id=300').get().description,'COMPRA MANUAL');
    assert.equal(f.db.prepare('SELECT SUM(share_cents) s FROM allocations').get().s,1099);
    assert.equal(f.db.prepare('SELECT review_decision FROM pluggy_item_replacement_holds WHERE remote_transaction_id=?').get(ID(1)).review_decision,'ignored');
  }finally{f.close();}
});
test('one confirmed bulk ignores all unresolved holds atomically without restoring autosync',()=>{
  const f=fixture();try{
    const d=f.list(),r=f.decide(d,'ignored','all');
    assert.equal(r.processed,4);assert.equal(r.pending,0);
    assert.equal(f.db.prepare('SELECT replacement_review_required FROM pluggy_items').get().replacement_review_required,0);
    assert.equal(f.db.prepare('SELECT auto_sync_enabled FROM pluggy_items').get().auto_sync_enabled,0);
    assert.equal(f.db.prepare('SELECT COUNT(*) n FROM pluggy_item_replacement_holds WHERE reviewed_at IS NULL').get().n,0);
  }finally{f.close();}
});
test('selected independent must not bypass candidate checks, even when mixed with safe record',()=>{
  const f=fixture();try{
    const d=f.list();assert.throws(()=>f.decide(d,'independent','selected',[
      {account_id:ACCOUNT,transaction_id:ID(1)},{account_id:ACCOUNT,transaction_id:ID(4)}]),/REVIEW_DUPLICATE_SUSPECTED/);
    assert.equal(f.list().total,4);
  }finally{f.close();}
});
test('new manual transaction invalidates current review digest before any write',()=>{
  const f=fixture();try{
    const old=f.list();f.db.exec("INSERT INTO transactions VALUES(304,1,10,'2026-12-30','NOVA MANUAL',2500,1,2027,NULL,NULL)");
    assert.throws(()=>f.decide(old,'independent','clear'),/REVIEW_STALE/);
    assert.equal(f.list().summary.existing,2);assert.equal(f.list().total,4);
  }finally{f.close();}
});
test('user ownership, csrf confirmation, stale digest, invalid ids and unsafe scope fail closed',()=>{
  const f=fixture();try{
    const data=f.list();
    assert.throws(()=>f.review.listPending(2,OLD),/ITEM_NOT_FOUND/);
    assert.throws(()=>f.review.decideBatch(1,OLD,{decision:'ignored',scope:'all',expectedDigest:data.digest,confirm:'no'}),/REVIEW_CONFIRM_REQUIRED/);
    assert.throws(()=>f.review.decideBatch(1,OLD,{decision:'independent',scope:'all',expectedDigest:data.digest,confirm:'yes'}),/REVIEW_UNSAFE_BATCH/);
    assert.throws(()=>f.review.decideBatch(1,OLD,{decision:'ignored',scope:'selected',expectedDigest:data.digest,
      confirm:'yes',entries:[{account_id:ACCOUNT,transaction_id:'foreign'}]}),/INVALID_ITEM_ID/);
    assert.throws(()=>f.review.decideBatch(1,OLD,{decision:'ignored',scope:'all',expectedDigest:'0'.repeat(64),confirm:'yes'}),/REVIEW_STALE/);
    assert.equal(f.list().total,4);
  }finally{f.close();}
});
test('ignore selected permits explicit choice for an ambiguous history; idempotent repeats fail',()=>{
  const f=fixture();try{
    const data=f.list(),entry={account_id:ACCOUNT,transaction_id:ID(3)};
    assert.equal(f.decide(data,'ignored','selected',[entry]).processed,1);
    assert.throws(()=>f.decide(data,'ignored','selected',[entry]),/REVIEW_STALE/);
    assert.equal(f.db.prepare('SELECT COUNT(*) n FROM transactions').get().n,3);
  }finally{f.close();}
});
test('candidate from PDF/CSV and from Pluggy are warned, not automatically allowed',()=>{
  const f=fixture();try{
    f.db.exec("INSERT INTO transactions VALUES(305,1,10,'2026-12-30','COMPRA NOVA',2500,1,2027,99,NULL)");
    const row=f.list().rows.find(r=>r.remote_transaction_id===ID(4));
    assert.equal(row.group,'existing');assert.equal(row.can_confirm_new,false);
    assert.equal(row.candidates[0].origin,'imported');
    f.db.exec("INSERT INTO pluggy_financial_links VALUES(1,305,'active')");
    const row2=f.list().rows.find(r=>r.remote_transaction_id===ID(4));
    assert.equal(row2.candidates[0].origin,'pluggy');
  }finally{f.close();}
});
test('bounded review refuses global over 500 but still allows page-sized selected decisions',()=>{
  const f=fixture();try{
    for(let i=5;i<=505;i++)f.hold(i,10000+i,'SEPARADA '+i);
    const data=f.list();assert.equal(data.summary.capped,true);
    assert.throws(()=>f.decide(data,'independent','clear'),/REVIEW_TOO_MANY/);
    const record=data.rows[0];
    assert.equal(f.decide(data,'ignored','selected',[{account_id:ACCOUNT,transaction_id:record.remote_transaction_id}]).processed,1);
  }finally{f.close();}
});
