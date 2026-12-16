'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {migratePluggyL1}=require('../../src/pluggy/schema');
const {migratePluggyL2}=require('../../src/pluggy/schema-l2');
const {migratePluggyL3}=require('../../src/pluggy/schema-l3');
const {migratePluggyL4}=require('../../src/pluggy/schema-l4');
const {migratePluggyL4A}=require('../../src/pluggy/schema-l4a');
const {migratePluggyL5}=require('../../src/pluggy/schema-l5');
const {migratePluggyL51}=require('../../src/pluggy/schema-l5-1');
const {migratePluggyL52}=require('../../src/pluggy/schema-l5-2');
const {migratePluggyL61}=require('../../src/pluggy/schema-l6-1');
const {migratePluggyFin07B1}=require('../../src/pluggy/schema-fin07b1');
const {migratePluggyFin07C1}=require('../../src/pluggy/schema-fin07c1');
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
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const REMOTE={id:ITEM,status:'UPDATED',executionStatus:'SUCCESS',connector:{name:'Banco Inter'}};
const ACCOUNT={id:ACC,type:'CREDIT',subtype:'CREDIT_CARD',name:'BLACK',number:'1702',creditData:{brand:'MASTERCARD',status:'ACTIVE'}};
const BILL={id:id(900),dueDate:'2027-01-12',billClosingDate:'2027-01-04',totalAmount:0};
function remoteTxn(n,{date='2026-12-05',amount=47.89,description='RESTAURANTE GRANDE RIO',last4='7125',status='POSTED'}={}){
  return {id:id(n),accountId:ACC,date:`${date}T12:00:00Z`,amount,description,status,type:amount<0?'CREDIT':'DEBIT',operationType:'PAGAMENTO',
    creditCardMetadata:{cardNumber:last4,billForecastDate:'2027-01',billId:BILL.id,purchaseDate:`${date}T12:00:00Z`,transactionDateTime:`${date}T12:00:00Z`}};
}
function makeDb(remote=[]){
  const db=new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,email TEXT,status TEXT DEFAULT 'active');
    INSERT INTO users(id,name,email,status) VALUES(1,'Titular','titular@example.test','active'),(2,'Irmã','irma@example.test','active');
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
  db.transaction=fn=>(...args)=>{db.exec('BEGIN');try{const out=fn(...args);db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}};
  migratePluggyL1(db);migratePluggyL2(db);migratePluggyL3(db);migratePluggyL4(db);migratePluggyL4A(db);migratePluggyL5(db);migratePluggyL51(db);migratePluggyL52(db);migratePluggyL61(db);migratePluggyFin07B1(db);migratePluggyFin07C1(db);
  const card1=Number(db.prepare("INSERT INTO cards(user_id,name,active,close_day,due_day,brand,created_at) VALUES(1,'Banco Inter',1,6,15,'MASTERCARD','x')").run().lastInsertRowid);
  const card2=Number(db.prepare("INSERT INTO cards(user_id,name,active,close_day,due_day,brand,created_at) VALUES(2,'Cartão da irmã',1,8,18,'MASTERCARD','x')").run().lastInsertRowid);
  const sisterPerson=Number(db.prepare("INSERT INTO people(user_id,name,active,is_owner,status,profile_kind) VALUES(1,'Irmã',1,0,'active','contact')").run().lastInsertRowid);
  db.prepare("INSERT INTO people(user_id,name,active,is_owner,status,profile_kind) VALUES(2,'Irmã',1,1,'active','self')").run();
  db.prepare("INSERT INTO friendships(user_low_id,user_high_id,status,created_at,updated_at) VALUES(1,2,'active','x','x')").run();
  db.prepare("INSERT INTO person_app_links(owner_user_id,person_id,linked_user_id,created_at) VALUES(1,?,2,'x')").run(sisterPerson);
  db.prepare("INSERT INTO pluggy_credentials(user_id,client_id,encrypted_secret,enabled,created_at,updated_at) VALUES(1,'CLIENTE-PRESERVAR','SEGREDO-CRIPTO',1,'x','x')").run();
  const repo=createRepository(db);repo.addItem(1,ITEM,'Inter',REMOTE);const run=repo.beginRun(1,ITEM);repo.commitSnapshot(1,ITEM,run,REMOTE,[{account:ACCOUNT,bills:[BILL],transactions:remote}],1);
  const links=createLinkService(db);links.accountCardLink(1,ITEM,ACC,card1);links.saveEnding(1,ITEM,ACC,'7125','card',sisterPerson);
  const policy=createPolicyService(db),preview=createPreviewService(db);
  function activateAuto(){
    const p=policy.savePolicy(1,ITEM,{scope:'all',mode:'auto'});const v=preview.preview(1,ITEM,p);
    policy.approvePreview(1,ITEM,v.digest,(u,i,q)=>preview.preview(u,i,q));
    db.prepare("UPDATE pluggy_import_policies SET activated_at='2026-12-11T00:00:00Z' WHERE user_id=1 AND item_id=?").run(ITEM);
    return preview.preview(1,ITEM,policy.getPolicy(1,ITEM)).digest;
  }
  return {db,repo,links,policy,preview,activateAuto,card1,card2,sisterPerson};
}
function addLocal(db,{userId=1,cardId,date='2026-12-05',amountCents=4789,description='Almoço',month=1,year=2027,viaImport=false}={}){
  let importId=null;if(viaImport){importId=Number(db.prepare('INSERT INTO imports(user_id,month,year) VALUES(?,?,?)').run(userId,month,year).lastInsertRowid);}
  return Number(db.prepare(`INSERT INTO transactions(user_id,import_id,card_id,txn_date,description,amount_cents,due_month,due_year,created_at)
    VALUES(?,?,?,?,?,?,?,?,?)`).run(userId,importId,cardId,date,description,amountCents,month,year,'x').lastInsertRowid);
}
function close(x){x.db.close();}

