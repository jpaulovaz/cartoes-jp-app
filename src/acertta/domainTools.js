'use strict';
const {money,selectByName}=require('./finance');
const {createDomainRepository}=require('./domainRepository');
const {createFinanceControlService}=require('../services/financeControl.service');
const LABEL=p=>`${String(p.mes).padStart(2,'0')}/${p.ano}`;
const safe=(s,max=90)=>String(s??'').replace(/[\x00-\x1F]/g,' ').trim().slice(0,max);
const validMonth=(m,y)=>Number.isInteger(m)&&m>=1&&m<=12&&Number.isInteger(y)&&y>=2000&&y<=2100;
const fail=message=>({ok:false,response:message,references:[]});
const route=(label,href)=>[{label,href}];
const defs=[
  {name:'pesquisar_compras',description:'Pesquisar e resumir COMPRAS autorizadas, filtrando por participante da divisão da compra, descrição, cartão, categoria, período e parcelamento. Para "compras dele" use pessoa; nunca use compras gerais como se fossem de outra pessoa. Para "dessas dez, quais parceladas?" use escopo recentes, limite 10 e somente_parceladas verdadeiro. Valores integrais e partes atribuídas às pessoas são diferentes.',properties:{pessoa:{type:'string'},descricao:{type:'string'},categoria:{type:'string'},cartao:{type:'string'},escopo:{type:'string',enum:['mes','intervalo','recentes']},mes:{type:'integer'},ano:{type:'integer'},inicio_mes:{type:'integer'},inicio_ano:{type:'integer'},fim_mes:{type:'integer'},fim_ano:{type:'integer'},limite:{type:'integer'},ordenacao:{type:'string',enum:['recentes','maior_valor','menor_valor']},atribuicao:{type:'string',enum:['todas','com_rateio','sem_rateio']},somente_parceladas:{type:'boolean'}}},
  {name:'consultar_controle_financeiro',description:'Consultar recebimentos e despesas fixas/variáveis registrados no Controle Financeiro; totais, pendências, valores pagos, datas e pausas. Usa o mesmo serviço da tela, não confundir com faturas de cartões.',properties:{acao:{type:'string',enum:['resumo','recebimentos','fixas','variaveis','pendentes','pagos']},mes:{type:'integer'},ano:{type:'integer'},limite:{type:'integer'}}},
  {name:'consultar_cartoes',description:'Consultar nomes dos cartões LOCAIS do usuário e seus dias de fechamento e vencimento (dias do mês). Para valores de faturas use consultar_financas assunto faturas.',properties:{cartao:{type:'string'},incluir_inativos:{type:'boolean'}}},
  {name:'consultar_rede',description:'Consultar pessoas cadastradas na rede do usuário sem dados privados, incluindo nomes e estado do cadastro. Para valores de acertos use consultar_financas acertos.',properties:{pessoa:{type:'string'}}},
  {name:'consultar_contas_bancarias',description:'Consultar saldo informado pela Pluggy e extrato de contas bancárias habilitadas do próprio usuário. Saldo é fotografia da última sincronização, não saldo bancário confirmado em tempo real. Exclui contas de terceiros.',properties:{acao:{type:'string',enum:['saldos','extrato']},conta:{type:'string'},mes:{type:'integer'},ano:{type:'integer'},limite:{type:'integer'}}},
  {name:'consultar_open_finance',description:'Consultar instituições conectadas, estado das conexões e últimas sincronizações Pluggy da conta autenticada, sem revelar credenciais nem identificadores remotos.',properties:{acao:{type:'string',enum:['instituicoes','sincronizacoes']},instituicao:{type:'string'},limite:{type:'integer'}}},
  {name:'consultar_notificacoes',description:'Consultar títulos, datas e quantidade de alertas/notificações da conta autenticada; não marca como lidas nem exclui registros.',properties:{somente_nao_lidas:{type:'boolean'},limite:{type:'integer'}}},
  {name:'consultar_importacoes',description:'Consultar histórico de importações de faturas na conta autenticada, com mês, cartão, data e quantidade de compras, sem abrir ou reenviar PDFs.',properties:{limite:{type:'integer'}}}
];
const definitions=defs.map(f=>({type:'function',function:{name:f.name,description:f.description,parameters:{type:'object',properties:f.properties,additionalProperties:false}}}));
const allowed=new Map(defs.map(f=>[f.name,Object.keys(f.properties)]));
const checkLimit=(v,defaultVal=12,max=30)=>v===undefined?defaultVal:(Number.isInteger(v)&&v>=1&&v<=max?v:null);
function createDomainTools({db,repository,financeControl}={}){
  const repo=repository||createDomainRepository(db);
  const finance=financeControl||(db?createFinanceControlService({db}):null);
  function execute(name,args,context){
    if(!allowed.has(name))return fail('Ferramenta não autorizada.');
    if(!Number.isSafeInteger(context?.userId)||context.userId<1)return fail('Sessão não autorizada.');
    if(!args||typeof args!=='object'||Array.isArray(args)||Object.keys(args).some(k=>!allowed.get(name).includes(k)))return fail('Parâmetros não autorizados.');
    const spec=defs.find(f=>f.name===name);
    if(Object.entries(args).some(([k,v])=>v!==undefined && (
      spec.properties[k].type==='string'&& (typeof v!=='string'||v.length>90) ||
      spec.properties[k].type==='integer'&&(!Number.isInteger(v)) ||
      spec.properties[k].type==='boolean'&&typeof v!=='boolean' ||
      spec.properties[k].enum&&!spec.properties[k].enum.includes(v)
    )))return fail('Filtro com tipo ou valor inválido.');
    const limit=checkLimit(args.limite);
    if(limit===null)return fail('O limite deve ficar entre 1 e 30 registros.');
    const fallback=context.continuationPeriod||context.implicitPeriod||{mes:context.period?.month,ano:context.period?.year};
    const current={mes:args.mes===undefined?fallback.mes:args.mes,ano:args.ano===undefined?fallback.ano:args.ano};
    const periodRequested=args.mes!==undefined||args.ano!==undefined;
    if(periodRequested&&(args.mes===undefined||args.ano===undefined))return fail('Informe mês e ano juntos.');
    if(['pesquisar_compras','consultar_controle_financeiro','consultar_contas_bancarias'].includes(name)&&!validMonth(current.mes,current.ano))return fail('Mês e ano inválidos.');
    try {
      if(name==='pesquisar_compras'){
        const scope=args.escopo|| (args.pessoa?'mes':'recentes');
        const start=scope==='intervalo'?{mes:args.inicio_mes,ano:args.inicio_ano}:current;
        const end=scope==='intervalo'?{mes:args.fim_mes,ano:args.fim_ano}:current;
        if(scope==='intervalo'&&(!validMonth(start.mes,start.ano)||!validMonth(end.mes,end.ano)))return fail('Informe início e fim completos e válidos.');
        if(scope==='recentes'&&['inicio_mes','inicio_ano','fim_mes','fim_ano','mes','ano'].some(k=>args[k]!==undefined))return fail('Compras recentes abrangem todos os meses; não combine escopo recente com datas.');
        if(scope==='mes'&&['inicio_mes','inicio_ano','fim_mes','fim_ano'].some(k=>args[k]!==undefined))return fail('Para múltiplos meses, use escopo intervalo.');
        const cost=scope==='recentes'?2:(end.ano-start.ano)*12+end.mes-start.mes+1;
        if(cost<1||cost>24)return fail('Pesquise no máximo 24 meses por consulta.');
        if(context.budget&&context.budget.remaining<cost)return fail('Limite de meses para esta pergunta atingido.');
        if(context.budget)context.budget.remaining-=cost;
        const person=args.pessoa?repo.person(context.userId,args.pessoa):null;
        if(person&&!person.id)return {ok:true,response:person.candidates?.length?`Mais de uma pessoa na sua rede corresponde a esse nome: ${person.candidates.join(', ')}. Indique qual deseja consultar.`:`Não encontrei ${safe(args.pessoa)} na sua rede cadastrada.`,evidence:{topic:'pesquisa_compras',filters:{pessoa:safe(args.pessoa)},periods:scope==='recentes'?[]:[start],resolved:false},references:[]};
        const opts={scope,start,end,personId:person?.id||0,descricao:args.descricao||'',cartao:args.cartao||'',categoria:args.categoria||'',ordenacao:args.ordenacao||'recentes',atribuicao:args.atribuicao||'todas',limite:limit,somente_parceladas:args.somente_parceladas===true};
        const data=repo.searchPurchases(context.userId,opts);
        const label=scope==='recentes'?'sem restringir o mês':scope==='mes'?LABEL(start):`${LABEL(start)} a ${LABEL(end)}`;
        const mention=person?` relacionadas às compras divididas com ${person.name}`:' da sua conta';
        const count=Number(data.summary?.count||0);
        const visible=data.rows.slice(0,limit);
        const printed=visible.map(r=>`- ${safe(r.description,110)} · ${safe(r.card_name,90)} · ${String(r.txn_date||'Data não informada').slice(0,10)}: integral ${money(r.amount_cents)}, sua parte ${money(r.self_cents)}${person?`, parte de ${person.name}: ${money(r.participant_cents)}`:''}${Number(r.has_installments)?', parcelamento vinculado':''} (${LABEL({mes:r.month,ano:r.year})})`).join('\n');
        const suffix=args.somente_parceladas?`De ${data.selectedCount} compras recentes selecionadas, ${visible.length} têm vínculo explícito de parcelamento. A seleção foi feita ANTES de filtrar parcelas.`:`Encontradas ${count} compras no filtro; ${visible.length} exibidas. Valor integral de todas as compras do filtro: ${money(data.summary.integral)}. Sua parte registrada: ${money(data.summary.personal)}.${person?` Parte atribuída a ${person.name}: ${money(data.summary.attributed)}.`:''}`;
        return {ok:true,response:`Compras${mention} (${label}):\n${printed||'Nenhuma compra corresponde a esses filtros.'}\n${suffix}\nDatas são da compra; mês entre parênteses é o da fatura. Dividir o valor entre pessoas é diferente de parcelar uma compra.`,
          evidence:{topic:'pesquisa_compras',filters:{pessoa:person?.name||'',descricao:args.descricao||'',cartao:args.cartao||'',categoria:args.categoria||''},periods:scope==='recentes'?[]:[start,end],scope,selectedLimit:limit,subset:args.somente_parceladas===true,count,metrics:args.somente_parceladas?[]:[{name:'integral',cents:Number(data.summary.integral)},{name:'self',cents:Number(data.summary.personal)},{name:'participant',cents:Number(data.summary.attributed)}]},references:route('Compras',`/month/${end.ano}/${end.mes}`)};
      }
      if(name==='consultar_controle_financeiro'){
        if(!finance||typeof finance.monthView!=='function')return fail('Controle Financeiro indisponível.');
        const view=finance.monthView(context.userId,current.ano,current.mes);
        const types={recebimentos:'receipts',fixas:'fixed',variaveis:'variables'};
        const action=args.acao||'resumo';
        if(!['resumo',...Object.keys(types),'pendentes','pagos'].includes(action))return fail('Consulta não reconhecida.');
        const totals=view.summary;
        const overview=`Controle Financeiro em ${LABEL(current)} (${view.isClosed?'mês fechado':'mês aberto'}):\n`+
          `Recebimentos registrados: ${money(totals.receipts.total)} (${totals.receipts.count}).\n`+
          `Despesas fixas: ${money(totals.fixed.total)}, pagas ${money(totals.fixed.paid)}, pendentes ${money(totals.fixed.pending)}.\n`+
          `Despesas variáveis: ${money(totals.variables.total)}, pagas ${money(totals.variables.paid)}, pendentes ${money(totals.variables.pending)}.`;
        let items=[];
        if(types[action])items=view[types[action]]||[];
        else if(action==='pendentes'||action==='pagos')items=[...(view.fixed||[]),...(view.variables||[])].filter(r=>action==='pagos'?!!r.paid_at:!r.paid_at&&!r.paused);
        const visible=items.slice(0,limit);
        const details=visible.map(r=>`- ${safe(r.description)}: ${money(r.amount_cents)} · ${safe(r.event_date,12)}${r.paused?' (pausada)':r.paid_at?' (pagamento registrado)':' (pendente)'}`).join('\n');
        return {ok:true,response:`${overview}${action==='resumo'?'':`\n${action}: ${items.length} registro(s), até ${limit} exibidos.\n${details||'Nenhum registro.'}`}\nRecebimento cadastrado não equivale a transferência bancária comprovada.`,evidence:{topic:'controle_financeiro',filters:{acao:action},periods:[current],metrics:[{name:'receipts',cents:totals.receipts.total},{name:'fixed',cents:totals.fixed.total},{name:'variable',cents:totals.variables.total}]},references:route('Controle Financeiro','/geral')};
      }
      if(name==='consultar_cartoes'){
        const list=repo.cards(context.userId).filter(c=>(args.incluir_inativos===true||Number(c.active)!==0)&&(!args.cartao||safe(c.name).toLowerCase().includes(safe(args.cartao).toLowerCase())));
        return {ok:true,response:list.length?`Cartões locais da sua conta (${list.length}):\n${list.slice(0,30).map(c=>`- ${safe(c.name)}: fechamento dia ${Number(c.close_day)||'não configurado'}, vencimento dia ${Number(c.due_day)||'não configurado'}${Number(c.active)===0?' (inativo)':''}`).join('\n')}\nEsses campos são dias do mês, não datas de compras.`:'Nenhum cartão encontrado na sua conta com esses filtros.',evidence:{topic:'cartoes',filters:{cartao:args.cartao||''},count:list.length},references:route('Cartões','/cards-overview')};
      }
      if(name==='consultar_rede'){
        const list=repo.listPeople(context.userId).filter(p=>!args.pessoa||safe(p.name).toLowerCase().includes(safe(args.pessoa).toLowerCase()));
        return {ok:true,response:list.length?`Pessoas cadastradas na sua rede (${list.length}):\n${list.slice(0,25).map(p=>`- ${safe(p.name)}${p.profile_kind==='self'?' (seu perfil)':''}`).join('\n')}\nEsta consulta não revela contas privadas, telefones, PIX nem valores.`:'Nenhuma pessoa encontrada com esse filtro.',evidence:{topic:'rede',filters:{pessoa:args.pessoa||''},count:list.length},references:route('Minha Rede','/people')};
      }
      if(name==='consultar_contas_bancarias'){
        const accounts=repo.bankAccounts(context.userId);
        if(!accounts)return fail('Contas bancárias ainda não disponíveis nesta instalação.');
        const label=a=>`${safe(a.institution_name)} · ${safe(a.marketing_name||a.name)||'Conta'}${a.number_last4?` · final ${safe(a.number_last4,4)}`:''}`;
        const matches=args.conta?accounts.filter(a=>label(a).toLowerCase().includes(safe(args.conta).toLowerCase())):accounts;
        if(args.conta&&matches.length>1&&args.acao==='extrato')return fail('Há mais de uma conta correspondente. Informe instituição e final da conta para consultar o extrato correto.');
        if(args.acao==='extrato'){
          if(matches.length!==1)return fail('Selecione uma conta bancária habilitada para consultar seu extrato.');
          const start=`${current.ano}-${String(current.mes).padStart(2,'0')}-01`;
          const next=new Date(Date.UTC(current.ano,current.mes,1));
          const end=`${next.getUTCFullYear()}-${String(next.getUTCMonth()+1).padStart(2,'0')}-01`;
          const list=repo.bankTransactions(context.userId,matches[0],start,end,limit);
          if(!list)return fail('Extrato bancário indisponível nesta instalação.');
          return {ok:true,response:`Movimentações importadas da ${label(matches[0])}, ${LABEL(current)} (até ${limit}):\n${list.map(r=>`- ${safe(r.transaction_date,25)} · ${safe(r.description)}: ${r.currency_code==='BRL'?money(r.amount_cents):`valor ${Number(r.amount_cents)/100} ${safe(r.currency_code,8)}`} (${safe(r.type||r.status)}${r.is_self_transfer?', transferência própria':''}${r.is_credit_card_payment?', pagamento de cartão':''})`).join('\n')||'Nenhuma movimentação importada.'}\nOs sinais e os status são os registrados pela instituição via Open Finance; não representam validação bancária em tempo real.`,evidence:{topic:'extrato_bancario',filters:{conta:label(matches[0])},periods:[current],count:list.length},references:route('Conta Bancária','/bank-account')};
        }
        if(args.acao && args.acao!=='saldos')return fail('Operação bancária não autorizada.');
        const brl=matches.filter(a=>a.currency_code==='BRL' && a.balance_cents!==null && a.balance_cents!==undefined && Number.isSafeInteger(Number(a.balance_cents)));
        const total=brl.length>0 && brl.length===matches.length?brl.reduce((s,a)=>s+Number(a.balance_cents),0):null;
        return {ok:true,response:`Contas bancárias habilitadas (${matches.length}):\n${matches.map(a=>`- ${label(a)}: ${a.balance_cents==null?'saldo indisponível':a.currency_code==='BRL'?money(a.balance_cents):'valor em moeda não suportada'}; última atualização ${safe(a.last_success_at,30)||'não informada'}`).join('\n')||'Nenhuma conta habilitada.'}${total!==null?`\nSoma dos saldos registrados em BRL: ${money(total)}.`:''}\nOs saldos podem estar desatualizados e não incluem contas desabilitadas.`,evidence:{topic:'contas_bancarias',filters:{conta:args.conta||''},metrics:total!==null?[{name:'balance_snapshot',cents:total}]:[]},references:route('Conta Bancária','/bank-account')};
      }
      if(name==='consultar_open_finance'){
        const list=repo.pluggyItems(context.userId);
        if(!list)return fail('Integração Open Finance indisponível.');
        const matches=args.instituicao?list.filter(r=>`${r.institution_name} ${r.connector_name} ${r.label}`.toLowerCase().includes(safe(args.instituicao).toLowerCase())):list;
        const action=args.acao||'instituicoes';
        if(action==='sincronizacoes'){
          if(matches.length!==1)return fail('Para ver sincronizações, informe uma instituição única da sua conta.');
          const runs=repo.pluggyRuns(context.userId,matches[0].item_id,limit);
          return {ok:true,response:`Últimas sincronizações de ${safe(matches[0].institution_name||matches[0].label)}:\n${(runs||[]).map(r=>`- ${safe(r.started_at,28)}: ${safe(r.status,32)}; transações recebidas ${Number(r.transactions_count)||0}; código ${safe(r.error_code||'nenhum',36)}`).join('\n')||'Nenhuma execução registrada.'}`,evidence:{topic:'sincronizacoes',filters:{instituicao:safe(matches[0].institution_name)},count:(runs||[]).length},references:route('Open Finance','/pluggy')};
        }
        if(action!=='instituicoes')return fail('Operação Open Finance não autorizada.');
        return {ok:true,response:`Instituições conectadas (${matches.length}):\n${matches.map(r=>`- ${safe(r.institution_name||r.label)}: status ${safe(r.remote_status)}, última sincronização bem-sucedida ${safe(r.last_success_at,28)||'não registrada'}; execução ${safe(r.execution_status)}`).join('\n')||'Nenhuma instituição encontrada.'}\nConexões podem exigir atenção; nenhum dado foi atualizado por esta consulta.`,evidence:{topic:'open_finance',filters:{instituicao:args.instituicao||''},count:matches.length},references:route('Open Finance','/pluggy')};
      }
      if(name==='consultar_notificacoes'){
        const list=repo.notifications(context.userId,args.somente_nao_lidas===true,limit);
        if(!list)return fail('Notificações indisponíveis.');
        return {ok:true,response:`Notificações da sua conta (${list.length} recentes${args.somente_nao_lidas?', apenas não lidas':''}):\n${list.map(r=>`- ${safe(r.created_at,28)} · ${safe(r.title,120)} (${Number(r.is_read)?'lida':'não lida'})`).join('\n')||'Nenhuma notificação encontrada.'}\nA consulta não altera o estado das notificações.`,evidence:{topic:'notificacoes',count:list.length},references:[]};
      }
      if(name==='consultar_importacoes'){
        const list=repo.imports(context.userId,limit);
        if(!list)return fail('Histórico de importações indisponível.');
        return {ok:true,response:`Últimas importações de faturas (${list.length}):\n${list.map(r=>`- ${LABEL({mes:r.month,ano:r.year})} · ${safe(r.card_name)} · ${Number(r.purchase_count)} compras importadas · ${safe(r.created_at,28)}`).join('\n')||'Nenhuma importação registrada.'}\nNão foram consultados arquivos PDF nem realizadas importações.`,evidence:{topic:'importacoes',count:list.length},references:route('Importar','/import')};
      }
      return fail('Consulta de domínio não disponível.');
    }catch(error){
      console.warn('[acertta] Consulta de domínio indisponível:',safe(error?.code||error?.message||'ERROR',60));
      return fail('Não foi possível consultar essa área com segurança neste momento.');
    }
  }
  return {execute,definitions};
}
module.exports={createDomainTools,definitions};
