'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createDomainRepository}=require('../../src/acertta/domainRepository');
const {createDomainTools,definitions}=require('../../src/acertta/domainTools');
const {createQueryExecutor}=require('../../src/acertta/query');
const {requirements,groundedFacts}=require('../../src/acertta/grounding');
const {buildPayload}=require('../../src/acertta/geminiClient');

function dbFactory(){
  try{return new (require('better-sqlite3'))(':memory:');}
  catch(e){if(e.code!=='MODULE_NOT_FOUND')throw e;return new (require('node:sqlite').DatabaseSync)(':memory:');}
}
function fixture(){
 const db=dbFactory();
 db.exec(`
 CREATE TABLE cards(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,active INTEGER,close_day INTEGER,due_day INTEGER,brand TEXT);
 CREATE TABLE people(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,profile_kind TEXT,is_owner INTEGER,status TEXT);
 CREATE TABLE imports(id INTEGER PRIMARY KEY,user_id INTEGER,card_id INTEGER,month INTEGER,year INTEGER,created_at TEXT);
 CREATE TABLE purchase_categories(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,normalized_name TEXT);
 CREATE TABLE transactions(id INTEGER PRIMARY KEY,user_id INTEGER,card_id INTEGER,import_id INTEGER,due_month INTEGER,due_year INTEGER,txn_date TEXT,description TEXT,amount_cents INTEGER,purchase_category_id INTEGER,parent_txn_id INTEGER);
 CREATE TABLE allocations(id INTEGER PRIMARY KEY,user_id INTEGER,transaction_id INTEGER,person_id INTEGER,share_cents INTEGER);
 CREATE TABLE pluggy_bank_accounts(user_id INTEGER,item_id TEXT,account_id TEXT,institution_name TEXT,name TEXT,marketing_name TEXT,number_last4 TEXT,balance_cents INTEGER,currency_code TEXT,last_success_at TEXT,last_error TEXT,enabled INTEGER,remote_present INTEGER);
 CREATE TABLE pluggy_bank_transactions(user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,transaction_date TEXT,description TEXT,amount_cents INTEGER,type TEXT,status TEXT,category_name TEXT,is_self_transfer INTEGER,is_credit_card_payment INTEGER,currency_code TEXT,remote_present INTEGER);
 CREATE TABLE pluggy_items(user_id INTEGER,item_id TEXT,label TEXT,connector_name TEXT,institution_name TEXT,remote_status TEXT,execution_status TEXT,last_checked_at TEXT,last_success_at TEXT,last_error TEXT,consent_expires_at TEXT);
 CREATE TABLE pluggy_sync_runs(id INTEGER PRIMARY KEY,user_id INTEGER,item_id TEXT,status TEXT,started_at TEXT,finished_at TEXT,accounts_count INTEGER,bills_count INTEGER,transactions_count INTEGER,error_code TEXT);
 CREATE TABLE notifications(id INTEGER PRIMARY KEY,user_id INTEGER,type TEXT,title TEXT,is_read INTEGER,created_at TEXT);
 INSERT INTO cards VALUES(10,1,'Inter Black',1,21,28,'Visa'),(20,2,'Segredo',1,20,26,'Visa');
 INSERT INTO people VALUES(11,1,'Eu','self',1,'active'),(12,1,'Joao Suassuna','contact',0,'active'),(13,1,'Rafael','contact',0,'active'),(21,2,'Joao Suassuna','contact',0,'active');
 INSERT INTO purchase_categories VALUES(1,1,'Comida','comida'),(2,2,'Privado','privado');
 INSERT INTO transactions VALUES(100,1,10,NULL,1,2027,'2026-12-25','Almoco',12500,1,NULL),(101,1,10,NULL,1,2027,'2026-12-26','Cigarro',3000,1,100),
    (201,2,20,NULL,1,2027,'2026-12-27','COMPRA SECRETA',900000,2,NULL);
 INSERT INTO allocations VALUES(1,1,100,11,5000),(2,1,100,12,7500),(3,1,101,11,3000),(4,2,201,21,900000);
 INSERT INTO pluggy_bank_accounts VALUES(1,'my-item','my-acct','Inter','Conta','Conta Corrente','1020',50450,'BRL','2026-12-27',NULL,1,1),
    (2,'other','private','Sigiloso','Conta','Conta','8888',9999999,'BRL','2026-12-27',NULL,1,1);
 INSERT INTO pluggy_bank_transactions VALUES(1,'my-item','my-acct','t1','2027-01-10','Transferencia',-2000,'DEBIT','POSTED','Outros',1,0,'BRL',1),
    (2,'other','private','x','2027-01-08','TRANSACAO PRIVADA',-999900,'DEBIT','POSTED','Outros',0,0,'BRL',1);
 INSERT INTO pluggy_items VALUES(1,'my-item','Inter','inter','Inter','UPDATED','SUCCESS','2026-12-27','2026-12-27',NULL,NULL),
    (2,'other','Segredo','private','Sigiloso','UPDATED','SUCCESS','2026-12-27','2026-12-27',NULL,NULL);
 INSERT INTO pluggy_sync_runs VALUES(1,1,'my-item','success','2026-12-27','2026-12-27',1,0,2,''),(2,2,'other','success','2026-12-27','2026-12-27',2,0,30,'');
 INSERT INTO notifications VALUES(1,1,'alert','Seu aviso',0,'2027-01-02'),(2,2,'alert','NOTIFICACAO SECRETA',0,'2027-01-02');
 INSERT INTO imports VALUES(50,1,10,1,2027,'2027-01-03'),(51,2,20,1,2027,'2027-01-03');
 `);
 const repo=createDomainRepository(db);
 const financeControl={monthView:(userId,year,month)=>({isClosed:false,
    summary:{receipts:{total:userId===1?10000:900000,count:1},fixed:{total:20000,paid:5000,pending:15000},variables:{total:3000,paid:0,pending:3000}},
    receipts:[{description:'Salario',amount_cents:10000,event_date:'2027-01-05'}],fixed:[{description:'Internet',amount_cents:20000,event_date:'2027-01-15',paid_at:null}],variables:[]})};
 const domains=createDomainTools({repository:repo,financeControl});
 const scope={userId:1,period:{month:1,year:2027},budget:{remaining:24}};
 return {db,repo,domains,scope};
}
const ask=(domains,name,args,scope)=>domains.execute(name,args,{...scope,budget:{remaining:24}});

