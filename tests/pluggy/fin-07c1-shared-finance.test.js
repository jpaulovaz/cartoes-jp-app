'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {migratePluggyL1}=require('../../src/pluggy/schema');
const {migratePluggyL2}=require('../../src/pluggy/schema-l2');
const {migratePluggyL3}=require('../../src/pluggy/schema-l3');
const {migratePluggyL4}=require('../../src/pluggy/schema-l4');
const {migratePluggyL4A}=require('../../src/pluggy/schema-l4a');
const {migratePluggyL5}=require('../../src/pluggy/schema-l5');
const {migratePluggyL52}=require('../../src/pluggy/schema-l5-2');
const {migratePluggyL61}=require('../../src/pluggy/schema-l6-1');
const {migratePluggyFin07B1}=require('../../src/pluggy/schema-fin07b1');
const {migratePluggyFin07C1}=require('../../src/pluggy/schema-fin07c1');
const {migratePluggyV71}=require('../../src/pluggy/schema-v71');
const {createRepository}=require('../../src/pluggy/repository');
const {createLinkService}=require('../../src/pluggy/links');
const {createPolicyService}=require('../../src/pluggy/policy-l3');
const {createPreviewService}=require('../../src/pluggy/preview-l3');
const {createFinanceService}=require('../../src/pluggy/finance-l4');
const {createDuplicateService}=require('../../src/pluggy/duplicates-fin07b1');
const {createShareService}=require('../../src/pluggy/sharing-l5-2');
const {planReset,applyReset}=require('../../src/pluggy/reset-lab-l4a');

const ITEM='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ACC='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const REMOTE_ID='00000000-0000-4000-8000-000000000701';
const BILL_ID='00000000-0000-4000-8000-000000000900';
const REMOTE={id:ITEM,status:'UPDATED',executionStatus:'SUCCESS',connector:{name:'Banco Inter'}};
const ACCOUNT={id:ACC,type:'CREDIT',subtype:'CREDIT_CARD',name:'BLACK',number:'1702',creditData:{brand:'MASTERCARD',status:'ACTIVE'}};
const BILL={id:BILL_ID,dueDate:'2027-01-12',billClosingDate:'2027-01-04',totalAmount:47.89};
const TX={id:REMOTE_ID,accountId:ACC,date:'2026-12-05T12:00:00Z',amount:47.89,description:'RESTAURANTE GRANDE RIO',category:'Eating out',categoryId:'11010000',status:'POSTED',type:'DEBIT',operationType:'PAGAMENTO',creditCardMetadata:{cardNumber:'7125',billForecastDate:'2027-01',billId:BILL_ID,purchaseDate:'2026-12-05T12:00:00Z',transactionDateTime:'2026-12-05T12:00:00Z'}};

