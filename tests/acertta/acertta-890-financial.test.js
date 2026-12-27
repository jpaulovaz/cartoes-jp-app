'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createPurchasesRepository}=require('../../src/acertta/purchasesRepository');
const {createPurchaseInsights}=require('../../src/acertta/purchaseInsights');
const {createQueryExecutor}=require('../../src/acertta/query');
const {createAcerttaService: createServiceReal,validAnswer}=require('../../src/acertta/service');
const {domainModelMock}=require('./helpers/domain-model-mock');
const createAcerttaService=(options)=>createServiceReal({...options,modelClient:domainModelMock(options.fetchImpl)});
const {inferredContinuationMonth}=require('../../src/acertta/conversationContext');
const {requirements,groundedFacts}=require('../../src/acertta/grounding');
function createTestDb(){
  try {return new (require('better-sqlite3'))(':memory:');}
  catch(err){if(err.code!=='MODULE_NOT_FOUND')throw err; if(Number(process.versions.node.split('.')[0])<22)throw new Error('better-sqlite3 required on Node 20'); return new (require('node:sqlite').DatabaseSync)(':memory:');}
}
function setup(){
  const db=createTestDb();
  db.exec(`
    CREATE TABLE cards (id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT);
    CREATE TABLE people (id INTEGER PRIMARY KEY,user_id INTEGER,is_owner INTEGER,profile_kind TEXT,status TEXT);
    CREATE TABLE imports (id INTEGER PRIMARY KEY,user_id INTEGER,month INTEGER,year INTEGER);
    CREATE TABLE purchase_categories (id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,normalized_name TEXT);
    CREATE TABLE transactions (id INTEGER PRIMARY KEY,user_id INTEGER,card_id INTEGER,import_id INTEGER,due_month INTEGER,due_year INTEGER,description TEXT,amount_cents INTEGER,txn_date TEXT,purchase_category_id INTEGER);
    CREATE TABLE allocations (id INTEGER PRIMARY KEY,user_id INTEGER,transaction_id INTEGER,person_id INTEGER,share_cents INTEGER);
    INSERT INTO cards VALUES(1,1,'Inter Black'),(2,2,'Conta de outra pessoa');
    INSERT INTO people VALUES(1,1,1,'self','active'),(2,1,0,'contact','active'),(3,2,1,'self','active');
    INSERT INTO purchase_categories VALUES(1,1,'Cigarros','cigarros'),(2,1,'Restaurantes','restaurantes');
    INSERT INTO transactions VALUES(1,1,1,NULL,1,2027,'Cigarro',10000,'2026-12-24',1);
    INSERT INTO transactions VALUES(2,1,1,NULL,1,2027,'Almoço',552489,'2026-12-25',2);
    INSERT INTO transactions VALUES(3,1,1,NULL,12,2026,'Cigarro',19700,'2026-12-26',1);
    INSERT INTO transactions VALUES(4,2,2,NULL,1,2027,'Cigarro',999999,'2027-01-03',NULL);
    INSERT INTO allocations VALUES(1,1,1,1,4000),(2,1,1,2,6000),(3,1,2,1,552489),(4,1,3,1,19700),(5,2,4,3,999999);
  `);
  return {db,repo:createPurchasesRepository(db)};
}
const scope=(userId=1)=>({userId,period:{month:12,year:2026},isAdmin:false,budget:{remaining:24}});
const tool=(assunto,args={})=>({function:{name:'consultar_financas',arguments:{assunto,...args}}});
const reply=message=>({ok:true,json:async()=>({message,done_reason:'stop'})});
const financeFor=repo=>{const purchases=createPurchaseInsights({purchases:repo});return {execute:purchases.execute};};
const fakeRepo=(hist=[])=>({findConversation:(_,id)=>id==='own'?{id}:null,listMessages:()=>hist,createConversation:()=> 'own',appendExchange:(_u,_t,q,a)=>{hist.push({role:'user',content:q},{role:'assistant',content:a});return true;}});
const ask=(service,q,threadId=null,userId=1)=>service.getReply({userId,userName:'João',question:q,threadId,period:{month:12,year:2026}});

