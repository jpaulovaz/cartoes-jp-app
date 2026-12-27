'use strict';
const {money}=require('./finance');
const {searchTerm}=require('./purchasesRepository');
const label=p=>`${String(p.mes).padStart(2,'0')}/${p.ano}`;
function createPurchaseInsights({purchases}) {
  if(!purchases || typeof purchases.searchPersonal!=='function' || typeof purchases.listRecent!=='function')
    throw new Error('ACERTTA_PURCHASE_REPOSITORY_REQUIRED');
  function execute(name,args,context) {
    if(name==='consultar_compras_recentes') {
      const rows=purchases.listRecent(context.userId);
      return {ok:true, response:rows.length
        ? `As ${rows.length} compras mais recentes registradas na sua conta, por data da compra (sem limitar ao mês exibido):\n${rows.map(r=>`- ${String(r.txn_date||'Data não informada').slice(0,10)} · ${r.description} · ${r.card_name}: ${money(r.amount_cents)} (valor integral)`).join('\n')}\n\nValores integrais; os rateios podem alterar sua parcela. A data da compra não é o mês da fatura.`
        : 'Não há compras registradas na sua conta.',
        evidence:{topic:'compras_recentes',filters:{},metrics:[],periods:rows.length&&Number.isInteger(Number(rows[0].month))&&Number.isInteger(Number(rows[0].year))?[{mes:Number(rows[0].month),ano:Number(rows[0].year)}]:[],count:rows.length}};
    }
    if(name==='consultar_gastos_filtrados') {
      const periods=Array.isArray(args.periodos)&&args.periodos.length?args.periodos:[{mes:args.mes,ano:args.ano}];
      const filters={descricao:String(args.descricao||'').trim(),categoria:String(args.categoria||'').trim(),cartao:String(args.cartao||'').trim()};
      if(!filters.descricao&&!filters.categoria&&!filters.cartao)return {ok:false,response:'Para consultar gastos específicos, informe a descrição, categoria ou cartão.'};
      const result=purchases.searchPersonal(context.userId,periods[0],periods.at(-1),filters);
      const count=Number(result.summary?.matched_count||0);
      const personal=Number(result.summary?.personal_cents||0);
      const integral=Number(result.summary?.integral_cents||0);
      const filterLabel=[filters.descricao&&`descrição contendo “${filters.descricao}”`,filters.categoria&&`categoria “${filters.categoria}”`,filters.cartao&&`cartão “${filters.cartao}”`].filter(Boolean).join(', ');
      const scope=periods.length===1?label(periods[0]):`${label(periods[0])} a ${label(periods.at(-1))}`;
      const lines=count?`\nCompras encontradas: ${count}. Valor integral das compras filtradas: ${money(integral)}.\n${result.rows.map(r=>`- ${r.description} · ${r.card_name}: sua parte ${money(r.self_cents)}, compra inteira ${money(r.amount_cents)} (${label({mes:r.month,ano:r.year})})`).join('\n')}${count>result.rows.length?`\nExibindo ${result.rows.length} compras; os totais incluem todas as ${count}.`:''}`:'';
      return {ok:true,
        response:`Gastos filtrados em ${scope} (${filterLabel}):\n${count?`Valor atribuído ao seu perfil nos rateios: ${money(personal)}.`:`Não encontrei compras com esses filtros na sua conta. Sua parte registrada: ${money(0)}.`}${lines}\n\nSomente rateios do seu perfil entram no valor pessoal. Compras sem atribuição pessoal não são presumidas como suas.`,
        evidence:{topic:'gastos_filtrados',filters:{...filters,descricao:searchTerm(filters.descricao),categoria:searchTerm(filters.categoria)},periods,metrics:[{name:'gastos_pessoais_filtrados',cents:personal},{name:'valor_integral_filtrado',cents:integral}],count}};
    }
    return {ok:false,response:'Consulta não disponível.'};
  }
  return {execute,definitions:[
    {type:'function',function:{name:'consultar_gastos_filtrados',description:'Somar a parte DO USUÁRIO em compras filtradas por descrição, categoria ou cartão, sem confundir com gastos gerais.'}},
    {type:'function',function:{name:'consultar_compras_recentes',description:'Consultar as últimas compras de toda a conta, ordenadas por data de compra, independentemente da competência selecionada.'}}
  ]};
}
module.exports={createPurchaseInsights};
