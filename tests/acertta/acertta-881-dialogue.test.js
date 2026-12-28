'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createAcerttaService: realService}=require('../../src/acertta/service');
const {domainModelMock}=require('./helpers/domain-model-mock');
const createAcerttaService=(options)=>realService({...options,modelClient:domainModelMock(options.fetchImpl)});
const {createKnowledgeSearch}=require('../../src/acertta/knowledge');
const {createQueryExecutor}=require('../../src/acertta/query');
const {inferredImplicitMonth}=require('../../src/acertta/conversationContext');

const chosen={month:12,year:2026};
const repo=history=>({
  findConversation:(_,id)=>id==='owner-thread'?{id}:null,
  listMessages:()=>history||[],
  createConversation:()=>'owner-thread',
  appendExchange:()=>true
});
const fakeReply=(message,done_reason='stop')=>({ok:true,json:async()=>({message,done_reason})});
const tool=(name,args)=>({function:{name,arguments:args}});
const ask=(service,question,threadId=null,userId=1)=>service.getReply({userId,userName:'João Paulo',question,threadId,period:chosen});

test('manual versionado explica rateio como divisao ENTRE pessoas, nao parcelas mensais',()=>{
  const search=createKnowledgeSearch();
  for(const q of ['O que é um rateio no AcerttaPay?','Como funciona a divisão entre participantes?','Qual a diferença entre rateio e parcelamento?']){
    const hit=search.search(q,{period:chosen});
    assert.equal(hit.ok,true,q);
    assert.match(hit.response,/rateio/i);
    assert.match(hit.response,/parcelamento/i);
    assert.ok(hit.references.some(r=>r.href==='/summary/2026/12'));
  }
});

test('pergunta sobre pagamentos de uma pessoa consulta os acertos DO titular e indica Resumo',async()=>{
  const requests=[];const calls=[];
  const finance={execute:(name,args,ctx)=>{calls.push({name,args,ctx});return {ok:true,response:'Rafael, nos acertos registrados na sua conta de 07/2026 a 12/2026: total R$ 100,00; recebido R$ 80,00; restante R$ 20,00.'};}};
  const messages=[
    fakeReply({role:'assistant',content:'Não posso acessar a conta de Rafael.'}),
    fakeReply({role:'assistant',tool_calls:[tool('consultar_financas',{assunto:'comparativo',tipo:'acertos',pessoa:'Rafael',quantos_meses:6,mes:12,ano:2026})]}),
    fakeReply({role:'assistant',content:'Nos seus acertos com Rafael, foram recebidos R$ 80,00, restando R$ 20,00 no período de julho a dezembro de 2026.'})
  ];
  const service=createAcerttaService({repo:repo([]),finance,knowledge:createKnowledgeSearch(),fetchImpl:async(_url,opts)=>{requests.push(JSON.parse(opts.body));return messages.shift();}});
  const out=await ask(service,'Quanto Rafael pagou nos últimos seis meses e onde consulto?');
  assert.equal(out.status,200);assert.match(out.answer,/Rafael/);assert.match(out.answer,/80,00/);assert.match(out.answer,/20,00/);
  assert.match(out.answer,/\/summary\/2026\/12/);
  assert.equal(calls.length,1);assert.equal(calls[0].ctx.userId,1);assert.equal(calls[0].args.pessoa,'Rafael');
  assert.match(requests[1].messages.at(-1).content,/acertos/i);
});

test('se o modelo insistir que nao pode consultar uma pessoa, nao reproduzir a falsa recusa',async()=>{
  const finance={execute:()=>{throw new Error('Nao deve acessar se nao houve ferramenta');}};
  const service=createAcerttaService({repo:repo([]),finance,knowledge:createKnowledgeSearch(),fetchImpl:async()=>fakeReply({role:'assistant',content:'Não posso consultar Rafael porque essa pessoa tem outra conta.'})});
  const out=await ask(service,'Quanto Rafael pagou?');
  assert.equal(out.status,200);assert.doesNotMatch(out.answer,/outra conta|acesso a Rafael/i);
  assert.match(out.answer,/Não consegui consultar/);
});

