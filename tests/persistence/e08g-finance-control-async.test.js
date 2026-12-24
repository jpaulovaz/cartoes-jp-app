'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {migrateFinanceControlV820}=require('../../src/db/financeControlV820');
const {createFinanceControlService}=require('../../src/services/financeControl.service');
const {createFinanceControlAsyncService,safeCents,safeId}=require('../../src/services/financeControlAsync.service');
const {createMariaDbPersistence}=require('../../src/persistence/mariadb/adapter');
const {createFinanceControlAsyncRepository}=require('../../src/repositories/financeControlAsync.repository');
const {createFinanceControlController}=require('../../src/controllers/financeControl.controller');
const base={description:'Seguro do carro',amount:'250,00',start_month:'2027-01',day_of_month:'31',duration:'months',duration_months:'12',category_id:'1',note:''};
const receipt={description:'Salário',amount:'1.234,56',event_date:'2026-12-15',category_id:'1',note:'',bank_item_id:'item1',bank_account_id:'acc1'};
const expense={description:'Conserto',amount:'180,00',event_date:'2026-12-13',category_id:'1',note:''};
const DDL=`PRAGMA foreign_keys=ON;
 CREATE TABLE users(id INTEGER PRIMARY KEY);
 CREATE TABLE purchase_categories(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,active INTEGER,sort_order INTEGER);
 CREATE TABLE closed_months(user_id INTEGER,year INTEGER,month INTEGER);
 CREATE TABLE pluggy_bank_accounts(user_id INTEGER,item_id TEXT,account_id TEXT,enabled INTEGER,remote_present INTEGER,marketing_name TEXT,name TEXT,institution_name TEXT,number_last4 TEXT);
 INSERT INTO users VALUES(1),(2);
 INSERT INTO purchase_categories VALUES(1,1,'Casa',1,1),(2,2,'Outra',1,1);
 INSERT INTO pluggy_bank_accounts VALUES(1,'item1','acc1',1,1,'Conta teste','Corrente','Banco','1234');`;
