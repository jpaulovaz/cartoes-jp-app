'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const { DatabaseSync }=require('node:sqlite');
const {createPurchaseLedgerAsyncService,firstDue,equalShares,centsInput,dateOnly}=require('../../src/services/purchaseLedgerAsync.service');
const {createPurchaseLedgerAsyncRepository}=require('../../src/repositories/purchaseLedgerAsync.repository');
const {createSqlitePersistence}=require('../../src/persistence/sqlite');

const TABLES=`
 CREATE TABLE users(id INTEGER PRIMARY KEY,email TEXT,created_at TEXT,status TEXT DEFAULT 'active');
 CREATE TABLE cards(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,close_day INTEGER,due_day INTEGER,active INTEGER DEFAULT 1);
 CREATE TABLE people(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,email TEXT,active INTEGER DEFAULT 1,is_owner INTEGER DEFAULT 0,profile_kind TEXT,status TEXT DEFAULT 'active');
 CREATE TABLE purchase_categories(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1);
 CREATE TABLE closed_months(user_id INTEGER,month INTEGER,year INTEGER,PRIMARY KEY(user_id,month,year));
 CREATE TABLE purchase_share_synthetic_cards(card_id INTEGER,owner_user_id INTEGER,recipient_user_id INTEGER);
 CREATE TABLE local_card_shares(id INTEGER PRIMARY KEY,owner_user_id INTEGER,local_card_id INTEGER);
 CREATE TABLE person_app_links(id INTEGER PRIMARY KEY,owner_user_id INTEGER,person_id INTEGER,linked_user_id INTEGER);
 CREATE TABLE pluggy_financial_links(user_id INTEGER,local_txn_id INTEGER);
 CREATE TABLE pluggy_financial_write_guards(user_id INTEGER,local_txn_id INTEGER);
 CREATE TABLE purchase_share_projections(id INTEGER PRIMARY KEY,owner_user_id INTEGER,owner_txn_id INTEGER,recipient_user_id INTEGER,recipient_txn_id INTEGER);
 CREATE TABLE local_card_share_entries(id INTEGER PRIMARY KEY,owner_txn_id INTEGER,recipient_txn_id INTEGER);
 CREATE TABLE recurring_rules(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,card_id INTEGER,description TEXT,amount_cents INTEGER,purchase_category_id INTEGER,start_txn_date TEXT,start_due_month INTEGER,start_due_year INTEGER,active_from_month INTEGER,active_from_year INTEGER,status TEXT,created_at TEXT,updated_at TEXT);
 CREATE TABLE transactions(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL,card_id INTEGER,txn_date TEXT,description TEXT,amount_cents INTEGER,due_month INTEGER,due_year INTEGER,parent_txn_id INTEGER,recurring_rule_id INTEGER,purchase_category_id INTEGER,created_at TEXT,import_id INTEGER);
 CREATE TABLE allocations(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,transaction_id INTEGER,person_id INTEGER,share_cents INTEGER,created_at TEXT,UNIQUE(transaction_id,person_id));
`;
function createDb({onePerson=false,failInsertAt=0}={}) {
  const db=new DatabaseSync(':memory:');db.exec(TABLES);
  const run=(s,...p)=>db.prepare(s).run(...p);
  run('INSERT INTO users(id,email) VALUES(?,?)',11,'a@invalid.test');
  run('INSERT INTO users(id,email) VALUES(?,?)',22,'b@invalid.test');
  run('INSERT INTO cards(id,user_id,name,close_day,due_day) VALUES(?,?,?,?,?)',101,11,'Cartão',10,20);
  run('INSERT INTO cards(id,user_id,name,close_day,due_day) VALUES(?,?,?,?,?)',202,22,'Cartão alheio',31,5);
  run('INSERT INTO people(id,user_id,name,active,is_owner,profile_kind) VALUES(?,?,?,?,?,?)',1,11,'Eu',1,1,'self');
  if(!onePerson)run('INSERT INTO people(id,user_id,name,active,is_owner,profile_kind) VALUES(?,?,?,?,?,?)',2,11,'Contato',1,0,'contact');
  run('INSERT INTO people(id,user_id,name,active,is_owner,profile_kind) VALUES(?,?,?,?,?,?)',3,22,'Alheio',1,1,'self');
  run('INSERT INTO purchase_categories(id,user_id,name,active) VALUES(?,?,?,?)',61,11,'Casa',1);
  run('INSERT INTO purchase_categories(id,user_id,name,active) VALUES(?,?,?,?)',62,11,'Inativa',0);
  run('INSERT INTO purchase_categories(id,user_id,name,active) VALUES(?,?,?,?)',63,22,'Alheia',1);
  let inserts=0,txs=0,rollbacks=0,commits=0;
  const normalSql=s=>s.replace(/\s+FOR UPDATE\s*$/i,'');
  function connection() {
    return {
      queryOne: async (s,p=[])=>db.prepare(normalSql(s)).get(...p)||null,
      queryAll: async (s,p=[])=>db.prepare(normalSql(s)).all(...p),
      execute: async (s,p=[])=>{
        if(failInsertAt&&/^INSERT INTO allocations/i.test(s.trim())&&++inserts===failInsertAt) throw Error('SIMULATED_SQL_FAILURE');
        const result=db.prepare(normalSql(s)).run(...p);
        return {changes:result.changes,lastInsertRowid:result.lastInsertRowid};
      }
    };
  }
  const persistence={engine:'mariadb',capabilities:{asyncTransactions:true},...connection(),
    withTransaction:async fn=>{
      if(txs)throw Error('SIMULATED_NESTED_TRANSACTION');
      txs++;db.exec('BEGIN IMMEDIATE');
      try {const result=await fn(connection());db.exec('COMMIT');commits++;return result;}
      catch(e){db.exec('ROLLBACK');rollbacks++;throw e;}
      finally{txs--;}
    }};
  const service=createPurchaseLedgerAsyncService({persistence});
  return {db,service,persistence,run,stats:()=>({rollbacks,commits}),close:()=>db.close()};
}
const form=(data={})=>({card_id:101,date:'2026-12-09',description:'Compra sintética',amount:'100,01',installments:3,first_due:'2027-01',...data});
const amounts=db=>db.prepare('SELECT amount_cents,due_year,due_month,parent_txn_id,description FROM transactions ORDER BY id').all();