test('o filtro plural de cigarros usa somente rateios próprios, jamais o total geral do mês',()=>{
  const {repo}=setup();
  const found=repo.searchPersonal(1,{mes:1,ano:2027},{mes:1,ano:2027},{descricao:'cigarros'});
  assert.equal(found.summary.matched_count,1);
  assert.equal(found.summary.integral_cents,10000);
  assert.equal(found.summary.personal_cents,4000);
  const byCategory=repo.searchPersonal(1,{mes:1,ano:2027},{mes:1,ano:2027},{categoria:'Cigarros'});
  assert.equal(byCategory.summary.personal_cents,4000);
  const other=repo.searchPersonal(2,{mes:1,ano:2027},{mes:1,ano:2027},{descricao:'cigarros'});
  assert.equal(other.summary.personal_cents,999999);
  assert.throws(()=>repo.searchPersonal(1,{mes:1,ano:2027},{mes:1,ano:2027},{}),/FILTER_REQUIRED/);
});
test('compras mais recentes usam data de compra na conta inteira, sem limite do mês selecionado',()=>{
  const {repo}=setup();
  assert.deepEqual(repo.listRecent(1).map(x=>x.description),['Cigarro','Almoço','Cigarro']);
  assert.ok(repo.listRecent(1).every(x=>x.card_name==='Inter Black'));
  assert.deepEqual(repo.listRecent(2).map(x=>x.amount_cents),[999999]);
  const result=createPurchaseInsights({purchases:repo}).execute('consultar_compras_recentes',{},scope(1));
  assert.match(result.response,/2026-12-26/);
  assert.match(result.response,/sem limitar ao mês/i);
  assert.doesNotMatch(result.response,/9\.999,99/);
});
test('ferramenta bloqueia filtros ignorados e nao disponibiliza SQL ou userId ao modelo',()=>{
  const {repo}=setup();
  const exec=createQueryExecutor({finance:financeFor(repo),knowledge:{search:()=>({ok:false})}});
  const bad=exec.execute('consultar_financas',{assunto:'gastos',mes:1,ano:2027,descricao:'cigarros'},scope());
  assert.equal(bad.ok,false);
  const good=exec.execute('consultar_financas',{assunto:'gastos_filtrados',mes:1,ano:2027,descricao:'cigarros'},scope());
  assert.equal(good.ok,true);assert.equal(good.evidence.topic,'gastos_filtrados');
  assert.deepEqual(good.evidence.metrics.map(x=>x.cents),[4000,10000]);
  assert.equal(good.references[0].href,'/month/2027/1');
  const recent=exec.execute('consultar_financas',{assunto:'compras_recentes'},scope());
  assert.equal(recent.ok,true);assert.equal(recent.evidence.topic,'compras_recentes');
  assert.equal(exec.execute('consultar_financas',{assunto:'gastos_filtrados',descricao:'cigarros',userId:2},scope()).ok,false);
});
test('evidencia geral nao prova gastos especificos, nem acertos de outra pessoa ou mes',()=>{
  const r=requirements('Quanto gastei com cigarros em Janeiro 2027?');
  assert.equal(r.specificSpend,'cigarro');assert.deepEqual(r.period,{mes:1,ano:2027});
  assert.equal(requirements('Quanto gastei em janeiro de 2027?').specificSpend,'');
  const general={ok:true,kind:'finance',evidence:{topic:'gastos',periods:[{mes:1,ano:2027}],filters:{}}};
  const filtered={ok:true,kind:'finance',evidence:{topic:'gastos_filtrados',periods:[{mes:1,ano:2027}],filters:{descricao:'cigarro'}}};
  assert.equal(groundedFacts([general],r).length,0);
  assert.equal(groundedFacts([filtered],r).length,1);
  const person=requirements('E o João Suassuna?',{mes:1,ano:2027},[{role:'user',content:'Quanto o Rafael deve?'}]);
  assert.equal(person.person,'joao suassuna');
  const wrong={ok:true,kind:'finance',evidence:{topic:'acertos',periods:[{mes:1,ano:2027}],filters:{pessoa:'Rafael'}}};
  assert.equal(groundedFacts([wrong],person).length,0);
  assert.deepEqual(inferredContinuationMonth('E o João Suassuna?', [{role:'user',content:'Quero saber quanto o Rafael me deve em Janeiro de 2027'}],{month:12,year:2026}),{mes:1,ano:2027});
});
test('nao apresenta total do mes como gasto com cigarros mesmo que o modelo afirme isso',async()=>{
  const {repo}=setup();
  let calls=0;
  const finance={execute:(name,args,ctx)=>{
    if(name==='consultar_gastos_pessoais')return {ok:true,response:'Total geral: R$ 5.524,89'};
    return financeFor(repo).execute(name,args,ctx);
  }};
  const seq=[reply({role:'assistant',tool_calls:[tool('gastos',{mes:1,ano:2027})]}),
    reply({role:'assistant',content:'Você gastou R$ 5.524,89 com cigarros.'}),
    reply({role:'assistant',tool_calls:[tool('gastos_filtrados',{mes:1,ano:2027,descricao:'cigarros'})]}),
    reply({role:'assistant',content:'Em janeiro de 2027, você gastou R$ 40,00 com cigarros.'})];
  const service=createAcerttaService({repo:fakeRepo(),finance,knowledge:{search:()=>({ok:false})},fetchImpl:async()=>{calls++;return seq.shift();}});
  const out=await ask(service,'Quanto gastei com cigarros em Janeiro 2027?');
  assert.equal(out.status,200);assert.equal(calls,4);
  assert.match(out.answer,/R\$ 40,00/);assert.doesNotMatch(out.answer,/5\.524,89/);
  assert.match(out.answer,/\/month\/2027\/1/);
});
test('sem consulta filtrada correspondente recusa atribuir gasto geral a cigarros',async()=>{
  const finance={execute:()=>({ok:true,response:'Gasto geral em 01/2027: R$ 5.524,89'})};
  let calls=0;
  const service=createAcerttaService({repo:fakeRepo(),finance,knowledge:{search:()=>({ok:false})},fetchImpl:async()=>{calls++;return reply(calls===1?{role:'assistant',tool_calls:[tool('gastos',{mes:1,ano:2027})]}:{role:'assistant',content:'Gastei R$ 5.524,89 com cigarros.'});}});
  const out=await ask(service,'Quanto gastei com cigarros em Janeiro 2027?');
  assert.equal(out.status,200);assert.match(out.answer,/Não consegui confirmar/);
  assert.doesNotMatch(out.answer,/5\.524,89/);
});
test('Rafael e João em sequencia: consulta diferente e mantem janeiro/2027',async()=>{
  const history=[];let invoked=[];
  const finance={execute:(name,args)=>{
    invoked.push({...args,name});
    const value=args.pessoa==='Rafael'?215776:184650;
    return {ok:true,response:`${args.pessoa}, em janeiro de 2027:\nTotal atribuído: R$ ${String(value/100).replace('.',',')}\nRecebido registrado: R$ 0,00\nFalta receber: R$ ${String(value/100).replace('.',',')}`,
      evidence:{topic:'acertos',filters:{pessoa:args.pessoa},periods:[{mes:1,ano:2027}],metrics:[{name:'attributed',cents:value},{name:'received',cents:0},{name:'remaining',cents:value}]}};
  }};
  let turn=0;
  const service=createAcerttaService({repo:fakeRepo(history),finance,knowledge:{search:()=>({ok:false})},fetchImpl:async(_url,opts)=>{
    const body=JSON.parse(opts.body);const isTool=body.messages.at(-1).role==='tool';
    if(!isTool){turn++;return reply({role:'assistant',tool_calls:[tool('acertos',{pessoa:turn===1?'Rafael':'João Suassuna',mes:1,ano:turn===1?2027:2026})]});}
    return reply({role:'assistant',content:turn===1?'Em janeiro de 2027, Rafael você deve R$ 2.157,76.':'Em janeiro de 2027, o João Suassuna deve R$ 1.846,50 a você.'});
  }});
  const first=await ask(service,'Quero saber quanto o Rafael me deve em Janeiro de 2027');
  const second=await ask(service,'E o João Suassuna?','own');
  assert.equal(first.status,200);assert.equal(second.status,200);
  assert.equal(invoked.length,2);
  assert.deepEqual(invoked.map(x=>[x.pessoa,x.ano]),[['Rafael',2027],['João Suassuna',2027]]);
  assert.doesNotMatch(first.answer,/Rafael você deve/i);assert.match(first.answer,/a receber/);
  assert.equal((second.answer.match(/Abrir Resumo/g)||[]).length,1);
  assert.doesNotMatch(second.answer,/https?:/);
});
test('metricas de acertos impedem afirmar que recebimento foi valor atribuido',()=>{
  const facts=[{response:'Total atribuído R$ 100,00; recebido R$ 40,00; falta R$ 60,00',
    evidence:{topic:'acertos',metrics:[{name:'attributed',cents:10000},{name:'received',cents:4000},{name:'remaining',cents:6000}]}}];
  assert.equal(validAnswer('Rafael pagou R$ 100,00.',facts),false);
  assert.equal(validAnswer('Rafael pagou R$ 40,00.',facts),true);
  assert.equal(validAnswer('Rafael deve R$ 60,00.',facts),true);
});
test('gasto pessoal nao pode ser substituido pelo valor integral de uma compra filtrada',()=>{
  const facts=[{response:'Sua parte: R$ 40,00. Valor integral da compra: R$ 100,00.',
    evidence:{topic:'gastos_filtrados',filters:{descricao:'cigarro'},metrics:[{name:'gastos_pessoais_filtrados',cents:4000},{name:'valor_integral_filtrado',cents:10000}]}}];
  assert.equal(validAnswer('Você gastou R$ 100,00 com cigarros.',facts),false);
  assert.equal(validAnswer('Você gastou R$ 40,00 com cigarros.',facts),true);
  assert.equal(validAnswer('O valor integral da compra é R$ 100,00.',facts),true);
});
