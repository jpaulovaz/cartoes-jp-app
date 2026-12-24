'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {createPurchaseSharingAsyncService}=require('../../src/services/purchaseSharingAsync.service');
const {createPurchaseSharingAsyncRepository}=require('../../src/repositories/purchaseSharingAsync.repository');

const {SQL}=require('../fixtures/e08i-tables');
function setup({ failSql='',amount=5002,nativeBigInts=false }={}) {
  const db=new DatabaseSync(':memory:'); db.exec(SQL);
  const exec=(q,...args)=>db.prepare(q).run(...args);
  for(const [i,name] of [[11,'Titular'],[22,'Destinatária'],[33,'Outra conta']])
    exec('INSERT INTO users(id,name,email) VALUES(?,?,?)',i,name,`${i}@example.invalid`);
  exec(`INSERT INTO cards(id,user_id,name,active,due_day,close_day,holiday_scope,last4) VALUES(101,11,'Cartao origem',1,20,10,'BR','9911')`);
  exec(`INSERT INTO cards(id,user_id,name,active,due_day,close_day,holiday_scope,last4) VALUES(202,22,'Cartao destino',1,15,7,'BR','7722')`);
  for(const [i,user,name,self] of [[1,11,'Self titular',1],[2,11,'Contato',0],[3,22,'Self destino',1],[4,33,'Self terceiro',1]])
    exec('INSERT INTO people(id,user_id,name,is_owner,profile_kind) VALUES(?,?,?,?,?)',i,user,name,self,self?'self':'contact');
  exec("INSERT INTO friendships(id,user_low_id,user_high_id,status) VALUES(1,11,22,'active')");
  exec('INSERT INTO person_app_links(id,owner_user_id,person_id,linked_user_id) VALUES(1,11,2,22)');
  exec(`INSERT INTO transactions(id,user_id,card_id,txn_date,description,amount_cents,due_month,due_year,created_at)
    VALUES(501,11,101,'2026-12-09','Compra compartilhada',10001,1,2027,'2026-12-24T00:00:00.000Z')`);
  exec('INSERT INTO allocations(user_id,transaction_id,person_id,share_cents) VALUES(?,?,?,?)',11,501,1,10001-amount);
  exec('INSERT INTO allocations(user_id,transaction_id,person_id,share_cents) VALUES(?,?,?,?)',11,501,2,amount);
  exec(`INSERT INTO purchase_categories(id,user_id,name,normalized_name,kind) VALUES(71,11,'Alimentação','alimentacao','custom')`);
  exec('UPDATE transactions SET purchase_category_id=71 WHERE id=501');
  let committed=0,rolledBack=0,active=0;
  const normalSql=s=>s.replace(/\s+FOR UPDATE\b/gi,'');
  const connection=()=>({
    queryOne:async(q,p=[])=>db.prepare(normalSql(q)).get(...p)||null,
    queryAll:async(q,p=[])=>db.prepare(normalSql(q)).all(...p),
    execute:async(q,p=[])=>{
      if(failSql&&q.includes(failSql))throw Error('SHARING_SIMULATED_SQL_ERROR');
      const data=db.prepare(normalSql(q)).run(...p);
      return {changes:data.changes,lastInsertRowid:data.lastInsertRowid};
    }
  });
  const persistence={engine:'mariadb',capabilities:{asyncTransactions:true},...connection(),
    withTransaction:async fn=>{
      if(active)throw Error('SHARING_NESTED_TRANSACTION');active++;db.exec('BEGIN IMMEDIATE');
      try {const out=await fn(connection());db.exec('COMMIT');committed++;return out;}
      catch(err){db.exec('ROLLBACK');rolledBack++;throw err;}
      finally{active--;}
    }};
  // The MariaDB driver returns INTEGER/BIGINT columns as BigInt, whereas
  // node:sqlite returns safe JS numbers. Emulate the native connector on the
  // snapshot reads used by recipient contest/withdrawal.
  const baseRepo=nativeBigInts?createPurchaseSharingAsyncRepository({persistence}):null;
  const nativeRepo=baseRepo&&{...baseRepo,paired:(owner,recipient,fn)=>baseRepo.paired(owner,recipient,(r,u,v)=>
    fn({...r,
      recipientTxn:async(...args)=>{
        const row=await r.recipientTxn(...args);
        return row?{...row,id:BigInt(row.id),card_id:BigInt(row.card_id)}:row;
      },
      recipientAllocations:async(...args)=>(await r.recipientAllocations(...args))
        .map(row=>({...row,person_id:BigInt(row.person_id)}))
    },u,v))};
  const service=createPurchaseSharingAsyncService({persistence,
    ...(nativeRepo?{repository:nativeRepo}:{}),
    now:()=> '2026-12-24T00:00:00.000Z',dueDate:({year,month,dueDay})=>`${year}-${String(month).padStart(2,'0')}-${String(dueDay).padStart(2,'0')}`});
  return {db,exec,service,persistence,close:()=>db.close(),stats:()=>({committed,rolledBack})};
}
const query=(db,sql,...args)=>db.prepare(sql).all(...args);
const one=(db,sql,...args)=>db.prepare(sql).get(...args);

