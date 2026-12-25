'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {DatabaseSync}=require('node:sqlite');
const {migrateFinanceControlV820}=require('../../src/db/financeControlV820');
const {migrateFinanceReceiptReminderV831}=require('../../src/db/financeReceiptReminderV831');
const {createFinanceControlService,dueDate,shiftMonth,parseDate,toMoney}=require('../../src/services/financeControl.service');
function fixture(){
 const db=new DatabaseSync(':memory:');
 db.exec(`PRAGMA foreign_keys=ON;CREATE TABLE users(id INTEGER PRIMARY KEY);
 CREATE TABLE purchase_categories(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,active INTEGER,sort_order INTEGER);
 CREATE TABLE closed_months(user_id INTEGER,year INTEGER,month INTEGER);
 CREATE TABLE pluggy_bank_accounts(user_id INTEGER,item_id TEXT,account_id TEXT,enabled INTEGER,remote_present INTEGER,marketing_name TEXT,name TEXT,institution_name TEXT,number_last4 TEXT);`);
 db.exec("INSERT INTO users VALUES(1),(2);INSERT INTO purchase_categories VALUES(1,1,'Casa',1,1),(2,2,'Outra',1,1);INSERT INTO pluggy_bank_accounts VALUES(1,'item1','acc1',1,1,'Conta teste','Corrente','Banco', '1234')");
 db.transaction=fn=>()=>{db.exec('BEGIN');try{const result=fn();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error}};
 migrateFinanceControlV820(db);migrateFinanceControlV820(db);migrateFinanceReceiptReminderV831(db);
 return {db,service:createFinanceControlService({db})};
}
const receipt={description:'Salario',amount:'1234,56',event_date:'2026-12-15',category_id:'1',note:'',bank_item_id:'item1',bank_account_id:'acc1'};
const fixed={description:'Seguro do carro',amount:'250,00',start_month:'2027-01',day_of_month:'31',duration:'months',duration_months:'12',category_id:'1',note:''};
const expense={description:'Conserto',amount:'180,00',event_date:'2026-12-13',category_id:'1',note:''};
const n=(s,y,m)=>s.monthView(1,y,m);