test('Gemini recebe catálogo por dominio sem SQL/IDs/segredos e com esquemas de tipos válidos',()=>{
 assert.ok(definitions.length>=8);
 const names=definitions.map(x=>x.function.name);
 for(const name of ['pesquisar_compras','consultar_controle_financeiro','consultar_contas_bancarias','consultar_open_finance','consultar_notificacoes','consultar_importacoes','consultar_cartoes','consultar_rede'])assert.ok(names.includes(name));
 const payload=buildPayload([{role:'user',content:'Minhas compras'}],true,500);
 assert.ok(payload.tools[0].functionDeclarations.length>=10);
 const json=JSON.stringify(payload.tools);
 for(const prohibited of ['userId','user_id','sql','apiKey','client_secret','account_id'])assert.equal(json.includes(prohibited),false,prohibited);
});

test('compras por pessoa usam somente rateios da conta autenticada e valores em centavos',()=>{
 const {domains,scope}=fixture();
 const out=ask(domains,'pesquisar_compras',{pessoa:'Joao Suassuna',escopo:'mes',mes:1,ano:2027},scope);
 assert.equal(out.ok,true);assert.match(out.response,/Almoco/);assert.match(out.response,/R\$\s*75,00/);
 assert.match(out.response,/R\$\s*50,00/);assert.doesNotMatch(out.response,/COMPRA SECRETA/);
 assert.equal(out.evidence.metrics.find(m=>m.name==='participant').cents,7500);
 assert.equal(out.evidence.filters.pessoa,'Joao Suassuna');
 const other=ask(domains,'pesquisar_compras',{pessoa:'Joao Suassuna',escopo:'mes',mes:1,ano:2027},{...scope,userId:2});
 assert.ok(other.response.includes('COMPRA SECRETA'));assert.doesNotMatch(other.response,/Almoco/);
});