test('E08-I: fabricas recusam SQLite, transacao simulada e IDs imprecisos',async()=>{
  assert.throws(()=>createPurchaseSharingAsyncRepository({persistence:{engine:'sqlite',queryOne(){},queryAll(){},execute(){}}}),/MARIADB_ONLY/);
  const x=setup();await assert.rejects(x.service.syncOne(11,501,'00022'),/SHARING_INVALID_ID/);x.close();
});
test('E08-I: cria projecao e transacao no destino com quantia EXATA e notificacao atomica',async t=>{
  const x=setup();t.after(x.close);const out=await x.service.syncOne(11,501,22);
  assert.equal(out.status,'active');
  const p=one(x.db,'SELECT * FROM purchase_share_projections');
  assert.equal(p.recipient_user_id,22);assert.equal(p.shared_amount_cents,5002);
  const dest=one(x.db,'SELECT * FROM transactions WHERE id=?',p.recipient_txn_id);
  assert.equal(dest.user_id,22);assert.equal(dest.amount_cents,5002);
  assert.deepEqual([dest.due_year,dest.due_month],[2027,1]);
  assert.equal(one(x.db,'SELECT share_cents FROM allocations WHERE user_id=22 AND transaction_id=?',dest.id).share_cents,5002);
  assert.equal(one(x.db,'SELECT COUNT(*) AS n FROM notifications WHERE user_id=22').n,1);
  assert.equal(one(x.db,'SELECT COUNT(*) AS n FROM purchase_share_events WHERE projection_id=?',p.id).n,2);
  assert.equal(x.stats().committed,1);
});
test('E08-I: o payload nao copia dados bancarios de origem, e a categoria e normalizada/reutilizada',async t=>{
  const x=setup();t.after(x.close);
  x.exec("UPDATE transactions SET raw_json='BANK_SECRET' WHERE id=501");
  x.exec("INSERT INTO purchase_categories(id,user_id,name,normalized_name,kind) VALUES(81,22,'Alimentacao','alimentacao','custom')");
  await x.service.syncOne(11,501,22);
  const row=one(x.db,'SELECT raw_json,purchase_category_id FROM transactions WHERE user_id=22');
  assert.equal(row.purchase_category_id,81);
  assert.ok(!row.raw_json.includes('BANK_SECRET'));
  assert.equal(one(x.db,'SELECT COUNT(*) AS n FROM purchase_categories WHERE user_id=22').n,1);
});
test('E08-I: cria categoria inexistente apenas para destinataria, sem categoria de outra conta',async t=>{
  const x=setup();t.after(x.close);await x.service.syncOne(11,501,22);
  assert.equal(one(x.db,'SELECT normalized_name FROM purchase_categories WHERE user_id=22').normalized_name,'alimentacao');
  assert.equal(one(x.db,'SELECT COUNT(*) AS n FROM purchase_categories WHERE user_id=33').n,0);
});
test('E08-I: repetir o envio nao duplica projeção, compra, notificacao ou evento',async t=>{
  const x=setup();t.after(x.close);const a=await x.service.syncOne(11,501,22),b=await x.service.syncOne(11,501,22);
  assert.equal(a.projectionId,b.projectionId);assert.equal(b.unchanged,true);
  assert.equal(one(x.db,'SELECT COUNT(*) AS n FROM purchase_share_projections').n,1);
  assert.equal(one(x.db,'SELECT COUNT(*) AS n FROM transactions WHERE user_id=22').n,1);
  assert.equal(one(x.db,'SELECT COUNT(*) AS n FROM notifications').n,1);
});
test('E08-I: cartao mapeado ativo e usado sem criar virtual',async t=>{
  const x=setup();t.after(x.close);x.exec('INSERT INTO purchase_share_card_mappings(id,recipient_user_id,owner_user_id,owner_card_id,recipient_card_id,active) VALUES(1,22,11,101,202,1)');
  await x.service.syncOne(11,501,22);
  assert.equal(one(x.db,'SELECT card_id FROM transactions WHERE user_id=22').card_id,202);
  assert.equal(one(x.db,'SELECT COUNT(*) AS n FROM purchase_share_synthetic_cards').n,0);
});
test('E08-I: cartao virtual e fatura calculada, sem duplicar cartao por titular',async t=>{
  const x=setup();t.after(x.close);await x.service.syncOne(11,501,22);
  const p=one(x.db,'SELECT * FROM purchase_share_projections');
  assert.ok(p.synthetic_card_id);assert.equal(p.synthetic_card_id,p.recipient_card_id);
  assert.equal(one(x.db,'SELECT computed_due_date FROM card_statements').computed_due_date,'2027-01-20');
});
test('E08-I: nao vaza dados em conta alheia, amizade precisa existir',async t=>{
  const x=setup();t.after(x.close);
  await assert.rejects(x.service.syncOne(33,501,22),/SOURCE_UNAVAILABLE/);
  await assert.rejects(x.service.syncOne(11,501,33),/ALLOCATION_UNAVAILABLE/);
  x.exec("UPDATE friendships SET status='ended'");
  await assert.rejects(x.service.syncOne(11,501,22),/FRIENDSHIP_REQUIRED/);
  assert.equal(one(x.db,'SELECT COUNT(*) AS n FROM purchase_share_projections').n,0);
});
test('E08-I: competencia fechada no titular bloqueia, na destinataria gera pendencia sem compra',async t=>{
  const x=setup();t.after(x.close);x.exec('INSERT INTO closed_months VALUES(11,1,2027)');
  await assert.rejects(x.service.syncOne(11,501,22),/OWNER_MONTH_CLOSED/);
  x.exec('DELETE FROM closed_months');x.exec('INSERT INTO closed_months VALUES(22,1,2027)');
  const result=await x.service.syncOne(11,501,22);
  assert.equal(result.status,'projection_pending_closed_month');
  assert.equal(one(x.db,'SELECT COUNT(*) AS n FROM transactions WHERE user_id=22').n,0);
  assert.equal(one(x.db,'SELECT COUNT(*) AS n FROM notifications WHERE user_id=22').n,1);
});
test('E08-I: duplicidade da propria destinataria exige decisao independente',async t=>{
  const x=setup();t.after(x.close);
  x.exec(`INSERT INTO transactions(user_id,card_id,txn_date,description,amount_cents,due_month,due_year,created_at)
    VALUES(22,202,'2026-12-09','Ja existe',5002,1,2027,'2026-12-24T00:00:00.000Z')`);
  const out=await x.service.syncOne(11,501,22);assert.equal(out.status,'duplicate_pending');
  assert.equal(one(x.db,'SELECT COUNT(*) AS n FROM transactions WHERE user_id=22').n,1);
  assert.equal(one(x.db,'SELECT type FROM notifications').type,'purchase_share_duplicate');
  await assert.rejects(x.service.decideDuplicate(33,out.projectionId,'show_both'),/DUPLICATE_NOT_AVAILABLE/);
  const decided=await x.service.decideDuplicate(22,out.projectionId,'keep_existing');
  assert.equal(decided.status,'duplicate_kept_existing');
  assert.equal(one(x.db,'SELECT COUNT(*) AS n FROM transactions WHERE user_id=22').n,1);
  assert.equal(one(x.db,'SELECT COUNT(*) AS n FROM purchase_share_events').n,3);
});
test('E08-I: destinataria pode mostrar ambas sem modificar compra manual',async t=>{
  const x=setup();t.after(x.close);
  x.exec("INSERT INTO transactions(user_id,card_id,txn_date,description,amount_cents,due_month,due_year) VALUES(22,202,'2026-12-09','Compra manual',5002,1,2027)");
  const p=await x.service.syncOne(11,501,22);
  assert.equal((await x.service.decideDuplicate(22,p.projectionId,'show_both')).status,'active');
  assert.equal(one(x.db,'SELECT COUNT(*) AS n FROM transactions WHERE user_id=22').n,2);
  assert.equal(one(x.db,"SELECT description FROM transactions WHERE user_id=22 AND card_id=202").description,'Compra manual');
});
test('E08-I: substituir compra manual preserva snapshot e retirar restaura compra sem perda',async t=>{
  const x=setup();t.after(x.close);
  x.exec("INSERT INTO transactions(id,user_id,card_id,txn_date,description,amount_cents,due_month,due_year,created_at) VALUES(602,22,202,'2026-12-09','Manual original',5002,1,2027,'T0')");
  x.exec('INSERT INTO allocations(user_id,transaction_id,person_id,share_cents) VALUES(22,602,3,5002)');
  const p=await x.service.syncOne(11,501,22);
  assert.equal((await x.service.decideDuplicate(22,p.projectionId,'replace_manual',602)).recipientTxnId,602);
  assert.equal(one(x.db,'SELECT description FROM transactions WHERE id=602').description,'Compra compartilhada');
  assert.ok(one(x.db,'SELECT manual_snapshot_json FROM purchase_share_projections').manual_snapshot_json.includes('Manual original'));
  x.exec('UPDATE allocations SET share_cents=0 WHERE user_id=11 AND person_id=2');
  assert.equal((await x.service.withdraw(11,p.projectionId)).status,'removed');
  assert.equal(one(x.db,'SELECT description FROM transactions WHERE id=602').description,'Manual original');
  assert.equal(one(x.db,'SELECT share_cents FROM allocations WHERE transaction_id=602').share_cents,5002);
});
test('E08-I: retirada depende de rateio removido, e limpa transacao virtual e fatura vazia',async t=>{
  const x=setup();t.after(x.close);const p=await x.service.syncOne(11,501,22);
  await assert.rejects(x.service.withdraw(11,p.projectionId),/ALLOCATION_STILL_PRESENT/);
  x.exec('UPDATE allocations SET share_cents=0 WHERE user_id=11 AND person_id=2');
  await x.service.withdraw(11,p.projectionId);
  assert.equal(one(x.db,'SELECT COUNT(*) AS n FROM transactions WHERE user_id=22').n,0);
  assert.equal(one(x.db,'SELECT COUNT(*) AS n FROM card_statements').n,0);
  assert.equal(one(x.db,'SELECT state FROM purchase_share_projections').state,'removed');
});
test('E08-I: fechamento da destinataria impede exclusao fisica, preserva transacao',async t=>{
  const x=setup();t.after(x.close);const p=await x.service.syncOne(11,501,22);
  x.exec('UPDATE allocations SET share_cents=0 WHERE user_id=11 AND person_id=2');
  x.exec('INSERT INTO closed_months VALUES(22,1,2027)');
  const out=await x.service.withdraw(11,p.projectionId);
  assert.equal(out.status,'source_removed_pending');
  assert.equal(one(x.db,'SELECT COUNT(*) AS n FROM transactions WHERE user_id=22').n,1);
});
test('E08-I: destino contesta, titular aceita e rateio vai para self sem mudar compra',async t=>{
  const x=setup();t.after(x.close);const p=await x.service.syncOne(11,501,22);
  assert.equal((await x.service.contest(22,p.projectionId)).status,'contested');
  assert.equal(one(x.db,'SELECT COUNT(*) AS n FROM transactions WHERE user_id=22').n,0);
  assert.equal((await x.service.respondContest(11,p.projectionId,'accept')).status,'contest_accepted');
  assert.equal(one(x.db,'SELECT share_cents FROM allocations WHERE user_id=11 AND person_id=2').share_cents,0);
  assert.equal(one(x.db,'SELECT share_cents FROM allocations WHERE user_id=11 AND person_id=1').share_cents,10001);
  assert.equal(one(x.db,'SELECT COUNT(*) AS n FROM notifications WHERE user_id=11').n,1);
});
test('M1: MariaDB BigInt no snapshot da contestacao preserva IDs sem perda e conclui transacao',async t=>{
  const x=setup({nativeBigInts:true});t.after(x.close);
  const p=await x.service.syncOne(11,501,22);
  assert.equal((await x.service.contest(22,p.projectionId)).status,'contested');
  const proj=one(x.db,'SELECT recipient_snapshot_json,state FROM purchase_share_projections WHERE id=?',p.projectionId);
  assert.equal(proj.state,'contested');
  const snap=JSON.parse(proj.recipient_snapshot_json);
  assert.equal(typeof snap.transaction.card_id,'string');
  assert.equal(snap.transaction.card_id,String(snap.transaction.card_id));
  assert.equal(typeof snap.allocations[0].person_id,'string');
  assert.equal(snap.allocations[0].person_id,'3');
  assert.equal((await x.service.respondContest(11,p.projectionId,'accept')).status,'contest_accepted');
  assert.equal(x.stats().committed,3);
  assert.equal(x.stats().rolledBack,0);
});
test('M1: retirada MariaDB BigInt guarda snapshot de auditoria e preserva centavos',async t=>{
  const x=setup({nativeBigInts:true});t.after(x.close);
  const p=await x.service.syncOne(11,501,22);
  const previousCard=one(x.db,'SELECT recipient_card_id FROM purchase_share_projections WHERE id=?',p.projectionId).recipient_card_id;
  x.exec('UPDATE allocations SET share_cents=0 WHERE user_id=11 AND person_id=2');
  assert.equal((await x.service.withdraw(11,p.projectionId)).status,'removed');
  const event=one(x.db,"SELECT before_json FROM purchase_share_events WHERE event_type='removed'");
  const history=JSON.parse(event.before_json);
  assert.equal(history.transaction.card_id,String(previousCard));
  assert.equal(history.transaction.amount_cents,5002);
  assert.equal(history.allocations[0].person_id,'3');
  assert.equal(x.stats().rolledBack,0);
});
test('M1: decisao independente e snapshot permanecem apos contestacao e resposta',async t=>{
  const x=setup({nativeBigInts:true});t.after(x.close);
  x.exec("INSERT INTO transactions(user_id,card_id,txn_date,description,amount_cents,due_month,due_year) VALUES(22,202,'2026-12-09','Compra manual',5002,1,2027)");
  const p=await x.service.syncOne(11,501,22);
  assert.equal(p.status,'duplicate_pending');
  assert.equal((await x.service.decideDuplicate(22,p.projectionId,'show_both')).status,'active');
  const before=one(x.db,'SELECT duplicate_decision,recipient_created FROM purchase_share_projections WHERE id=?',p.projectionId);
  assert.equal(before.duplicate_decision,'show_both');
  assert.equal(before.recipient_created,1);
  await x.service.contest(22,p.projectionId);
  const contested=one(x.db,'SELECT duplicate_decision,recipient_snapshot_json,recipient_created FROM purchase_share_projections WHERE id=?',p.projectionId);
  assert.equal(contested.duplicate_decision,'show_both');
  assert.equal(contested.recipient_created,1);
  assert.ok(contested.recipient_snapshot_json);
  await x.service.respondContest(11,p.projectionId,'accept');
  const answered=one(x.db,'SELECT duplicate_decision,recipient_snapshot_json,recipient_created FROM purchase_share_projections WHERE id=?',p.projectionId);
  assert.deepEqual(answered,contested);
});
test('E08-I: rejeitar contestacao nao altera rateio do titular ou reativa projecao',async t=>{
  const x=setup();t.after(x.close);const p=await x.service.syncOne(11,501,22);
  await x.service.contest(22,p.projectionId);
  assert.equal((await x.service.respondContest(11,p.projectionId,'reject')).status,'contest_rejected');
  assert.equal(one(x.db,'SELECT share_cents FROM allocations WHERE user_id=11 AND person_id=2').share_cents,5002);
  await assert.rejects(x.service.syncOne(11,501,22),/EXISTING_CHANGE_UNSUPPORTED/);
});
test('E08-I: falha ao criar aviso desfaz compra, categoria, virtual e projeção',async t=>{
  const x=setup({failSql:'INSERT INTO notifications'});t.after(x.close);
  await assert.rejects(x.service.syncOne(11,501,22),/SIMULATED_SQL_ERROR/);
  for(const table of ['purchase_share_projections','purchase_share_synthetic_cards','purchase_share_events','notifications','card_statements'])
    assert.equal(one(x.db,`SELECT COUNT(*) AS n FROM ${table}`).n,0,table);
  assert.equal(one(x.db,'SELECT COUNT(*) AS n FROM transactions WHERE user_id=22').n,0);
  assert.equal(x.stats().rolledBack,1);
});
test('E08-I: nao permite alterar origem importada, Pluggy ou familia incompleta',async t=>{
  const x=setup();t.after(x.close);
  x.exec('UPDATE transactions SET import_id=7 WHERE id=501');
  await assert.rejects(x.service.syncOne(11,501,22),/SOURCE_COMPLEX_UNSUPPORTED/);
  x.exec('UPDATE transactions SET import_id=NULL,recurring_rule_id=8 WHERE id=501');
  await assert.rejects(x.service.syncOne(11,501,22),/SOURCE_COMPLEX_UNSUPPORTED/);
  x.exec('UPDATE transactions SET recurring_rule_id=NULL WHERE id=501');
  x.exec('INSERT INTO pluggy_financial_links(id,user_id,local_txn_id,state) VALUES(1,11,501,\'active\')');
  await assert.rejects(x.service.syncOne(11,501,22),/SOURCE_COMPLEX_UNSUPPORTED/);
  assert.equal(one(x.db,'SELECT COUNT(*) AS n FROM purchase_share_projections').n,0);
});
test('E08-I: valores financeiros imprecisos e meses invalidos falham sem gravar',async t=>{
  const x=setup();t.after(x.close);
  x.exec('UPDATE transactions SET due_month=13 WHERE id=501');
  await assert.rejects(x.service.syncOne(11,501,22),/COMPETENCE_INVALID/);
  x.exec('UPDATE transactions SET due_month=1 WHERE id=501');
  x.exec('UPDATE allocations SET share_cents=? WHERE user_id=11 AND person_id=2',9007199254740993n);
  await assert.rejects(x.service.syncOne(11,501,22),/SHARING_UNSAFE_CENTS/);
  assert.equal(one(x.db,'SELECT COUNT(*) AS n FROM purchase_share_projections').n,0);
});
test('E08-I: nenhum codigo liga motor MariaDB operacional ou importa runtime',()=>{
  const fs=require('node:fs');const s=fs.readFileSync(require.resolve('../../src/services/purchaseSharingAsync.service'),'utf8');
  const r=fs.readFileSync(require.resolve('../../src/repositories/purchaseSharingAsync.repository'),'utf8');
  assert.ok(!/require\([^)]*server\.runtime/.test(s));assert.ok(!/require\([^)]*server\.runtime/.test(r));
  assert.ok(!s.includes('process.env'));assert.ok(!r.includes('process.env'));
  assert.ok(!s.includes('DROP TABLE'));assert.ok(!r.includes('DROP TABLE'));
});
test('E08-I: exclui usuarios inativos da trava e nao cria nova projecao',async t=>{
  const x=setup();t.after(x.close);
  x.exec("UPDATE users SET status='deleted' WHERE id=22");
  await assert.rejects(x.service.syncOne(11,501,22),/USERS_NOT_FOUND/);
  assert.equal(one(x.db,'SELECT COUNT(*) AS n FROM purchase_share_projections').n,0);
});
test('E08-I: mudanca silenciosa de descricao/datas em fonte ativa exige sincronizacao completa',async t=>{
  const x=setup();t.after(x.close);await x.service.syncOne(11,501,22);
  x.exec("UPDATE transactions SET description='Outra compra' WHERE id=501");
  await assert.rejects(x.service.syncOne(11,501,22),/EXISTING_CHANGE_UNSUPPORTED/);
  assert.equal(one(x.db,'SELECT description FROM transactions WHERE user_id=22').description,'Compra compartilhada');
});
test('E08-I: não substitui compra manual que tenha sido compartilhada com terceira conta',async t=>{
  const x=setup();t.after(x.close);
  x.exec("INSERT INTO transactions(id,user_id,card_id,txn_date,description,amount_cents,due_month,due_year) VALUES(602,22,202,'2026-12-09','Manual compartilhada',5002,1,2027)");
  const p=await x.service.syncOne(11,501,22);assert.equal(p.status,'duplicate_pending');
  x.exec("INSERT INTO purchase_share_projections(owner_user_id,owner_txn_id,recipient_user_id,owner_person_id,owner_card_id,shared_amount_cents,state) VALUES(22,602,33,3,202,2000,'active')");
  await assert.rejects(x.service.decideDuplicate(22,p.projectionId,'replace_manual',602),/REPLACE_INVALID/);
  assert.equal(one(x.db,'SELECT description FROM transactions WHERE id=602').description,'Manual compartilhada');
});
test('E08-I: falha no segundo UPDATE da contestacao cancela rateio e resposta',async t=>{
  const x=setup();t.after(x.close);
  const p=await x.service.syncOne(11,501,22);await x.service.contest(22,p.projectionId);
  // Emulado por gatilho para falha exatamente durante a alteracao do rateio.
  x.db.exec(`CREATE TRIGGER fail_owner_alloc BEFORE UPDATE OF share_cents ON allocations
    WHEN NEW.user_id=11 BEGIN SELECT RAISE(ABORT,'E08I_ALLOC_FAIL'); END`);
  await assert.rejects(x.service.respondContest(11,p.projectionId,'accept'),/E08I_ALLOC_FAIL/);
  assert.equal(one(x.db,'SELECT state FROM purchase_share_projections WHERE id=?',p.projectionId).state,'contested');
  assert.equal(one(x.db,'SELECT share_cents FROM allocations WHERE user_id=11 AND person_id=2').share_cents,5002);
});
test('E08-I: reembolso negativo preserva o sinal e a soma dos rateios',async t=>{
  const x=setup();t.after(x.close);
  x.exec('UPDATE transactions SET amount_cents=-10001 WHERE id=501');
  x.exec('UPDATE allocations SET share_cents=-4999 WHERE user_id=11 AND person_id=1');
  x.exec('UPDATE allocations SET share_cents=-5002 WHERE user_id=11 AND person_id=2');
  const p=await x.service.syncOne(11,501,22);
  assert.equal(p.status,'active');
  assert.equal(one(x.db,'SELECT amount_cents FROM transactions WHERE user_id=22').amount_cents,-5002);
  assert.equal(one(x.db,'SELECT share_cents FROM allocations WHERE user_id=22').share_cents,-5002);
});
test('E08-I: duplicidade importada com competencia no PDF exige revisao e nunca substituicao',async t=>{
  const x=setup();t.after(x.close);
  x.exec("INSERT INTO imports(id,user_id,card_id,month,year) VALUES(90,22,202,1,2027)");
  x.exec("INSERT INTO transactions(user_id,card_id,txn_date,description,amount_cents,import_id,created_at) VALUES(22,202,'2026-12-09','PDF existente',5002,90,'2026-12-24T00:00:00.000Z')");
  const p=await x.service.syncOne(11,501,22);
  assert.equal(p.status,'duplicate_pending');
  const projection=one(x.db,'SELECT duplicate_candidates_json FROM purchase_share_projections');
  const candidates=JSON.parse(projection.duplicate_candidates_json);
  assert.equal(candidates[0].safeReplace,false);
  await assert.rejects(x.service.decideDuplicate(22,p.projectionId,'replace_manual',candidates[0].id),/REPLACE_INVALID/);
  assert.equal(one(x.db,'SELECT COUNT(*) AS n FROM transactions WHERE user_id=22').n,1);
});
test('E08-I: nao envia compra anterior ao inicio do compartilhamento sem autorizacao historica',async t=>{
  const x=setup();t.after(x.close);
  x.exec("INSERT INTO app_settings(key,value,updated_at) VALUES('purchase_sharing_effective_from','2026-12-25','2026-12-25')");
  await assert.rejects(x.service.syncOne(11,501,22),/HISTORICAL_SEND_REQUIRES_EXPLICIT_AUTH/);
  assert.equal(one(x.db,'SELECT COUNT(*) AS n FROM purchase_share_projections').n,0);
});
module.exports={setup};
