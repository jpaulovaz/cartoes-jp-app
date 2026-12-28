'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {requirements,groundedFacts}=require('../../src/acertta/grounding');
const {inferredContinuationMonth}=require('../../src/acertta/conversationContext');
const {createAcerttaService}=require('../../src/acertta/service');
const {createKnowledgeSearch,knownRoute}=require('../../src/acertta/knowledge');
const period={month:12,year:2026};
const history=[
  {role:'user',content:'Quero saber quanto o Rafael me deve em janeiro de 2027.'},
  {role:'assistant',content:'Rafael deve a você R$ 2.157,76.'},
  {role:'user',content:'E o João Suassuna?'},
  {role:'assistant',content:'João Suassuna deve a você R$ 1.846,50.'}
];
const call=(pessoa)=>({function:{name:'consultar_financas',arguments:{assunto:'acertos',pessoa,mes:1,ano:2027}}});
const fakeRepo=(past)=>({
  findConversation:(_user,id)=>id==='owner-thread'?{id}:null,
  listMessages:()=>past,
  createConversation:()=> 'owner-thread',
  appendExchange:()=>true
});
const cents=x=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(x/100);

test('referencia os dois recupera as duas pessoas e mesmo mes, nunca apenas a ultima',()=>{
  const q='Quanto os dois ainda me devem juntos?';
  const implicit=inferredContinuationMonth(q,history,period);
  assert.deepEqual(implicit,{mes:1,ano:2027});
  const req=requirements(q,implicit,history);
  assert.deepEqual(new Set(req.people),new Set(['rafael','joao suassuna']));
  const a={ok:true,kind:'finance',response:'Falta receber R$ 2.157,76',evidence:{topic:'acertos',filters:{pessoa:'Rafael'},periods:[{mes:1,ano:2027}],metrics:[{name:'remaining',cents:215776}]}};
  const b={ok:true,kind:'finance',response:'Falta receber R$ 1.846,50',evidence:{topic:'acertos',filters:{pessoa:'João Suassuna'},periods:[{mes:1,ano:2027}],metrics:[{name:'remaining',cents:184650}]}};
  assert.equal(groundedFacts([b],req).length,0);
  const result=groundedFacts([a,b],req);
  assert.equal(result.length,3);
  assert.equal(result.at(-1).evidence.metrics[0].cents,400426);
  assert.equal(groundedFacts([a,{...b,evidence:{...b.evidence,periods:[{mes:2,ano:2027}]}}],req).length,0);
});

test('correcao integrada: modelo consultou apenas Joao e deve consultar Rafael antes de somar',async()=>{
  const requests=[],scopes=[];let i=0;
  const responses=[
    {tool_calls:[call('João Suassuna')],content:''},
    {tool_calls:[],content:'João deve a você R$ 1.846,50.'},
    {tool_calls:[call('Rafael')],content:''},
    {tool_calls:[],content:'João deve a você R$ 1.846,50.'}
  ];
  const service=createAcerttaService({repo:fakeRepo(history),finance:{execute:()=>({ok:false})},
    queryExecutor:{execute:(name,args,context)=>{
      scopes.push({name,args,context});
      const n=args.pessoa==='Rafael'?215776:184650;
      return {ok:true,response:`${args.pessoa}: Total atribuído: ${cents(n)}. Recebido registrado: R$ 0,00. Falta receber: ${cents(n)}`,
        evidence:{topic:'acertos',filters:{pessoa:args.pessoa},periods:[{mes:1,ano:2027}],metrics:[{name:'attributed',cents:n},{name:'received',cents:0},{name:'remaining',cents:n}]},
        references:[{label:'Resumo',href:'/summary/2027/1'}]};
    }},modelClient:async payload=>{requests.push(payload);return responses[i++];}});
  const r=await service.getReply({userId:1,userName:'João',question:'Quanto os dois ainda me devem juntos?',threadId:'owner-thread',period});
  assert.equal(r.status,200);assert.match(r.answer,/4\.004,26/);assert.match(r.answer,/Rafael/);assert.match(r.answer,/João/);
  assert.equal(scopes.length,2);assert.ok(scopes.every(x=>x.context.userId===1 && x.args.ano===2027));
  assert.match(r.answer,/\/summary\/2027\/1/);
  assert.equal(requests.length,4);
});

