'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {migratePluggyAll}=require('../../src/pluggy/migrations');
const {createLocalCardSharingService}=require('../../src/pluggy/local-card-sharing-v74');
function setup(){
  const db=new DatabaseSync(':memory:');
  db.transaction=fn=>(...args)=>{db.exec('BEGIN');try{const out=fn(...args);db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}};
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,email TEXT,status TEXT DEFAULT 'active');
    INSERT INTO users(id,name,email,status) VALUES(1,'João','a@test','active'),(2,'Ana','b@test','active');
    CREATE TABLE cards(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1,close_day INTEGER,due_day INTEGER,holiday_scope TEXT,brand TEXT,created_at TEXT);
    CREATE TABLE people(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1,is_owner INTEGER DEFAULT 0,status TEXT DEFAULT 'active',profile_kind TEXT);
    CREATE TABLE imports(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,month INTEGER,year INTEGER);
    CREATE TABLE transactions(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,import_id INTEGER,card_id INTEGER,txn_date TEXT,description TEXT,amount_cents INTEGER,card_number TEXT,raw_json TEXT,due_month INTEGER,due_year INTEGER,parent_txn_id INTEGER,recurring_rule_id INTEGER,purchase_category_id INTEGER,created_at TEXT);
    CREATE TABLE allocations(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,transaction_id INTEGER,person_id INTEGER,share_cents INTEGER,created_at TEXT);
    CREATE TABLE closed_months(user_id INTEGER,month INTEGER,year INTEGER);
    CREATE TABLE friendships(id INTEGER PRIMARY KEY AUTOINCREMENT,user_low_id INTEGER,user_high_id INTEGER,status TEXT,created_at TEXT,updated_at TEXT);
    CREATE TABLE person_app_links(owner_user_id INTEGER,person_id INTEGER,linked_user_id INTEGER,created_at TEXT,PRIMARY KEY(owner_user_id,person_id));
    CREATE TABLE notifications(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,type TEXT,title TEXT,body TEXT,href TEXT,related_type TEXT,related_id INTEGER,created_at TEXT);
    CREATE TABLE purchase_categories(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1);
  `);
  migratePluggyAll(db);
  const ownerCard=Number(db.prepare("INSERT INTO cards(user_id,name,active,close_day,due_day) VALUES(1,'Banco Inter',1,7,15)").run().lastInsertRowid);
  const otherOwnerCard=Number(db.prepare("INSERT INTO cards(user_id,name,active,close_day,due_day) VALUES(1,'Outro cartão',1,7,15)").run().lastInsertRowid);
  const recipientCard=Number(db.prepare("INSERT INTO cards(user_id,name,active,close_day,due_day) VALUES(2,'Meu Inter',1,7,15)").run().lastInsertRowid);
  const self=Number(db.prepare("INSERT INTO people(user_id,name,is_owner,profile_kind) VALUES(1,'João',1,'self')").run().lastInsertRowid);
  const person=Number(db.prepare("INSERT INTO people(user_id,name,is_owner,profile_kind) VALUES(1,'Ana',0,'contact')").run().lastInsertRowid);
  const recipientSelf=Number(db.prepare("INSERT INTO people(user_id,name,is_owner,profile_kind) VALUES(2,'Ana',1,'self')").run().lastInsertRowid);
  db.prepare("INSERT INTO friendships(user_low_id,user_high_id,status) VALUES(1,2,'active')").run();
  db.prepare('INSERT INTO person_app_links(owner_user_id,person_id,linked_user_id) VALUES(1,?,2)').run(person);
  const events=[];const service=createLocalCardSharingService(db,{notify:e=>events.push(e),resolvePurchaseCategoryId:()=>null});
  const add=(userId,cardId,personId,date,amount,cardNumber='7125',category=null,description='Mercado',dueYear=2027,dueMonth=1,extra={})=>{
    const id=Number(db.prepare(`INSERT INTO transactions(user_id,card_id,txn_date,description,amount_cents,card_number,due_year,due_month,purchase_category_id,raw_json,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)`).run(userId,cardId,date,description,amount,cardNumber,dueYear,dueMonth,category,JSON.stringify(extra),'x').lastInsertRowid);
    if(personId)db.prepare('INSERT INTO allocations(user_id,transaction_id,person_id,share_cents) VALUES(?,?,?,?)').run(userId,id,personId,amount);
    return id;
  };
  const accept=()=>{const share=service.invite(1,ownerCard,person);service.respond(2,share.id,{action:'accept',recipient_card_mode:'existing',recipient_card_id:recipientCard});return share.id;};
  return {db,service,events,add,accept,ownerCard,otherOwnerCard,recipientCard,self,person,recipientSelf};
}
function rows(db,userId){return db.prepare('SELECT * FROM transactions WHERE user_id=? ORDER BY id').all(userId);}

test('7.4 migration is idempotent and share by local card requires linked friendship',()=>{
  const x=setup();try{
    migratePluggyAll(x.db);migratePluggyAll(x.db);
    assert.equal(x.service.candidates(1).length,1);
    assert.throws(()=>x.service.invite(1,x.ownerCard,999),/LOCAL_SHARE_FRIEND_REQUIRED/);
    const share=x.service.invite(1,x.ownerCard,x.person);assert.equal(share.status,'pending');
    assert.equal(x.service.listIncoming(2).length,1);
  }finally{x.db.close();}
});

test('7.4 history waits for approval; future purchases of all sources/finals are shared only by allocation',()=>{
  const x=setup();try{
    const historical=x.add(1,x.ownerCard,x.person,'2026-12-05',1000,'7125',null,'Farmácia');
    const future=x.add(1,x.ownerCard,x.person,'2027-01-02',2000,'0402',null,'Loja manual');
    x.add(1,x.otherOwnerCard,x.person,'2027-01-02',9000,'7125');
    x.add(1,x.ownerCard,x.self,'2027-01-02',9000,'7125');
    const id=x.accept();
    assert.equal(rows(x.db,2).length,1);
    assert.equal(rows(x.db,2)[0].amount_cents,2000);
    const pend=x.service.listPending(2);assert.equal(pend.length,1);
    assert.equal(pend[0].owner_txn_id,historical);
    x.service.decide(2,pend[0].id,'show_both');
    assert.equal(rows(x.db,2).length,2);
    assert.equal(x.db.prepare("SELECT COUNT(*) n FROM local_card_share_entries WHERE share_id=? AND state='active'").get(id).n,2);
    assert.equal(x.service.syncForOwner(1).created,0);
  }finally{x.db.close();}
});

test('7.4 recipient receives only assigned amount, then allocation updates and removal; manual rows remain',()=>{
  const x=setup();try{
    const source=x.add(1,x.ownerCard,x.person,'2027-01-02',1200);
    const shareId=x.accept();
    let shadow=rows(x.db,2)[0];assert.equal(shadow.amount_cents,1200);
    x.db.prepare('UPDATE allocations SET share_cents=600 WHERE transaction_id=? AND person_id=?').run(source,x.person);
    x.service.syncForOwner(1);shadow=rows(x.db,2)[0];assert.equal(shadow.amount_cents,600);
    assert.equal(x.events.filter(e=>e.kind==='updated').length,1);
    x.db.prepare('DELETE FROM allocations WHERE transaction_id=? AND person_id=?').run(source,x.person);
    x.service.syncForOwner(1);assert.equal(rows(x.db,2).length,0);
    assert.equal(x.events.filter(e=>e.kind==='removed').length,1);
  }finally{x.db.close();}
});

test('7.4 recipient duplicate decisions are independent: keep or overwrite manual preserving its category and allocations',()=>{
  const x=setup();try{
    const source=x.add(1,x.ownerCard,x.person,'2027-01-02',1500,'0402',null,'Estabelecimento real');
    const manual=x.add(2,x.recipientCard,x.recipientSelf,'2027-01-02',1500,'7125',7,'Mercado');
    const shareId=x.accept();
    assert.equal(rows(x.db,2).length,1);
    const pending=x.service.listPending(2);assert.equal(pending.length,1);assert.equal(pending[0].state,'duplicate_pending');
    x.service.decide(2,pending[0].id,'overwrite_existing',manual);
    const updated=rows(x.db,2);assert.equal(updated.length,1);
    assert.equal(updated[0].id,manual);assert.equal(updated[0].description,'Estabelecimento real');assert.equal(updated[0].purchase_category_id,7);
    assert.equal(x.db.prepare('SELECT share_cents FROM allocations WHERE user_id=2 AND transaction_id=?').get(manual).share_cents,1500);
    x.db.prepare('DELETE FROM allocations WHERE transaction_id=? AND person_id=?').run(source,x.person);
    x.service.syncForOwner(1);
    assert.equal(rows(x.db,2).length,1,'manual purchase must survive allocation removal');
  }finally{x.db.close();}
});

test('7.4 future duplicate keep_existing does not create a second purchase',()=>{
  const x=setup();try{
    x.add(1,x.ownerCard,x.person,'2027-01-02',1500);
    x.add(2,x.recipientCard,x.recipientSelf,'2027-01-02',1500);
    x.accept();const e=x.service.listPending(2)[0];x.service.decide(2,e.id,'keep_existing');
    assert.equal(rows(x.db,2).length,1);
    assert.equal(x.service.listPending(2).length,0);
  }finally{x.db.close();}
});

test('7.4 installment history uses original purchase date, one decision covers group and later installments follow it',()=>{
  const x=setup();try{
    const root=x.add(1,x.ownerCard,x.person,'2026-10-03',5000,'7125',null,'Compra (01/03)',2026,11);
    const second=x.add(1,x.ownerCard,x.person,'2026-10-03',5000,'7125',null,'Compra (02/03)',2026,12);
    x.db.prepare('UPDATE transactions SET parent_txn_id=? WHERE id=?').run(root,second);
    x.accept();let pending=x.service.listPending(2);assert.equal(pending.length,2);
    const out=x.service.decide(2,pending[0].id,'show_both');assert.equal(out.count,2);
    assert.equal(x.service.listPending(2).length,0);
    const third=x.add(1,x.ownerCard,x.person,'2026-10-03',5000,'7125',null,'Compra (03/03)',2027,1);
    x.db.prepare('UPDATE transactions SET parent_txn_id=? WHERE id=?').run(root,third);
    const sync=x.service.syncForOwner(1);assert.equal(sync.created,1);
    assert.equal(rows(x.db,2).length,3);
  }finally{x.db.close();}
});

test('7.4 bulk history decisions skip group members already resolved by same decision',()=>{
  const x=setup();try{
    const root=x.add(1,x.ownerCard,x.person,'2026-10-03',5000);
    const child=x.add(1,x.ownerCard,x.person,'2026-10-03',5000);
    x.db.prepare('UPDATE transactions SET parent_txn_id=? WHERE id=?').run(root,child);
    x.accept();const ids=x.service.listPending(2).map(e=>e.id);
    assert.equal(x.service.decideBulk(2,ids,'keep_existing').count,2);
    assert.equal(rows(x.db,2).length,0);
    assert.equal(x.service.listPending(2).length,0);
  }finally{x.db.close();}
});

test('7.4 local share protects card deletion and does not allow another user to resolve history',()=>{
  const x=setup();try{
    x.add(1,x.ownerCard,x.person,'2026-12-05',1000);
    x.accept();const pending=x.service.listPending(2)[0];
    assert.throws(()=>x.service.decide(1,pending.id,'show_both'),/LOCAL_SHARE_ENTRY_NOT_PENDING/);
    assert.throws(()=>x.db.prepare('DELETE FROM cards WHERE id=?').run(x.ownerCard),/LOCAL_CARD_SHARE_CARD_IN_USE/);
    assert.equal(rows(x.db,2).length,0);
  }finally{x.db.close();}
});

test('7.4 recipient card pool reuses category by name and preserves recipient selection on sync',()=>{
  const x=setup();try{
    x.db.prepare("INSERT INTO purchase_categories(id,user_id,name) VALUES(9,1,'Farmácia'),(10,2,'Farmácia')").run();
    const svc=createLocalCardSharingService(x.db,{resolvePurchaseCategoryId:(userId,name)=>
      x.db.prepare('SELECT id FROM purchase_categories WHERE user_id=? AND name=?').get(userId,name)?.id});
    const source=x.add(1,x.ownerCard,x.person,'2027-01-02',2000,'7125',9,'Farmácia');
    const share=svc.invite(1,x.ownerCard,x.person);
    svc.respond(2,share.id,{action:'accept',recipient_card_mode:'existing',recipient_card_id:x.recipientCard});
    let projection=rows(x.db,2)[0];assert.equal(projection.purchase_category_id,10);
    x.db.prepare('UPDATE transactions SET purchase_category_id=NULL WHERE user_id=2 AND id=?').run(projection.id);
    x.db.prepare('UPDATE allocations SET share_cents=1500 WHERE transaction_id=?').run(source);
    svc.syncForOwner(1);
    projection=rows(x.db,2)[0];assert.equal(projection.purchase_category_id,10);
    assert.equal(projection.amount_cents,1500);
  }finally{x.db.close();}
});

test('7.4 recipient duplicate with PDF/CSV is reviewed independently, but cannot be overwritten as manual',()=>{
  const x=setup();try{
    x.add(1,x.ownerCard,x.person,'2027-01-02',3500);
    const target=x.add(2,x.recipientCard,x.recipientSelf,'2027-01-02',3500);
    const imp=Number(x.db.prepare('INSERT INTO imports(user_id,month,year) VALUES(2,1,2027)').run().lastInsertRowid);
    x.db.prepare('UPDATE transactions SET import_id=? WHERE id=?').run(imp,target);
    x.accept();
    assert.equal(rows(x.db,2).length,1);
    const e=x.service.listPending(2)[0];assert.equal(e.candidates[0].origin,'PDF/CSV');
    assert.throws(()=>x.service.decide(2,e.id,'overwrite_existing',target),/LOCAL_SHARE_OVERWRITE_UNSAFE/);
    x.service.decide(2,e.id,'keep_existing');
    assert.equal(rows(x.db,2).length,1);
  }finally{x.db.close();}
});