test('E08-H: fecha dia do mes, primeiro vencimento e ultima parcela com sobra exata',()=>{
  assert.deepEqual(firstDue({date:'2026-12-09',close_day:10,due_day:20}),{year:2026,month:12});
  assert.deepEqual(firstDue({date:'2026-12-10',close_day:10,due_day:20}),{year:2027,month:1});
  assert.deepEqual(firstDue({date:'2027-02-28',close_day:31,due_day:5}),{year:2027,month:4});
  assert.throws(()=>dateOnly('2027-02-29'),/inválida/);
  assert.equal(centsInput('R$ 1.234,56'),123456);
  assert.throws(()=>centsInput('9007199254740993'),/limite/);
});
test('E08-H: parcelamento cria 3 competencias, raiz e centavos sem arredondar',async t=>{
  const x=createDb();t.after(x.close);const created=await x.service.makeManual(11,form());
  assert.equal(created.installments,3);assert.equal(created.amount_cents,10001);
  assert.deepEqual(amounts(x.db).map(r=>r.amount_cents),[3333,3333,3335]);
  assert.deepEqual(amounts(x.db).map(r=>[r.due_year,r.due_month]),[[2027,1],[2027,2],[2027,3]]);
  assert.equal(amounts(x.db)[1].parent_txn_id,created.created_ids[0]);
  assert.match(amounts(x.db)[2].description,/\(03\/03\)$/);
  assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM allocations').get().n,0);
});
test('E08-H: atribuir ao proprio usuario e atribuicao automatica de pessoa unica',async t=>{
  const x=createDb({onePerson:true});t.after(x.close);
  const result=await x.service.makeManual(11,form({installments:1,first_due:''}));
  assert.equal(result.auto_person_id,1);
  assert.equal(x.db.prepare('SELECT share_cents FROM allocations').get().share_cents,10001);
  assert.equal(result.first_due,'2026-12');
});
test('E08-H: recorrencia de uma parcela cria regra atomica sem habilitar sweep',async t=>{
  const x=createDb();t.after(x.close);
  const result=await x.service.makeManual(11,form({installments:1,is_recurring:'on',first_due:'2026-12'}));
  assert.ok(result.recurring_rule_id>0);
  assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM recurring_rules').get().n,1);
  assert.equal(x.db.prepare('SELECT recurring_rule_id FROM transactions').get().recurring_rule_id,result.recurring_rule_id);
  await assert.rejects(x.service.makeManual(11,form({is_recurring:'on'})),/Recorrência/);
});
test('E08-H: todas as competencias sao validadas antes da primeira escrita',async t=>{
  const x=createDb();t.after(x.close);
  x.run('INSERT INTO closed_months VALUES(?,?,?)',11,2,2027);
  await assert.rejects(x.service.makeManual(11,form()),/fechado/);
  assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM transactions').get().n,0);
  assert.equal(x.stats().rollbacks,1);
});
test('E08-H: proibe cartoes alheios, sinteticos, compartilhados e categorias alheias',async t=>{
  const x=createDb();t.after(x.close);
  for(const card_id of [202,999])await assert.rejects(x.service.makeManual(11,form({card_id})),/Cartão/);
  x.run('INSERT INTO purchase_share_synthetic_cards(card_id) VALUES(?)',101);
  await assert.rejects(x.service.makeManual(11,form()),/Cartão/);
  x.run('DELETE FROM purchase_share_synthetic_cards');
  x.run('INSERT INTO local_card_shares(owner_user_id,local_card_id) VALUES(?,?)',11,101);
  await assert.rejects(x.service.makeManual(11,form()),/compartilhado/);
  x.run('DELETE FROM local_card_shares');
  await assert.rejects(x.service.makeManual(11,form({purchase_category_id:63})),/Categoria/);
});
test('E08-H: rateio igual preserva centavos, isolamento e escopo de parcelas',async t=>{
  const x=createDb();t.after(x.close);
  const created=await x.service.makeManual(11,form());
  const out=await x.service.setAllocation(11,created.created_ids[0],{person_ids:[1,2],split_mode:'equal',apply_scope:'future'});
  assert.equal(out.affected_count,3);
  assert.deepEqual(x.db.prepare('SELECT share_cents FROM allocations WHERE transaction_id=? ORDER BY person_id').all(created.created_ids[2]).map(r=>r.share_cents),[1668,1667]);
  const data=await x.service.inspect(11,created.created_ids[0]);
  assert.equal(data.allocations.reduce((s,a)=>s+a.share_cents,0),3333);
  assert.equal(await x.service.inspect(22,created.created_ids[0]),null);
  await assert.rejects(x.service.setAllocation(22,created.created_ids[0],{person_ids:[3]}),/não encontrada/);
});
test('E08-H: rateio exato aplica somente valores que fecham a compra',async t=>{
  const x=createDb();t.after(x.close);
  const made=await x.service.makeManual(11,form({installments:1}));const id=made.created_ids[0];
  await x.service.setAllocation(11,id,{person_ids:[1,2],split_mode:'exact',share_amounts:{1:'49,99',2:'50,02'}});
  assert.deepEqual((await x.service.inspect(11,id)).allocations.map(a=>a.share_cents),[4999,5002]);
  await assert.rejects(x.service.setAllocation(11,id,{person_ids:[1,2],split_mode:'exact',share_amounts:{1:'49,99',2:'50,03'}}),/fechar/);
  assert.deepEqual((await x.service.inspect(11,id)).allocations.map(a=>a.share_cents),[4999,5002]);
});
test('E08-H: legado nao aplica rateio exato futuro em parcelas com diferenca de centavos',async t=>{
  const x=createDb();t.after(x.close);
  const made=await x.service.makeManual(11,form());
  await assert.rejects(x.service.setAllocation(11,made.created_ids[0],{person_ids:[1,2],split_mode:'exact',apply_scope:'future',share_amounts:{1:'10,00',2:'23,33'}}),/idêntico/);
  assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM allocations').get().n,0);
});
test('E08-H: fechamento futuro impede rateio, movimento e categoria antes da mutacao',async t=>{
  const x=createDb();t.after(x.close);
  const made=await x.service.makeManual(11,form());
  x.run('INSERT INTO closed_months VALUES(?,?,?)',11,3,2027);
  await assert.rejects(x.service.setAllocation(11,made.created_ids[0],{person_ids:[1,2],split_mode:'equal',apply_scope:'future'}),/fechado/);
  await assert.rejects(x.service.move(11,made.created_ids[0],{target_month_key:'2027-04',apply_scope:'future'}),/fechado/);
  await assert.rejects(x.service.categorize(11,made.created_ids[0],{purchase_category_id:61,apply_scope:'future'}),/fechado/);
  assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM allocations').get().n,0);
});
test('E08-H: movimento futuro desloca meses, preserva meses anteriores e valor',async t=>{
  const x=createDb();t.after(x.close);
  const made=await x.service.makeManual(11,form());
  const result=await x.service.move(11,made.created_ids[1],{target_month_key:'2027-04',apply_scope:'future'});
  assert.equal(result.affected_count,2);
  assert.deepEqual(amounts(x.db).map(r=>r.due_month),[1,4,5]);
  assert.deepEqual(amounts(x.db).map(r=>r.amount_cents),[3333,3333,3335]);
  x.run('INSERT INTO closed_months VALUES(?,?,?)',11,6,2027);
  await assert.rejects(x.service.move(11,made.created_ids[2],{target_month_key:'2027-06'}),/fechado/);
});
test('E08-H: categoria ativa e inactive original preservadas; nenhuma categoria alheia',async t=>{
  const x=createDb();t.after(x.close);
  const made=await x.service.makeManual(11,form({installments:1,purchase_category_id:61}));
  await x.service.categorize(11,made.created_ids[0],{purchase_category_id:62}).then(()=>assert.fail('inactive allowed'),e=>assert.match(e.message,/indisponível/));
  await assert.rejects(x.service.categorize(11,made.created_ids[0],{purchase_category_id:63}),/indisponível/);
  await x.service.categorize(11,made.created_ids[0],{purchase_category_id:null});
  assert.equal(x.db.prepare('SELECT purchase_category_id FROM transactions').get().purchase_category_id,null);
});
test('E08-H: bloqueia Pluggy, projeções, compartilhamento local e contatos vinculados',async t=>{
  const x=createDb();t.after(x.close);
  const made=await x.service.makeManual(11,form({installments:1})),id=made.created_ids[0];
  x.run('INSERT INTO pluggy_financial_links(user_id,local_txn_id) VALUES(?,?)',11,id);
  await assert.rejects(x.service.setAllocation(11,id,{person_ids:[1]}),/Pluggy/);
  x.run('DELETE FROM pluggy_financial_links');
  x.run('INSERT INTO purchase_share_projections(owner_user_id,owner_txn_id) VALUES(?,?)',11,id);
  await assert.rejects(x.service.move(11,id,{target_month_key:'2027-03'}),/compartilhada/);
  x.run('DELETE FROM purchase_share_projections');
  x.run('INSERT INTO local_card_share_entries(owner_txn_id) VALUES(?)',id);
  await assert.rejects(x.service.categorize(11,id,{purchase_category_id:61}),/compartilhada/);
  x.run('DELETE FROM local_card_share_entries');
  x.run('INSERT INTO person_app_links(owner_user_id,person_id,linked_user_id) VALUES(?,?,?)',11,2,22);
  await assert.rejects(x.service.setAllocation(11,id,{person_ids:[2]}),/vinculado/);
});
test('E08-H: contato com email de outra conta bloqueia propagacao silenciosa',async t=>{
  const x=createDb();t.after(x.close);
  const id=(await x.service.makeManual(11,form({installments:1}))).created_ids[0];
  x.run('UPDATE people SET email=? WHERE id=?','b@invalid.test',2);
  await assert.rejects(x.service.setAllocation(11,id,{person_ids:[2]}),/vinculado/);
  assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM allocations').get().n,0);
});
test('E08-H: contato antes local depois vinculado bloqueia mover e categorizar',async t=>{
  const x=createDb();t.after(x.close);
  const id=(await x.service.makeManual(11,form({installments:1}))).created_ids[0];
  await x.service.setAllocation(11,id,{person_ids:[1,2],split_mode:'equal'});
  x.run('UPDATE people SET email=? WHERE id=?','b@invalid.test',2);
  await assert.rejects(x.service.move(11,id,{target_month_key:'2027-02'}),/vinculado/);
  await assert.rejects(x.service.categorize(11,id,{purchase_category_id:61}),/vinculado/);
  const purchase=x.db.prepare('SELECT due_month,purchase_category_id FROM transactions WHERE id=?').get(id);
  assert.equal(purchase.due_month,1);
  assert.equal(purchase.purchase_category_id,null);
  assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM allocations WHERE transaction_id=?').get(id).n,2);
});
test('E08-H: recorrencia bloqueia edicoes isoladas sem atualizar agendamento',async t=>{
  const x=createDb();t.after(x.close);
  const id=(await x.service.makeManual(11,form({is_recurring:'on',installments:1}))).created_ids[0];
  await assert.rejects(x.service.categorize(11,id,{purchase_category_id:61}),/Recorrência/);
  await assert.rejects(x.service.setAllocation(11,id,{person_ids:[1]}),/Recorrência/);
  assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM recurring_rules').get().n,1);
});
test('E08-H: contato historico deletado impede substituir ou apagar rateio',async t=>{
  const x=createDb();t.after(x.close);const id=(await x.service.makeManual(11,form({installments:1}))).created_ids[0];
  await x.service.setAllocation(11,id,{person_ids:[1,2],split_mode:'equal'});
  x.run("UPDATE people SET status='deleted',active=0 WHERE id=2");
  await assert.rejects(x.service.setAllocation(11,id,{person_ids:[1]}),/histórico/);
  assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM allocations').get().n,2);
});
test('E08-H: falha entre exclusao e insercao cancela tudo por rollback',async t=>{
  const x=createDb({failInsertAt:3});t.after(x.close);const id=(await x.service.makeManual(11,form({installments:1}))).created_ids[0];
  await x.service.setAllocation(11,id,{person_ids:[1,2],split_mode:'equal'});
  // A terceira tentativa e rejeitada, depois do DELETE na transacao seguinte.
  await assert.rejects(x.service.setAllocation(11,id,{person_ids:[1]}),/SIMULATED_SQL_FAILURE/);
  assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM allocations').get().n,2);
  assert.equal(x.stats().rollbacks,1);
});
test('E08-H: id impreciso falha fechado e nunca escreve em conta alheia',async t=>{
  const x=createDb();t.after(x.close);
  await assert.rejects(x.service.makeManual('9007199254740993',form()),/Identificador/);
  await assert.rejects(x.service.makeManual(11,form({card_id:'9007199254740993'})),/Identificador/);
  assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM transactions').get().n,0);
});
test('E08-H: somente MariaDB com transacoes e sem import automatico de runtime',()=>{
  const sqlite=createSqlitePersistence({connection:{prepare:()=>({get:()=>null,all:()=>[],run:()=>({changes:0})})}});
  assert.throws(()=>createPurchaseLedgerAsyncRepository({persistence:sqlite}),/MARIADB_ONLY/);
  assert.throws(()=>createPurchaseLedgerAsyncRepository({persistence:{engine:'mariadb',queryOne:async()=>null,queryAll:async()=>[],execute:async()=>({})}}),/assincronas/);
  const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../../src/services/purchaseLedgerAsync.service.js'),'utf8');
  assert.doesNotMatch(source,/require\([^)]*(server\.runtime|better-sqlite3|mysql)/);
});

test('E08-H: criterio de rateio igual com negativos soma os centavos',()=>{
  for(const v of [-101,-100,-1,0,1,101]) {
    const result=equalShares(v,[1,2,3]);
    assert.equal([...result.values()].reduce((a,b)=>a+b,0),v);
  }
});
