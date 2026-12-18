'use strict';
// Exercising the actual /txn/:id/edit handler with an in-memory SQLite database.
// No production data, web services or third-party modules needed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
let DatabaseSync;
try { ({DatabaseSync} = require('node:sqlite')); }
catch (_) { console.log('SKIP - teste de gravação SQLite requer Node 22+; execute verify:import-edit para testes compatíveis.'); process.exit(0); }
const {preserveOriginalImportedTransaction,originalForTransaction} = require('../src/importEditIdentity');
const source=fs.readFileSync(path.join(__dirname,'../server.runtime.js'),'utf8');
const start=source.indexOf('app.post("/txn/:id/edit",');
const end=source.indexOf('app.post("/txn/:id/category",',start);
assert.ok(start>0 && end>start);
const handlerSource=source.slice(start,end);
const nativeDb=new DatabaseSync(':memory:');
nativeDb.exec(`
CREATE TABLE cards(id INTEGER PRIMARY KEY,user_id INTEGER,active INTEGER,name TEXT,close_day INTEGER,due_day INTEGER);
CREATE TABLE purchase_share_synthetic_cards(card_id INTEGER PRIMARY KEY,recipient_user_id INTEGER,owner_user_id INTEGER,last4 TEXT,status TEXT);
CREATE TABLE transactions(id INTEGER PRIMARY KEY,user_id INTEGER,import_id INTEGER,card_id INTEGER,txn_date TEXT,description TEXT,amount_cents INTEGER,card_number TEXT,raw_json TEXT,due_month INTEGER,due_year INTEGER,purchase_category_id INTEGER,parent_txn_id INTEGER,recurring_rule_id INTEGER);
CREATE TABLE recurring_rules(id INTEGER PRIMARY KEY,user_id INTEGER,card_id INTEGER,description TEXT,amount_cents INTEGER,purchase_category_id INTEGER,start_txn_date TEXT,start_due_month INTEGER,start_due_year INTEGER,active_from_month INTEGER,active_from_year INTEGER,updated_at TEXT);
INSERT INTO cards VALUES (3,1,1,'QA',15,28);
INSERT INTO transactions VALUES (10,1,51,3,'2026-11-28','Mercado (01/03)',333,'1234','{"descricao":"Mercado 01/03","valor":"3,33"}',12,2026,NULL,NULL,NULL);
INSERT INTO transactions VALUES (11,1,51,3,'2026-11-28','Mercado (02/03)',333,'1234','{"descricao":"Mercado 01/03","valor":"3,33"}',1,2027,NULL,10,NULL);
`);
const db={
  prepare(sql){return nativeDb.prepare(sql)},
  transaction(fn){return (...args)=>{nativeDb.exec('BEGIN');try{const r=fn(...args);nativeDb.exec('COMMIT');return r}catch(e){nativeDb.exec('ROLLBACK');throw e}}}
};
const getRow = (id) => nativeDb.prepare('SELECT *,due_month AS month,due_year AS year FROM transactions WHERE id = ? AND user_id = 1').get(id);
const handlers=new Map();
const app={post(route,middleware,fn){handlers.set(route,fn)}};
const context={
  app,ensureAuthenticated(){},db,Number,String,Map,Set,Array,Date,
  getTransactionScopeRow(_uid,id){return getRow(id)},
  getEditableTransactionScopeRows(_uid,txn,scope){return scope==='future'?[txn,getRow(11)]:[txn]},
  getImportOverwriteTargetRow(_uid,id){return getRow(id)},
  isSharedPluggyFinancialTxn(){return false},
  isPluggyFinancialTxn(){return false},
  hasProtectedPluggyRows(){return false},
  getTransactionScopeRowsByIds(_uid,ids){return ids.map(getRow)},
  isAjaxLikeRequest(){return true},
  setFlash(){},
  isMonthClosed(_uid,m,y){return context.monthLocked && m===12 && y===2026},
  getMonthLockMessage(){return 'Mês fechado'},
  getEditDestinationMonthLockMessage(){return 'Destino fechado'},
  resolvePurchaseCategorySelection(){return null},
  getPurchaseCategories(){return []},
  getMonthDelta:(y1,m1,y2,m2)=>(y2-y1)*12+m2-m1,
  parseMonthYear:(m,y)=>m>=1&&m<=12&&y>=2000&&y<=2100,
  resolveFirstDueMonth:({firstDue})=>firstDue,
  shiftMonth:(year,month,offset)=>({year,month}),
  stripTrailingInstallmentMarker:(text)=>text,
  normalizeImportInstallmentBaseDescription:(text)=>text,
  buildInstallmentMetaByTxnId:()=>new Map(),
  formatInstallmentDescription:(text)=>text,
  ensureAmountEditDoesNotBreakAllocations(){},
  syncEqualAllocationsForEditedTransactions(){},
  nowIso:()=>'2026-12-11T12:00:00.000Z',
  centsFromPtBrMoney:(text)=>Math.round(parseFloat(String(text).replace('.','').replace(',','.'))*100),
  dayjs:(text)=>({isValid:()=>/^\d{4}-\d{2}-\d{2}$/.test(text)}),
  preserveOriginalImportedTransaction,
  console
};
vm.runInNewContext(handlerSource,context,{filename:'server.runtime.js imported edit handler',timeout:3000});
const handler=handlers.get('/txn/:id/edit');
assert.equal(typeof handler,'function');
function update(amount) {
  const req={user:{id:1},params:{id:'10'},body:{
    date:'2026-11-28',description:'Mercado (01/03)',amount,
    card_id:'3',first_due:'2026-12',apply_scope:'future'
  }};
  const res={
    status(code){this.statusCode=code;return this},
    json(data){this.body=data;return this},
    redirect(url){this.url=url;return this},
    send(text){this.body=text;return this}
  };
  handler(req,res);
  return res;
}
const first=update('3,34');
assert.equal(first.statusCode,undefined);
assert.equal(first.body?.ok,true);
assert.equal(first.body?.affected_count,1,'An imported edit cannot propagate even if future is sent by the browser');
assert.equal(getRow(10).amount_cents,334);
assert.equal(getRow(11).amount_cents,333,'A later installment must remain untouched');
const before=originalForTransaction(getRow(10));
assert.equal(before.amountCents,333,'Original amount must be saved from before the edit');
assert.equal(before.month,12);
assert.equal(before.year,2026);
update('3,35');
assert.equal(getRow(10).amount_cents,335);
assert.equal(originalForTransaction(getRow(10)).amountCents,333,'The first import identity must survive subsequent edits');
context.monthLocked=true;
const blocked=update('3,36');
assert.equal(blocked.statusCode,423);
assert.equal(getRow(10).amount_cents,335,'Closed period must not change');
context.monthLocked=false;