test('FIN-07B1 migration is idempotent',()=>{const x=makeDb([remoteTxn(1)]);try{migratePluggyFin07B1(x.db);migratePluggyFin07B1(x.db);assert.equal(x.db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type='table' AND name='pluggy_duplicate_cases'").get().n,1);}finally{close(x);}});

test('automatic import holds manual duplicate by card/date/value/competence even with different description and imports clean rows',()=>{
  const x=makeDb([remoteTxn(1),remoteTxn(2,{date:'2026-12-06',amount:20,description:'CAFÉ'})]);try{
    addLocal(x.db,{cardId:x.card1,description:'Almoço'});x.activateAuto();
    const notified=[];const duplicates=createDuplicateService(x.db,{onNewCases:p=>notified.push(p)});
    const finance=createFinanceService(x.db,x.policy,x.preview,{duplicateService:duplicates,onDuplicateCases:p=>notified.push(p)});
    const out=finance.applyAutomatic(1,ITEM);
    assert.equal(out.created,1);assert.equal(out.duplicate_review,1);assert.equal(out.duplicateNew,1);
    assert.equal(duplicates.countOpen(1),1);
    const c=duplicates.listOpen(1)[0];assert.equal(c.local_description,'Almoço');assert.equal(c.pluggy_description,'RESTAURANTE GRANDE RIO');
    assert.equal(x.db.prepare("SELECT COUNT(*) n FROM transactions WHERE user_id=1 AND description LIKE 'CAFÉ%'").get().n,1);
    assert.equal(x.db.prepare("SELECT COUNT(*) n FROM pluggy_financial_links WHERE user_id=1 AND state='active'").get().n,1);
    assert.equal(notified.length,1);
    const again=finance.applyAutomatic(1,ITEM);assert.equal(again.duplicateNew,0);assert.equal(notified.length,1);
  }finally{close(x);}
});

test('PDF/CSV existing purchase is also held for human review without requiring equal description',()=>{
  const x=makeDb([remoteTxn(3,{description:'POSTO BANCO DESC'})]);try{
    addLocal(x.db,{cardId:x.card1,description:'Combustível',viaImport:true});x.activateAuto();
    const dup=createDuplicateService(x.db);const finance=createFinanceService(x.db,x.policy,x.preview,{duplicateService:dup});
    const out=finance.applyAutomatic(1,ITEM);assert.equal(out.created,0);assert.equal(out.duplicate_review,1);
    const c=dup.listOpen(1)[0];assert.equal(c.local_origin,'PDF/CSV');assert.equal(c.local_description,'Combustível');assert.equal(c.pluggy_description,'POSTO BANCO DESC');
  }finally{close(x);}
});

test('different card, date, amount or competence does not block owner import',()=>{
  const variants=[
    {cardId:999,date:'2026-12-05',amountCents:4789,month:1,year:2027},
    {cardId:null,date:'2026-12-04',amountCents:4789,month:1,year:2027},
    {cardId:null,date:'2026-12-05',amountCents:4790,month:1,year:2027},
    {cardId:null,date:'2026-12-05',amountCents:4789,month:2,year:2027},
  ];
  for(const [idx,v] of variants.entries()){
    const x=makeDb([remoteTxn(10+idx)]);try{
      const card=v.cardId===999?x.card2:x.card1;addLocal(x.db,{userId:v.cardId===999?2:1,cardId:card,date:v.date,amountCents:v.amountCents,month:v.month,year:v.year});
      x.activateAuto();const dup=createDuplicateService(x.db);const finance=createFinanceService(x.db,x.policy,x.preview,{duplicateService:dup});
      assert.equal(finance.applyAutomatic(1,ITEM).created,1);assert.equal(dup.countOpen(1),0);
    }finally{close(x);}
  }
});

test('different Pluggy remote IDs remain independent and are never similarity-deduplicated',()=>{
  const x=makeDb([remoteTxn(1),remoteTxn(2)]);try{
    x.activateAuto();const dup=createDuplicateService(x.db);const finance=createFinanceService(x.db,x.policy,x.preview,{duplicateService:dup});
    const out=finance.applyAutomatic(1,ITEM);assert.equal(out.created,2);assert.equal(dup.countOpen(1),0);
    assert.equal(x.db.prepare("SELECT COUNT(*) n FROM pluggy_financial_links WHERE state='active'").get().n,2);
  }finally{close(x);}
});

test('owner decision import_anyway releases held remote; keep_existing suppresses it on later cycles',()=>{
  const x=makeDb([remoteTxn(1)]);try{
    addLocal(x.db,{cardId:x.card1});x.activateAuto();const dup=createDuplicateService(x.db);const finance=createFinanceService(x.db,x.policy,x.preview,{duplicateService:dup});
    finance.applyAutomatic(1,ITEM);let c=dup.listOpen(1)[0];dup.resolve(1,c.id,'import_anyway');
    const imported=finance.importRemote(1,ITEM,ACC,id(1));assert.ok(imported.localId);assert.equal(x.db.prepare("SELECT COUNT(*) n FROM pluggy_financial_links WHERE state='active'").get().n,1);
  }finally{close(x);}

  const y=makeDb([remoteTxn(1)]);try{
    addLocal(y.db,{cardId:y.card1});y.activateAuto();const dup=createDuplicateService(y.db);const finance=createFinanceService(y.db,y.policy,y.preview,{duplicateService:dup});
    finance.applyAutomatic(1,ITEM);const c=dup.listOpen(1)[0];dup.resolve(1,c.id,'keep_existing');
    const again=finance.applyAutomatic(1,ITEM);assert.equal(again.created,0);assert.equal(again.duplicate_kept,1);
    assert.equal(y.db.prepare("SELECT COUNT(*) n FROM pluggy_financial_links WHERE state='active'").get().n,0);
  }finally{close(y);}
});

test('a no-longer-matching case reopens if the local collision appears again',()=>{
  const x=makeDb([remoteTxn(8)]);try{
    const local=addLocal(x.db,{cardId:x.card1});x.activateAuto();const dup=createDuplicateService(x.db);
    const raw=x.preview.preview(1,ITEM,x.policy.getPolicy(1,ITEM)).rows.find(r=>r.transaction_id===id(8));
    let c=dup.ownerCheck(1,raw);assert.equal(c.blocked,true);assert.equal(dup.countOpen(1),1);
    x.db.prepare('DELETE FROM transactions WHERE id=? AND user_id=1').run(local);c=dup.ownerCheck(1,raw);assert.equal(c.blocked,false);assert.equal(dup.countOpen(1),0);
    addLocal(x.db,{cardId:x.card1});c=dup.ownerCheck(1,raw);assert.equal(c.blocked,true);assert.equal(c.created,true);assert.equal(dup.countOpen(1),1);
  }finally{close(x);}
});

test('shared projection uses recipient card for duplicate review, show_both materializes and keep_existing suppresses',()=>{
  const x=makeDb([remoteTxn(1)]);try{
    x.activateAuto();const dup=createDuplicateService(x.db);const finance=createFinanceService(x.db,x.policy,x.preview,{duplicateService:dup});finance.applyAutomatic(1,ITEM);
    addLocal(x.db,{userId:2,cardId:x.card2,date:'2026-12-05',amountCents:4789,description:'Almoço da irmã',month:1,year:2027});
    const shares=createShareService(x.db,{duplicateService:dup});const invite=shares.invite(1,ITEM,ACC,'7125',x.sisterPerson);
    shares.respond(2,invite.id,{action:'accept',scope:'all',recipient_card_mode:'existing',recipient_card_id:x.card2});
    assert.equal(x.db.prepare("SELECT COUNT(*) n FROM pluggy_shared_financial_links WHERE recipient_user_id=2 AND state='active'").get().n,0);
    assert.equal(dup.countOpen(2),1);
    let c=dup.listOpen(2)[0];assert.equal(c.context,'shared');assert.equal(c.details.sharedAmountCents,4789);assert.equal(c.details.recipientCardId,x.card2);
    dup.resolve(2,c.id,'show_both');shares.syncShare(invite.id);
    const shadow=x.db.prepare(`SELECT t.* FROM pluggy_shared_financial_links l JOIN transactions t ON t.user_id=l.recipient_user_id AND t.id=l.recipient_local_txn_id WHERE l.share_id=? AND l.state='active'`).get(invite.id);
    assert.equal(shadow.amount_cents,4789);assert.equal(shadow.card_id,x.card2);
  }finally{close(x);}

  const y=makeDb([remoteTxn(1)]);try{
    y.activateAuto();const dup=createDuplicateService(y.db);const finance=createFinanceService(y.db,y.policy,y.preview,{duplicateService:dup});finance.applyAutomatic(1,ITEM);
    addLocal(y.db,{userId:2,cardId:y.card2});
    const shares=createShareService(y.db,{duplicateService:dup});const invite=shares.invite(1,ITEM,ACC,'7125',y.sisterPerson);
    shares.respond(2,invite.id,{action:'accept',scope:'all',recipient_card_mode:'existing',recipient_card_id:y.card2});
    const c=dup.listOpen(2)[0];dup.resolve(2,c.id,'keep_existing');shares.syncShare(invite.id);
    assert.equal(y.db.prepare("SELECT COUNT(*) n FROM pluggy_shared_financial_links WHERE recipient_user_id=2 AND state='active'").get().n,0);
  }finally{close(y);}
});

test('reset removes all Pluggy state including duplicate queue/shares but preserves credentials and local/manual data',()=>{
  const x=makeDb([remoteTxn(1)]);try{
    const manual=addLocal(x.db,{cardId:x.card1,description:'Almoço'});x.activateAuto();const dup=createDuplicateService(x.db);const finance=createFinanceService(x.db,x.policy,x.preview,{duplicateService:dup});
    finance.applyAutomatic(1,ITEM);assert.equal(dup.countOpen(1),1);
    const shares=createShareService(x.db,{duplicateService:dup});const invite=shares.invite(1,ITEM,ACC,'7125',x.sisterPerson);shares.respond(2,invite.id,{action:'accept',scope:'all',recipient_card_mode:'existing',recipient_card_id:x.card2});
    x.db.prepare("INSERT INTO notifications(user_id,type,title,body,href,related_type,related_id,created_at) VALUES(1,'pluggy_duplicate_review','x','x','/pluggy','pluggy_duplicate_case',1,'x')").run();
    const before=x.db.prepare('SELECT * FROM pluggy_credentials WHERE user_id=1').get();const plan=planReset(x.db,1);assert.ok(plan.counts.pluggy_duplicate_cases>=1);assert.ok(plan.counts.pluggy_card_ending_shares>=1);
    applyReset(x.db,1);
    assert.deepEqual(x.db.prepare('SELECT * FROM pluggy_credentials WHERE user_id=1').get(),before);
    assert.ok(x.db.prepare('SELECT 1 FROM transactions WHERE id=? AND user_id=1').get(manual));
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM pluggy_items WHERE user_id=1').get().n,0);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM pluggy_duplicate_cases WHERE viewer_user_id=1 OR owner_user_id=1').get().n,0);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM pluggy_card_ending_shares WHERE owner_user_id=1 OR recipient_user_id=1').get().n,0);
    assert.equal(x.db.prepare("SELECT COUNT(*) n FROM notifications WHERE user_id=1 AND type LIKE 'pluggy_%'").get().n,0);
  }finally{close(x);}
});

// 7.3.4: a mesma identidade bancaria pode reaparecer sob outro Item no Passaporte.
const NEW_ITEM='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const THIRD_ITEM='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
function addSecondItem(x,itemId,remote){
  x.repo.addItem(1,itemId,'Inter Passaporte',{...REMOTE,id:itemId});
  const run=x.repo.beginRun(1,itemId);
  x.repo.commitSnapshot(1,itemId,run,{...REMOTE,id:itemId},[{account:ACCOUNT,bills:[BILL],transactions:remote}],1);
  x.links.accountCardLink(1,itemId,ACC,x.card1);
  x.links.saveEnding(1,itemId,ACC,'7125','card',x.sisterPerson);
  const p=x.policy.savePolicy(1,itemId,{scope:'all',mode:'auto'});
  const v=x.preview.preview(1,itemId,p);
  x.policy.approvePreview(1,itemId,v.digest,(u,i,q)=>x.preview.preview(u,i,q));
  x.db.prepare("UPDATE pluggy_import_policies SET activated_at='2026-12-11T00:00:00Z' WHERE user_id=1 AND item_id=?").run(itemId);
}
function financeWithDup(x){
  const duplicates=createDuplicateService(x.db);
  return {duplicates,finance:createFinanceService(x.db,x.policy,x.preview,{duplicateService:duplicates})};
}
test('7.3.4: Item antigo removido + mesma conta/transacao migra sem duplicar compra, rateio ou categoria',()=>{
  const x=makeDb([remoteTxn(555,{amount:80.97,description:'DROGARIAS UNIDAS',last4:'7125'})]);
  try{
    x.activateAuto();
    const old=financeWithDup(x).finance.applyAutomatic(1,ITEM);assert.equal(old.created,1);
    const local=x.db.prepare("SELECT id,raw_json FROM transactions WHERE user_id=1 AND raw_json LIKE '%\"pluggy\":true%'").get();
    const alloc=x.db.prepare('SELECT * FROM allocations WHERE transaction_id=?').all(local.id);
    assert.equal(alloc.length,1);assert.equal(alloc[0].share_cents,8097);
    x.repo.removeItem(1,ITEM);
    addSecondItem(x,NEW_ITEM,[remoteTxn(555,{amount:80.97,description:'DROGARIAS UNIDAS',last4:'7125'})]);
    const outcome=financeWithDup(x).finance.applyAutomatic(1,NEW_ITEM);
    assert.equal(outcome.created,0);assert.equal(outcome.migrated,1);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM transactions WHERE user_id=1').get().n,1);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM allocations WHERE transaction_id=?').get(local.id).n,1);
    assert.equal(x.db.prepare("SELECT item_id FROM pluggy_financial_links WHERE local_txn_id=? AND state='active'").get(local.id).item_id,NEW_ITEM);
    assert.equal(JSON.parse(x.db.prepare('SELECT raw_json FROM transactions WHERE id=?').get(local.id).raw_json).itemId,NEW_ITEM);
    assert.equal(x.db.prepare("SELECT COUNT(*) n FROM pluggy_audit_events WHERE event_type='item_migrated'").get().n,1);
    assert.equal(financeWithDup(x).finance.applyAutomatic(1,NEW_ITEM).already,1);
  }finally{close(x);}
});

