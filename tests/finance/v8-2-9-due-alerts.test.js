'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { migrateFinanceDueAlertV829 } = require('../../src/db/financeDueAlertV829');
const { migrateFinanceControlV820 } = require('../../src/db/financeControlV820');
const { migrateFinanceReceiptReminderV831 } = require('../../src/db/financeReceiptReminderV831');
const { createFinanceDueAlertService, shiftDateKey } = require('../../src/services/financeDueAlert.service');

function makeDb(){
 const db=new DatabaseSync(':memory:');
 db.exec(`
 CREATE TABLE users (id INTEGER PRIMARY KEY, status TEXT,deleted_at TEXT);
 CREATE TABLE user_notification_preferences(user_id INTEGER PRIMARY KEY,finance_date_alerts INTEGER DEFAULT 1);
 CREATE TABLE notifications(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,type TEXT,title TEXT,body TEXT,href TEXT);
 CREATE TABLE closed_months(user_id INTEGER,year INTEGER,month INTEGER);
 CREATE TABLE purchase_categories(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,active INTEGER,sort_order INTEGER);
 INSERT INTO users(id,status) VALUES (1,'active'),(2,'active'),(3,'inactive');
 `);
 db.transaction = fn => (...args) => {
  db.exec('BEGIN IMMEDIATE');
  try {const result=fn(...args); db.exec('COMMIT');return result;}
  catch(error){db.exec('ROLLBACK');throw error;}
 };
 migrateFinanceControlV820(db);
 migrateFinanceReceiptReminderV831(db);
 return db;
}

test('8.2.9 migration is additive, idempotent, and keeps legacy preference data',()=>{
 const db=makeDb();
 db.prepare('INSERT INTO user_notification_preferences(user_id,finance_date_alerts) VALUES (?,?)').run(1,0);
 migrateFinanceDueAlertV829(db);
 migrateFinanceDueAlertV829(db);
 const cols=db.prepare('PRAGMA table_info(user_notification_preferences)').all().map(row=>row.name);
 assert.ok(cols.includes('finance_due_reminders'));
 const p=db.prepare('SELECT finance_date_alerts, finance_due_reminders FROM user_notification_preferences WHERE user_id=1').get();
 assert.equal(p.finance_date_alerts,0);
 assert.equal(p.finance_due_reminders,1);
 assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='fin_v2_due_alert_logs'").get());
 db.close();
});

test('8.2.9 due reminders: 3 days before and due day, exact deep links, dedup and exclusions',()=>{
 const db=makeDb();migrateFinanceDueAlertV829(db);
 const notifications=[]; let paid=false;let closed=false;let optedOut=false;
 const fixed=(id,event_date,extra={})=>({id,event_date,description:'Internet',amount_cents:12990,paused:false,paid_at:null,...extra});
 const variable=(id,event_date,extra={})=>({id,event_date,description:'Consulta',amount_cents:15000,paused:false,paid_at:null,...extra});
 const financeService={monthView(userId,year,month){
  const key=`${year}-${String(month).padStart(2,'0')}`;
  if(key==='2027-01')return {isClosed:closed,fixed:[fixed(10,'2027-01-01',{paid_at:paid?'2026-12-29':null}),fixed(11,'2027-01-01',{paused:true}),fixed(12,'2027-01-01',{paid_at:'2026-12-20'})],variables:[]};
  if(key==='2026-12')return {isClosed:false,fixed:[],variables:[variable(20,'2026-12-29'),variable(21,'2026-12-29',{paid_at:'2026-12-28'})]};
  return {isClosed:false,fixed:[],variables:[]};
 }};
 const service=createFinanceDueAlertService({db,financeService,
  isUserNotificationGroupEnabled:(userId,key)=>key==='finance_due_reminders' && userId===1 && !optedOut,
  formatMoney:cents=>`R$ ${(cents/100).toFixed(2)}`,
  createNotification(n){const id=db.prepare('INSERT INTO notifications(user_id,type,title,body,href) VALUES (?,?,?,?,?)').run(n.userId,n.type,n.title,n.body,n.href).lastInsertRowid;notifications.push(n);return {lastInsertRowid:id};}
 });
 const first=service.run({todayKey:'2026-12-29'});
 assert.equal(first.created,2);
 assert.equal(notifications.length,2);
 assert.ok(notifications.some(n=>n.title==='Despesa vence em 3 dias' && n.href==='/detalhamento/2027/1?finance_kind=fixed&finance_id=10'));
 assert.ok(notifications.some(n=>n.title==='Despesa vence hoje' && n.href==='/detalhamento/2026/12?finance_kind=variable&finance_id=20'));
 assert.equal(service.run({todayKey:'2026-12-29'}).created,0);
 assert.equal(notifications.length,2);
 paid=true;
 assert.equal(service.run({todayKey:'2027-01-01'}).created,0,'paid does not trigger on due day');
 paid=false;closed=true;
 assert.equal(service.run({todayKey:'2027-01-01'}).created,0,'closed month is excluded');
 closed=false;optedOut=true;
 assert.equal(service.run({todayKey:'2027-01-01'}).created,0,'disabled preferences are respected');
 optedOut=false;
 assert.equal(service.run({todayKey:'2027-01-01'}).created,1,'due-day alert after an early alert');
 assert.equal(service.run({todayKey:'2027-01-01'}).created,0);
 const rows=db.prepare('SELECT * FROM fin_v2_due_alert_logs ORDER BY due_date,expense_id,stage').all();
 assert.equal(rows.length,3);
 assert.ok(rows.every(row=>row.notification_id>0));
 db.close();
});

test('8.2.9 date arithmetic preserves calendar day across month and leap-year boundaries',()=>{
 assert.equal(shiftDateKey('2026-12-29',3),'2027-01-01');
 assert.equal(shiftDateKey('2028-02-26',3),'2028-02-29');
 assert.equal(shiftDateKey('2027-02-25',3),'2027-02-28');
 assert.throws(()=>shiftDateKey('2027-02-30',3));
});

test('8.2.9 failed notification insert does not leave a dedup claim',()=>{
 const db=makeDb();migrateFinanceDueAlertV829(db);
 const financeService={monthView:()=>({isClosed:false,fixed:[{id:33,event_date:'2027-01-01',description:'Plano',amount_cents:1999,paused:false,paid_at:null}],variables:[]})};
 let calls=0;
 const make=create=>createFinanceDueAlertService({db,financeService,isUserNotificationGroupEnabled:userId=>userId===1,createNotification:create});
 assert.equal(make(()=>null).run({todayKey:'2026-12-29'}).created,0);
 assert.equal(db.prepare('SELECT count(*) AS n FROM fin_v2_due_alert_logs').get().n,0);
 assert.equal(make(()=>{calls++;return {lastInsertRowid:66}}).run({todayKey:'2026-12-29'}).created,1);
 assert.equal(calls,1);
 db.close();
});
