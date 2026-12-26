'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
let DatabaseSync;
try {DatabaseSync=require('better-sqlite3');} catch {DatabaseSync=require('node:sqlite').DatabaseSync;}
const {periodIntent}=require('../../src/acertta/periods');
const {createInsightsRepository}=require('../../src/acertta/insightsRepository');
const {createAdvancedTools}=require('../../src/acertta/advancedFinance');
const {inferPlan,createAcerttaService}=require('../../src/acertta/service');
const base={month:12,year:2026};
const query=q=>periodIntent(q,base,new Date('2026-12-26T15:00:00Z'));
test('periodos relativos, expressoes do usuario e 24 meses sao interpretados pelo backend',()=>{
  assert.deepEqual(query('Quanto gastei no mês passado?').periods,[{mes:11,ano:2026}]);
  assert.deepEqual(periodIntent('Quanto gastei no mês passado?',{month:10,year:2025},new Date('2026-12-26T15:00:00Z')).periods,[{mes:11,ano:2026}], 'periodos relativos usam o calendario, nao a navegacao');
  assert.deepEqual(query('Últimos três meses').periods,[{mes:10,ano:2026},{mes:11,ano:2026},{mes:12,ano:2026}]);
  assert.equal(query('Comparar os últimos 6 meses').periods.length,6);
  assert.equal(query('Entre janeiro e dezembro de 2025').periods.length,12);
  assert.equal(query('Gastei em outubro 2026').periods[0].mes,10);
  assert.equal(query('Gastos do ano passado').periods[0].ano,2025);
  assert.equal(query('Últimos 30 meses').kind,'error');
  assert.equal(query('dia 10/12/2026').day,'2026-12-10');
  assert.equal(query('dia 31/02/2026').kind,'error');
});
test('perguntas do relatorio viram consultas historicas, diarias e de parcelas',()=>{
  const getSummary=()=>({personPanel:[{person_name:'João Suassuna',total_cents:10000,paid_cents:3000},{person_name:'Fanny Livia',total_cents:8000,paid_cents:2000}],cardsPanel:[]});
  const ctx={userId:1,period:base};
  const cases=[
    ['Faz um comparativo entre os últimos 6 meses','consultar_comparativo'],
    ['Quanto gastei no dia 10/12/2026?','consultar_gastos_dia'],
    ['Consegue meus gastos por dia?','consultar_gastos_por_dia'],
    ['Qual minha média de gasto por dia?','consultar_media_diaria'],
    ['Até que mês vão minhas parcelas?','consultar_parcelas_futuras']
  ];
  for(const [q,expected] of cases)assert.equal(inferPlan(q,ctx,getSummary,query(q),[]).name,expected,q);
  const next=inferPlan('E João Suassuna?',ctx,getSummary,query('E João Suassuna?'),[{role:'user',content:'Quanto a Fanny me deve?'}]);
  assert.equal(next.name,'consultar_acertos');assert.equal(next.args.pessoa,'João Suassuna');
  const jan=inferPlan('E janeiro 2027?',ctx,getSummary,query('E janeiro 2027?'),[{role:'user',content:'Quais categorias tiveram mais gastos em dezembro de 2026?'}]);
  assert.equal(jan.name,'consultar_categorias');assert.equal(jan.args.ano,2027);
});
const openDb=()=>{if(typeof DatabaseSync==='function')return new DatabaseSync(':memory:');return new DatabaseSync(':memory:');};
test('consultas diarias e historicas somam centavos corretamente e isolam contas no SQLite',()=>{
  const db=openDb();
  db.exec(`CREATE TABLE transactions(id INTEGER PRIMARY KEY,user_id INTEGER,import_id INTEGER,card_id INTEGER,txn_date TEXT,description TEXT,amount_cents INTEGER,due_month INTEGER,due_year INTEGER,parent_txn_id INTEGER);CREATE TABLE cards(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT);CREATE TABLE imports(id INTEGER PRIMARY KEY,user_id INTEGER,month INTEGER,year INTEGER);CREATE TABLE people(id INTEGER PRIMARY KEY,user_id INTEGER,profile_kind TEXT,is_owner INTEGER,status TEXT);CREATE TABLE allocations(id INTEGER PRIMARY KEY,user_id INTEGER,transaction_id INTEGER,person_id INTEGER,share_cents INTEGER);`);
  db.exec(`INSERT INTO cards VALUES (1,1,'Renner'),(2,2,'Segredo');INSERT INTO people VALUES(1,1,'self',1,'active'),(2,1,'contact',0,'active'),(3,2,'self',1,'active');INSERT INTO transactions VALUES (11,1,NULL,1,'2026-12-10','Compra A',10000,12,2026,NULL),(12,1,NULL,1,'2026-12-10','Compra B',7000,12,2026,11),(13,1,NULL,1,'2027-01-10','Compra C',7000,1,2027,11),(21,2,NULL,2,'2026-12-10','Compra privada',500000,12,2026,NULL);INSERT INTO allocations VALUES(1,1,11,1,5000),(2,1,11,2,5000),(3,1,12,1,3000),(4,1,12,2,4000),(5,2,21,3,500000);`);
  const repo=createInsightsRepository(db);
  assert.equal(repo.byDay(1,'2026-12-10').length,2);
  const days=repo.byDaysInMonth(1,12,2026);
  assert.equal(days.length,1);assert.equal(days[0].total_cents,17000);assert.equal(days[0].self_cents,8000);
  assert.equal(repo.byDaysInMonth(2,12,2026)[0].total_cents,500000);
  assert.equal(repo.history(1,{mes:12,ano:2026},{mes:1,ano:2027},'compra').length,3);
  assert.equal(repo.installments(1).length,3); // pai e duas parcelas da mesma familia
  assert.equal(repo.installments(2).length,0);
  const tools=createAdvancedTools({getSummary:()=>({personPanel:[],cardsPanel:[]}),getAnalytics:()=>({analyticsCharts:{kpis:{totalSpentCents:8000},categories:[]}}),insights:repo});
  const ctx={userId:1,period:base};
  const result=tools.execute('consultar_gastos_dia',{dia:'2026-12-10'},ctx).response;
  assert.match(result,/170,00/);assert.match(result,/80,00/);assert.doesNotMatch(result,/5\.000,00/);
  assert.match(tools.execute('consultar_parcelas_futuras',{},ctx).response,/01\/2027/);
  db.close();
});
test('comparativo financeiro respeita o usuario e calcula variacoes no backend',()=>{
  const used=[];
  const getSummary=(userId,month,year)=>{used.push(userId);return {personPanel:[{person_name:'Rafael',total_cents:userId===1?month*100:999999,paid_cents:month*10}],cardsPanel:[{card_name:'Renner',total_cents:month*1000,paid_cents:month*100}]};};
  const getAnalytics=(userId,month)=>({analyticsCharts:{kpis:{totalSpentCents:userId===1?month*1000:9999999},categories:[{label:'Mercado',total_cents:month*100}]}});
  const tools=createAdvancedTools({getSummary,getAnalytics,insights:{}});
  const periods=[{mes:11,ano:2026},{mes:12,ano:2026}];
  const r=tools.execute('consultar_comparativo',{periodos:periods,tipo:'acertos',pessoa:'Rafael'},{userId:1,period:base});
  assert.match(r.response,/11\/2026/);assert.match(r.response,/12\/2026/);assert.match(r.response,/Maior mês/);
  assert.ok(used.every(x=>x===1));assert.doesNotMatch(r.response,/9\.999,99/);
});
test('nenhum ID de outro usuario e aceito a partir de tool call malicioso',async()=>{
  let captured;
  const repo={findConversation:()=>null,listMessages:()=>[],createConversation:()=> 'thread',appendExchange:()=>true};
  const finance={definitions:[{type:'function',function:{name:'consultar_acertos',parameters:{type:'object',properties:{}}}}],execute:(name,args,context)=>{captured={name,args,context};return {ok:true,response:`conta ${context.userId}`};}};
  const service=createAcerttaService({repo,finance,getSummary:()=>({personPanel:[],cardsPanel:[]}),fetchImpl:async()=>({ok:true,json:async()=>({message:{tool_calls:[{function:{name:'consultar_acertos',arguments:{userId:2,mes:6,ano:2024}}}]}})})});
  const result=await service.getReply({userId:1,userName:'João',question:'Verifique os registros financeiros autorizados.',period:base,threadId:null});
  assert.equal(result.status,200);assert.equal(captured.context.userId,1);assert.equal(captured.args.mes,12);assert.equal(captured.args.ano,2026);
});
test('PWA tem cumprimento personalizado e compose ancorado em area flexivel',()=>{
  const fs=require('node:fs');const path=require('node:path');const root=path.join(__dirname,'../..');
  const ejs=fs.readFileSync(path.join(root,'views/acertta.ejs'),'utf8');
  const css=fs.readFileSync(path.join(root,'public/acertta.css'),'utf8');
  const js=fs.readFileSync(path.join(root,'public/acertta.js'),'utf8');
  assert.match(ejs,/Oi, <%= acerttaFirstName %>! Sou a Acertta/);
  assert.match(css,/--acertta-mobile-height/);assert.match(css,/ap-acertta-compose \{flex:0 0 auto/);
  assert.match(js,/visualViewport/);assert.match(js,/data-op-bottom-nav/);
});
test('comparativo de 24 meses reaproveita series de analytics e evita 24 view-models',()=>{
  let calls=0;
  const analytics=(uid,month,year)=>{
    assert.equal(uid,1);calls++;
    const points=[];
    for(let i=11;i>=0;i--){const d=new Date(Date.UTC(year,month-1-i,1));points.push({month:d.getUTCMonth()+1,year:d.getUTCFullYear(),total_cents:12345});}
    return {analyticsCharts:{monthlyTrend:points,kpis:{totalSpentCents:12345}}};
  };
  const periods=Array.from({length:24},(_,i)=>{const d=new Date(Date.UTC(2025,0+i,1));return {mes:d.getUTCMonth()+1,ano:d.getUTCFullYear()};});
  const tool=createAdvancedTools({getAnalytics:analytics,getSummary:()=>({personPanel:[],cardsPanel:[]}),insights:{}});
  const result=tool.execute('consultar_comparativo',{periodos:periods,tipo:'gastos'},{userId:1,period:base});
  assert.equal(result.ok,true);assert.equal(calls,2);assert.match(result.response,/24 competências/);
});