function toSqlite(sql) {
  let query=sql.replace(/\s+FOR UPDATE\s*$/i,'').trim();
  if(/ON DUPLICATE KEY UPDATE/i.test(query)){
    const key=/INSERT INTO fin_v2_fixed_versions/i.test(query)?'plan_id,effective_month':'plan_id,month_key';
    query=query.replace(/ON DUPLICATE KEY UPDATE/i,`ON CONFLICT(${key}) DO UPDATE SET`)
      .replace(/VALUES\(([a-z_]+)\)/ig,'excluded.$1');
  }
  return query;
}
function fixture({failure}={}){
  const db=new DatabaseSync(':memory:');
  db.exec(DDL);migrateFinanceControlV820(db);
  db.transaction=fn=>()=>{db.exec('BEGIN');try{const result=fn();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}};
  let rollbacks=0,commits=0,sqlCount=0;
  const conn={
    async query(sql,params=[]){
      const command=typeof sql==='string'?sql:sql.sql;
      sqlCount++;
      if(failure?.(command)) throw Error('E08G_INJECTED_SQL_FAILURE');
      const prepared=db.prepare(toSqlite(command));
      if(/^SELECT\s/i.test(command))return prepared.all(...params);
      const info=prepared.run(...params);
      return {affectedRows:info.changes,insertId:info.lastInsertRowid};
    },
    async beginTransaction(){db.exec('BEGIN');},
    async commit(){commits++;db.exec('COMMIT');},
    async rollback(){rollbacks++;db.exec('ROLLBACK');},
    async release(){}
  };
  const persistence=createMariaDbPersistence({pool:{getConnection:async()=>conn}});
  const asyncService=createFinanceControlAsyncService({persistence});
  const oldService=createFinanceControlService({db});
  return {db,persistence,asyncService,oldService,
    metrics:()=>({rollbacks,commits,sqlCount}),close:()=>db.close()};
}
async function paired(t,fn) {
  const sync=fixture(),promise=fixture();
  t.after(()=>{sync.close();promise.close();});
  return fn(sync.oldService,promise.asyncService,sync.db,promise.db,promise);
}
const compareMonth=async (a,b,year,month)=>{
  const normalize=view=>({...view,
    receipts:view.receipts.map(({created_at,updated_at,...row})=>row),
    variables:view.variables.map(({created_at,updated_at,...row})=>row)
  });
  assert.deepEqual(normalize(await b.monthView(1,year,month)),normalize(a.monthView(1,year,month)));
};
test('E08-G: fabrica exige MariaDB injetado e transacoes reais, sem alterar o startup',()=>{
  assert.throws(()=>createFinanceControlAsyncRepository({}),/Persistencia/);
  assert.throws(()=>createFinanceControlAsyncRepository({persistence:{engine:'sqlite',queryOne(){},queryAll(){},execute(){}}}),/MARIADB_ONLY/);
  const startup=fs.readFileSync(path.join(__dirname,'../../src/persistence/engine.js'),'utf8');
  assert.match(startup,/SQLITE_ENGINE/);
  assert.match(startup,/mariadb/i);
  const source=fs.readFileSync(path.join(__dirname,'../../src/services/financeControlAsync.service.js'),'utf8');
  assert.doesNotMatch(source,/require\(['"]mariadb['"]\)|data\/app\.db|new DatabaseSync/);
});
test('E08-G: IDs e valores financeiros inválidos são rejeitados sem arredondamento',()=>{
  assert.equal(safeCents(9007199254740991n),Number.MAX_SAFE_INTEGER);
  assert.throws(()=>safeCents(9007199254740993n),/OUT_OF_SAFE_RANGE/);
  assert.throws(()=>safeCents('1.5'),/NOT_INTEGER/);
  for(const id of ['0','01','1e2','1.0','9007199254740993'])assert.throws(()=>safeId(id));
});
test('E08-G: recibos e despesas variáveis preservam valores, contas e escopo',async t=>paired(t,async(a,b)=>{
  const a1=a.saveOneoff(1,'receipt',receipt),b1=await b.saveOneoff(1,'receipt',receipt);
  assert.equal(String(a1),String(b1));
  a.saveOneoff(1,'receipt',{...receipt,amount:'800,00'});
  await b.saveOneoff(1,'receipt',{...receipt,amount:'800,00'});
  await compareMonth(a,b,2026,12);
  assert.equal((await b.monthView(2,2026,12)).receipts.length,0);
  await assert.rejects(b.saveOneoff(2,'receipt',receipt),/Categoria indisponível/);
  await assert.rejects(b.saveOneoff(1,'receipt',{...receipt,bank_account_id:'foreign'}),/conta bancária/);
}));
test('E08-G: edição pontual preserva vínculo bancário não reenviado e rejeita ID alheio',async t=>paired(t,async(a,b)=>{
  const i=a.saveOneoff(1,'receipt',receipt);await b.saveOneoff(1,'receipt',receipt);
  a.saveOneoff(1,'receipt',{...receipt,amount:'1250,00'},i);
  await b.saveOneoff(1,'receipt',{description:receipt.description,amount:'1250,00',event_date:receipt.event_date,category_id:'1',note:''},i);
  const old=a.monthView(1,2026,12).receipts[0],asyncRow=(await b.monthView(1,2026,12)).receipts[0];
  assert.equal(asyncRow.bank_account_id,old.bank_account_id);
  await assert.rejects(b.saveOneoff(2,'receipt',receipt,i),/não encontrado/);
}));
test('E08-G: despesa variável paga no mês seguinte respeita os dois fechamentos',async t=>paired(t,async(a,b,da,db)=>{
  const id=a.saveOneoff(1,'variable',expense);await b.saveOneoff(1,'variable',expense);
  a.payOneoff(1,id,'2027-01-03');await b.payOneoff(1,id,'2027-01-03');
  await compareMonth(a,b,2026,12);
  da.exec('INSERT INTO closed_months VALUES(1,2027,1)');db.exec('INSERT INTO closed_months VALUES(1,2027,1)');
  await assert.rejects(b.payOneoff(1,id,null),/fechado/i);
  await assert.rejects(b.deleteOneoff(1,'variable',id),/fechado/i);
  da.exec('DELETE FROM closed_months');db.exec('DELETE FROM closed_months');
  a.payOneoff(1,id,null);await b.payOneoff(1,id,null);
  a.deleteOneoff(1,'variable',id);await b.deleteOneoff(1,'variable',id);
  await compareMonth(a,b,2026,12);
}));
test('E08-G: prazo de 12 meses e 31 de fevereiro batem com SQLite; pausa não prorroga',async t=>paired(t,async(a,b)=>{
  const id=a.createFixed(1,base);assert.equal(await b.createFixed(1,base),id);
  await compareMonth(a,b,2027,2);
  assert.equal((await b.monthView(1,2027,2)).fixed[0].event_date,'2027-02-28');
  a.fixedCommand(1,id,'2027-03','pause');await b.fixedCommand(1,id,'2027-03','pause');
  await compareMonth(a,b,2027,4);
  a.fixedCommand(1,id,'2027-05','resume');await b.fixedCommand(1,id,'2027-05','resume');
  await compareMonth(a,b,2027,5);
  assert.equal((await b.monthView(1,2028,1)).fixed.length,0);
}));
test('E08-G: pagamento conserva snapshot e pausa passa ao mês seguinte',async t=>paired(t,async(a,b)=>{
  const id=a.createFixed(1,base);await b.createFixed(1,base);
  a.fixedCommand(1,id,'2027-01','pay','2027-01-04');await b.fixedCommand(1,id,'2027-01','pay','2027-01-04');
  a.fixedCommand(1,id,'2027-01','pause');await b.fixedCommand(1,id,'2027-01','pause');
  await compareMonth(a,b,2027,1);await compareMonth(a,b,2027,2);
}));
test('E08-G: override isolado e edição para meses seguintes preservam passado',async t=>paired(t,async(a,b)=>{
  const id=a.createFixed(1,base);await b.createFixed(1,base);
  a.editFixed(1,id,'2027-02',{scope:'only',amount:'275,00'});
  await b.editFixed(1,id,'2027-02',{scope:'only',amount:'275,00'});
  const edit={...base,scope:'from',description:'Seguro atualizado',amount:'300,00'};
  a.editFixed(1,id,'2027-03',edit);await b.editFixed(1,id,'2027-03',edit);
  for(const month of [1,2,3,4])await compareMonth(a,b,2027,month);
}));
test('E08-G: fechamento no meio do período bloqueia alteração e pausa futuras',async t=>paired(t,async(a,b,da,db)=>{
  const id=a.createFixed(1,base);await b.createFixed(1,base);
  da.exec('INSERT INTO closed_months VALUES(1,2027,4)');db.exec('INSERT INTO closed_months VALUES(1,2027,4)');
  const edit={...base,scope:'from',amount:'310,00'};
  await assert.rejects(b.editFixed(1,id,'2027-03',edit),/fechado/i);
  await assert.rejects(b.fixedCommand(1,id,'2027-03','pause'),/fechado/i);
  await compareMonth(a,b,2027,3);
}));
test('E08-G: pagamento, estorno e encerramento preservam histórico e isolamento',async t=>paired(t,async(a,b)=>{
  const id=a.createFixed(1,base);await b.createFixed(1,base);
  a.fixedCommand(1,id,'2027-02','pay','2027-02-28');await b.fixedCommand(1,id,'2027-02','pay','2027-02-28');
  await assert.rejects(b.fixedCommand(2,id,'2027-02','pay','2027-02-28'),/não encontrada/i);
  a.fixedCommand(1,id,'2027-02','end');await b.fixedCommand(1,id,'2027-02','end');
  await compareMonth(a,b,2027,2);await compareMonth(a,b,2027,3);
}));
test('E08-G: fluxo reconhece datas efetivas, não competências de pagamento',async t=>paired(t,async(a,b)=>{
  const id=a.saveOneoff(1,'variable',expense);await b.saveOneoff(1,'variable',expense);
  a.payOneoff(1,id,'2027-01-05');await b.payOneoff(1,id,'2027-01-05');
  a.saveOneoff(1,'receipt',receipt);await b.saveOneoff(1,'receipt',receipt);
  const fixedId=a.createFixed(1,{...base,start_month:'2026-11',duration:'until'});
  await b.createFixed(1,{...base,start_month:'2026-11',duration:'until'});
  a.fixedCommand(1,fixedId,'2026-11','pay','2026-12-04');
  await b.fixedCommand(1,fixedId,'2026-11','pay','2026-12-04');
  assert.deepEqual(await b.cashFlow(1,2027,2),a.cashFlow(1,2027,2));
  assert.equal((await b.cashFlow(2,2027,2)).points.reduce((s,p)=>s+p.income_cents+p.total_outflow_cents,0),0);
}));
test('E08-G: rollback de segunda escrita não deixa plano órfão',async t=>{
  const f=fixture({failure:sql=>/INSERT INTO fin_v2_fixed_versions/i.test(sql)});t.after(()=>f.close());
  await assert.rejects(f.asyncService.createFixed(1,base),/INJECTED_SQL_FAILURE|TAINTED/);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM fin_v2_fixed_plans').get().n,0);
  assert.equal(f.metrics().rollbacks,1);
  assert.equal(f.metrics().commits,0);
});
test('E08-G: sucesso só após COMMIT; falha não envia resposta positiva nem duas respostas',async()=>{
  let release,done=false;const gate=new Promise(r=>release=r);
  const controller=createFinanceControlController({service:{saveOneoff:async()=>{await gate;done=true;return 99;}}});
  const sent=[];const res={headersSent:false,writableEnded:false,
    json(value){sent.push(value);this.headersSent=true;return this;},
    status(value){this.statusCode=value;return this;}};
  const req={user:{id:1},body:{kind:'receipt'}};
  const pending=controller.createOneoff(req,res);
  assert.equal(sent.length,0);
  release();await pending;
  assert.equal(done,true);assert.deepEqual(sent,[{ok:true,message:'Alteração salva.',id:'99'}]);
  const failure=createFinanceControlController({service:{saveOneoff:async()=>{throw Error('DB_OFFLINE');}}});
  const response={...res,headersSent:false,writableEnded:false,values:[],json(value){this.values.push(value);return this;}};
  await failure.createOneoff(req,response);
  assert.equal(response.values.length,1);assert.equal(response.values[0].ok,false);
  assert.equal(response.statusCode,500);
});
test('E08-G: nenhuma operação do motor MariaDB acessa sqlite síncrono no repository',()=>{
  const s=fs.readFileSync(path.join(__dirname,'../../src/repositories/financeControlAsync.repository.js'),'utf8');
  assert.doesNotMatch(s,/db\.prepare\(|PRAGMA |sqlite_master|\/opt\/cartoes-jp-app\/data/);
  assert.match(s,/SELECT id FROM users WHERE id=\? FOR UPDATE/);
  assert.match(s,/ON DUPLICATE KEY UPDATE/);
  assert.match(s,/withTransaction/);
});
test('E08-G: INSERT financeiro dependente bloqueia ID de plano de outro usuário no próprio SQL',async t=>{
  const f=fixture();t.after(()=>f.close());
  const foreignId=await f.asyncService.createFixed(2,{...base,category_id:'2'});
  const repo=createFinanceControlAsyncRepository({persistence:f.persistence});
  const result=await repo.withMutation(1,r=>r.upsertOverride(1,foreignId,'2027-02',50000));
  assert.equal(Number(result.changes),0);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM fin_v2_fixed_overrides').get().n,0);
  await assert.rejects(f.asyncService.editFixed(1,foreignId,'2027-02',{scope:'only',amount:'500,00'}),/não encontrada/i);
});
test('E08-G: somas além do intervalo seguro falham sem arredondar centavos',async t=>{
  const f=fixture();t.after(()=>f.close());
  for(let i=0;i<2;i++)f.db.prepare(`INSERT INTO fin_v2_oneoffs(user_id,kind,description,amount_cents,event_date,note,created_at,updated_at)
    VALUES(1,'variable','Especial',?,'2027-01-01','','2026-12-24','2026-12-24')`).run(9007199254740991n);
  await assert.rejects(f.asyncService.monthView(1,2027,1),/FINANCE_AMOUNT_OUT_OF_SAFE_RANGE/);
  await assert.rejects(f.asyncService.cashFlow(1,2027,2),/FINANCE_AMOUNT_OUT_OF_SAFE_RANGE/);
});
