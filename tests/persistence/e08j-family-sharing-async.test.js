'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {setup,amounts,shares}=require('../fixtures/e08j-sharing-family');
const select=(x,sql,...p)=>x.all(sql,...p);
const count=(x,t)=>x.one(`SELECT COUNT(*) AS n FROM ${t}`).n;
const go=(x,scope='all',startTxnId)=>x.service.syncInstallments(11,501,22,{scope,startTxnId});

test('E08-J: E08-I syncOne continua bloqueando familia para impedir ampliacao implicita',async t=>{
 const x=setup();t.after(x.close);
 await assert.rejects(x.service.syncOne(11,501,22),/SOURCE_FAMILY_UNSUPPORTED/);
 await assert.rejects(x.service.syncOne(11,502,22),/SOURCE_COMPLEX_UNSUPPORTED/);
 assert.equal(count(x,'purchase_share_projections'),0);
});
test('E08-J: exige scope one/following/all, sem aceitar defaults, ranges silenciosos ou outro ID',async t=>{
 const x=setup();t.after(x.close);
 for(const opts of [{},{scope:'future'},{scope:'all',startTxnId:502},{scope:'one'},
   {scope:'following'},{scope:'following',startTxnId:999},{scope:'one',startTxnId:'0502'}])
   await assert.rejects(x.service.syncInstallments(11,501,22,opts),/SCOPE|INVALID_ID/);
 assert.equal(count(x,'purchase_share_projections'),0);
});
test('E08-J: todas as 3 parcelas sao gravadas numa unica transacao, centavos, escopo, 3 faturas',async t=>{
 const x=setup();t.after(x.close);
 const out=await go(x);
 assert.equal(out.selectedCount,3);assert.equal(out.scope,'all');
 assert.deepEqual(out.results.map(r=>r.status),['active','active','active']);
 assert.deepEqual(select(x,'SELECT shared_amount_cents FROM purchase_share_projections ORDER BY owner_txn_id').map(r=>r.shared_amount_cents),shares);
 assert.deepEqual(select(x,'SELECT amount_cents FROM transactions WHERE user_id=22 ORDER BY due_month').map(r=>r.amount_cents),shares);
 assert.deepEqual(select(x,'SELECT month FROM card_statements ORDER BY month').length,3); // todas competencias geram fatura
 assert.equal(count(x,'purchase_share_events'),6);assert.equal(count(x,'notifications'),3);
 assert.equal(x.stats().committed,1);
});
test('E08-J: scope one compartilha apenas a parcela autorizada',async t=>{
 const x=setup();t.after(x.close);
 const out=await go(x,'one',502);assert.equal(out.selectedCount,1);
 assert.deepEqual(select(x,'SELECT owner_txn_id FROM purchase_share_projections').map(r=>r.owner_txn_id),[502]);
 assert.equal(count(x,'notifications'),1);
});
test('E08-J: following inclui somente esta e seguintes; mes anterior fechado nao bloqueia',async t=>{
 const x=setup();t.after(x.close);x.run('INSERT INTO closed_months VALUES(11,1,2027)');
 const out=await go(x,'following',502);assert.equal(out.selectedCount,2);
 assert.deepEqual(select(x,'SELECT owner_txn_id FROM purchase_share_projections ORDER BY owner_txn_id').map(r=>r.owner_txn_id),[502,503]);
});
test('E08-J: repeticao de escopo nao duplica compra, historico, projecao nem aviso',async t=>{
 const x=setup();t.after(x.close);await go(x,'following',502);
 const before=[count(x,'purchase_share_projections'),count(x,'notifications'),count(x,'purchase_share_events')];
 const out=await go(x,'following',502);assert.ok(out.results.every(r=>r.unchanged));
 assert.deepEqual([count(x,'purchase_share_projections'),count(x,'notifications'),count(x,'purchase_share_events')],before);
});
test('E08-J: destino com mes fechado cria pendencia isolada, sem bloquear meses abertos',async t=>{
 const x=setup();t.after(x.close);x.run('INSERT INTO closed_months VALUES(22,2,2027)');
 const out=await go(x);
 assert.deepEqual(out.results.map(r=>r.status),['active','projection_pending_closed_month','active']);
 assert.deepEqual(select(x,'SELECT due_month FROM transactions WHERE user_id=22 ORDER BY due_month').map(r=>r.due_month),[1,3]);
 assert.equal(count(x,'purchase_share_projections'),3);
});
test('E08-J: fechamento de qualquer parcela selecionada no titular cancela o lote inteiro',async t=>{
 const x=setup();t.after(x.close);x.run('INSERT INTO closed_months VALUES(11,3,2027)');
 await assert.rejects(go(x),/OWNER_MONTH_CLOSED/);
 assert.equal(count(x,'purchase_share_projections'),0);assert.equal(count(x,'notifications'),0);
});
test('E08-J: total de rateio menor que a parcela impede gravacoes parciais',async t=>{
 const x=setup();t.after(x.close);x.run('UPDATE allocations SET share_cents=share_cents-1 WHERE transaction_id=503 AND person_id=1');
 await assert.rejects(go(x),/ALLOCATION_MISMATCH/);assert.equal(count(x,'purchase_share_projections'),0);
});
test('E08-J: pessoa vinculada de outra conta nao recebe parcela nem notificação',async t=>{
 const x=setup();t.after(x.close);
 await assert.rejects(x.service.syncInstallments(11,501,33,{scope:'all'}),/ALLOCATION_UNAVAILABLE/);
 assert.equal(count(x,'purchase_share_projections'),0);
});
test('E08-J: erro SQL no segundo aviso desfaz as 3 parcelas e categorias criadas',async t=>{
 const x=setup({failedNotificationAt:2});t.after(x.close);
 await assert.rejects(go(x),/SIMULATED_NOTIFICATION_FAILURE/);
 for(const table of ['purchase_share_projections','purchase_share_events','notifications','purchase_share_synthetic_cards','card_statements'])assert.equal(count(x,table),0,table);
 assert.equal(x.one('SELECT COUNT(*) AS n FROM transactions WHERE user_id=22').n,0);
 assert.equal(x.stats().rolledBack,1);
});
test('E08-J: origem Pluggy em uma parcela bloqueia a familia selecionada toda',async t=>{
 const x=setup();t.after(x.close);x.run('INSERT INTO pluggy_financial_links(id,user_id,local_txn_id,state) VALUES(1,11,503,\'active\')');
 await assert.rejects(go(x),/SOURCE_COMPLEX_UNSUPPORTED/);assert.equal(count(x,'purchase_share_projections'),0);
});
test('E08-J: familia em cartoes divergentes, lacuna, labels ou pais incorretos falha fechada',async t=>{
 for(const stmt of [
  "UPDATE transactions SET card_id=202 WHERE id=502",
  "UPDATE transactions SET due_month=4 WHERE id=503",
  "UPDATE transactions SET description='Outra (02/03)' WHERE id=502",
  "UPDATE transactions SET parent_txn_id=999 WHERE id=503",
  "UPDATE transactions SET recurring_rule_id=8 WHERE id=502"
 ]){
   const x=setup();t.after(x.close);x.run(stmt);
   await assert.rejects(go(x),/FAMILY_SHAPE_INVALID|FAMILY_DESCRIPTION_INVALID/);
   assert.equal(count(x,'purchase_share_projections'),0,stmt);
 }
});
test('E08-J: netos de parcela e topologia incompleta nao sao silenciosamente propagados',async t=>{
 const x=setup();t.after(x.close);
 x.run("INSERT INTO transactions(id,user_id,card_id,parent_txn_id,txn_date,description,amount_cents,due_month,due_year) VALUES(504,11,101,502,'2026-12-09','Extra (04/04)',100,4,2027)");
 await assert.rejects(go(x),/NESTED_UNSUPPORTED/);assert.equal(count(x,'purchase_share_projections'),0);
});
test('E08-J: duplicidade da parcela 2 nao afeta decisao e criacao das demais',async t=>{
 const x=setup();t.after(x.close);
 x.run("INSERT INTO transactions(id,user_id,card_id,txn_date,description,amount_cents,due_month,due_year) VALUES(602,22,202,'2026-12-09','Manual',5002,2,2027)");
 const out=await go(x);
 assert.deepEqual(out.results.map(r=>r.status),['active','duplicate_pending','active']);
 const decision=await x.service.decideDuplicate(22,out.results[1].projectionId,'show_both');
 assert.equal(decision.status,'active');
 assert.equal(count(x,'purchase_share_projections'),3);
 assert.equal(x.one('SELECT description FROM transactions WHERE id=602').description,'Manual');
 assert.equal(select(x,'SELECT amount_cents FROM transactions WHERE user_id=22 AND due_month=2').length,2);
});
test('E08-J: contestar uma parcela remove somente a recebida desta competencia',async t=>{
 const x=setup();t.after(x.close);const out=await go(x);
 const mid=out.results[1].projectionId;
 assert.equal((await x.service.contest(22,mid)).status,'contested');
 assert.equal(x.one('SELECT COUNT(*) AS n FROM transactions WHERE user_id=22').n,2);
 assert.equal((await x.service.respondContest(11,mid,'accept')).status,'contest_accepted');
 assert.equal(x.one('SELECT share_cents FROM allocations WHERE user_id=11 AND transaction_id=502 AND person_id=1').share_cents,amounts[1]);
 assert.equal(x.one('SELECT share_cents FROM allocations WHERE user_id=11 AND transaction_id=501 AND person_id=2').share_cents,shares[0]);
 assert.equal(x.one('SELECT share_cents FROM allocations WHERE user_id=11 AND transaction_id=503 AND person_id=2').share_cents,shares[2]);
});
test('E08-J: alteracao da origem de parcela ja enviada falha sem sobrepor historico',async t=>{
 const x=setup();t.after(x.close);await go(x);
 x.run("UPDATE transactions SET description='Outra (03/03)' WHERE id=503");
 await assert.rejects(go(x),/FAMILY_DESCRIPTION_INVALID/);
 assert.equal(count(x,'notifications'),3);
});
test('E08-J: cenario de reembolso negativo conserva centavos e nao troca sinais',async t=>{
 const x=setup();t.after(x.close);
 for(let i=0;i<3;i++){
  x.run('UPDATE transactions SET amount_cents=? WHERE id=?',-amounts[i],501+i);
  x.run('UPDATE allocations SET share_cents=? WHERE transaction_id=? AND person_id=1',-(amounts[i]-shares[i]),501+i);
  x.run('UPDATE allocations SET share_cents=? WHERE transaction_id=? AND person_id=2',-shares[i],501+i);
 }
 await go(x);
 assert.deepEqual(select(x,'SELECT amount_cents FROM transactions WHERE user_id=22 ORDER BY due_month').map(r=>r.amount_cents),shares.map(v=>-v));
});
test('E08-J: compartilhamento historico anterior ao marco continua bloqueado com escopo all',async t=>{
 const x=setup();t.after(x.close);
 x.run("INSERT INTO app_settings(key,value) VALUES('purchase_sharing_effective_from','2026-12-25T00:00:00.000Z')");
 await assert.rejects(go(x),/HISTORICAL_SEND_REQUIRES_EXPLICIT_AUTH/);
 assert.equal(count(x,'purchase_share_projections'),0);
});
test('E08-J: troca de ano preserva ordem de competencia sem recalculo de fechamento',async t=>{
 const x=setup();t.after(x.close);
 for(const [txn,month,year] of [[501,12,2027],[502,1,2028],[503,2,2028]])
  x.run('UPDATE transactions SET due_month=?,due_year=? WHERE id=?',month,year,txn);
 await go(x);
 assert.deepEqual(select(x,'SELECT due_year,due_month FROM transactions WHERE user_id=22 ORDER BY due_year,due_month')
   .map(r=>[r.due_year,r.due_month]),[[2027,12],[2028,1],[2028,2]]);
});
test('E08-J: pessoa diferente para a mesma conta nao amplia autorizacao familiar',async t=>{
 const x=setup();t.after(x.close);
 x.run("INSERT INTO people(id,user_id,name,active,is_owner,profile_kind) VALUES(5,11,'Contato 2',1,0,'contact')");
 x.run('INSERT INTO person_app_links(id,owner_user_id,person_id,linked_user_id) VALUES(2,11,5,22)');
 x.run('UPDATE allocations SET person_id=5 WHERE transaction_id=503 AND person_id=2');
 await assert.rejects(go(x),/FAMILY_PERSON_CHANGED/);
 assert.equal(count(x,'purchase_share_projections'),0);
});
test('E08-J: estado antigo inconsistente aborta todas as novas parcelas na mesma transacao',async t=>{
 const x=setup();t.after(x.close);
 await go(x,'one',503);
 x.run("UPDATE transactions SET txn_date='2026-12-10' WHERE user_id=11");
 await assert.rejects(go(x),/EXISTING_CHANGE_UNSUPPORTED/);
 assert.deepEqual(select(x,'SELECT owner_txn_id FROM purchase_share_projections').map(r=>r.owner_txn_id),[503]);
 assert.equal(count(x,'notifications'),1);
});
test('E08-J: scope following iniciado na ultima parcela nao inclui outras competencias',async t=>{
 const x=setup();t.after(x.close);
 const out=await go(x,'following',503);
 assert.equal(out.selectedCount,1);
 assert.deepEqual(select(x,'SELECT owner_txn_id FROM purchase_share_projections').map(r=>r.owner_txn_id),[503]);
});
test('E08-J: caminho isolado nao altera o bootstrap SQLite, engine ou gatilhos',()=>{
 const s=fs.readFileSync(require.resolve('../../src/services/purchaseSharingAsync.service'),'utf8');
 const r=fs.readFileSync(require.resolve('../../src/repositories/purchaseSharingAsync.repository'),'utf8');
 for(const code of [s,r]){
  assert.doesNotMatch(code,/require\([^)]*server\.runtime/);
  assert.doesNotMatch(code,/process\.env|ACERTTAPAY_DB_ENGINE\s*=|DROP DATABASE|TRUNCATE TABLE/);
 }
});
