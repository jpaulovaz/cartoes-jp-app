'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {migratePluggyL1}=require('../../src/pluggy/schema');
const {migratePluggyL2}=require('../../src/pluggy/schema-l2');
const {migratePluggyL3}=require('../../src/pluggy/schema-l3');
const {createRepository}=require('../../src/pluggy/repository');
const {createPolicyService,policyReferenceMonth}=require('../../src/pluggy/policy-l3');
const {createPreviewService,characterize}=require('../../src/pluggy/preview-l3');
const {createCompetenceResolver}=require('../../src/pluggy/competence-l79');
const {originalDate}=require('../../src/pluggy/dates-l4a');
const ITEM='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ACCOUNT='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const IDS={dec:'00000000-0000-4000-8000-000000000001',uber:'00000000-0000-4000-8000-000000000002',
  renata:'00000000-0000-4000-8000-000000000003',jan:'00000000-0000-4000-8000-000000000004'};
const NOW=new Date('2027-01-15T15:00:00Z');

function fixture(){
  const db=new DatabaseSync(':memory:');
  db.transaction=fn=>(...args)=>{db.exec('BEGIN');try{const v=fn(...args);db.exec('COMMIT');return v;}catch(e){db.exec('ROLLBACK');throw e;}};
  db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT);INSERT INTO users VALUES(1,'Pessoa teste'),(2,'Outro');
    CREATE TABLE cards(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,active INTEGER,close_day INTEGER,due_day INTEGER);
    INSERT INTO cards VALUES(7,1,'Cartão teste',1,30,11);
    CREATE TABLE people(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,active INTEGER,status TEXT);
    CREATE TABLE transactions(id INTEGER PRIMARY KEY,user_id INTEGER,card_id INTEGER,txn_date TEXT,description TEXT,
      amount_cents INTEGER,due_month INTEGER,due_year INTEGER);`);
  migratePluggyL1(db);migratePluggyL2(db);migratePluggyL3(db);
  db.exec('ALTER TABLE pluggy_import_policies ADD COLUMN activated_at TEXT');
  const stamp='2026-12-18T02:21:02.512Z';
  db.prepare(`INSERT INTO pluggy_items(user_id,item_id,label,created_at,updated_at,last_success_at)
    VALUES(1,?,'Banco teste',?,?,?)`).run(ITEM,stamp,stamp,stamp);
  db.prepare(`INSERT INTO pluggy_accounts(user_id,item_id,account_id,name,last4)
    VALUES(1,?,?,'Conta teste','6430')`).run(ITEM,ACCOUNT);
  db.prepare(`INSERT INTO pluggy_account_links(user_id,item_id,account_id,card_id,updated_at)
    VALUES(1,?,?,7,?)`).run(ITEM,ACCOUNT,stamp);
  db.prepare(`INSERT INTO pluggy_card_endings(user_id,item_id,account_id,last4,classification,updated_at)
    VALUES(1,?,?,'6430','card',?)`).run(ITEM,ACCOUNT,stamp);
  for(const [id,close,due] of [['nov','2026-11-06','2026-11-11'],['dec','2026-12-06','2026-12-11']]){
    db.prepare(`INSERT INTO pluggy_bills(user_id,item_id,account_id,bill_id,closing_date,due_date,total_cents)
      VALUES(1,?,?,?,?,?,0)`).run(ITEM,ACCOUNT,id,close+'T00:00:00.000Z',due+'T00:00:00.000Z');
  }
  const add=db.prepare(`INSERT INTO pluggy_transactions(user_id,item_id,account_id,transaction_id,transaction_date,
    description,amount_cents,type,status,operation_type,card_last4,bill_id,forecast_month,transaction_datetime)
    VALUES(1,?,?,?,?,?,?,'DEBIT','PENDING','PAGAMENTO','6430',NULL,?,?)`);
  add.run(ITEM,ACCOUNT,IDS.dec,'2026-12-05T03:00:00.000Z','Compra antiga',5000,'2026-12','2026-12-05T00:00:00.000Z');
  add.run(ITEM,ACCOUNT,IDS.uber,'2026-12-30T03:00:00.000Z','Viagem teste',1551,'2026-12','2026-12-30T00:00:00.000Z');
  add.run(ITEM,ACCOUNT,IDS.renata,'2026-12-30T03:00:00.000Z','Compra teste',2800,'2026-12','2026-12-30T00:00:00.000Z');
  add.run(ITEM,ACCOUNT,IDS.jan,'2027-01-08T03:00:00.000Z','Compra após próximo fechamento',777,'2027-01','2027-01-08T00:00:00.000Z');
  db.prepare(`INSERT INTO pluggy_import_policies(user_id,item_id,scope,mode,created_at,updated_at,activated_at)
    VALUES(1,?,'next','auto',?,?,?)`).run(ITEM,stamp,stamp,stamp);
  const policy=createPolicyService(db);
  const preview=createPreviewService(db);
  const repo=createRepository(db);
  return {db,policy,preview,repo,close:()=>db.close()};
}

test('next/current anchor stays fixed at first activation across year; explicit manual month wins',()=>{
  const active={scope:'next',reference_month:null,activated_at:'2026-12-18T02:21:02.512Z'};
  assert.equal(policyReferenceMonth(active,new Date('2027-01-15T15:00:00Z')),'2026-12');
  assert.equal(policyReferenceMonth(active,new Date('2029-04-15T15:00:00Z')),'2026-12');
  assert.equal(policyReferenceMonth({...active,scope:'current'},NOW),'2026-12');
  assert.equal(policyReferenceMonth({...active,reference_month:'2027-03'},NOW),'2027-03');
  assert.equal(policyReferenceMonth({scope:'next',activated_at:null},new Date('2027-01-15T15:00:00Z')),'2027-01');
  assert.equal(policyReferenceMonth({...active,activated_at:'2027-01-01T02:59:59Z'},NOW),'2026-12');
  assert.equal(policyReferenceMonth({...active,activated_at:'2027-01-01T03:00:00Z'},NOW),'2027-01');
});

test('synthetic Carrefour: Dec previous invoice outside; Dec-30 PENDING January eligible despite bank forecast Dec',()=>{
  const f=fixture();try{
    const cfg=f.policy.getPolicy(1,ITEM);
    const view=f.preview.preview(1,ITEM,cfg,{},NOW);
    const row=id=>view.rows.find(r=>r.transaction_id===id);
    assert.equal(row(IDS.dec).month,'2026-12');
    assert.equal(row(IDS.dec).state,'outside');
    for(const id of [IDS.uber,IDS.renata]){
      assert.equal(row(id).month,'2027-01');
      assert.equal(row(id).anchor,'2026-12');
      assert.equal(row(id).state,'ready');
      assert.equal(row(id).forecastMismatch,true);
      assert.equal(row(id).competenceSource,'pending_after_latest_close');
      assert.equal(row(id).original_date,'2026-12-30');
    }
    assert.equal(view.count.ready,2);
    assert.equal(view.count.outside,1);
    assert.equal(row(IDS.jan).state,'blocked');
    assert.equal(view.count.blocked,1);
    assert.equal(f.db.prepare('SELECT COUNT(*) n FROM transactions').get().n,0);
    assert.equal(f.preview.preview(1,ITEM,cfg,{},new Date('2028-05-01T15:00:00Z')).count.ready,2);
  }finally{f.close();}
});

test('next scope excludes original purchases older than its activation month even in a future installment',()=>{
  const f=fixture();try{
    const historic='00000000-0000-4000-8000-000000000005';
    f.db.prepare(`INSERT INTO pluggy_transactions(user_id,item_id,account_id,transaction_id,transaction_date,
      description,amount_cents,type,status,operation_type,card_last4,bill_id,forecast_month,transaction_datetime)
      VALUES(1,?,?,?,?,? ,1000,'DEBIT','PENDING','PAGAMENTO','6430',NULL,'2026-12','2026-11-30T00:00:00.000Z')`)
      .run(ITEM,ACCOUNT,historic,'2026-12-30T03:00:00.000Z','Parcela de compra antiga');
    const view=f.preview.preview(1,ITEM,f.policy.getPolicy(1,ITEM),{},NOW);
    const previous=view.rows.find(x=>x.transaction_id===historic);
    assert.equal(previous.month,'2027-01');
    assert.equal(previous.original_date,'2026-11-30');
    assert.equal(previous.state,'outside');
    assert.equal(previous.scopeEligible,false);
    assert.equal(view.count.ready,2); // only the two Dec-30 purchases
  }finally{f.close();}
});

test('bank closing dates override stale local day and refuse unsafe fallback',()=>{
  const f=fixture();try{
    const resolver=createCompetenceResolver(f.db);
    const rows=f.db.prepare('SELECT * FROM pluggy_transactions WHERE user_id=1').all();
    const r=rows.find(x=>x.transaction_id===IDS.uber);
    assert.equal(originalDate(r),'2026-12-30');
    const resolved=resolver.resolve({...r,close_day:30,due_day:11});
    assert.equal(resolved.month,'2027-01');
    assert.equal(resolved.projectedNextClosingDate,'2027-01-06');
    assert.equal(resolved.forecastMismatch,true);
    const later=rows.find(x=>x.transaction_id===IDS.jan);
    const unsafe=resolver.resolve({...later,close_day:30,due_day:11});
    assert.equal(unsafe.month,null);
    assert.equal(unsafe.reason,'next_cycle_close_already_reached');
    f.db.prepare('DELETE FROM pluggy_bills WHERE bill_id=?').run('nov');
    const single=resolver.resolve({...r,close_day:30,due_day:11});
    assert.equal(single.month,null);
    assert.equal(single.reason,'bank_closing_pattern_unconfirmed');
    assert.equal(single.projectedNextClosingDate,undefined); // local day 30 cannot override bank close 06
  }finally{f.close();}
});

test('bank changes its closing day: inconsistent history is not replaced by stale local setting',()=>{
  const f=fixture();try{
    const resolver=createCompetenceResolver(f.db);
    const pending=f.db.prepare('SELECT * FROM pluggy_transactions WHERE transaction_id=?').get(IDS.uber);
    f.db.prepare('UPDATE pluggy_bills SET closing_date=? WHERE bill_id=?').run('2026-11-30T00:00:00.000Z','nov');
    const uncertain=resolver.resolve({...pending,close_day:30,due_day:11});
    assert.equal(uncertain.month,null);
    assert.equal(uncertain.reason,'bank_closing_pattern_unconfirmed');
    // Even an updated local card cannot prove the future bank closing day.
    assert.equal(resolver.resolve({...pending,close_day:6,due_day:11}).month,null);
    // An explicitly supplied bank bill resolves the same purchase, no guess.
    f.db.prepare(`INSERT INTO pluggy_bills(user_id,item_id,account_id,bill_id,closing_date,due_date,total_cents)
      VALUES(1,?,?,?,?,?,0)`).run(ITEM,ACCOUNT,'jan','2027-01-06T00:00:00.000Z','2027-01-11T00:00:00.000Z');
    const resolved=resolver.resolve({...pending,close_day:30,due_day:11});
    assert.equal(resolved.month,'2027-01');
    assert.equal(resolved.source,'pending_known_bill_cycle');
  }finally{f.close();}
});

test('single bank bill permits matching local corroboration but rejects a conflicting local close',()=>{
  const f=fixture();try{
    const resolver=createCompetenceResolver(f.db);
    f.db.prepare('DELETE FROM pluggy_bills WHERE bill_id=?').run('nov');
    const pending=f.db.prepare('SELECT * FROM pluggy_transactions WHERE transaction_id=?').get(IDS.uber);
    assert.equal(resolver.resolve({...pending,close_day:30,due_day:11}).reason,'bank_closing_pattern_unconfirmed');
    const supported=resolver.resolve({...pending,close_day:6,due_day:11});
    assert.equal(supported.month,'2027-01');
    assert.equal(supported.projectedNextClosingDate,'2027-01-06');
  }finally{f.close();}
});

test('bank last-day-of-month cycle projects month ends, not a stale local close day',()=>{
  const f=fixture();try{
    const resolver=createCompetenceResolver(f.db);
    f.db.prepare('UPDATE pluggy_bills SET closing_date=?,due_date=? WHERE bill_id=?')
      .run('2026-11-30T00:00:00.000Z','2026-12-11T00:00:00.000Z','nov');
    f.db.prepare('UPDATE pluggy_bills SET closing_date=?,due_date=? WHERE bill_id=?')
      .run('2026-12-31T00:00:00.000Z','2027-01-11T00:00:00.000Z','dec');
    const tx=f.db.prepare('SELECT * FROM pluggy_transactions WHERE transaction_id=?').get(IDS.jan);
    const result=resolver.resolve({...tx,close_day:10,due_day:12});
    assert.equal(result.month,'2027-02');
    assert.equal(result.projectedNextClosingDate,'2027-01-31');
  }finally{f.close();}
});

test('transaction list uses the same bank resolver as automatic import and displays actual exclusion',()=>{
  const f=fixture();try{
    const list=f.repo.movements(1,ITEM);
    assert.equal(list.count,4);
    const row=id=>list.rows.find(x=>x.transaction_id===id);
    for(const id of [IDS.uber,IDS.renata]){
      assert.equal(row(id).resolved_competence_month,'2027-01');
      assert.equal(row(id).forecast_month,'2026-12');
      assert.equal(row(id).forecast_mismatch,true);
      assert.match(row(id).import_reason,/Elegível/);
      assert.doesNotMatch(row(id).import_reason,/não conciliado/i);
    }
    assert.equal(row(IDS.dec).resolved_competence_month,'2026-12');
    assert.match(row(IDS.dec).import_reason,/Fora do escopo/);
    assert.equal(row(IDS.jan).resolved_competence_month,null);
    assert.match(row(IDS.jan).import_reason,/fechamento ainda não confirmado/);
  }finally{f.close();}
});

test('mode-only change preserves the original activation and scope change clears it',()=>{
  const f=fixture();try{
    const current=f.policy.getPolicy(1,ITEM);
    const changed=f.policy.savePolicy(1,ITEM,{scope:'next',mode:'review'});
    assert.equal(changed.scopeChanged,false);
    assert.equal(changed.activated_at,current.activated_at);
    assert.equal(policyReferenceMonth(changed,NOW),'2026-12');
    const saved=f.policy.savePolicy(1,ITEM,{scope:'next',mode:'review',reference_month:'2027-02'});
    assert.equal(saved.scopeChanged,true);
    assert.equal(saved.activated_at,null);
    assert.equal(policyReferenceMonth(saved,NOW),'2027-02');
    assert.equal(f.db.prepare('SELECT COUNT(*) n FROM transactions').get().n,0);
  }finally{f.close();}
});

test('UI labels separate resolved competence and bank forecast, with frozen activation reference',()=>{
  const root=path.resolve(__dirname,'../..');
  const movements=fs.readFileSync(path.join(root,'views/partials/pluggy/movements-panel.ejs'),'utf8');
  const policies=fs.readFileSync(path.join(root,'views/pluggy-import.ejs'),'utf8');
  const institutions=fs.readFileSync(path.join(root,'views/pluggy.ejs'),'utf8');
  assert.match(movements,/t\.resolved_competence_month/);
  assert.match(movements,/Banco: <%= t\.forecast_month %>/);
  assert.match(movements,/Mês informado pelo banco/);
  assert.match(policies,/data-fixed-reference-month/);
  assert.match(policies,/fixa desde a ativação/);
  assert.match(policies,/virada do mês ou do ano não altera esse limite/);
  assert.match(institutions,/final a revisar/);
});
