'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const fs=require('node:fs');
const path=require('node:path');
const {migratePluggyV814}=require('../../src/pluggy/schema-v814');
const {migrateBankAccountsV714}=require('../../src/bank-accounts/schema-v714');
const {createBankAccountsRepository}=require('../../src/repositories/bankAccounts.repository');
const {inspect,apply,SIX_HOURS_MS}=require('../../src/pluggy/replacement-schedule-repair-v8173');

const LOCAL='9a50e31a-0000-4000-8000-000000000001';
const REMOTE='5f5e8e90-0000-4000-8000-000000000002';
const ACCOUNT='00000000-0000-4000-8000-000000000003';
const REMOTE_ACCOUNT='00000000-0000-4000-8000-000000000004';
const txId=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const NOW='2027-01-02T18:00:00.000Z';

function fixture(){
  const db=new DatabaseSync(':memory:');
  db.transaction=fn=>(...args)=>{
    db.exec('BEGIN');try{const value=fn(...args);db.exec('COMMIT');return value;}
    catch(error){db.exec('ROLLBACK');throw error;}
  };
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY);INSERT INTO users(id) VALUES(1);
    CREATE TABLE pluggy_items(user_id INTEGER,item_id TEXT,remote_item_id TEXT,auto_sync_enabled INTEGER,
      next_sync_at TEXT,last_success_at TEXT,replacement_review_required INTEGER,updated_at TEXT,last_error TEXT,
      institution_name TEXT,institution_custom_name TEXT,institution_friendly_name TEXT,label TEXT,connector_name TEXT,
      remote_updated_at TEXT,PRIMARY KEY(user_id,item_id));
    CREATE TABLE pluggy_import_policies(user_id INTEGER,item_id TEXT,mode TEXT,activated_at TEXT);
    CREATE TABLE pluggy_credentials(user_id INTEGER,enabled INTEGER);
    CREATE TABLE pluggy_sync_runs(user_id INTEGER,item_id TEXT,status TEXT);
    CREATE TABLE pluggy_item_id_change_history(id INTEGER PRIMARY KEY,user_id INTEGER,local_item_id TEXT,
      new_remote_item_id TEXT,committed_at TEXT);
    CREATE TABLE pluggy_item_replacement_operations(user_id INTEGER,local_item_id TEXT,status TEXT);
    CREATE TABLE pluggy_review_decisions(user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,decision TEXT);
    CREATE TABLE pluggy_financial_links(user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,state TEXT);
  `);
  migratePluggyV814(db);
  migrateBankAccountsV714(db);
  db.prepare(`INSERT INTO pluggy_items(user_id,item_id,remote_item_id,auto_sync_enabled,next_sync_at,
    last_success_at,replacement_review_required,updated_at) VALUES(1,?,?,1,NULL,?,1,?)`).run(LOCAL,REMOTE,NOW,NOW);
  db.prepare("INSERT INTO pluggy_import_policies VALUES(1,?,'auto',?)").run(LOCAL,NOW);
  db.prepare('INSERT INTO pluggy_credentials VALUES(1,1)').run();
  db.prepare('INSERT INTO pluggy_item_id_change_history VALUES(1,1,?,?,?)').run(LOCAL,REMOTE,NOW);
  db.prepare('INSERT INTO pluggy_item_account_aliases VALUES(1,?,?,?,?,1,?)').run(LOCAL,REMOTE_ACCOUNT,ACCOUNT,'bank',NOW);
  db.prepare(`INSERT INTO pluggy_bank_accounts(user_id,item_id,account_id,name,enabled,remote_present,
    first_discovered_at,last_discovered_at,created_at,updated_at,next_sync_at)
    VALUES(1,?,?, 'Inter',1,1,?,?,?,?,'2027-01-02T22:51:51.288Z')`)
    .run(LOCAL,ACCOUNT,NOW,NOW,NOW,NOW);
  const holdInsert=db.prepare(`INSERT INTO pluggy_item_replacement_holds
    (user_id,local_item_id,remote_account_id,remote_transaction_id,kind,reason,change_history_id,
     created_at,transaction_date,amount_cents,description,status,reviewed_at,review_decision)
    VALUES(1,?,?,?,?,?,1,?,'2026-12-29',14214,'COMPRA','POSTED',?,?)`);
  for(let n=1;n<=100;n++){
    const isPending=n>88;
    const kind=n===100?'bank':'credit';
    const reason=n>=95?'LATE_HISTORICAL_BACKFILL':'UNMATCHED_AT_REPLACEMENT';
    holdInsert.run(LOCAL,kind==='bank'?REMOTE_ACCOUNT:ACCOUNT,txId(n),kind,reason,NOW,isPending?null:NOW,isPending?null:'independent');
  }
  // Six of the technical holds have already been imported by the owner;
  // decisions/links must never be mutated by the schedule repair.
  for(let n=89;n<=94;n++){
    db.prepare("INSERT INTO pluggy_review_decisions VALUES(1,?,?,?,'include')").run(LOCAL,ACCOUNT,txId(n));
    db.prepare("INSERT INTO pluggy_financial_links VALUES(1,?,?,?,'active')").run(LOCAL,ACCOUNT,txId(n));
  }
  return db;
}
const current=db=>db.prepare('SELECT auto_sync_enabled,replacement_review_required,next_sync_at FROM pluggy_items WHERE user_id=1 AND item_id=?').get(LOCAL);
const counts=db=>({holds:db.prepare('SELECT COUNT(*) n FROM pluggy_item_replacement_holds').get().n,
  unresolved:db.prepare('SELECT COUNT(*) n FROM pluggy_item_replacement_holds WHERE reviewed_at IS NULL').get().n,
  include:db.prepare("SELECT COUNT(*) n FROM pluggy_review_decisions WHERE decision='include'").get().n,
  linked:db.prepare("SELECT COUNT(*) n FROM pluggy_financial_links WHERE state='active'").get().n,
  bank:db.prepare('SELECT COUNT(*) n FROM pluggy_bank_transactions').get().n});

test('8.17.3: diagnostico do Inter distingue 12 holds tecnicos do bloqueio global e do agendamento bancario',()=>{
  const db=fixture();try{
    const out=inspect(db,'9a50e31a');
    assert.equal(out.canRepair,true);assert.equal(out.item.next_sync_at,null);
    assert.equal(out.holds.reduce((n,r)=>n+r.total,0),100);
    assert.equal(out.holds.reduce((n,r)=>n+r.without_technical_review,0),12);
    assert.equal(out.aliases,1);assert.equal(out.history,1);
    assert.equal(db.prepare('SELECT next_sync_at FROM pluggy_bank_accounts').get().next_sync_at,'2027-01-02T22:51:51.288Z');
  }finally{db.close();}
});

test('8.17.3: normalizacao seletiva restaura 6h, sem tocar 100 holds, compras, decisoes ou conta',()=>{
  const db=fixture();try{
    const before=counts(db),bankBefore=db.prepare('SELECT * FROM pluggy_bank_accounts').get();
    const result=apply(db,'9a50e31a',1,{at:new Date(NOW)});
    assert.equal(result.changed,1);
    assert.equal(result.nextSyncAt,'2027-01-03T00:00:00.000Z');
    assert.equal(current(db).replacement_review_required,0);
    assert.equal(current(db).auto_sync_enabled,1);
    assert.deepEqual(counts(db),before);
    assert.deepEqual(db.prepare('SELECT * FROM pluggy_bank_accounts').get(),bankBefore);
    assert.equal(inspect(db,'9a50e31a').canRepair,false,'reparo e idempotente/falha fechado');
  }finally{db.close();}
});

test('8.17.3: reparo bloqueia quando usuario pausou ou sem revisao global',()=>{
  for(const [column,value] of [['auto_sync_enabled',0],['replacement_review_required',0]]){
    const db=fixture();try{
      db.prepare(`UPDATE pluggy_items SET ${column}=?`).run(value);
      assert.equal(inspect(db,'9a50e31a').canRepair,false);
      assert.throws(()=>apply(db,'9a50e31a',1),/REPAIR_GUARD_BLOCKED/);
      assert.equal(current(db)[column],value);
    }finally{db.close();}
  }
});

test('8.17.3: reparo bloqueia politica manual, credenciais inativas e ponte sem evidencia',()=>{
  const changes=[
    db=>db.prepare("UPDATE pluggy_import_policies SET mode='manual'").run(),
    db=>db.prepare('UPDATE pluggy_credentials SET enabled=0').run(),
    db=>db.prepare('DELETE FROM pluggy_item_account_aliases').run(),
    db=>db.prepare('DELETE FROM pluggy_item_id_change_history').run()
  ];
  for(const change of changes){const db=fixture();try{
    change(db);assert.equal(inspect(db,'9a50e31a').canRepair,false);
    assert.throws(()=>apply(db,'9a50e31a',1),/REPAIR_GUARD_BLOCKED/);
  }finally{db.close();}}
});

test('8.17.3: agenda ja corrigida apos deploy nao impede regularizar o bloqueio legado',()=>{
  const db=fixture();try{
    db.prepare("UPDATE pluggy_items SET next_sync_at='2027-01-02T22:00:00.000Z'").run();
    assert.equal(inspect(db,'9a50e31a').canRepair,true);
    const result=apply(db,'9a50e31a',1,{at:new Date(NOW)});
    assert.equal(result.nextSyncAt,'2027-01-03T00:00:00.000Z');
    assert.equal(current(db).replacement_review_required,0);
  }finally{db.close();}
});

test('8.17.3: nao altera Item em execucao ou reconexao em andamento',()=>{
  for(const sql of [
    `INSERT INTO pluggy_sync_runs VALUES(1,'${LOCAL}','RUNNING')`,
    `INSERT INTO pluggy_item_replacement_operations VALUES(1,'${LOCAL}','committing')`
  ]){
    const db=fixture();try{
      db.exec(sql);
      assert.equal(inspect(db,'9a50e31a').canRepair,false);
      assert.throws(()=>apply(db,'9a50e31a',1),/REPAIR_GUARD_BLOCKED/);
    }finally{db.close();}
  }
});

test('8.17.3: novo hold bancario fica protegido sem reativar pausa global',()=>{
  const db=fixture();try{
    db.prepare('UPDATE pluggy_items SET replacement_review_required=0').run();
    const repo=createBankAccountsRepository({db});
    const inserted={remoteAccountId:REMOTE_ACCOUNT,remoteTransactionId:txId(999),reason:'LATE_HISTORICAL_BACKFILL',
      transactionDate:'2026-12-30',amountCents:150000,description:'PIX recebido',status:'POSTED'};
    const before=counts(db);
    repo.replaceTransactions(1,LOCAL,ACCOUNT,[], '2026-01-01T00:00:00.000Z',[inserted]);
    assert.equal(counts(db).holds,before.holds+1);
    assert.equal(counts(db).bank,0,'Pix retido nao entra no extrato');
    assert.equal(current(db).replacement_review_required,0,'hold individual nao bloqueia instituicao');
    repo.replaceTransactions(1,LOCAL,ACCOUNT,[], '2026-01-01T00:00:00.000Z',[inserted]);
    assert.equal(counts(db).holds,before.holds+1,'sem duplicidade de holds');
  }finally{db.close();}
});

test('8.17.3: codigo de coleta preserva holds mas nao ativa pausa geral; fluxo pausado agenda corretamente',()=>{
  const root=path.resolve(__dirname,'../..');
  const bank=fs.readFileSync(path.join(root,'src/repositories/bankAccounts.repository.js'),'utf8');
  const sync=fs.readFileSync(path.join(root,'src/pluggy/sync-l5.js'),'utf8');
  const view=fs.readFileSync(path.join(root,'views/pluggy-item.ejs'),'utf8');
  assert.doesNotMatch(bank,/UPDATE pluggy_items SET replacement_review_required=1/);
  assert.match(sync,/const next=nextSchedule\(userId,itemId,\{success:true\}\);[\s\S]*?itemSchedule\.run\(next,nowIso\(\),null,userId,itemId\)/);
  assert.match(sync,/financialWritesPaused:true/);
  assert.match(view,/conciliação financeira pausada por revisão da reconexão/);
  assert.equal(SIX_HOURS_MS,21600000);
});

async function exercisePausedCollection({ownerEnabled=true}={}){
  const crypto=require('node:crypto');
  const {migratePluggyL1}=require('../../src/pluggy/schema');
  const {migratePluggyL2}=require('../../src/pluggy/schema-l2');
  const {migratePluggyL3}=require('../../src/pluggy/schema-l3');
  const {migratePluggyL4}=require('../../src/pluggy/schema-l4');
  const {migratePluggyL5}=require('../../src/pluggy/schema-l5');
  const {createRepository}=require('../../src/pluggy/repository');
  const {createL5Service}=require('../../src/pluggy/sync-l5');
  const {createPolicyService}=require('../../src/pluggy/policy-l3');
  const db=new DatabaseSync(':memory:');
  db.transaction=fn=>(...args)=>{db.exec('BEGIN');try{const v=fn(...args);db.exec('COMMIT');return v;}catch(e){db.exec('ROLLBACK');throw e;}};
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY);INSERT INTO users VALUES(1);
    CREATE TABLE cards(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1,close_day INTEGER,due_day INTEGER,holiday_scope TEXT,brand TEXT,created_at TEXT);
    CREATE TABLE people(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1,status TEXT DEFAULT 'active');
    CREATE TABLE transactions(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,import_id INTEGER,card_id INTEGER,txn_date TEXT,description TEXT,amount_cents INTEGER,card_number TEXT,raw_json TEXT,due_month INTEGER,due_year INTEGER,parent_txn_id INTEGER,recurring_rule_id INTEGER,purchase_category_id INTEGER,created_at TEXT);
    CREATE TABLE allocations(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,transaction_id INTEGER,person_id INTEGER,share_cents INTEGER,created_at TEXT);
    CREATE TABLE closed_months(user_id INTEGER,month INTEGER,year INTEGER);
    CREATE TABLE person_payments(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,person_id INTEGER,month INTEGER,year INTEGER,paid_cents INTEGER,created_at TEXT,updated_at TEXT);
  `);
  migratePluggyL1(db);migratePluggyL2(db);migratePluggyL3(db);migratePluggyL4(db);migratePluggyL5(db);
  require('../../src/pluggy/schema-v812').migratePluggyV812(db);
  migratePluggyV814(db);migrateBankAccountsV714(db);
  const itemCols=new Set(db.prepare('PRAGMA table_info(pluggy_items)').all().map(row=>row.name));
  for(const col of ['institution_custom_name','institution_friendly_name','institution_name','label','connector_name','remote_updated_at']){
    if(!itemCols.has(col))db.exec(`ALTER TABLE pluggy_items ADD COLUMN ${col} TEXT`);
  }
  const repo=createRepository(db);
  const original={id:LOCAL,status:'UPDATED',executionStatus:'SUCCESS',connector:{name:'Inter'},lastUpdatedAt:NOW};
  repo.addItem(1,LOCAL,'Inter',original);
  db.prepare("INSERT INTO pluggy_credentials(user_id,client_id,encrypted_secret,enabled,created_at,updated_at) VALUES(1,'client-test','encrypted',1,'x','x')").run();
  const initialRun=repo.beginRun(1,LOCAL,'manual');
  repo.commitSnapshot(1,LOCAL,initialRun,original,[{account:{id:ACCOUNT,type:'CREDIT',subtype:'CREDIT_CARD',name:'Black',creditData:{brand:'MASTERCARD'}},bills:[],transactions:[]}],1);
  const policy=createPolicyService(db);
  policy.savePolicy(1,LOCAL,{mode:'review',scope:'all'});
  db.prepare("UPDATE pluggy_import_policies SET activated_at=? WHERE user_id=1 AND item_id=?").run(NOW,LOCAL);
  db.prepare('UPDATE pluggy_items SET remote_item_id=?,auto_sync_enabled=?,replacement_review_required=1,next_sync_at=NULL WHERE user_id=1 AND item_id=?')
    .run(REMOTE,ownerEnabled?1:0,LOCAL);
  db.prepare(`INSERT INTO pluggy_item_id_change_history(user_id,local_item_id,previous_remote_item_id,
    new_remote_item_id,verified_at,committed_at,local_evidence_sha256,remote_evidence_sha256,
    accounts_verified,bills_verified,transactions_verified,backup_filename)
    VALUES(1,?,?,?,?,?,?,?,?,?,?,?)`).run(LOCAL,LOCAL,REMOTE,NOW,NOW,'a'.repeat(64),'b'.repeat(64),1,1,1,'fixture.sqlite');
  const newAccount={id:REMOTE_ACCOUNT,type:'CREDIT',subtype:'CREDIT_CARD',name:'Black',creditData:{brand:'MASTERCARD'}};
  db.prepare('INSERT INTO pluggy_item_account_aliases(user_id,local_item_id,remote_account_id,local_account_id,kind,change_history_id,created_at) VALUES(1,?,?,?,\'credit\',1,?)')
    .run(LOCAL,REMOTE_ACCOUNT,ACCOUNT,NOW);
  db.prepare(`INSERT INTO pluggy_item_replacement_holds(user_id,local_item_id,remote_account_id,remote_transaction_id,kind,reason,change_history_id,created_at)
    VALUES(1,?,?,?,'credit','UNMATCHED_AT_REPLACEMENT',1,?)`).run(LOCAL,REMOTE_ACCOUNT,txId(88),NOW);
  const env={PLUGGY_ENCRYPTION_KEY:crypto.randomBytes(32).toString('base64')};
  repo.saveCredentials(1,'client-test','secret-test',env);
  const fetchImpl=async url=>{
    const pathname=new URL(url).pathname;
    let payload;
    if(pathname==='/auth')payload={apiKey:'key'};
    else if(pathname===`/items/${REMOTE}`)payload={...original,id:REMOTE};
    else if(pathname==='/accounts')payload={results:[newAccount],totalPages:1};
    else if(pathname==='/bills')payload={results:[],totalPages:1};
    else if(pathname==='/v2/transactions')payload={results:[],next:null};
    else if(pathname==='/identity')payload={};
    else throw new Error('UNEXPECTED_FETCH '+pathname);
    return {ok:true,status:200,json:async()=>payload};
  };
  const svc=createL5Service(db,{fetchImpl,env});
  try{
    const start=Date.now();
    const out=await svc.syncAndReconcile(1,LOCAL,{triggerKind:ownerEnabled?'scheduled':'manual'});
    return {db,out,svc,start};
  }catch(error){db.close();throw error;}
}

