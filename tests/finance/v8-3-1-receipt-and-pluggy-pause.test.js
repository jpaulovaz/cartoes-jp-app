'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {DatabaseSync}=require('node:sqlite');
const fs=require('node:fs');
const path=require('node:path');
const {migrateFinanceControlV820}=require('../../src/db/financeControlV820');
const {migrateFinanceDueAlertV829}=require('../../src/db/financeDueAlertV829');
const {migrateFinanceReceiptReminderV831}=require('../../src/db/financeReceiptReminderV831');
const {createFinanceControlService}=require('../../src/services/financeControl.service');
const {createFinanceDueAlertService}=require('../../src/services/financeDueAlert.service');
const {getMessageCatalogByKey,syncMessageCatalogWithDatabase}=require('../../src/messageCatalog');
const root=path.resolve(__dirname,'../..');
function fixture({beforeMigration}={}) {
 const db=new DatabaseSync(':memory:');
 db.exec(`PRAGMA foreign_keys=ON;
  CREATE TABLE users(id INTEGER PRIMARY KEY,status TEXT DEFAULT 'active',deleted_at TEXT);
  CREATE TABLE purchase_categories(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,active INTEGER,sort_order INTEGER);
  CREATE TABLE closed_months(user_id INTEGER,year INTEGER,month INTEGER);
  CREATE TABLE pluggy_bank_accounts(user_id INTEGER,item_id TEXT,account_id TEXT,enabled INTEGER,remote_present INTEGER,marketing_name TEXT,name TEXT,institution_name TEXT,number_last4 TEXT);
  CREATE TABLE user_notification_preferences(user_id INTEGER PRIMARY KEY,finance_date_alerts INTEGER DEFAULT 1);
  CREATE TABLE notifications(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,type TEXT,title TEXT,body TEXT,href TEXT);
  INSERT INTO users(id) VALUES(1),(2);
  INSERT INTO purchase_categories(id,user_id,name,active,sort_order) VALUES(1,1,'Salário',1,1);`);
 db.transaction=fn=>(...args)=>{db.exec('BEGIN IMMEDIATE');try{const result=fn(...args);db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}};
 migrateFinanceControlV820(db);
 if (beforeMigration) beforeMigration(db);
 migrateFinanceDueAlertV829(db);
 migrateFinanceReceiptReminderV831(db);
 const finance=createFinanceControlService({db});
 return {db,finance};
}
const base={description:'Salário',amount:'5.000,00',event_date:'2100-01-05',category_id:1,note:''};

test('8.3.1 migration only adds receipt reminder infrastructure, preserves historical entries and is idempotent',()=>{
 const {db}=fixture({beforeMigration(db){
  db.prepare("INSERT INTO fin_v2_oneoffs(user_id,kind,description,amount_cents,event_date,note,created_at,updated_at) VALUES (1,'receipt','Antigo',1200,'2026-01-05','','x','x')").run();
 }});
 migrateFinanceReceiptReminderV831(db);
 const old=db.prepare("SELECT amount_cents,remind_on_date FROM fin_v2_oneoffs WHERE description='Antigo'").get();
 assert.equal(old.amount_cents,1200);assert.equal(old.remind_on_date,0);
 const logs=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='fin_v2_receipt_reminder_logs'").get();
 assert.ok(logs);
 const cols=db.prepare('PRAGMA table_info(fin_v2_oneoffs)').all().map(c=>c.name);
 assert.equal(cols.filter(x=>x==='remind_on_date').length,1);
 assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);
 db.close();
});

test('8.3.1 future income participates in complete monthly totals and bank cash movements without status conversion',()=>{
 const {db,finance}=fixture();
 const id=Number(finance.saveOneoff(1,'receipt',base));
 const january=finance.monthView(1,2100,1);
 assert.equal(january.receipts[0].id,id);
 assert.equal(january.summary.receipts.total,500000);
 assert.equal(january.summary.receipts.count,1);
 assert.equal(january.receipts[0].remind_on_date,1);
 assert.equal(finance.monthView(1,2099,12).summary.receipts.total,0);
 assert.equal(finance.monthView(2,2100,1).summary.receipts.total,0);
 assert.equal(db.prepare("SELECT amount_cents FROM fin_v2_oneoffs WHERE id=?").get(id).amount_cents,500000);
 // The same cash movement path used by the dashboard/summary must include it.
 const {createFinanceControlRepository}=require('../../src/repositories/financeControl.repository');
 const cash=createFinanceControlRepository(db).cashMovements(1,'2100-01','2100-02');
 assert.ok(cash.some(row=>row.kind==='income'&&row.month_key==='2100-01'&&row.amount_cents===500000));
 db.close();
});

test('8.3.1 editing future receipt preserves reminder on unchanged date, reschedules on new date and blocks closed months',()=>{
 const {db,finance}=fixture();
 const id=Number(finance.saveOneoff(1,'receipt',base));
 finance.saveOneoff(1,'receipt',{...base,description:'Salário reajustado',amount:'5500,00'},id);
 assert.equal(finance.monthView(1,2100,1).receipts[0].remind_on_date,1);
 finance.saveOneoff(1,'receipt',{...base,event_date:'2100-02-05'},id);
 assert.equal(finance.monthView(1,2100,1).receipts.length,0);
 assert.equal(finance.monthView(1,2100,2).receipts[0].remind_on_date,1);
 finance.saveOneoff(1,'receipt',{...base,event_date:'2026-01-05'},id);
 assert.equal(finance.monthView(1,2026,1).receipts[0].remind_on_date,0);
 db.exec('INSERT INTO closed_months(user_id,year,month) VALUES(1,2100,3)');
 assert.throws(()=>finance.saveOneoff(1,'receipt',{...base,event_date:'2100-03-05'},id),/fechado/i);
 db.close();
});