function setup({notifySharedTransactionEvent=null,resolvePurchaseCategoryId=null}={}){
  const db=new DatabaseSync(':memory:');
  db.transaction=fn=>(...args)=>{db.exec('BEGIN');try{const out=fn(...args);db.exec('COMMIT');return out;}catch(error){db.exec('ROLLBACK');throw error;}};
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,email TEXT,status TEXT DEFAULT 'active');
    INSERT INTO users(id,name,email,status) VALUES(1,'João','joao@test','active'),(2,'Glenda','glenda@test','active'),(3,'Maria','maria@test','active');
    CREATE TABLE cards(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1,close_day INTEGER,due_day INTEGER,holiday_scope TEXT,brand TEXT,created_at TEXT);
    CREATE TABLE people(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1,is_owner INTEGER DEFAULT 0,status TEXT DEFAULT 'active',profile_kind TEXT);
    CREATE TABLE imports(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,month INTEGER,year INTEGER);
    CREATE TABLE transactions(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,import_id INTEGER,card_id INTEGER,txn_date TEXT,description TEXT,amount_cents INTEGER,card_number TEXT,raw_json TEXT,due_month INTEGER,due_year INTEGER,parent_txn_id INTEGER,recurring_rule_id INTEGER,purchase_category_id INTEGER,created_at TEXT);
    CREATE TABLE allocations(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,transaction_id INTEGER,person_id INTEGER,share_cents INTEGER,created_at TEXT);
    CREATE TABLE closed_months(user_id INTEGER,month INTEGER,year INTEGER);
    CREATE TABLE friendships(id INTEGER PRIMARY KEY AUTOINCREMENT,user_low_id INTEGER,user_high_id INTEGER,status TEXT,created_at TEXT,updated_at TEXT);
    CREATE TABLE person_app_links(owner_user_id INTEGER,person_id INTEGER,linked_user_id INTEGER,created_at TEXT,PRIMARY KEY(owner_user_id,person_id));
    CREATE TABLE notifications(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,type TEXT,title TEXT,body TEXT,href TEXT,related_type TEXT,related_id INTEGER,created_at TEXT);
  `);
  migratePluggyL1(db);migratePluggyL2(db);migratePluggyL3(db);migratePluggyL4(db);migratePluggyL4A(db);migratePluggyL5(db);migratePluggyL52(db);migratePluggyL61(db);migratePluggyFin07B1(db);migratePluggyFin07C1(db);migratePluggyV71(db);
  const ownerCard=Number(db.prepare("INSERT INTO cards(user_id,name,active,close_day,due_day,holiday_scope,brand,created_at) VALUES(1,'Banco Inter',1,6,15,'BR','MASTERCARD','x')").run().lastInsertRowid);
  const recipientCard=Number(db.prepare("INSERT INTO cards(user_id,name,active,close_day,due_day,holiday_scope,brand,created_at) VALUES(2,'Meu Inter',1,8,18,'BR','MASTERCARD','x')").run().lastInsertRowid);
  const otherCard=Number(db.prepare("INSERT INTO cards(user_id,name,active,close_day,due_day,holiday_scope,brand,created_at) VALUES(2,'Outro cartão',1,10,20,'BR','VISA','x')").run().lastInsertRowid);
  const ownerSelf=Number(db.prepare("INSERT INTO people(user_id,name,active,is_owner,status,profile_kind) VALUES(1,'João',1,1,'active','self')").run().lastInsertRowid);
  const recipientPerson=Number(db.prepare("INSERT INTO people(user_id,name,active,is_owner,status,profile_kind) VALUES(1,'Glenda',1,0,'active','contact')").run().lastInsertRowid);
  const recipientSelf=Number(db.prepare("INSERT INTO people(user_id,name,active,is_owner,status,profile_kind) VALUES(2,'Glenda',1,1,'active','self')").run().lastInsertRowid);
  const recipientFriend=Number(db.prepare("INSERT INTO people(user_id,name,active,is_owner,status,profile_kind) VALUES(2,'Maria',1,0,'active','contact')").run().lastInsertRowid);
  db.prepare("INSERT INTO friendships(user_low_id,user_high_id,status,created_at,updated_at) VALUES(1,2,'active','x','x')").run();
  db.prepare("INSERT INTO person_app_links(owner_user_id,person_id,linked_user_id,created_at) VALUES(1,?,2,'x')").run(recipientPerson);
  const repo=createRepository(db);repo.addItem(1,ITEM,'Inter',REMOTE);const run=repo.beginRun(1,ITEM);repo.commitSnapshot(1,ITEM,run,REMOTE,[{account:ACCOUNT,bills:[BILL],transactions:[TX]}],1);
  const links=createLinkService(db);links.accountCardLink(1,ITEM,ACC,ownerCard);links.saveEnding(1,ITEM,ACC,'7125','card',recipientPerson);
  const policy=createPolicyService(db),preview=createPreviewService(db);
  const p=policy.savePolicy(1,ITEM,{scope:'all',mode:'auto'});const pv=preview.preview(1,ITEM,p);policy.approvePreview(1,ITEM,pv.digest,(u,i,q)=>preview.preview(u,i,q));
  db.prepare("UPDATE pluggy_import_policies SET activated_at='2026-12-12T00:00:00Z' WHERE user_id=1 AND item_id=?").run(ITEM);
  const duplicates=createDuplicateService(db);
  const finance=createFinanceService(db,policy,preview,{duplicateService:duplicates});
  const imported=finance.applyAutomatic(1,ITEM);assert.equal(imported.created,1);
  const ownerTxn=Number(db.prepare("SELECT local_txn_id FROM pluggy_financial_links WHERE user_id=1 AND transaction_id=? AND state='active'").get(REMOTE_ID).local_txn_id);
  // Owner allocates only part of the bank purchase to Glenda; the shared financial value must be this share, not the bank total.
  db.prepare('UPDATE allocations SET share_cents=3000 WHERE user_id=1 AND transaction_id=? AND person_id=?').run(ownerTxn,recipientPerson);
  db.prepare("INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(1,?,?,1789,'x')").run(ownerTxn,ownerSelf);
  const shares=createShareService(db,{duplicateService:duplicates,notifySharedTransactionEvent,resolvePurchaseCategoryId});
  return {db,duplicates,finance,shares,ownerCard,recipientCard,otherCard,ownerSelf,recipientPerson,recipientSelf,recipientFriend,ownerTxn};
}
function activeShadow(db){return db.prepare(`SELECT l.*,t.txn_date,t.description,t.amount_cents,t.card_id,t.card_number,t.raw_json,t.due_month,t.due_year
  FROM pluggy_shared_financial_links l JOIN transactions t ON t.user_id=l.recipient_user_id AND t.id=l.recipient_local_txn_id
  WHERE l.recipient_user_id=2 AND l.state='active' ORDER BY l.id LIMIT 1`).get();}
function close(x){x.db.close();}


test('FIN-07C1 migration is idempotent and adds recipient-card projection ledger',()=>{
  const x=setup();try{
    migratePluggyFin07C1(x.db);migratePluggyFin07C1(x.db);
    const cols=x.db.prepare("PRAGMA table_info('pluggy_card_ending_shares')").all().map(r=>r.name);
    assert.ok(cols.includes('recipient_card_id'));
    assert.equal(x.db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type='table' AND name='pluggy_shared_financial_links'").get().n,1);
  }finally{close(x);}
});

test('shared Pluggy projection uses the remote category in the recipient local category pool on creation',()=>{
  const calls=[];
  const x=setup({resolvePurchaseCategoryId:(userId,name,categoryId)=>{calls.push({userId,name,categoryId});return 42;}});try{
    const invite=x.shares.invite(1,ITEM,ACC,'7125',x.recipientPerson);
    x.shares.respond(2,invite.id,{action:'accept',scope:'all',recipient_card_mode:'existing',recipient_card_id:x.recipientCard});
    const shadow=activeShadow(x.db);assert.ok(shadow);
    assert.deepEqual(calls,[{userId:2,name:'Eating out',categoryId:'11010000'}]);
    assert.equal(x.db.prepare('SELECT purchase_category_id FROM transactions WHERE id=? AND user_id=2').get(shadow.recipient_local_txn_id).purchase_category_id,42);
    const raw=JSON.parse(shadow.raw_json);assert.equal(raw.pluggyCategory,'Eating out');assert.equal(raw.pluggyCategoryId,'11010000');
  }finally{close(x);}
});

test('accepting share requires recipient card and materializes shared amount into recipient normal financial flow',()=>{
  const x=setup();try{
    const invite=x.shares.invite(1,ITEM,ACC,'7125',x.recipientPerson);
    assert.throws(()=>x.shares.respond(2,invite.id,{action:'accept',scope:'all'}),e=>e.code==='SHARED_CARD_REQUIRED');
    x.shares.respond(2,invite.id,{action:'accept',scope:'all',recipient_card_mode:'existing',recipient_card_id:x.recipientCard});
    const shadow=activeShadow(x.db);assert.ok(shadow);assert.equal(shadow.amount_cents,3000);assert.equal(shadow.card_id,x.recipientCard);assert.equal(shadow.txn_date,'2026-12-05');assert.equal(shadow.due_month,1);assert.equal(shadow.due_year,2027);
    const raw=JSON.parse(shadow.raw_json);assert.equal(raw.pluggyShared,true);assert.equal(raw.ownerUserId,1);assert.equal(raw.transactionId,REMOTE_ID);
    const alloc=x.db.prepare('SELECT person_id,share_cents FROM allocations WHERE user_id=2 AND transaction_id=?').all(shadow.recipient_local_txn_id);
    assert.equal(alloc.length,1);assert.equal(alloc[0].person_id,x.recipientSelf);assert.equal(alloc[0].share_cents,3000);
    assert.equal(x.shares.listSharedRowsForRecipient(2,1,2027,{}).length,0,'nao pode haver ledger virtual duplicando a transacao local');
  }finally{close(x);}
});

test('recipient can create local card during acceptance and source card metadata seeds it',()=>{
  const x=setup();try{
    const invite=x.shares.invite(1,ITEM,ACC,'7125',x.recipientPerson);
    const accepted=x.shares.respond(2,invite.id,{action:'accept',scope:'all',recipient_card_mode:'new',new_card_name:'Inter compartilhado'});
    const card=x.db.prepare('SELECT * FROM cards WHERE id=? AND user_id=2').get(accepted.recipient_card_id);
    assert.equal(card.name,'Inter compartilhado');assert.equal(card.close_day,6);assert.equal(card.due_day,15);assert.equal(String(card.brand).toUpperCase(),'MASTERCARD');
    assert.equal(activeShadow(x.db).card_id,accepted.recipient_card_id);
  }finally{close(x);}
});

test('recipient local allocation may split among multiple people and never changes owner allocation or re-shares',()=>{
  const x=setup();try{
    const invite=x.shares.invite(1,ITEM,ACC,'7125',x.recipientPerson);
    x.shares.respond(2,invite.id,{action:'accept',scope:'all',recipient_card_mode:'existing',recipient_card_id:x.recipientCard});
    const shadow=activeShadow(x.db);x.db.prepare('DELETE FROM allocations WHERE user_id=2 AND transaction_id=?').run(shadow.recipient_local_txn_id);
    x.db.prepare("INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(2,?,?,1000,'x')").run(shadow.recipient_local_txn_id,x.recipientSelf);
    x.db.prepare("INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(2,?,?,2000,'x')").run(shadow.recipient_local_txn_id,x.recipientFriend);
    x.shares.syncShare(invite.id);
    const recipientAlloc=x.db.prepare('SELECT person_id,share_cents FROM allocations WHERE user_id=2 AND transaction_id=? ORDER BY person_id').all(shadow.recipient_local_txn_id);
    assert.equal(recipientAlloc.length,2);assert.equal(recipientAlloc[0].person_id,x.recipientSelf);assert.equal(recipientAlloc[0].share_cents,1000);assert.equal(recipientAlloc[1].person_id,x.recipientFriend);assert.equal(recipientAlloc[1].share_cents,2000);
    const ownerAlloc=x.db.prepare('SELECT person_id,share_cents FROM allocations WHERE user_id=1 AND transaction_id=? ORDER BY person_id').all(x.ownerTxn);
    assert.ok(ownerAlloc.some(r=>r.person_id===x.recipientPerson&&r.share_cents===3000));
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM pluggy_financial_links WHERE user_id=2 AND local_txn_id=?').get(shadow.recipient_local_txn_id).n,0,'projecao local nao vira fonte Pluggy do destinatario');
  }finally{close(x);}
});

test('owner share amount changes update recipient amount and proportionally preserve recipient split',()=>{
  const x=setup();try{
    const invite=x.shares.invite(1,ITEM,ACC,'7125',x.recipientPerson);x.shares.respond(2,invite.id,{action:'accept',scope:'all',recipient_card_mode:'existing',recipient_card_id:x.recipientCard});
    const shadow=activeShadow(x.db);x.db.prepare('DELETE FROM allocations WHERE user_id=2 AND transaction_id=?').run(shadow.recipient_local_txn_id);
    x.db.prepare("INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(2,?,?,1000,'x')").run(shadow.recipient_local_txn_id,x.recipientSelf);
    x.db.prepare("INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(2,?,?,2000,'x')").run(shadow.recipient_local_txn_id,x.recipientFriend);
    x.db.prepare('UPDATE allocations SET share_cents=4000 WHERE user_id=1 AND transaction_id=? AND person_id=?').run(x.ownerTxn,x.recipientPerson);
    x.shares.syncShare(invite.id);
    const updated=activeShadow(x.db);assert.equal(updated.amount_cents,4000);
    const parts=x.db.prepare('SELECT share_cents FROM allocations WHERE user_id=2 AND transaction_id=? ORDER BY id').all(updated.recipient_local_txn_id).map(r=>r.share_cents);
    assert.deepEqual(parts,[1333,2667]);assert.equal(parts.reduce((a,b)=>a+b,0),4000);
  }finally{close(x);}
});

test('shared duplicate comparison is scoped to recipient mapped card and can hold or release the local projection',()=>{
  const x=setup();try{
    // Same date/value/competence on another recipient card must not collide.
    x.db.prepare("INSERT INTO transactions(user_id,card_id,txn_date,description,amount_cents,due_month,due_year,created_at) VALUES(2,?,'2026-12-05','Outra compra',3000,1,2027,'x')").run(x.otherCard);
    let invite=x.shares.invite(1,ITEM,ACC,'7125',x.recipientPerson);x.shares.respond(2,invite.id,{action:'accept',scope:'all',recipient_card_mode:'existing',recipient_card_id:x.recipientCard});
    assert.ok(activeShadow(x.db));assert.equal(x.duplicates.countOpen(2),0);
    x.shares.leave(2,invite.id);
    // Reinvite; now create a real collision on the mapped card before acceptance.
    invite=x.shares.invite(1,ITEM,ACC,'7125',x.recipientPerson);
    x.db.prepare("INSERT INTO transactions(user_id,card_id,txn_date,description,amount_cents,due_month,due_year,created_at) VALUES(2,?,'2026-12-05','Almoço manual',3000,1,2027,'x')").run(x.recipientCard);
    x.shares.respond(2,invite.id,{action:'accept',scope:'all',recipient_card_mode:'existing',recipient_card_id:x.recipientCard});
    assert.equal(activeShadow(x.db),undefined);assert.equal(x.duplicates.countOpen(2),1);
    const c=x.duplicates.listOpen(2)[0];x.duplicates.resolve(2,c.id,'show_both');x.shares.syncShare(invite.id);assert.ok(activeShadow(x.db));
    // A new local collision after materialization must hold the projection again until reviewed.
    x.duplicates.resolveByShare(invite.id); // close previous resolved context only if open; harmless
    const shadow=activeShadow(x.db);assert.ok(shadow);
    x.db.prepare("INSERT INTO transactions(user_id,card_id,txn_date,description,amount_cents,due_month,due_year,created_at) VALUES(2,?,'2026-12-05','Outra manual',3000,1,2027,'x')").run(x.recipientCard);
    // show_both is a durable explicit decision for this remote ID, so it must remain visible rather than reopening.
    x.shares.syncShare(invite.id);assert.ok(activeShadow(x.db));
  }finally{close(x);}
});

test('a new recipient-local collision after projection exists suspends it until human decision',()=>{
  const x=setup();try{
    const invite=x.shares.invite(1,ITEM,ACC,'7125',x.recipientPerson);x.shares.respond(2,invite.id,{action:'accept',scope:'all',recipient_card_mode:'existing',recipient_card_id:x.recipientCard});
    assert.ok(activeShadow(x.db));
    x.db.prepare("INSERT INTO transactions(user_id,card_id,txn_date,description,amount_cents,due_month,due_year,created_at) VALUES(2,?,'2026-12-05','Compra manual posterior',3000,1,2027,'x')").run(x.recipientCard);
    const out=x.shares.syncShare(invite.id,{notifyDuplicates:false});assert.equal(out.duplicates,1);assert.equal(out.removed,1);assert.equal(activeShadow(x.db),undefined);assert.equal(x.duplicates.countOpen(2),1);
    const c=x.duplicates.listOpen(2)[0];x.duplicates.resolve(2,c.id,'keep_existing');x.shares.syncShare(invite.id);assert.equal(activeShadow(x.db),undefined);
  }finally{close(x);}
});

test('leaving or revoking share removes recipient projection and allocations without touching owner transaction',()=>{
  const x=setup();try{
    const invite=x.shares.invite(1,ITEM,ACC,'7125',x.recipientPerson);x.shares.respond(2,invite.id,{action:'accept',scope:'all',recipient_card_mode:'existing',recipient_card_id:x.recipientCard});
    const local=activeShadow(x.db).recipient_local_txn_id;assert.ok(x.db.prepare('SELECT 1 FROM transactions WHERE id=? AND user_id=2').get(local));
    x.shares.leave(2,invite.id);assert.equal(x.db.prepare('SELECT 1 FROM transactions WHERE id=? AND user_id=2').get(local),undefined);assert.equal(x.db.prepare('SELECT COUNT(*) n FROM allocations WHERE transaction_id=? AND user_id=2').get(local).n,0);
    assert.ok(x.db.prepare('SELECT 1 FROM transactions WHERE id=? AND user_id=1').get(x.ownerTxn));
  }finally{close(x);}
});

test('laboratory reset removes recipient shared shadows tied to owner while preserving recipient local card and people',()=>{
  const x=setup();try{
    const invite=x.shares.invite(1,ITEM,ACC,'7125',x.recipientPerson);x.shares.respond(2,invite.id,{action:'accept',scope:'all',recipient_card_mode:'existing',recipient_card_id:x.recipientCard});
    const shadow=activeShadow(x.db);assert.ok(shadow);const cardBefore=x.db.prepare('SELECT * FROM cards WHERE id=? AND user_id=2').get(x.recipientCard);const peopleBefore=x.db.prepare('SELECT COUNT(*) n FROM people WHERE user_id=2').get().n;
    const plan=planReset(x.db,1);assert.equal(plan.counts.pluggy_shared_local_transactions,1);applyReset(x.db,1);
    assert.equal(x.db.prepare('SELECT 1 FROM transactions WHERE id=? AND user_id=2').get(shadow.recipient_local_txn_id),undefined);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM pluggy_shared_financial_links WHERE owner_user_id=1 OR recipient_user_id=1').get().n,0);
    assert.deepEqual({...x.db.prepare('SELECT * FROM cards WHERE id=? AND user_id=2').get(x.recipientCard)},{...cardBefore});assert.equal(x.db.prepare('SELECT COUNT(*) n FROM people WHERE user_id=2').get().n,peopleBefore);
  }finally{close(x);}
});

test('Pluggy owner financial service exposes callable getByLocalId and individual delete tombstones bank purchase',()=>{
  const x=setup();try{
    assert.equal(typeof x.finance.getByLocalId,'function');const link=x.finance.getByLocalId(1,x.ownerTxn);assert.equal(link.transaction_id,REMOTE_ID);
    const removed=x.finance.deleteIndividual(1,x.ownerTxn);assert.equal(removed.transaction_id,REMOTE_ID);
    assert.equal(x.db.prepare('SELECT 1 FROM transactions WHERE id=? AND user_id=1').get(x.ownerTxn),undefined);
    const tomb=x.db.prepare('SELECT state,local_txn_id FROM pluggy_financial_links WHERE user_id=1 AND transaction_id=?').get(REMOTE_ID);assert.equal(tomb.state,'user_deleted');assert.equal(tomb.local_txn_id,null);
  }finally{close(x);}
});

test('owner Pluggy deletion removes recipient financial projection immediately when shares are synchronized',()=>{
  const x=setup();try{
    const invite=x.shares.invite(1,ITEM,ACC,'7125',x.recipientPerson);
    x.shares.respond(2,invite.id,{action:'accept',scope:'all',recipient_card_mode:'existing',recipient_card_id:x.recipientCard});
    const shadow=activeShadow(x.db);assert.ok(shadow);
    x.finance.deleteIndividual(1,x.ownerTxn);
    const out=x.shares.syncRecipientProjectionsForOwner(1,ITEM,{notifyDuplicates:false});
    assert.equal(out.removed,1);
    assert.equal(activeShadow(x.db),undefined);
    assert.equal(x.db.prepare('SELECT 1 FROM transactions WHERE id=? AND user_id=2').get(shadow.recipient_local_txn_id),undefined);
  }finally{close(x);}
});


test('shared projection emits assigned, removed and reassigned events without duplicating durable duplicate decisions',()=>{
  const delivered=[];
  const x=setup({notifySharedTransactionEvent:(payload)=>delivered.push(payload)});try{
    const invite=x.shares.invite(1,ITEM,ACC,'7125',x.recipientPerson);
    x.shares.respond(2,invite.id,{action:'accept',scope:'all',recipient_card_mode:'existing',recipient_card_id:x.recipientCard});
    assert.equal(delivered.length,1);assert.equal(delivered[0].events.length,1);assert.equal(delivered[0].events[0].kind,'assigned');
    delivered.length=0;
    x.db.prepare('DELETE FROM allocations WHERE user_id=1 AND transaction_id=? AND person_id=?').run(x.ownerTxn,x.recipientPerson);
    x.shares.syncShare(invite.id);
    assert.equal(delivered.length,1);assert.equal(delivered[0].events[0].kind,'removed');
    delivered.length=0;
    x.db.prepare("INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(1,?,?,3000,'x')").run(x.ownerTxn,x.recipientPerson);
    x.shares.syncShare(invite.id);
    assert.equal(delivered.length,1);assert.equal(delivered[0].events[0].kind,'reassigned');

    // A durable keep_existing decision suppresses the projection and prevents a new assigned/reassigned event.
    delivered.length=0;
    x.shares.leave(2,invite.id);
    const reinvite=x.shares.invite(1,ITEM,ACC,'7125',x.recipientPerson);
    x.db.prepare("INSERT INTO transactions(user_id,card_id,txn_date,description,amount_cents,due_month,due_year,created_at) VALUES(2,?,'2026-12-05','Duplicata local',3000,1,2027,'x')").run(x.recipientCard);
    x.shares.respond(2,reinvite.id,{action:'accept',scope:'all',recipient_card_mode:'existing',recipient_card_id:x.recipientCard});
    const duplicate=x.duplicates.listOpen(2)[0];assert.ok(duplicate);
    x.duplicates.resolve(2,duplicate.id,'keep_existing');
    delivered.length=0;
    x.shares.syncShare(reinvite.id);
    assert.equal(delivered.length,0);
    assert.equal(activeShadow(x.db),undefined);
  }finally{close(x);}
});

test('FIN-07C1 UI removes legacy shared wording, allows allocation and blocks recipient financial edits/deletes',()=>{
  const root=path.join(__dirname,'../..');const month=fs.readFileSync(path.join(root,'views/month.ejs'),'utf8');const txn=fs.readFileSync(path.join(root,'views/txn.ejs'),'utf8');const runtime=fs.readFileSync(path.join(root,'server.runtime.js'),'utf8');const shares=fs.readFileSync(path.join(root,'views/pluggy-shares.ejs'),'utf8');
  for(const text of ['Esta compra foi atribuída a você por','Compartilhada via Pluggy']){assert.doesNotMatch(month,new RegExp(text));assert.doesNotMatch(txn,new RegExp(text));}
  assert.match(month,/Compartilhada por/);assert.match(txn,/Compartilhada por/);assert.match(shares,/Onde essas transações entram/);assert.match(shares,/Criar um cartão novo/);
  assert.match(runtime,/isSharedPluggyFinancialTxn/);assert.match(runtime,/Compras compartilhadas não podem ser apagadas isoladamente/);assert.match(runtime,/replaceAllocationsForTransactions/);
  assert.match(runtime,/pluggyFinanceL4\.deleteIndividual\(userId,id\)/);assert.match(runtime,/pluggyFinanceL4\.deleteIndividual\(userId, row\.id\)/);
  const routes=fs.readFileSync(path.join(root,'src/pluggy/routes.js'),'utf8');
  assert.match(routes,/finance\.restore\(req\.user\.id,itemId,accountId,transactionId\);[\s\S]{0,180}syncRecipientProjectionsForOwner/);
  assert.match(routes,/finance\.deleteIndividual\(userId,Number\(current\.pluggy_local_txn_id\)\);[\s\S]{0,180}syncRecipientProjectionsForOwner/);
});