test('8.17.3 integracao: consulta pausada respeita 6 horas e nao reaparece no sweep de 5 min',async()=>{
  const x=await exercisePausedCollection();try{
    assert.equal(x.out.financialWritesPaused,true);
    assert.equal(x.out.imported,0);assert.equal(x.out.updated,0);
    assert.equal(x.out.review,1);
    const next=Date.parse(x.out.nextSyncAt);
    assert.ok(next>=x.start+SIX_HOURS_MS);
    assert.ok(next<=Date.now()+SIX_HOURS_MS+2000);
    assert.equal(x.db.prepare('SELECT next_sync_at FROM pluggy_items').get().next_sync_at,x.out.nextSyncAt);
    assert.equal(x.db.prepare("SELECT status FROM pluggy_sync_runs WHERE trigger_kind='scheduled' ORDER BY id DESC LIMIT 1").get().status,'SUCCESS');
    assert.equal(x.svc.dueItems(new Date(Date.now()+5*60*1000)).length,0);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM pluggy_item_replacement_holds WHERE reviewed_at IS NULL').get().n,1);
    assert.equal(x.db.prepare('SELECT COUNT(*) n FROM transactions').get().n,0,'sem gravacoes financeiras');
  }finally{x.db.close();}
});

test('8.17.3 integracao: consulta manual em Item nao reativado nunca agenda coleta automatica',async()=>{
  const x=await exercisePausedCollection({ownerEnabled:false});try{
    assert.equal(x.out.financialWritesPaused,true);
    assert.equal(x.out.nextSyncAt,null);
    assert.equal(x.db.prepare('SELECT next_sync_at FROM pluggy_items').get().next_sync_at,null);
    assert.equal(x.svc.dueItems(new Date(Date.now()+24*60*60*1000)).length,0);
  }finally{x.db.close();}
});

test('8.17.3: historico de cartao retido continua fora da importacao automatica apos liberar a pausa global',()=>{
  const {characterize}=require('../../src/pluggy/preview-l3');
  const row={type:'DEBIT',amount_cents:14214,status:'POSTED',classification:'card',
    card_id:3,local_card_name:'Inter',transaction_date:'2026-12-29',purchase_date:'2026-12-29',
    bill_due_date:'2027-01-12',reconnection_review_required:false,card_last4:'1702'};
  const policy={mode:'auto',scope:'all',activated_at:'2026-12-18T02:26:25.706Z'};
  const competence={month:'2027-01',ambiguous:false,conflict:false,source:'posted_bank_bill'};
  const eligible=characterize(row,policy,new Date(NOW),competence);
  assert.equal(eligible.state,'ready','controle sem hold pode seguir politica aprovada');
  const held=characterize({...row,reconnection_review_required:true},policy,new Date(NOW),competence);
  assert.equal(held.state,'review');
  assert.equal(held.autoReady,false);
  assert.equal(held.potential,false);
  assert.equal(held.canInclude,true,'a decisao individual continua disponivel na Importacao normal');
});