test('8.3.1 due-day reminder sends once, user-scoped and respects preference; does not send three days early',()=>{
 const {db,finance}=fixture();
 const id=Number(finance.saveOneoff(1,'receipt',base));
 let enabled=true;
 const notifications=[];
 const createNotification=n=>{
  notifications.push(n);
  const entry=getMessageCatalogByKey(n.messageKey);
  assert.ok(entry,'notice must have editable catalog entry');
  assert.equal(n.messageVariables.descricao,'Salário');
  assert.equal(n.messageVariables.valor.replace(/\u00a0/g,' '),'R$ 5.000,00');
  const result=db.prepare('INSERT INTO notifications(user_id,type,href,title,body) VALUES(?,?,?,?,?)')
   .run(n.userId,n.type,n.href,entry.defaultTitle,entry.defaultBody);
  return result;
 };
 const make=()=>createFinanceDueAlertService({db,financeService:finance,
  isUserNotificationGroupEnabled:(userId,key)=>userId===1&&enabled&&key==='finance_due_reminders',
  createNotification});
 assert.equal(make().run({todayKey:'2100-01-02'}).created,0);
 enabled=false;
 assert.equal(make().run({todayKey:'2100-01-05'}).created,0);
 enabled=true;
 assert.equal(make().run({todayKey:'2100-01-05'}).created,1);
 assert.equal(notifications.length,1);
 assert.equal(notifications[0].type,'finance_receipt_reminder');
 assert.equal(notifications[0].href,`/detalhamento/2100/1?finance_kind=receipt&finance_id=${id}`);
 assert.equal(notifications[0].messageKey,'notification.finance.receipt.today');
 assert.equal(make().run({todayKey:'2100-01-05'}).created,0,'consecutive runs/restarts must not duplicate');
 assert.equal(make().run({todayKey:'2100-01-06'}).created,0);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM fin_v2_receipt_reminder_logs').get().n,1);
 assert.equal(finance.monthView(1,2100,1).summary.receipts.total,500000,'notification never changes income totals');
 db.close();
});

test('8.3.1 notification insertion failure never claims an alert, reschedule uses new date',()=>{
 const {db,finance}=fixture();
 const id=Number(finance.saveOneoff(1,'receipt',base));
 const make=cb=>createFinanceDueAlertService({db,financeService:finance,isUserNotificationGroupEnabled:()=>true,createNotification:cb});
 assert.equal(make(()=>null).run({todayKey:'2100-01-05'}).created,0);
 assert.equal(db.prepare('SELECT count(*) n FROM fin_v2_receipt_reminder_logs').get().n,0);
 finance.saveOneoff(1,'receipt',{...base,event_date:'2100-01-06'},id);
 assert.equal(make(()=>({lastInsertRowid:22})).run({todayKey:'2100-01-05'}).created,0);
 assert.equal(make(()=>({lastInsertRowid:22})).run({todayKey:'2100-01-06'}).created,1);
 assert.equal(db.prepare('SELECT due_date FROM fin_v2_receipt_reminder_logs').get().due_date,'2100-01-06');
 db.close();
});

test('8.3.1 editable message is present in Central de Mensagens and customization survives catalog sync',()=>{
 const {db}=fixture();
 const key='notification.finance.receipt.today';
 const catalog=getMessageCatalogByKey(key);
 assert.equal(catalog.catalogId,'NTF-079');
 assert.deepEqual(catalog.variables.map(x=>x.name),['descricao','valor','data']);
 syncMessageCatalogWithDatabase(db);
 const stored=db.prepare('SELECT * FROM message_templates WHERE message_key=?').get(key);
 assert.equal(stored.default_title,'Recebimento previsto para hoje');
 assert.equal(stored.is_active,1);
 db.prepare('UPDATE message_templates SET custom_title=?,custom_body=? WHERE message_key=?')
   .run('Valor previsto para hoje','Verificar {descricao} de {valor} em {data}',key);
 syncMessageCatalogWithDatabase(db);
 const updated=db.prepare('SELECT custom_title,custom_body FROM message_templates WHERE message_key=?').get(key);
 assert.equal(updated.custom_title,'Valor previsto para hoje');
 assert.match(updated.custom_body,/\{descricao\}/);
 db.close();
});

test('8.3.1 Open Finance distinguishes paused consultations and preserves alerts / deletion priority',()=>{
 const view=fs.readFileSync(path.join(root,'views/pluggy.ejs'),'utf8');
 const css=fs.readFileSync(path.join(root,'public/design-system.css'),'utf8');
 assert.match(view,/data-ap-of-filter="paused"/);
 assert.match(view,/Number\(item\.auto_sync_enabled\)===0/);
 assert.match(view,/remoteDeleted \? 'deleted' : \(autoPaused \? 'paused' :/);
 assert.match(view,/autoPaused \? 'Consultas pausadas'/);
 assert.match(view,/else if\(autoPaused\)/);
 assert.match(css,/\.ap-of-status--paused/);
 assert.match(view,/const matched=\(selected==='all'\|\|card\.dataset\.apOfStatus===selected\)/);
});