test('7.3.4: Item antigo ainda cadastrado bloqueia importacao da mesma identidade e abre revisao',()=>{
  const x=makeDb([remoteTxn(556)]);
  try{
    x.activateAuto();financeWithDup(x).finance.applyAutomatic(1,ITEM);
    addSecondItem(x,NEW_ITEM,[remoteTxn(556)]);
    const {finance,duplicates}=financeWithDup(x);
    const out=finance.applyAutomatic(1,NEW_ITEM);
    assert.equal(out.created,0);assert.equal(out.duplicate_review,1);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM transactions WHERE user_id=1').get().n,1);
    const cases=duplicates.listOpen(1);assert.equal(cases.length,1);
    assert.equal(cases[0].local_origin,'Pluggy (outra conexao)');
    assert.equal(cases[0].details.bankIdentityMatch,true);
  }finally{close(x);}
});

test('7.3.4: divergencia de valor entre Items exige revisao, nao cria segunda compra',()=>{
  const x=makeDb([remoteTxn(557)]);
  try{
    x.activateAuto();financeWithDup(x).finance.applyAutomatic(1,ITEM);
    x.repo.removeItem(1,ITEM);
    addSecondItem(x,NEW_ITEM,[remoteTxn(557,{amount:49.99})]);
    const out=financeWithDup(x).finance.applyAutomatic(1,NEW_ITEM);
    assert.equal(out.created,0);assert.equal(out.duplicate_review,1);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM transactions WHERE user_id=1').get().n,1);
  }finally{close(x);}
});

