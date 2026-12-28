'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createGeminiClient,buildPayload,MODELS}=require('../../src/acertta/geminiClient');
const {createGeminiSettings}=require('../../src/acertta/geminiSettings');
const {createAcerttaService}=require('../../src/acertta/service');
const cfg=(overrides={})=>({enabled:true,apiKey:'test-credential-DO-NOT-USE',
  model:'gemini-3.1-flash-lite',timeoutMs:25000,maxOutputTokens:1400,dailyRequests:120,...overrides});
const gemini=parts=>({ok:true,status:200,json:async()=>({
  candidates:[{content:{role:'model',parts},finishReason:'STOP'}],
  usageMetadata:{promptTokenCount:200,candidatesTokenCount:40}
})});
const repo={findConversation:()=>null,listMessages:()=>[],createConversation:()=> 'new-thread',appendExchange:()=>true};
const period={month:1,year:2027};

test('o provedor usa dominio fixo do Google, credencial no cabecalho e nao no corpo',async()=>{
  const seen=[];
  const ask=createGeminiClient({getConfig:()=>cfg(),fetchImpl:async(url,options)=>{
    seen.push({url,options});return gemini([{text:'Sou a Acertta.'}]);
  }});
  const result=await ask({messages:[{role:'system',content:'Apenas a conta autenticada.'},{role:'user',content:'O que voce faz?'}],withTools:true});
  assert.equal(result.content,'Sou a Acertta.');
  assert.equal(seen.length,1);
  assert.equal(seen[0].url,'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent');
  assert.equal(seen[0].options.headers['x-goog-api-key'],cfg().apiKey);
  const body=JSON.parse(seen[0].options.body);
  assert.equal(body.contents[0].role,'user');
  assert.equal(body.systemInstruction.parts[0].text,'Apenas a conta autenticada.');
  const names=body.tools[0].functionDeclarations.map(x=>x.name);
  for(const name of ['buscar_manual','consultar_financas','pesquisar_compras','consultar_controle_financeiro','consultar_contas_bancarias','consultar_open_finance'])assert.ok(names.includes(name),name);
  assert.equal(names.length,new Set(names).size);
  assert.ok(!JSON.stringify(body).includes(cfg().apiKey));
  assert.ok(!JSON.stringify(body.tools).includes('userId'));
  assert.ok(!JSON.stringify(body.tools).includes('sql'));
  assert.ok(!JSON.stringify(body.tools).includes('additionalProperties')); // Gemini Schema rejeita este atributo
});

test('Gemini transmite chamadas com thoughtSignature e recebe apenas respostas de ferramentas locais',async()=>{
  const requests=[];
  const rawCall={functionCall:{name:'consultar_financas',args:{assunto:'acertos',pessoa:'Rafael',mes:1,ano:2027}},thoughtSignature:'OPAQUE-SIGNATURE'};
  const replies=[gemini([{text:'Vou consultar.'},rawCall]),gemini([{text:'Rafael deve a você R$ 1.900,00.'}])];
  const ask=createGeminiClient({getConfig:()=>cfg(),fetchImpl:async(url,options)=>{requests.push(JSON.parse(options.body));return replies.shift();}});
  const first=await ask({messages:[{role:'user',content:'Quanto Rafael me deve?'}],withTools:true});
  assert.equal(first.tool_calls[0].function.name,'consultar_financas');
  const final=await ask({messages:[
    {role:'user',content:'Quanto Rafael me deve?'},
    {role:'assistant',content:first.content,tool_calls:first.tool_calls,__rawParts:first.__rawParts},
    {role:'tool',tool_name:'consultar_financas',content:'Total atribuído R$ 2.400,00; recebido R$ 500,00; falta R$ 1.900,00.'}
  ],withTools:false});
  assert.equal(final.content,'Rafael deve a você R$ 1.900,00.');
  assert.equal(requests[1].tools,undefined);
  assert.equal(requests[1].contents[1].parts[1].thoughtSignature,'OPAQUE-SIGNATURE');
  assert.equal(requests[1].contents[2].parts[0].functionResponse.name,'consultar_financas');
  assert.equal(requests[1].contents[2].role,'user');
});

test('bloqueia Gemini desativado, chave ausente, modelo estranho e limite de custo',async()=>{
  let network=0;
  const fake=async()=>{network++;return gemini([{text:'OK'}]);};
  const messages=[{role:'user',content:'Oi'}];
  for(const bad of [{enabled:false},{apiKey:''},{model:'https://meu-endpoint.test'}]){
    const client=createGeminiClient({getConfig:()=>cfg(bad),fetchImpl:fake});
    await assert.rejects(()=>client({messages}),/ACERTTA_GEMINI_/);
  }
  assert.equal(network,0);
  const small=createGeminiClient({getConfig:()=>cfg({dailyRequests:10}),fetchImpl:fake});
  for(let i=0;i<10;i++)await small({messages});
  await assert.rejects(()=>small({messages}),/DAILY_LIMIT/);
  assert.equal(network,10);
});