test('a continuidade do mês escolhe janeiro/2027 após outubro-dezembro/2026',async()=>{
  const history=[{role:'user',content:'Compare outubro a dezembro de 2026.'},{role:'assistant',content:'Gastos de 10/2026 a 12/2026.'}];
  const recorded=[];
  const finance={execute:(name,args,ctx)=>{recorded.push({name,args,ctx});return {ok:true,response:`Sua conta em ${args.mes}/${args.ano}: R$ 70,00.`};}};
  let n=0;
  const service=createAcerttaService({repo:repo(history),finance,knowledge:createKnowledgeSearch(),fetchImpl:async()=>++n===1?
    fakeReply({role:'assistant',tool_calls:[tool('consultar_financas',{assunto:'gastos',mes:1,ano:2026})]}):
    fakeReply({role:'assistant',content:'Em janeiro de 2027, seus gastos registrados foram R$ 70,00.'})});
  const out=await ask(service,'E janeiro?','owner-thread');
  assert.equal(out.status,200);assert.equal(recorded.length,1);assert.equal(recorded[0].args.ano,2027);
  assert.match(out.answer,/janeiro de 2027/);assert.match(out.answer,/\/summary\/2027\/1/);
  assert.equal(inferredImplicitMonth('E janeiro de 2026?',history,chosen),null);
});

test('ano contraditório na resposta não pode substituir o ano comprovado pela consulta',async()=>{
  const history=[{role:'user',content:'Compare outubro a dezembro de 2026.'}];
  let calls=0;
  const service=createAcerttaService({
    repo:repo(history),finance:{execute:(name,args)=>({ok:true,response:`Gastos registrados em ${args.mes}/${args.ano}: R$ 70,00.`})},
    knowledge:createKnowledgeSearch(),fetchImpl:async()=>++calls===1?
      fakeReply({role:'assistant',tool_calls:[tool('consultar_financas',{assunto:'gastos',mes:1,ano:2026})]}):
      fakeReply({role:'assistant',content:'Em janeiro de 2026, seus gastos foram R$ 70,00.'})
  });
  const out=await ask(service,'E janeiro?','owner-thread');
  assert.equal(out.status,200);assert.match(out.answer,/1\/2027/);assert.doesNotMatch(out.answer,/janeiro de 2026/);
});

test('a instrução sobre rateio é recuperada mesmo que o modelo não chame buscar_manual',async()=>{
  const requests=[];
  const service=createAcerttaService({repo:repo([]),finance:{execute:()=>{throw Error('sem acesso financeiro');}},knowledge:createKnowledgeSearch(),fetchImpl:async(_url,opts)=>{
    requests.push(JSON.parse(opts.body));
    return fakeReply({role:'assistant',content:'Rateio é um financiamento dividido em parcelas iguais entre vários meses.'});
  }});
  const out=await ask(service,'O que é o AcerttaPay e como funciona um rateio?');
  assert.equal(out.status,200);
  assert.match(out.answer,/manual do AcerttaPay explica/i);
  assert.match(out.answer,/divisão de uma compra entre pessoas/i);
  assert.doesNotMatch(out.answer,/\brateio\b/i);
  assert.match(out.answer,/pessoas/i);
  assert.match(out.answer,/\/summary\/2026\/12/);
  assert.ok(requests[0].messages.some(m=>m.role==='system'&&m.content.includes('Manual verificado')));
});