test('7.3.4: tombstone user_deleted antigo nao pode ressuscitar em novo Item',()=>{
  const x=makeDb([remoteTxn(558)]);
  try{
    x.activateAuto();financeWithDup(x).finance.applyAutomatic(1,ITEM);
    const id=x.db.prepare("SELECT local_txn_id FROM pluggy_financial_links WHERE user_id=1 AND state='active'").get().local_txn_id;
    financeWithDup(x).finance.deleteIndividual(1,id);
    x.repo.removeItem(1,ITEM);
    addSecondItem(x,NEW_ITEM,[remoteTxn(558)]);
    const out=financeWithDup(x).finance.applyAutomatic(1,NEW_ITEM);
    assert.equal(out.created,0);assert.equal(out.suppressed,1);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM transactions WHERE user_id=1').get().n,0);
  }finally{close(x);}
});

test('7.3.4: migracao consecutiva por tres Items ignora tombstone de migracao anterior',()=>{
  const x=makeDb([remoteTxn(559)]);
  try{
    x.activateAuto();financeWithDup(x).finance.applyAutomatic(1,ITEM);
    x.repo.removeItem(1,ITEM);addSecondItem(x,NEW_ITEM,[remoteTxn(559)]);
    assert.equal(financeWithDup(x).finance.applyAutomatic(1,NEW_ITEM).migrated,1);
    x.repo.removeItem(1,NEW_ITEM);addSecondItem(x,THIRD_ITEM,[remoteTxn(559)]);
    assert.equal(financeWithDup(x).finance.applyAutomatic(1,THIRD_ITEM).migrated,1);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM transactions WHERE user_id=1').get().n,1);
  }finally{close(x);}
});