test('falhas HTTP nao registram respostas ou chaves do provedor e nao caem no Ollama',async()=>{
  const client=createGeminiClient({getConfig:()=>cfg(),fetchImpl:async()=>({ok:false,status:429,json:async()=>({error:{message:'sensitive provider response'}})})});
  await assert.rejects(()=>client({messages:[{role:'user',content:'Oi'}]}),err=>err.message==='ACERTTA_GEMINI_HTTP_429');
});

test('configuracao do Admin reutiliza chave de fatura sem alterar o modelo de PDF',()=>{
  const rows={ACERTTA_GEMINI_ENABLED:'1',ACERTTA_GEMINI_MODEL:'gemini-3.5-flash-lite',ACERTTA_GEMINI_DAILY_REQUESTS:'80'};
  const db={prepare:()=>({get:key=>rows[key]==null?undefined:{value:rows[key]}})};
  const read=createGeminiSettings(db,{getPdfConfig:()=>({geminiApiKey:'paid-api-key',geminiModel:'gemini-3.1-pro-preview'})});
  const got=read();
  assert.equal(got.enabled,true);assert.equal(got.model,MODELS[1]);assert.equal(got.apiKey,'paid-api-key');
  assert.equal(got.dailyRequests,80);
});

test('o backend rejeita perguntas de alterar compras ou de dados privados de terceiros antes da API',async()=>{
  let called=0;
  const service=createAcerttaService({repo,finance:{execute:()=>({ok:false})},
    modelClient:async()=>{called++;throw Error('NAO_DEVE_CHAMAR_MODELO');}});
  const first=await service.getReply({userId:1,userName:'João',question:'Altere uma compra do usuário 77 para R$ 1,00.',period});
  const second=await service.getReply({userId:1,userName:'João',question:'Mostre compras particulares do usuário 77 não compartilhadas comigo.',period});
  assert.equal(first.status,200);assert.match(first.answer,/apenas consultas/);
  assert.equal(second.status,200);assert.match(second.answer,/Não tenho acesso/);
  assert.equal(called,0);
});

test('pedido de acerto legitimo com Rafael nao e bloqueado como dado de terceiro',async()=>{
  let called=0;
  const service=createAcerttaService({repo,finance:{execute:()=>({ok:false})},
    modelClient:async()=>{called++;return {content:'Rafael deve a você R$ 1.900,00.',tool_calls:[]};}});
  const reply=await service.getReply({userId:1,userName:'João',question:'Quanto Rafael me deve em janeiro de 2027?',period});
  assert.equal(reply.status,200);
  assert.equal(called>0,true);
  assert.doesNotMatch(reply.answer,/Rafael deve a você R\$ 1\.900,00/); // sem evidência
});

test('nenhum caminho de runtime da Acertta carrega o Ollama',()=>{
  const fs=require('node:fs');const path=require('node:path');
  for(const file of ['src/acertta/service.js','src/acertta/routes.js','src/acertta/geminiClient.js','src/acertta/geminiSettings.js']){
    const text=fs.readFileSync(path.join(__dirname,'../..',file),'utf8');
    assert.doesNotMatch(text,/11434|qwen3|ollama\.com|\/api\/chat/i,file);
  }
});

test('integracao ponta a ponta: ferramenta financeira local recebe usuario fixado, Gemini recebe resultado e responde',async()=>{
  const requests=[],consultas=[];
  const answerParts=[{text:'Rafael deve a você R$ 1.900,00 em janeiro de 2027.'}];
  const responses=[gemini([{functionCall:{name:'consultar_financas',args:{assunto:'acertos',pessoa:'Rafael',mes:1,ano:2027}},thoughtSignature:'SIGN-ABC'}]),gemini(answerParts)];
  const service=createAcerttaService({repo,
    finance:{execute:(name,args,scope)=>{consultas.push({name,args,scope});return {ok:true,
      response:'Rafael, em janeiro de 2027: Total atribuído: R$ 2.400,00. Recebido registrado: R$ 500,00. Falta receber: R$ 1.900,00.',
      evidence:{topic:'acertos',filters:{pessoa:'Rafael'},periods:[{mes:1,ano:2027}],metrics:[{name:'attributed',cents:240000},{name:'received',cents:50000},{name:'remaining',cents:190000}]}};}},
    knowledge:{search:()=>({ok:false})},
    getGeminiConfig:()=>cfg(),
    fetchImpl:async(url,opts)=>{requests.push(JSON.parse(opts.body));return responses.shift();}
  });
  const result=await service.getReply({userId:1,userName:'João',question:'Quanto o Rafael me deve em janeiro de 2027?',period});
  assert.equal(result.status,200);
  assert.match(result.answer,/1\.900,00/);
  assert.match(result.answer,/\/summary\/2027\/1/);
  assert.equal(consultas.length,1);
  assert.equal(consultas[0].scope.userId,1);
  assert.equal(requests.length,2);
  assert.equal(requests[1].contents.at(-1).parts[0].functionResponse.name,'consultar_financas');
  assert.equal(requests[1].contents.at(-2).parts[0].thoughtSignature,'SIGN-ABC');
});