// Also exercise the actual bulk-move endpoint: it must not move a future imported installment.
const moveSource=source.slice(source.indexOf('app.post("/month/:year/:month/bulk/move",'),source.indexOf('// Summary (minimal)'));
assert.ok(moveSource.startsWith('app.post('));
context.parseMonthYear=(m,y)=>m>=1&&m<=12&&y>=2000&&y<=2100?{month:Number(m),year:Number(y)}:null;
context.buildMoveTargets=vm.runInContext(`(${source.slice(source.indexOf('function buildMoveTargets('),source.indexOf('function likeParam(',source.indexOf('function buildMoveTargets('))).trim()})`, vm.createContext({...context, getInstallmentScopeRows:(_uid,row,scope)=>scope==='future'?[row,getRow(11)]:[row]}), {timeout:2000});
context.monthLabel=(m,y)=>`${m}/${y}`;
vm.runInNewContext(moveSource,context,{filename:'bulk/move route',timeout:3000});
const moveHandler=handlers.get('/month/:year/:month/bulk/move');
assert.equal(typeof moveHandler,'function');
const moveRes={status(code){this.statusCode=code;return this},json(data){this.body=data;return this}};
moveHandler({user:{id:1},params:{month:'12',year:'2026'},body:{txn_ids:['10'],target_month:'2',target_year:'2027',apply_scope:'future'}},moveRes);
assert.equal(moveRes.body?.ok,true);
assert.equal(moveRes.body?.affected_count,1,'An imported bulk move must be limited to this installment');
assert.equal(getRow(10).due_month,2);
assert.equal(getRow(11).due_month,1,'Later imported installment must not move');
assert.equal(originalForTransaction(getRow(10)).month,12,'Original statement period must survive a move');
nativeDb.close();
console.log('OK - actual transaction edit handler: imported edit stays in current month, source is immutable, closed periods remain protected.');