test('7.3.4: reset remove dados de parcelamento Pluggy e preserva cards locais e credenciais',()=>{
  const x=makeDb([remoteTxn(560)]);
  try{
    require('../../src/pluggy/schema-v61').migratePluggyV61(x.db);
    x.activateAuto();financeWithDup(x).finance.applyAutomatic(1,ITEM);
    const groupId=Number(x.db.prepare(`INSERT INTO pluggy_installment_groups
      (user_id,item_id,account_id,total_installments,created_at,updated_at) VALUES(1,?,?,2,'x','x')`).run(ITEM,ACC).lastInsertRowid);
    x.db.prepare(`INSERT INTO pluggy_installment_members
      (group_id,user_id,item_id,account_id,transaction_id,total_installments,first_seen_at,last_seen_at)
      VALUES(?,1,?,?,?,2,'x','x')`).run(groupId,ITEM,ACC,id(560));
    const before=x.db.prepare('SELECT * FROM pluggy_credentials WHERE user_id=1').get();
    const plan=planReset(x.db,1);
    assert.equal(plan.counts.pluggy_installment_groups,1);
    applyReset(x.db,1);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM pluggy_installment_groups').get().n,0);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM pluggy_installment_members').get().n,0);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM cards WHERE user_id=1').get().n,1);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM transactions WHERE user_id=1').get().n,0);
    assert.deepEqual(x.db.prepare('SELECT * FROM pluggy_credentials WHERE user_id=1').get(),before);
  }finally{close(x);}
});

