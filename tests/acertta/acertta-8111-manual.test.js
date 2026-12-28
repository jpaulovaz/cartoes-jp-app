'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createKnowledgeSearch}=require('../../src/acertta/knowledge');
const {createAcerttaService}=require('../../src/acertta/service');
const {domainModelMock}=require('./helpers/domain-model-mock');
const base=path.resolve(__dirname,'../..');
const ctx={period:{month:1,year:2027},userId:1,isAdmin:false};

test('o manual ativo ensina que o campo valor total nao aceita o valor da parcela',()=>{
  const r=createKnowledgeSearch().search('Como faço para cadastrar uma compra parcelada?',ctx);
  assert.equal(r.ok,true);
  assert.equal(r.sourceIds[0],'cadastro-parcelamento-valor-total-8111');
  assert.match(r.response,/Valor total \(R\$\).*R\$ 1\.000,00/);
  assert.match(r.response,/Parcelas = 10/);
  assert.match(r.response,/R\$ 100,00/);
  assert.match(r.response,/NÃO o valor de uma parcela/i);
  assert.ok(r.references.some(x=>x.href==='/month/2027/1'));
});

test('indice do manual distingue divisao de compra entre pessoas de parcelamento',()=>{
  const r=createKnowledgeSearch().search('Qual a diferença entre rateio e parcelamento?',ctx);
  assert.equal(r.ok,true);
  assert.match(r.response,/divisão de uma compra entre pessoas/i);
  assert.match(r.response,/NAO e parcelamento/i);
});

test('Gemini recebe orientacao de valor total, vocabulario simples e fonte verificada',async()=>{
  const seen=[];
  const repo={createConversation:()=> 'own',appendExchange:()=>true};
  const service=createAcerttaService({
    repo,finance:{execute:()=>{throw Error('Uma pergunta sobre cadastro nao precisa consultar finanças');}},
    knowledge:createKnowledgeSearch(),
    modelClient:domainModelMock(async (_url,opts)=>{
      const payload=JSON.parse(opts.body);seen.push(payload);
      return {ok:true,json:async()=>({message:{role:'assistant',content:'No aplicativo no celular, toque em + e informe o valor total de R$ 1.000,00 e 10 parcelas de R$ 100,00.'}})};
    })
  });
  const out=await service.getReply({userId:1,userName:'Pessoa',question:'Como faço para cadastrar uma compra parcelada?',period:ctx.period});
  assert.equal(out.status,200);
  assert.ok(seen.length>0);
  const prompt=seen[0].messages.find(x=>x.role==='system').content;
  assert.match(prompt,/o campo "Valor total \(R\$\)" recebe o PRECO TOTAL/i);
  assert.match(prompt,/aplicativo no celular/);
  assert.match(prompt,/divisao da compra entre pessoas/);
  assert.match(seen[0].messages.map(x=>x.content).join('\n'),/Manual verificado/);
  assert.match(out.answer,/R\$ 1\.000,00/);
});

test('documentacao do Gemini e fonte de verdade tecnica acompanham a regra existente',()=>{
  const manual=fs.readFileSync(path.join(base,'docs/acertta/conhecimento/MANUAL_FUNCIONAL_8.11.1.md'),'utf8');
  const html=fs.readFileSync(path.join(base,'views/partials/manual-purchase-desktop.ejs'),'utf8');
  const phone=fs.readFileSync(path.join(base,'views/partials/mobile-global-purchase.ejs'),'utf8');
  const server=fs.readFileSync(path.join(base,'server.runtime.js'),'utf8');
  assert.match(manual,/R\$ 1\.000,00/);
  assert.match(manual,/R\$ 100,00/);
  assert.match(html,/Valor total \(R\$\)/);
  assert.match(phone,/Valor total \(R\$\)/);
  assert.match(server,/const installmentValue = Math\.floor\(totalCents \/ numInstallments\)/);
  assert.match(server,/const remainder = totalCents % numInstallments/);
  assert.match(server,/\(i === numInstallments - 1\) \? installmentValue \+ remainder/);
});
