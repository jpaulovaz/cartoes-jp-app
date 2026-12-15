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
const {migratePluggyV71}=require('../../src/pluggy/schema-v71');
const {createRepository}=require('../../src/pluggy/repository');
const {createLinkService}=require('../../src/pluggy/links');
const {createPolicyService}=require('../../src/pluggy/policy-l3');
const {createPreviewService}=require('../../src/pluggy/preview-l3');
const {createFinanceService}=require('../../src/pluggy/finance-l4');
const {createDuplicateService}=require('../../src/pluggy/duplicates-fin07b1');
const {createL5Service}=require('../../src/pluggy/sync-l5');

const ITEM='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ACC='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const TX='00000000-0000-4000-8000-000000000001';
const BILL='00000000-0000-4000-8000-000000000900';

function dbFixture(){
  const db=new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,email TEXT,status TEXT DEFAULT 'active');
    INSERT INTO users(id,name,email,status) VALUES(1,'Titular','t@example.test','active');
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
  migratePluggyL1(db);migratePluggyL2(db);migratePluggyL3(db);migratePluggyL4(db);migratePluggyL4A(db);migratePluggyL5(db);migratePluggyL52(db);migratePluggyL61(db);migratePluggyFin07B1(db);migratePluggyV71(db);
  const cardId=Number(db.prepare("INSERT INTO cards(user_id,name,active,close_day,due_day,brand,created_at) VALUES(1,'Banco Inter',1,6,15,'MASTERCARD','x')").run().lastInsertRowid);
  const personId=Number(db.prepare("INSERT INTO people(user_id,name,active,is_owner,status,profile_kind) VALUES(1,'Pessoa',1,0,'active','contact')").run().lastInsertRowid);
  const repo=createRepository(db);
  repo.addItem(1,ITEM,'Inter',{id:ITEM,status:'UPDATED',executionStatus:'SUCCESS',connector:{name:'Banco Inter'}});
  const run=repo.beginRun(1,ITEM);
  repo.commitSnapshot(1,ITEM,run,{id:ITEM,status:'UPDATED',executionStatus:'SUCCESS',connector:{name:'Banco Inter'}},[{account:{id:ACC,type:'CREDIT',subtype:'CREDIT_CARD',name:'BLACK',number:'1702',creditData:{brand:'MASTERCARD',status:'ACTIVE'}},bills:[{id:BILL,dueDate:'2027-01-12',billClosingDate:'2027-01-04',totalAmount:0}],transactions:[{id:TX,accountId:ACC,date:'2026-12-05T12:00:00Z',amount:47.89,description:'RESTAURANTE',category:'Eating out',categoryId:'11010000',status:'POSTED',type:'DEBIT',operationType:'PAGAMENTO',creditCardMetadata:{cardNumber:'7125',billForecastDate:'2027-01',billId:BILL,purchaseDate:'2026-12-05T12:00:00Z',transactionDateTime:'2026-12-05T12:00:00Z'}}]}],1);
  const links=createLinkService(db);links.accountCardLink(1,ITEM,ACC,cardId);links.saveEnding(1,ITEM,ACC,'7125','card',personId);
  const policies=createPolicyService(db);const preview=createPreviewService(db);
  const p=policies.savePolicy(1,ITEM,{scope:'current',mode:'auto'});
  const v=preview.preview(1,ITEM,p);policies.approvePreview(1,ITEM,v.digest,(u,i,q)=>preview.preview(u,i,q));
  db.prepare(`INSERT INTO transactions(user_id,card_id,txn_date,description,amount_cents,due_month,due_year,created_at) VALUES(1,?,'2026-12-05','Almoço',4789,1,2027,'x')`).run(cardId);
  const duplicates=createDuplicateService(db);const finance=createFinanceService(db,policies,preview,{duplicateService:duplicates});
  return {db,policies,duplicates,finance};
}

test('direct remote import cannot bypass inactive policy',()=>{
  const x=dbFixture();try{
    assert.equal(x.policies.getPolicy(1,ITEM).activated_at,null);
    assert.throws(()=>x.finance.importRemote(1,ITEM,ACC,TX),/L5_POLICY_NOT_ACTIVE/);
  }finally{x.db.close();}
});

test('saving automatic policy may be activated once and imports current eligible snapshot immediately',()=>{
  const x=dbFixture();try{
    // Remove the local manual duplicate from this fixture so the remote row is clean.
    x.db.prepare("DELETE FROM transactions WHERE user_id=1 AND description='Almoço'").run();
    const l5=createL5Service(x.db,{duplicateService:x.duplicates});
    const out=l5.activateConfiguredPolicy(1,ITEM);
    assert.ok(out.policy.activated_at);
    assert.equal(out.imported,1);
    assert.ok(out.nextSyncAt);
    assert.equal(x.db.prepare("SELECT COUNT(*) n FROM pluggy_financial_links WHERE user_id=1 AND state='active'").get().n,1);
  }finally{x.db.close();}
});