test('7.3.4: fallback entre Items segura importacao quando Account ID mudou, sem migrar por similaridade',()=>{
  const x=makeDb([remoteTxn(561,{amount:80.97})]);
  try{
    x.activateAuto();financeWithDup(x).finance.applyAutomatic(1,ITEM);x.repo.removeItem(1,ITEM);
    const changedAcc='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    x.repo.addItem(1,NEW_ITEM,'Passaporte',{...REMOTE,id:NEW_ITEM});
    const run=x.repo.beginRun(1,NEW_ITEM);
    x.repo.commitSnapshot(1,NEW_ITEM,run,{...REMOTE,id:NEW_ITEM},
      [{account:{...ACCOUNT,id:changedAcc},bills:[BILL],transactions:[{...remoteTxn(561,{amount:80.97}),accountId:changedAcc}]}],1);
    x.links.accountCardLink(1,NEW_ITEM,changedAcc,x.card1);
    x.links.saveEnding(1,NEW_ITEM,changedAcc,'7125','card',x.sisterPerson);
    const p=x.policy.savePolicy(1,NEW_ITEM,{scope:'all',mode:'auto'});
    const v=x.preview.preview(1,NEW_ITEM,p);x.policy.approvePreview(1,NEW_ITEM,v.digest,(u,i,q)=>x.preview.preview(u,i,q));
    x.db.prepare("UPDATE pluggy_import_policies SET activated_at='2026-12-11T00:00:00Z' WHERE user_id=1 AND item_id=?").run(NEW_ITEM);
    const {finance,duplicates}=financeWithDup(x);const out=finance.applyAutomatic(1,NEW_ITEM);
    assert.equal(out.created,0);assert.equal(out.duplicate_review,1);
    assert.equal(duplicates.listOpen(1)[0].details.crossItemFinancialMatch,true);
  }finally{close(x);}
});