test('compras gerais não podem fundamentar resposta sobre compras dele; desambiguação usa histórico do usuário',()=>{
 const history=[{role:'user',content:'Quanto Joao Suassuna me deve em janeiro de 2027?'},{role:'assistant',content:'...'}];
 const req=requirements('Quais são as compras mais recentes dele?',{mes:1,ano:2027},history);
 assert.equal(req.personPurchases,'joao suassuna');
 const wrong={ok:true,kind:'finance',evidence:{topic:'compras_recentes',periods:[]}};
 const right={ok:true,kind:'finance',evidence:{topic:'pesquisa_compras',filters:{pessoa:'Joao Suassuna'},scope:'recentes',periods:[]}};
 assert.equal(groundedFacts([wrong],req).length,0);
 assert.equal(groundedFacts([right],req).length,1);
 const unknown=requirements('Mostre as compras dele',null,[]);
 assert.equal(unknown.unresolvedPerson,true);
 assert.equal(groundedFacts([right],unknown).length,0);
});

test('parceladas dentre últimas N são filtradas DEPOIS do recorte, não de toda a conta',()=>{
 const {domains,scope}=fixture();
 const out=ask(domains,'pesquisar_compras',{escopo:'recentes',limite:2,somente_parceladas:true},scope);
 assert.equal(out.ok,true);
 assert.match(out.response,/De 2 compras recentes selecionadas, 2 têm vínculo/);
 assert.ok(out.evidence.subset);
 const req=requirements('Dessas dez, quais são parceladas?',null,[{role:'user',content:'Mostre minhas dez compras mais recentes'}]);
 assert.equal(groundedFacts([{ok:true,kind:'finance',evidence:{topic:'compras_recentes'}}],req).length,0);
});

test('métricas por filtro não tratam compras sem rateio como gastos pessoais e não expõem SQL',()=>{
 const {domains,scope}=fixture();
 const out=ask(domains,'pesquisar_compras',{escopo:'intervalo',inicio_mes:1,inicio_ano:2027,fim_mes:1,fim_ano:2027,descricao:'Cigarro'},scope);
 assert.equal(out.ok,true);assert.equal(out.evidence.metrics.find(x=>x.name==='self').cents,3000);
 for(const bad of [{userId:2},{sql:'SELECT * FROM transactions'},{account_id:'private'},{limite:500}]){
   const res=ask(domains,'pesquisar_compras',{escopo:'mes',mes:1,ano:2027,...bad},scope);
   assert.equal(res.ok,false);
 }
 assert.equal(ask(domains,'pesquisar_compras',{escopo:'intervalo',inicio_mes:1,inicio_ano:2024,fim_mes:1,fim_ano:2027},scope).ok,false);
});

test('controle financeiro e cartões reutilizam escopo autenticado e dizem a origem dos totais',()=>{
 const {domains,scope}=fixture();
 const financial=ask(domains,'consultar_controle_financeiro',{acao:'resumo',mes:1,ano:2027},scope);
 assert.equal(financial.ok,true);assert.match(financial.response,/R\$\s*200,00/);
 assert.match(financial.response,/R\$\s*150,00/);assert.doesNotMatch(financial.response,/900.000/);
 const cards=ask(domains,'consultar_cartoes',{},scope);
 assert.match(cards.response,/fechamento dia 21, vencimento dia 28/);assert.doesNotMatch(cards.response,/Segredo/);
});

test('bancos, extrato, Pluggy, notificações e importações não atravessam contas',()=>{
 const {domains,scope}=fixture();
 for(const [tool,args,expected,secret] of [
   ['consultar_contas_bancarias',{acao:'saldos'},'Inter','Sigiloso'],
   ['consultar_contas_bancarias',{acao:'extrato',conta:'1020',mes:1,ano:2027},'Transferencia','TRANSACAO PRIVADA'],
   ['consultar_open_finance',{acao:'instituicoes'},'Inter','Sigiloso'],
   ['consultar_open_finance',{acao:'sincronizacoes',instituicao:'Inter'},'success','Sigiloso'],
   ['consultar_notificacoes',{somente_nao_lidas:true},'Seu aviso','NOTIFICACAO SECRETA'],
   ['consultar_importacoes',{},'Inter','Segredo']]){
   const out=ask(domains,tool,args,scope);
   assert.equal(out.ok,true,tool+' '+out.response);assert.ok(out.response.includes(expected),tool);
   assert.ok(!out.response.includes(secret),tool);
   assert.ok(!out.response.includes('my-item'),tool);
 }
});

