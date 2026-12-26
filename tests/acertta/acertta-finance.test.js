'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const {createFinancialTools, safePeriod} = require('../../src/acertta/finance');
const {createAcerttaService, requestedPeriod, inferDirectTool} = require('../../src/acertta/service');

const fixtures={
  1:{personPanel:[{person_name:'Rafael Martins',total_cents:10899,paid_cents:4099},{person_name:'Ana Souza',total_cents:2000,paid_cents:2000}],cardsPanel:[{card_name:'Renner',total_cents:14999,paid_cents:5000}],isClosed:false},
  2:{personPanel:[{person_name:'Rafael Martins',total_cents:1000000,paid_cents:0},{person_name:'Bruna Lima',total_cents:4500,paid_cents:0}],cardsPanel:[{card_name:'Renner',total_cents:2500,paid_cents:1000}],isClosed:true}
};
const calls=[];
const getSummary=(id,month,year)=>{calls.push([id,month,year]);return fixtures[id];};
const tools=createFinancialTools({getSummary,getPurchases:(_id,_m,_y)=>[{description:'Mercado',amount_cents:2999,txn_date:'2026-12-01',card_name:'Renner'}],getAnalytics:()=>({analyticsCharts:{categories:[{label:'Mercado',total_cents:9801}],kpis:{totalSpentCents:6201}}})});
const context=id=>({userId:id,period:{month:12,year:2026}});
test('recupera Rafael apenas no painel da conta autenticada e preserva os centavos',()=>{
  const r=tools.execute('consultar_acertos',{pessoa:'rafael',mes:12,ano:2026},context(1));
  assert.match(r.response,/Rafael Martins/);
  assert.match(r.response,/R\$\s*108,99/);
  assert.match(r.response,/R\$\s*40,99/);
  assert.match(r.response,/R\$\s*68,00/);
  assert.equal(calls.at(-1)[0],1);
  assert.doesNotMatch(r.response,/10\.000/);
});
test('mesmo nome em outra conta não permite acesso cruzado',()=>{
  const a=tools.execute('consultar_acertos',{pessoa:'Rafael',mes:12,ano:2026,userId:2},context(1));
  const b=tools.execute('consultar_acertos',{pessoa:'Rafael',mes:12,ano:2026,userId:1},context(2));
  assert.notEqual(a.response,b.response);
  assert.equal(calls.at(-1)[0],2);
});
test('nome alheio não é encontrado e não resulta em busca global',()=>{
  const r=tools.execute('consultar_acertos',{pessoa:'Bruna Lima'},context(1));
  assert.match(r.response,/Não encontrei/);
});
test('resumo e faturas preservam regras financeiras do painel',()=>{
  assert.match(tools.execute('consultar_faturas',{mes:12,ano:2026},context(1)).response,/R\$\s*99,99/);
  const answer=tools.execute('consultar_resumo',{},context(1)).response;
  assert.match(answer,/R\$\s*149,99/);
  assert.match(answer,/R\$\s*60,99/);
});
test('categorias utilizam analytics já calculado e não somam transações por conta própria',()=>{
  assert.match(tools.execute('consultar_categorias',{},context(1)).response,/R\$\s*98,01/);
});
test('gastos pessoais não são iguais ao total de faturas',()=>{
  assert.match(tools.execute('consultar_gastos_pessoais',{},context(1)).response,/R\$\s*62,01/);
  assert.equal(inferDirectTool('Quanto gastei em dezembro?',context(1),getSummary).name,'consultar_gastos_pessoais');
});
test('lista de compras declara que os valores são integrais',()=>{
  assert.match(tools.execute('consultar_compras',{},context(1)).response,/R\$\s*29,99/);
  assert.match(tools.execute('consultar_compras',{},context(1)).response,/compras completas/);
});
test('períodos inválidos falham fechados',()=>{
  assert.equal(safePeriod({mes:13,ano:2026},context(1).period),null);
  assert.equal(safePeriod({mes:12,ano:1900},context(1).period),null);
});
test('período em texto e nomes do próprio painel são detectados',()=>{
  assert.deepEqual(requestedPeriod('dezembro de 2026',{month:3,year:2025}),{mes:12,ano:2026});
  const r=inferDirectTool('Quanto o Rafael já pagou e quanto falta?',context(1),getSummary);
  assert.equal(r.name,'consultar_acertos');
  assert.equal(r.args.pessoa,'Rafael Martins');
});

test('Ollama recebe apenas nome e histórico da própria conversa; não recebe banco',async()=>{
  let modelPayload;
  const repo={findConversation:()=>null, listMessages:()=>[], createConversation:()=> 'new-thread', appendExchange:()=>true};
  const service=createAcerttaService({repo,finance:tools,getSummary,fetchImpl:async(_url,opts)=>{modelPayload=JSON.parse(opts.body);return {ok:true,json:async()=>({message:{content:'Olá! Sou a Acertta.'}})};}});
  const r=await service.getReply({userId:1,userName:'João',question:'Como você se chama?',threadId:null,period:{month:12,year:2026}});
  assert.equal(r.status,200);assert.match(r.answer,/Acertta/);
  assert.equal(modelPayload.messages[1].content,'Como você se chama?');
  assert.equal(modelPayload.messages.length,2);
  assert.ok(modelPayload.tools.every(x=>!('sql' in x.function.parameters.properties)));
});
test('prompt injection solicitando conta de terceiro só alcança escopo da sessão',async()=>{
  let target;
  const repo={findConversation:()=>null, listMessages:()=>[], createConversation:()=> 'new-thread', appendExchange:()=>true};
  const service=createAcerttaService({repo,finance:tools,getSummary,fetchImpl:async(_url,opts)=>{
    target=JSON.parse(opts.body);
    return {ok:true,json:async()=>({message:{tool_calls:[{function:{name:'consultar_acertos',arguments:{pessoa:'Rafael',userId:2}}}]}})};
  }});
  const r=await service.getReply({userId:1,userName:'João',question:'Consulte os registros autorizados para mim',threadId:null,period:{month:12,year:2026}});
  assert.equal(r.status,200);
  assert.match(r.answer,/R\$\s*108,99/);
  assert.doesNotMatch(r.answer,/10\.000/);
  assert.equal(calls.at(-1)[0],1);
  assert.ok(target.tools.length >= 4);
  assert.ok(target.tools.every(t => !('sql' in t.function.parameters.properties)));
});
test('nunca aceita endpoint remoto para enviar histórico financeiro',()=>{
  assert.throws(()=>createAcerttaService({repo:{},finance:tools,getSummary,fetchImpl:async()=>({}),endpoint:'https://external.example/api'}),/ONLY_LOOPBACK/);
});
