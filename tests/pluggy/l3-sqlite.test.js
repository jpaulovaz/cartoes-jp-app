'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {migratePluggyL1}=require('../../src/pluggy/schema');
const {migratePluggyL2}=require('../../src/pluggy/schema-l2');
const {migratePluggyL3}=require('../../src/pluggy/schema-l3');
const {createRepository}=require('../../src/pluggy/repository');
const {createLinkService}=require('../../src/pluggy/links');
const {createPolicyService,currentStatementMonth}=require('../../src/pluggy/policy-l3');
const {createPreviewService,classify}=require('../../src/pluggy/preview-l3');
const ITEM='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ITEM_2='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const ACCOUNT='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ACCOUNT_2='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const remote={id:ITEM,status:'UPDATED',executionStatus:'SUCCESS',connector:{name:'Banco sintético'}};
const account={id:ACCOUNT,type:'CREDIT',subtype:'CREDIT_CARD',name:'BLACK',number:'1702',creditData:{brand:'MASTERCARD',status:'ACTIVE',additionalCards:[{number:'0402'}]}};
const bill=(id,month)=>({id,dueDate:`${month}-12`,billClosingDate:`${month}-04`,totalAmount:0});
const makeTxn=(id,desc,amt,month='2027-01',opts={})=>({
  id,accountId:ACCOUNT,date:'2026-12-11T12:00:00Z',amount:amt,type:amt<0?'CREDIT':'DEBIT',
  description:desc,status:'POSTED',operationType:opts.operationType||'PAGAMENTO',
  creditCardMetadata:{cardNumber:opts.last4||'0402',billForecastDate:month,billId:uid(600),
    ...opts.installmentNumber?{installmentNumber:opts.installmentNumber,totalInstallments:opts.totalInstallments,
      purchaseDate:'2026-10-14T18:07:21Z',transactionDateTime:'2026-10-14T18:07:21Z'}:{} }
});
function createDb(){
  const db=new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY);INSERT INTO users VALUES(1),(2);
    CREATE TABLE cards(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL,name TEXT NOT NULL,
      close_day INTEGER,due_day INTEGER,brand TEXT,active INTEGER DEFAULT 1,holiday_scope TEXT,created_at TEXT,UNIQUE(user_id,name));
    CREATE TABLE people(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL,name TEXT,active INTEGER DEFAULT 1,status TEXT DEFAULT 'active');
    CREATE TABLE transactions(id INTEGER PRIMARY KEY,user_id INTEGER,card_id INTEGER,txn_date TEXT,description TEXT,
      amount_cents INTEGER,due_year INTEGER,due_month INTEGER);
    INSERT INTO transactions VALUES(1,1,1,'2026-11-15','COMPRA ANTIGA',98765,2026,12);`);
  db.transaction=fn=>(...args)=>{db.exec('BEGIN');try{const v=fn(...args);db.exec('COMMIT');return v;}catch(e){db.exec('ROLLBACK');throw e;}};
  migratePluggyL1(db);migratePluggyL2(db);migratePluggyL3(db);
  return db;
}
function seed(db,txs,bills=[bill(uid(600),'2027-01')],user=1,item=ITEM,acc=ACCOUNT){
  const repo=createRepository(db);repo.addItem(user,item,'Conexao de teste',{...remote,id:item});
  const run=repo.beginRun(user,item);
  repo.commitSnapshot(user,item,run,{...remote,id:item},[{account:{...account,id:acc},bills,transactions:txs.map(t=>({...t,accountId:acc}))}],3);
  return repo;
}
function connect(db,user=1,item=ITEM,acc=ACCOUNT){
  const links=createLinkService(db);
  const created=db.prepare('INSERT INTO cards(user_id,name,close_day,active) VALUES(?,?,4,1)').run(user,'Cartão local '+item.slice(0,3)).lastInsertRowid;
  links.accountCardLink(user,item,acc,created);
  links.saveEnding(user,item,acc,'0402','card','');
  return Number(created);
}
function services(db){return {p:createPolicyService(db),v:createPreviewService(db)};}
const hasCode=code=>e=>e.code===code;

test('L3 migration idempotent, additive, financial tables unchanged',()=>{
  const db=createDb();try{
    migratePluggyL3(db);migratePluggyL3(db);
    assert.equal(db.prepare('SELECT count(*) n FROM pluggy_import_policies').get().n,0);
    assert.equal(db.prepare('SELECT amount_cents a FROM transactions WHERE id=1').get().a,98765);
    assert.equal(db.prepare('SELECT count(*) n FROM pluggy_import_baseline').get().n,0);
  }finally{db.close();}
});
test('initial policy needs complete snapshot and rejects invalid period or mode',()=>{
  const db=createDb();try{
    createRepository(db).addItem(1,ITEM,'Banco',remote);
    const {p}=services(db);
    assert.throws(()=>p.savePolicy(1,ITEM,{scope:'current',mode:'auto'}),hasCode('L3_SNAPSHOT_REQUIRED'));
    seed(db,[]);
    assert.throws(()=>p.savePolicy(1,ITEM,{scope:'oops',mode:'auto'}),hasCode('L3_SCOPE_INVALID'));
    assert.throws(()=>p.savePolicy(1,ITEM,{scope:'current',mode:'evil'}),hasCode('L3_MODE_INVALID'));
    assert.throws(()=>p.savePolicy(1,ITEM,{scope:'custom',mode:'auto',initial_month:'2027-14'}),hasCode('L3_MONTH_INVALID'));
    assert.throws(()=>p.savePolicy(2,ITEM,{scope:'current',mode:'auto'}),hasCode('L3_ITEM_NOT_FOUND'));
  }finally{db.close();}
});
test('POSTED competence follows concrete bill due month even when forecast differs',()=>{
  assert.equal(currentStatementMonth(4,new Date('2026-12-11T15:00:00Z')),'2026-12');
  assert.equal(currentStatementMonth(20,new Date('2026-12-11T15:00:00Z')),'2026-12');
  assert.equal(currentStatementMonth(null,new Date('2026-12-11T15:00:00Z')),'2026-12');
  const db=createDb();try{
    const data=[makeTxn(uid(1),'SUPERMERCADO',25,'2026-12'),makeTxn(uid(2),'SUPERMERCADO',25,'2027-01'),makeTxn(uid(3),'FARMACIA',45,'2027-02')];
    seed(db,data,[bill(uid(600),'2027-01')]);connect(db);
    const {p,v}=services(db);
    let policy=p.savePolicy(1,ITEM,{scope:'current',mode:'auto'});
    let result=v.preview(1,ITEM,policy,{},new Date('2026-12-11T15:00:00Z'));
    assert.equal(result.count.outside,0);assert.equal(result.count.ready,3);assert.equal(result.count.blocked,0);
    assert.equal(result.rows.find(x=>x.transaction_id===uid(1)).month,'2027-01');
    assert.equal(result.rows.find(x=>x.transaction_id===uid(1)).forecastMismatch,true);
    assert.equal(result.rows.find(x=>x.transaction_id===uid(2)).state,'ready');
    policy=p.savePolicy(1,ITEM,{scope:'next',mode:'auto'});
    result=v.preview(1,ITEM,policy,{},new Date('2026-12-11T15:00:00Z'));
    assert.equal(result.count.outside,0);
    assert.equal(result.count.ready,3);
    assert.equal(result.rows.find(x=>x.transaction_id===uid(2)).state,'ready');
  }finally{db.close();}
});
test('closing day is not required to calculate current/next import scope',()=>{
  const db=createDb();try{
    seed(db,[makeTxn(uid(5),'SUPERMERCADO',20,'2027-01')]);
    const card=connect(db);db.prepare('UPDATE cards SET close_day=NULL WHERE id=?').run(card);
    const {p,v}=services(db);let cfg=p.savePolicy(1,ITEM,{scope:'next',mode:'auto'});
    let preview=v.preview(1,ITEM,cfg,{},new Date('2026-12-11T15:00:00Z'));
    assert.equal(preview.count.ready,1);
    cfg=p.savePolicy(1,ITEM,{scope:'next',mode:'auto',reference_month:'2027-01'});
    preview=v.preview(1,ITEM,cfg,{},new Date('2026-12-11T15:00:00Z'));
    assert.equal(preview.count.outside,1);
  }finally{db.close();}
});
test('historical, manually selected start and review/manual modes are independent',()=>{
  const db=createDb();try{
    seed(db,[makeTxn(uid(1),'COMPRA',50,'2027-01')]);connect(db);
    const {p,v}=services(db);let cfg=p.savePolicy(1,ITEM,{scope:'custom',mode:'review',initial_month:'2027-02'});
    let view=v.preview(1,ITEM,cfg);assert.equal(view.count.outside,1);
    cfg=p.savePolicy(1,ITEM,{scope:'all',mode:'manual'});
    view=v.preview(1,ITEM,cfg);assert.equal(view.count.review,1);assert.equal(view.count.ready,0);
    cfg=p.savePolicy(1,ITEM,{scope:'all',mode:'auto'});
    view=v.preview(1,ITEM,cfg);assert.equal(view.count.ready,1);
  }finally{db.close();}
});
test('new-only baseline uses remote IDs not amounts/dates; legitimate identical purchases remain',()=>{
  const db=createDb();try{
    const first=makeTxn(uid(1),'ÁGUA',2),second=makeTxn(uid(2),'ÁGUA',2);
    const repo=seed(db,[first,second]);connect(db);
    const {p,v}=services(db);const policy=p.savePolicy(1,ITEM,{scope:'new',mode:'auto'});
    assert.equal(db.prepare('SELECT count(*) n FROM pluggy_import_baseline').get().n,2);
    const same=p.savePolicy(1,ITEM,{scope:'new',mode:'auto'});assert.equal(same.changed,false);
    const third=makeTxn(uid(3),'ÁGUA',2); // exact same description/date/amount, different stable remote ID
    seed(db,[first,second,third]);
    const view=v.preview(1,ITEM,policy);
    assert.equal(view.count.outside,2);assert.equal(view.count.ready,1);
    assert.equal(view.rows.find(x=>x.transaction_id===uid(3)).state,'ready');
    assert.equal(db.prepare('SELECT count(*) n FROM pluggy_import_baseline').get().n,2);
  }finally{db.close();}
});
test('ten posted installments in one bill and compensating credit net zero; no future rows generated',()=>{
  const db=createDb();try{
    const data=Array.from({length:10},(_,i)=>makeTxn(uid(i+1),'COMPRA PARCELADA',173,'2027-01',{installmentNumber:i+1,totalInstallments:10}));
    data.push(makeTxn(uid(100),'ESTORNO COMPRA PARCELADA',-1730,'2027-01',{operationType:'ESTORNO'}));
    seed(db,data);connect(db);const {p,v}=services(db);
    const cfg=p.savePolicy(1,ITEM,{scope:'all',mode:'auto'}),result=v.preview(1,ITEM,cfg);
    assert.equal(result.count.total,11);assert.equal(result.count.ready,11);
    assert.equal(result.count.netCents,0);assert.equal(result.count.netCount,11);
    assert.equal(db.prepare('SELECT count(*) n FROM transactions').get().n,1);
  }finally{db.close();}
});

test('ambiguous compensating credit in the same bill is flagged, never auto-merged or classified as a payment',()=>{
  const db=createDb();try{
    const rows=Array.from({length:10},(_,i)=>makeTxn(uid(i+1),'COMPRA PARCELADA',173,'2027-01',{installmentNumber:i+1,totalInstallments:10}));
    rows.push(makeTxn(uid(101),'COMPRA PARCELADA',-1730,'2027-01',{operationType:'PAGAMENTO'}));
    seed(db,rows);connect(db);
    const {p,v}=services(db),cfg=p.savePolicy(1,ITEM,{scope:'all',mode:'auto'});
    let report=v.preview(1,ITEM,cfg);
    const credit=report.rows.find(x=>x.transaction_id===uid(101));
    assert.equal(credit.kind,'credit_review');
    assert.equal(credit.state,'review');
    assert.equal(credit.possibleOffset,true);
    assert.equal(report.count.possibleOffsets,1);
    assert.equal(report.count.netCents,173000);
    assert.equal(report.count.total,11);
    p.saveDecision(1,ITEM,ACCOUNT,uid(101),'include',credit.fingerprint);
    report=v.preview(1,ITEM,cfg);
    assert.equal(report.count.netCents,0);
    assert.equal(db.prepare('SELECT count(*) n FROM transactions').get().n,1);
  }finally{db.close();}
});

test('payments not purchases; refunds, credits and fees categorized separately and conservatively',()=>{
  const db=createDb();try{
    const data=[makeTxn(uid(1),'PAGTO DEBITO AUTOMATICO',-200),
      makeTxn(uid(2),'AJUSTE GOOGLE ONE',-3.56),
      makeTxn(uid(3),'CASHBACK',-5,'2027-01',{operationType:'CASHBACK'}),
      makeTxn(uid(4),'TARIFA ANUAL',18,'2027-01',{operationType:'TARIFA'})];
    seed(db,data);connect(db);
    const {p,v}=services(db),cfg=p.savePolicy(1,ITEM,{scope:'all',mode:'auto'});
    const r=v.preview(1,ITEM,cfg);
    assert.equal(r.count.payments,1);assert.equal(r.count.refunds,2);assert.equal(r.count.fees,1);
    assert.equal(r.rows.find(x=>x.transaction_id===uid(1)).state,'ignored');
    assert.equal(r.rows.find(x=>x.transaction_id===uid(2)).kind,'credit_review');
    assert.equal(r.rows.find(x=>x.transaction_id===uid(2)).state,'review');
    assert.equal(r.rows.find(x=>x.transaction_id===uid(4)).state,'ready');
    assert.equal(classify({...data[1],amount_cents:-356}),'credit_review');
    assert.equal(classify({type:'CREDIT',amount_cents:-760,operation_type:'PAGAMENTO',description:'PAGAMENTO TRANSPORTE'}),'credit_review');
  }finally{db.close();}
});
test('unlinked card or unknown final blocks inclusion, no person inferred or finance mutation',()=>{
  const db=createDb();try{
    seed(db,[makeTxn(uid(1),'COMPRA',30),makeTxn(uid(2),'OUTRO',45,'2027-01',{last4:'9999'})]);
    const {p,v}=services(db);const cfg=p.savePolicy(1,ITEM,{scope:'all',mode:'auto'});
    let result=v.preview(1,ITEM,cfg);assert.equal(result.count.blocked,2);
    connect(db);
    result=v.preview(1,ITEM,cfg);assert.equal(result.count.ready,1);assert.equal(result.count.blocked,1);
    assert.equal(v.canChooseInclude(1,ITEM,cfg,ACCOUNT,uid(2)),false);
    assert.equal(db.prepare('SELECT count(*) n FROM transactions').get().n,1);
  }finally{db.close();}
});
test('individual review decisions persist through refresh, never merge matching IDs, changes invalidate selections',()=>{
  const db=createDb();try{
    const first=makeTxn(uid(1),'CAFÉ',20),second=makeTxn(uid(2),'CAFÉ',20);
    seed(db,[first,second]);connect(db);
    const {p,v}=services(db),cfg=p.savePolicy(1,ITEM,{scope:'all',mode:'review'});
    let view=v.preview(1,ITEM,cfg);const chosen=view.rows.find(x=>x.transaction_id===uid(1));
    assert.throws(()=>p.saveDecision(1,ITEM,ACCOUNT,uid(1),'include','outdated'),hasCode('L3_PREVIEW_STALE'));
    p.saveDecision(1,ITEM,ACCOUNT,uid(1),'include',chosen.fingerprint);
    view=v.preview(1,ITEM,cfg);assert.equal(view.count.selected,1);assert.equal(view.count.review,1);
    seed(db,[first,second]);view=v.preview(1,ITEM,cfg);assert.equal(view.count.selected,1);
    seed(db,[{...first,amount:25},second]);view=v.preview(1,ITEM,cfg);
    assert.equal(view.count.selected,0);assert.equal(view.count.changed,1);
    assert.equal(view.rows.find(x=>x.transaction_id===uid(2)).stale,false);
    const modified=view.rows.find(x=>x.transaction_id===uid(1));
    p.saveDecision(1,ITEM,ACCOUNT,uid(1),'later',modified.fingerprint);
    assert.equal(v.preview(1,ITEM,cfg).count.changed,0);
    p.saveDecision(1,ITEM,ACCOUNT,uid(1),'reset',modified.fingerprint);
    assert.equal(p.getDecision(1,ITEM,ACCOUNT,uid(1)),null);
  }finally{db.close();}
});
test('preview approval uses exact digest; policy or snapshot changes invalidate it, no transaction inserts',()=>{
  const db=createDb();try{
    seed(db,[makeTxn(uid(1),'LOJA',10)]);connect(db);
    const {p,v}=services(db);let cfg=p.savePolicy(1,ITEM,{scope:'current',mode:'auto',reference_month:'2027-01'});
    let view=v.preview(1,ITEM,cfg);
    assert.throws(()=>p.approvePreview(1,ITEM,'BAD',(u,i,c)=>v.preview(u,i,c)),hasCode('L3_PREVIEW_STALE'));
    p.approvePreview(1,ITEM,view.digest,(u,i,c)=>v.preview(u,i,c));
    assert.equal(v.preview(1,ITEM,p.getPolicy(1,ITEM)).approvedCurrent,true);
    cfg=p.savePolicy(1,ITEM,{scope:'next',mode:'auto',reference_month:'2027-01'});
    assert.equal(cfg.approved_at,null);
    seed(db,[makeTxn(uid(1),'LOJA',10),makeTxn(uid(2),'OUTRA LOJA',15)]);
    assert.equal(v.preview(1,ITEM,cfg).approvedCurrent,false);
    assert.equal(db.prepare('SELECT count(*) n FROM transactions').get().n,1);
  }finally{db.close();}
});
test('per-user/per-bank isolation and decisions are scoped to all IDs',()=>{
  const db=createDb();try{
    seed(db,[makeTxn(uid(1),'A',10)]);connect(db);
    seed(db,[makeTxn(uid(1),'B',15)],[],2,ITEM_2,ACCOUNT_2);
    const {p,v}=services(db);const cfg=p.savePolicy(1,ITEM,{scope:'all',mode:'review'});
    assert.throws(()=>p.saveDecision(2,ITEM,ACCOUNT,uid(1),'ignore','bad'),hasCode('L3_ITEM_NOT_FOUND'));
    assert.throws(()=>p.saveDecision(1,ITEM,ACCOUNT_2,uid(1),'include','bad'),hasCode('L3_TXN_NOT_FOUND'));
    assert.throws(()=>p.getPolicy(2,ITEM),hasCode('L3_ITEM_NOT_FOUND'));
    const t=v.preview(1,ITEM,cfg).rows[0];p.saveDecision(1,ITEM,ACCOUNT,uid(1),'ignore',t.fingerprint);
    assert.equal(db.prepare('SELECT count(*) n FROM pluggy_review_decisions').get().n,1);
    assert.equal(db.prepare('SELECT count(*) n FROM transactions').get().n,1);
  }finally{db.close();}
});
test('pagination and filters do not modify the raw snapshot',()=>{
  const db=createDb();try{
    seed(db,Array.from({length:108},(_,i)=>makeTxn(uid(i+1),`COMPRA ${i}`,1)));
    connect(db);const {p,v}=services(db),cfg=p.savePolicy(1,ITEM,{scope:'all',mode:'auto'});
    const pg1=v.preview(1,ITEM,cfg,{state:'ready',page:1});
    const pg3=v.preview(1,ITEM,cfg,{state:'ready',page:3});
    assert.equal(pg1.rows.length,50);assert.equal(pg3.rows.length,8);
    assert.equal(pg1.digest,pg3.digest);assert.equal(pg1.count.total,108);
    assert.equal(v.preview(1,ITEM,cfg,{q:'compra 106'}).matching,1);
    assert.equal(db.prepare('SELECT count(*) n FROM pluggy_transactions').get().n,108);
  }finally{db.close();}
});