test('7.3.4: compartilhamento ativo impede transferencia automatica e bloqueia compra nova',()=>{
  const x=makeDb([remoteTxn(562)]);
  try{
    x.activateAuto();financeWithDup(x).finance.applyAutomatic(1,ITEM);
    x.db.prepare(`INSERT INTO pluggy_card_ending_shares
      (owner_user_id,recipient_user_id,owner_person_id,item_id,account_id,card_last4,local_card_id,card_label,status,scope,created_at,updated_at)
      VALUES(1,2,?,?,?,?,?,'Inter','accepted','all','x','x')`).run(x.sisterPerson,ITEM,ACC,'7125',x.card1);
    x.repo.removeItem(1,ITEM);addSecondItem(x,NEW_ITEM,[remoteTxn(562)]);
    const {finance,duplicates}=financeWithDup(x);const out=finance.applyAutomatic(1,NEW_ITEM);
    assert.equal(out.created,0);assert.equal(out.migrated,0);assert.equal(out.duplicate_review,1);
    assert.equal(duplicates.listOpen(1).length,1);
  }finally{close(x);}
});

test('7.3.4: decisao import_anyway antiga nao pode criar segundo vinculo para mesma identidade bancaria',()=>{
  const x=makeDb([remoteTxn(563)]);
  try{
    x.activateAuto();financeWithDup(x).finance.applyAutomatic(1,ITEM);
    addSecondItem(x,NEW_ITEM,[remoteTxn(563)]);
    const {finance,duplicates}=financeWithDup(x);
    finance.applyAutomatic(1,NEW_ITEM);
    const c=duplicates.listOpen(1)[0];duplicates.resolve(1,c.id,'import_anyway');
    const out=finance.applyAutomatic(1,NEW_ITEM);
    assert.equal(out.created,0);assert.equal(out.duplicate_review,1);
    assert.equal(duplicates.listOpen(1).length,1);
  }finally{close(x);}
});