test('a resposta truncada nao pode ser apresentada como afirmacao incompleta',async()=>{
  let n=0;
  const service=createAcerttaService({repo:repo([]),finance:{execute:()=>({ok:true,response:'Resumo de dezembro: R$ 100,00.'})},knowledge:createKnowledgeSearch(),fetchImpl:async()=>{
    n++;
    if(n===1)return fakeReply({role:'assistant',tool_calls:[tool('consultar_financas',{assunto:'resumo',mes:12,ano:2026})]});
    if(n===2)return fakeReply({role:'assistant',content:'Em dezembro, o seu total foi R$'},'length');
    return fakeReply({role:'assistant',content:'No mês de dezembro, o total registrado foi R$ 100,00.'});
  }});
  const out=await ask(service,'Qual o total em dezembro?');
  assert.equal(out.status,200);assert.equal(n,3);assert.match(out.answer,/100,00/);
  assert.doesNotMatch(out.answer,/foi R\$$/);
});

test('exibe destino Resumo para gasto pessoal e comparativos; Análises para categorias',()=>{
  const seen=[];
  const finance={execute:(name,args,scope)=>{seen.push({name,args,scope});return {ok:true,response:'Dados R$ 100,00.'};}};
  const execute=createQueryExecutor({finance,knowledge:createKnowledgeSearch()}).execute;
  const context={userId:1,period:chosen};
  const a=execute('consultar_financas',{assunto:'gastos',mes:12,ano:2026},context);
  assert.equal(a.references[0].href,'/summary/2026/12');
  const b=execute('consultar_financas',{assunto:'comparativo',tipo:'acertos',pessoa:'Rafael',inicio_mes:10,inicio_ano:2026,fim_mes:12,fim_ano:2026},context);
  assert.equal(b.references[0].href,'/summary/2026/12');
  const c=execute('consultar_financas',{assunto:'categorias',mes:12,ano:2026},context);
  assert.equal(c.references[0].href,'/analytics/2026/12');
  assert.ok(seen.every(x=>x.scope.userId===1));
});

test('resposta com Markdown possui renderização por nós DOM, sem HTML arbitrário do modelo',()=>{
  const file=fs.readFileSync(path.join(__dirname,'../../public/acertta.js'),'utf8');
  assert.match(file,/document\.createElement\('strong'\)|const tag=m\[3\]/);
  assert.match(file,/document\.createTextNode/);
  assert.match(file,/allowedLink\.test/);
  assert.doesNotMatch(file,/element\.innerHTML\s*=\s*content|element\.innerHTML\s*=\s*value/);
});

test('renderizador Markdown cria estrutura segura e nao executa HTML nem links externos',()=>{
  const vm=require('node:vm');
  const file=fs.readFileSync(path.join(__dirname,'../../public/acertta.js'),'utf8');
  const start=file.indexOf('  const allowedLink=');
  const end=file.indexOf('  function message(role,content)',start);
  assert.ok(start>0&&end>start);
  const created=[];
  function element(tag){
    const el={tagName:tag.toUpperCase(),children:[],textContent:'',href:'',appendChild(node){this.children.push(node);}};
    created.push(el);return el;
  }
  const doc={createElement:element,createTextNode:value=>({nodeType:3,textContent:String(value)})};
  const holder=element('div');
  const sandbox={document:doc,holder,raw:'### Resumo\n\n**Rafael** pagou R$ 80,00.\n\n- Pendente: R$ 20,00\n\n[Abrir Resumo](/summary/2026/12) e [externo](https://example.com).\n\n<img onerror=alert(1)>'};
  vm.runInNewContext(`${file.slice(start,end)}\nrenderAnswer(holder,raw);`,sandbox,{timeout:1500});
  assert.ok(created.some(x=>x.tagName==='STRONG'));
  assert.ok(created.some(x=>x.tagName==='H3'));
  assert.ok(created.some(x=>x.tagName==='UL'));
  const links=created.filter(x=>x.tagName==='A');
  assert.equal(links.length,1);assert.equal(links[0].href,'/summary/2026/12');
  assert.ok(!created.some(x=>['IMG','SCRIPT','IFRAME'].includes(x.tagName)));
});