test('Pluggy stores remote category, applies it only on initial creation and keeps manual recategorization editable',()=>{
  const x=dbFixture();try{
    x.db.prepare("DELETE FROM transactions WHERE user_id=1 AND description='Almoço'").run();
    const seen=[];
    const l5=createL5Service(x.db,{duplicateService:x.duplicates,resolvePurchaseCategoryId:(userId,name,categoryId)=>{
      seen.push({userId,name,categoryId});
      return 77;
    }});
    const out=l5.activateConfiguredPolicy(1,ITEM);
    assert.equal(out.imported,1);
    assert.deepEqual(seen,[{userId:1,name:'Eating out',categoryId:'11010000'}]);

    const remote=x.db.prepare('SELECT category_name,category_id FROM pluggy_transactions WHERE user_id=1 AND item_id=? AND transaction_id=?').get(ITEM,TX);
    assert.equal(remote.category_name,'Eating out');
    assert.equal(remote.category_id,'11010000');

    const local=x.db.prepare(`SELECT t.id,t.purchase_category_id,t.raw_json
      FROM transactions t JOIN pluggy_financial_links pfl ON pfl.local_txn_id=t.id
      WHERE pfl.user_id=1 AND pfl.item_id=? AND pfl.transaction_id=? AND pfl.state='active'`).get(ITEM,TX);
    assert.equal(local.purchase_category_id,77);
    const raw=JSON.parse(local.raw_json);
    assert.equal(raw.pluggyCategory,'Eating out');
    assert.equal(raw.pluggyCategoryId,'11010000');

    assert.doesNotThrow(()=>x.db.prepare('UPDATE transactions SET purchase_category_id=88 WHERE id=?').run(local.id));
    assert.equal(x.db.prepare('SELECT purchase_category_id FROM transactions WHERE id=?').get(local.id).purchase_category_id,88);
    assert.throws(()=>x.db.prepare('UPDATE transactions SET amount_cents=9999 WHERE id=?').run(local.id),/PLUGGY_FINANCIAL_IMMUTABLE/);
  }finally{x.db.close();}
});

test('review activates and schedules without importing; manual activates without schedule',()=>{
  const review=dbFixture();try{
    review.db.prepare("UPDATE pluggy_import_policies SET mode='review' WHERE user_id=1 AND item_id=?").run(ITEM);
    const l5=createL5Service(review.db,{duplicateService:review.duplicates});
    const out=l5.activateConfiguredPolicy(1,ITEM);
    assert.ok(out.policy.activated_at);assert.ok(out.nextSyncAt);assert.equal(out.imported,0);
    assert.equal(review.db.prepare("SELECT COUNT(*) n FROM pluggy_financial_links WHERE user_id=1").get().n,0);
  }finally{review.db.close();}
  const manual=dbFixture();try{
    manual.db.prepare("UPDATE pluggy_import_policies SET mode='manual' WHERE user_id=1 AND item_id=?").run(ITEM);
    const l5=createL5Service(manual.db,{duplicateService:manual.duplicates});
    const out=l5.activateConfiguredPolicy(1,ITEM);
    assert.ok(out.policy.activated_at);assert.equal(out.nextSyncAt,null);assert.equal(out.imported,0);
  }finally{manual.db.close();}
});

test('manual/review financial apply needs current digest and selection, not a separate preview approval',()=>{
  const x=dbFixture();try{
    x.db.prepare("DELETE FROM transactions WHERE user_id=1 AND description='Almoço'").run();
    x.db.prepare("UPDATE pluggy_import_policies SET mode='manual' WHERE user_id=1 AND item_id=?").run(ITEM);
    const l5=createL5Service(x.db,{duplicateService:x.duplicates});l5.activateConfiguredPolicy(1,ITEM);
    let policy=x.policies.getPolicy(1,ITEM);
    let view=require('../../src/pluggy/preview-l3').createPreviewService(x.db).preview(1,ITEM,policy);
    const row=view.rows.find(r=>r.transaction_id===TX);assert.ok(row);
    x.policies.saveDecision(1,ITEM,ACC,TX,'include',row.fingerprint);
    policy=x.policies.getPolicy(1,ITEM);view=require('../../src/pluggy/preview-l3').createPreviewService(x.db).preview(1,ITEM,policy);
    assert.equal(view.approvedCurrent,false);
    const result=x.finance.apply(1,ITEM,view.digest);
    assert.equal(result.created,1);
  }finally{x.db.close();}
});

test('UI contract removes extra preview/activation steps and automatic save activates directly',()=>{
  const route=fs.readFileSync(path.join(__dirname,'../../src/pluggy/routes.js'),'utf8');
  const view=fs.readFileSync(path.join(__dirname,'../../views/pluggy-import.ejs'),'utf8');
  assert.match(route,/activateConfiguredPolicy/);
  assert.doesNotMatch(view,/Aguardando confirmação da prévia/);
  assert.doesNotMatch(view,/>Ativar importação</);
  assert.doesNotMatch(view,/confirm_financial_write/);
  assert.match(view,/data-import-policy-picker/);
  assert.doesNotMatch(view,/Entenda estas opções/);
  assert.doesNotMatch(view,/Ainda não configurado/);
  assert.match(view,/Importar selecionadas/);
});

test('consolidated Pre-Prod source does not ship the laboratory reset executable',()=>{
  const resetPath=path.join(__dirname,'../../scripts/reset-pluggy-lab-fin07b2.js');
  const resetModule=path.join(__dirname,'../../src/pluggy/reset-lab-l4a.js');
  assert.equal(fs.existsSync(resetPath),false);
  assert.equal(fs.existsSync(resetModule),true,'modulo sintetico permanece apenas para regressao/testes');
});