test('7.4: importar e sobrescrever preserva ID, rateios e categoria manual e vincula a transação Pluggy',()=>{
  const x=makeDb([remoteTxn(781,{amount:80.97,description:'DROGARIAS UNIDAS',last4:'7125'})]);
  try{
    require('../../src/pluggy/schema-v74').migratePluggyV74(x.db);
    const local=addLocal(x.db,{cardId:x.card1,amountCents:8097,description:'Farmácia'});
    x.db.prepare('UPDATE transactions SET purchase_category_id=9 WHERE id=?').run(local);
    x.db.prepare('INSERT INTO allocations(user_id,transaction_id,person_id,share_cents) VALUES(1,?,?,8097)').run(local,x.sisterPerson);
    x.activateAuto();
    const duplicates=createDuplicateService(x.db);
    const finance=createFinanceService(x.db,x.policy,x.preview,{duplicateService:duplicates});
    const out=finance.applyAutomatic(1,ITEM);assert.equal(out.duplicate_review,1);
    const review=duplicates.listOpen(1)[0];assert.equal(review.local_candidate_txn_id,local);
    const applied=finance.overwriteRemote(1,ITEM,ACC,id(781),local,review.id);
    assert.equal(applied.localId,local);
    const txn=x.db.prepare('SELECT * FROM transactions WHERE id=?').get(local);
    assert.match(txn.description,/DROGARIAS UNIDAS/);
    assert.equal(txn.purchase_category_id,9);
    assert.equal(x.db.prepare('SELECT share_cents FROM allocations WHERE transaction_id=?').get(local).share_cents,8097);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM transactions WHERE user_id=1').get().n,1);
    assert.equal(x.db.prepare("SELECT COUNT(*) n FROM pluggy_financial_links WHERE local_txn_id=? AND state='active'").get(local).n,1);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM pluggy_overwrite_audit WHERE local_txn_id=?').get(local).n,1);
    assert.equal(finance.applyAutomatic(1,ITEM).already,1);
  }finally{close(x);}
});

test('7.4: sobrescrita bloqueia compras PDF, períodos fechados e alvos não correspondentes',()=>{
  const x=makeDb([remoteTxn(782)]);
  try{
    require('../../src/pluggy/schema-v74').migratePluggyV74(x.db);
    const pdf=addLocal(x.db,{cardId:x.card1,viaImport:true});x.activateAuto();
    const dup=createDuplicateService(x.db);const finance=createFinanceService(x.db,x.policy,x.preview,{duplicateService:dup});
    finance.applyAutomatic(1,ITEM);const review=dup.listOpen(1)[0];
    assert.throws(()=>finance.overwriteRemote(1,ITEM,ACC,id(782),pdf,review.id),/DUPLICATE_OVERWRITE_TARGET_INVALID/);
    const manual=addLocal(x.db,{cardId:x.card1});
    assert.throws(()=>finance.overwriteRemote(1,ITEM,ACC,id(782),manual,review.id),/DUPLICATE_OVERWRITE_TARGET_INVALID/);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM pluggy_financial_links').get().n,0);
  }finally{close(x);}
});