test('parse dates and exact cents; short month clamps',()=>{
 assert.equal(toMoney('1.234'),123400);assert.equal(toMoney('1234.56'),123456); assert.equal(toMoney('1.234,56'),123456);assert.equal(dueDate('2027-02',31),'2027-02-28');assert.equal(dueDate('2028-02',31),'2028-02-29');assert.equal(dueDate('2027-04',31),'2027-04-30');assert.equal(shiftMonth('2026-12',1),'2027-01');assert.throws(()=>parseDate('2027-02-30'));assert.throws(()=>toMoney('0,00'));
});
test('oneoff receipts are independent, category/bank owned, full amount',()=>{
 const {service:s}=fixture();
 s.saveOneoff(1,'receipt',receipt);s.saveOneoff(1,'receipt',{...receipt,amount:'800,00'});
 assert.equal(n(s,2026,12).summary.receipts.total,203456);assert.equal(n(s,2026,12).receipts.length,2);
 assert.equal(s.monthView(2,2026,12).receipts.length,0);
 assert.throws(()=>s.saveOneoff(2,'receipt',receipt),/categoria/i);
 assert.throws(()=>s.saveOneoff(1,'receipt',{...receipt,bank_account_id:'foreign'}),/conta bancária/i);
});
test('variable expense paid in later month; closure protects both months',()=>{
 const {db,service:s}=fixture();const id=s.saveOneoff(1,'variable',expense);
 s.payOneoff(1,id,'2027-01-03');
 assert.equal(n(s,2026,12).summary.variables.paid,18000);
 db.exec('INSERT INTO closed_months VALUES(1,2027,1)');
 assert.throws(()=>s.payOneoff(1,id,null),/fechado/i);
 assert.throws(()=>s.deleteOneoff(1,'variable',id),/fechado/i);
 db.exec('DELETE FROM closed_months');s.payOneoff(1,id,null);
 assert.equal(n(s,2026,12).summary.variables.pending,18000);
 s.deleteOneoff(1,'variable',id);assert.equal(n(s,2026,12).variables.length,0);
});
test('fixed duration, day 31, pause does not prolong 12 months',()=>{
 const {service:s}=fixture();const id=s.createFixed(1,fixed);
 assert.equal(n(s,2027,2).fixed[0].event_date,'2027-02-28');
 s.fixedCommand(1,id,'2027-03','pause');
 assert.equal(n(s,2027,3).summary.fixed.total,0);
 assert.equal(n(s,2027,4).summary.fixed.total,0);
 s.fixedCommand(1,id,'2027-05','resume');
 assert.equal(n(s,2027,5).summary.fixed.total,25000);
 assert.equal(n(s,2027,12).summary.fixed.total,25000);
 assert.equal(n(s,2028,1).fixed.length,0);
});
test('fixed paid month defers pause; payment snapshot preserved',()=>{
 const {service:s}=fixture();const id=s.createFixed(1,fixed);
 s.fixedCommand(1,id,'2027-01','pay','2027-01-04');
 s.fixedCommand(1,id,'2027-01','pause');
 assert.equal(n(s,2027,1).summary.fixed.paid,25000);
 assert.equal(n(s,2027,2).fixed[0].paused,true);
 assert.equal(n(s,2027,2).summary.fixed.pending,0);
});
test('single-month override never changes the future',()=>{
 const {service:s}=fixture();const id=s.createFixed(1,fixed);
 s.editFixed(1,id,'2027-02',{scope:'only',amount:'275,00'});
 assert.equal(n(s,2027,1).summary.fixed.total,25000);
 assert.equal(n(s,2027,2).summary.fixed.total,27500);
 assert.equal(n(s,2027,3).summary.fixed.total,25000);
});
test('edit from month forward; months closed do not change',()=>{
 const {db,service:s}=fixture();const id=s.createFixed(1,fixed);
 const edited={...fixed,scope:'from',description:'Seguro atualizado',amount:'300,00',duration:'months',duration_months:'12'};
 s.editFixed(1,id,'2027-03',edited);
 assert.equal(n(s,2027,2).fixed[0].description,'Seguro do carro');
 assert.equal(n(s,2027,3).fixed[0].description,'Seguro atualizado');
 db.exec('INSERT INTO closed_months VALUES(1,2027,4)');
 assert.throws(()=>s.editFixed(1,id,'2027-03',{...edited,amount:'310,00'}),/fechado/i);
 assert.throws(()=>s.fixedCommand(1,id,'2027-03','pause'),/fechado/i);
});
test('end after paid month and user scope isolation',()=>{
 const {service:s}=fixture();const id=s.createFixed(1,fixed);
 s.fixedCommand(1,id,'2027-02','pay','2027-02-28');
 s.fixedCommand(1,id,'2027-02','end');
 assert.equal(n(s,2027,2).summary.fixed.paid,25000);assert.equal(n(s,2027,3).fixed.length,0);
 assert.throws(()=>s.fixedCommand(2,id,'2027-02','pay','2027-02-28'),/não encontrada/i);
});
test('creating old fixed months blocked if any intervening month is closed',()=>{
 const {db,service:s}=fixture();db.exec('INSERT INTO closed_months VALUES(1,2026,12)');
 assert.throws(()=>s.createFixed(1,{...fixed,start_month:'2026-10'}),/fechado/i);
});

test('receipt can clear associated bank and preserve it when no bank field is available',()=>{
 const {db,service:s}=fixture();
 const id=s.saveOneoff(1,'receipt',receipt);
 s.saveOneoff(1,'receipt',{description:'Salario editado',amount:'1.234,56',event_date:'2026-12-15',category_id:1,note:''},id);
 assert.equal(n(s,2026,12).receipts[0].bank_account_id,'acc1');
 s.saveOneoff(1,'receipt',{description:'Salario editado',amount:'1.234,56',event_date:'2026-12-15',category_id:1,note:'',bank_item_id:null,bank_account_id:null},id);
 assert.equal(n(s,2026,12).receipts[0].bank_account_id,null);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM pluggy_bank_accounts').get().n,1);
});

test('future receipt is included normally in its own month, with no status or month leakage',()=>{
 const {service:s}=fixture();
 const id=s.saveOneoff(1,'receipt',{...receipt,event_date:'2100-12-15'});
 const future=s.monthView(1,2100,12);
 assert.equal(future.summary.receipts.total,123456);
 assert.equal(future.receipts[0].remind_on_date,1);
 assert.equal(s.monthView(1,2099,12).summary.receipts.total,0);
 assert.equal(s.monthView(2,2100,12).summary.receipts.total,0);
 assert.equal(future.receipts[0].paid_at,null);
 assert.equal(future.receipts[0].type,'receipt');
 s.saveOneoff(1,'receipt',{...receipt,event_date:'2100-12-15',amount:'2000,00'},id);
 assert.equal(s.monthView(1,2100,12).summary.receipts.total,200000);
 assert.equal(s.monthView(1,2100,12).receipts[0].remind_on_date,1);
});