test('pergunta referencial sobre dez compras rejeita parcelamentos da conta inteira',()=>{
  const h=[{role:'user',content:'Mostre minhas dez compras mais recentes, independentemente do mês.'},{role:'assistant',content:'10 compras listadas.'},
    {role:'user',content:'Qual foi a mais recente e em qual cartão?'},{role:'assistant',content:'Almoço no cartão Renner.'}];
  const r=requirements('Dessas dez, quais são parceladas?',null,h);
  assert.equal(r.latest,true);assert.equal(r.recentSubset,true);
  const other={ok:true,kind:'finance',evidence:{topic:'parcelas',periods:[]}};
  const recent={ok:true,kind:'finance',evidence:{topic:'compras_recentes',periods:[]}};
  assert.equal(groundedFacts([other],r).length,0);
  assert.equal(groundedFacts([recent],r).length,0,'lista geral sem dados de parcelamento não prova o subconjunto');
  const scoped={ok:true,kind:'finance',evidence:{topic:'pesquisa_compras',scope:'recentes',subset:true,filters:{},periods:[]}};
  assert.equal(groundedFacts([scoped],r).length,1);
});

test('continua gastos pessoais e descricoes sem confundir faturas ou gasto geral',()=>{
  const spending=[{role:'user',content:'Quanto gastei com cigarros em janeiro de 2027?'}];
  const req=requirements('E em dezembro de 2026?',null,spending);
  assert.equal(req.specificSpend,'cigarro');assert.deepEqual(req.period,{mes:12,ano:2026});
  const compare=[{role:'user',content:'Compare meus gastos pessoais de outubro a dezembro de 2026.'}];
  const jan=requirements('E janeiro de 2027?',null,compare);
  assert.equal(jan.metric,'gastos');
  const wrong={ok:true,kind:'finance',evidence:{topic:'resumo',periods:[{mes:1,ano:2027}]}};
  const correct={ok:true,kind:'finance',evidence:{topic:'gastos',periods:[{mes:1,ano:2027}]}};
  assert.equal(groundedFacts([wrong],jan).length,0);
  assert.equal(groundedFacts([correct],jan).length,1);
  const avg=requirements('Qual é minha média mensal considerando os quatro meses?',null,compare);
  assert.equal(avg.comparison,true);
  assert.equal(avg.metric,'gastos');
  assert.equal(groundedFacts([correct],avg).length,0);
  const onlyBills={ok:true,kind:'finance',evidence:{topic:'comparativo',filters:{tipo:'faturas'},periods:[{mes:1,ano:2027}]}};
  const withSpend={ok:true,kind:'finance',evidence:{topic:'comparativo',filters:{tipo:'gastos'},periods:[{mes:1,ano:2027}]}};
  assert.equal(groundedFacts([onlyBills],avg).length,0);
  assert.equal(groundedFacts([withSpend],avg).length,1);
});

test('manual de Integracoes de IA e usado para pergunta administrativa; nao apresenta valor do Rafael',async()=>{
  const previous=[{role:'user',content:'Quanto Rafael me deve?'},{role:'assistant',content:'Rafael deve a você R$ 2.157,76.'}];
  const known=createKnowledgeSearch();const hit=known.search('Onde o administrador ativa Acertta e faturas por IA?',{isAdmin:true,period});
  assert.equal(hit.ok,true);assert.match(hit.response,/Integrações de IA/);assert.equal(hit.references[0].href,'/admin?section=ai');
  assert.equal(knownRoute('/admin?section=ai',true),true);assert.equal(knownRoute('/admin?section=ai',false),false);
  let calls=0;
  const service=createAcerttaService({repo:fakeRepo(previous),finance:{execute:()=>{throw Error('not finance');}},knowledge:known,
    modelClient:async()=>{calls++;return {content:'Rafael tem a receber de você R$ 2.157,76.',tool_calls:[]};}});
  const res=await service.getReply({userId:1,userName:'João',question:'Onde o administrador ativa a Acertta e as faturas por IA?',threadId:'owner-thread',period,isAdmin:true});
  assert.equal(res.status,200);assert.equal(calls,1);
  assert.match(res.answer,/Integrações de IA/);
  assert.doesNotMatch(res.answer,/2\.157,76/);
  assert.match(res.answer,/\[Abrir Integrações de IA\]\(\/admin\?section=ai\)/);
});