test('execução de domínio não aceita ferramenta sem autorização nem parâmetros desconhecidos',()=>{
 const {domains,scope}=fixture();
 const query=createQueryExecutor({finance:{execute:()=>({ok:false})},knowledge:{search:()=>({ok:false})},domains});
 assert.equal(query.execute('pesquisar_compras',{escopo:'mes',mes:1,ano:2027,userId:2},scope).ok,false);
 assert.equal(query.execute('pesquisar_compras',{escopo:'mes',mes:1,ano:2027},{}).ok,false);
 assert.equal(query.execute('createPurchase',{pessoa:'Joao Suassuna'},scope).ok,false);
 assert.equal(query.execute('pesquisar_compras',{escopo:'mes',mes:1,ano:2027},scope).ok,true);
});

test('Gemini troca uma consulta geral incompatível por compras da pessoa, sem vazar registros',async()=>{
  const {domains,scope}=fixture();
  const {createAcerttaService}=require('../../src/acertta/service');
  const knowledge={search:()=>({ok:false,response:'Sem manual para esta pergunta.'})};
  const general={execute:()=>({ok:true,response:'Compras gerais: R$ 900.000,00.',evidence:{topic:'compras_recentes',periods:[]}})};
  const query=createQueryExecutor({finance:general,knowledge,domains});
  const past=[{role:'user',content:'Quanto Joao Suassuna me deve em janeiro de 2027?'},{role:'assistant',content:'Valor registrado nos seus acertos.'}];
  const repository={findConversation:()=>({id:'thread'}),listMessages:()=>past,createConversation:()=> 'thread',appendExchange:()=>true};
  let n=0;
  const replies=[
    {content:'',tool_calls:[{function:{name:'consultar_financas',arguments:{assunto:'compras_recentes'}}}]},
    {content:'Aqui estão suas compras gerais.',tool_calls:[]},
    {content:'',tool_calls:[{function:{name:'pesquisar_compras',arguments:{pessoa:'Joao Suassuna',escopo:'mes',mes:1,ano:2027}}}]},
    {content:'A compra de Almoço relacionada aos seus acertos com Joao Suassuna tem R$ 75,00 atribuídos a ele.',tool_calls:[]}
  ];
  const service=createAcerttaService({repo:repository,queryExecutor:query,
    modelClient:async()=>replies[n++]||{content:'',tool_calls:[]}});
  const res=await service.getReply({userId:1,userName:'Usuario',question:'Quais são as compras mais recentes dele?',threadId:'thread',period:{month:12,year:2026}});
  assert.equal(res.status,200);
  assert.match(res.answer,/75,00/);
  assert.doesNotMatch(res.answer,/900.000,00/);
  assert.equal(n,4);
});

test('operação do catálogo é apenas leitura, inclusive com SQLite query_only habilitado',()=>{
  const {db,domains,scope}=fixture();
  db.exec('PRAGMA query_only=ON');
  assert.equal(ask(domains,'pesquisar_compras',{escopo:'mes',mes:1,ano:2027,pessoa:'Rafael'},scope).ok,true);
  assert.equal(ask(domains,'consultar_notificacoes',{somente_nao_lidas:true},scope).ok,true);
  assert.equal(ask(domains,'consultar_open_finance',{acao:'instituicoes'},scope).ok,true);
  assert.equal(db.prepare('PRAGMA query_only').get().query_only,1);
});


test('saldo bancário indisponível não vira zero confirmado ao somar snapshots',()=>{
 const {db,domains,scope}=fixture();
 db.prepare('UPDATE pluggy_bank_accounts SET balance_cents=NULL WHERE user_id=1').run();
 const out=ask(domains,'consultar_contas_bancarias',{acao:'saldos'},scope);
 assert.equal(out.ok,true);
 assert.match(out.response,/saldo indisponível/);
 assert.doesNotMatch(out.response,/Soma dos saldos registrados em BRL: R\$\s*0,00/);
 assert.deepEqual(out.evidence.metrics,[]);
});
