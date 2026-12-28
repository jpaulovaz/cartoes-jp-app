'use strict';

const {shift,rangeMonths,localToday}=require('./periods');
const {knownRoute}=require('./knowledge');
const {definitions:domainDefinitions}=require('./domainTools');

const FINANCE_TOPICS = Object.freeze({
  faturas:'consultar_faturas', acertos:'consultar_acertos', resumo:'consultar_resumo',
  gastos:'consultar_gastos_pessoais', categorias:'consultar_categorias',
  compras:'consultar_compras', compras_recentes:'consultar_compras_recentes', gastos_filtrados:'consultar_gastos_filtrados', comparativo:'consultar_comparativo',
  compras_historicas:'consultar_compras_historicas', gastos_dia:'consultar_gastos_dia',
  gastos_por_dia:'consultar_gastos_por_dia', media_diaria:'consultar_media_diaria',
  parcelas:'consultar_parcelas_futuras'
});
const FIELDS = new Set(['assunto','mes','ano','pessoa','cartao','descricao','categoria','dia','inicio_mes','inicio_ano','fim_mes','fim_ano','quantos_meses','tipo']);
// Cada assunto so aceita campos que de fato sao utilizados no calculo.
// Rejeitar filtros ignorados evita transformar um total geral em dado especifico.
const COMMON=new Set(['assunto','mes','ano']);
const RANGE=['inicio_mes','inicio_ano','fim_mes','fim_ano','quantos_meses'];
const EXTRAS=Object.freeze({
  faturas:['cartao'],acertos:['pessoa'],resumo:[],gastos:[],categorias:[],
  compras:['descricao'],compras_recentes:[],gastos_filtrados:['descricao','categoria','cartao',...RANGE],
  comparativo:['pessoa','tipo',...RANGE],compras_historicas:['descricao',...RANGE],
  gastos_dia:['dia'],gastos_por_dia:[],media_diaria:[],parcelas:[]
});
const period = (m,y) => (Number.isInteger(m)&&m>=1&&m<=12&&Number.isInteger(y)&&y>=2000&&y<=2100)?{mes:m,ano:y}:null;
const asNumber = n => typeof n==='number'&&Number.isInteger(n)?n:null;
const cleanInput = v => typeof v==='string'?v.trim().slice(0,80):'';
function bad(message) {return {ok:false,response:message,references:[]};}
function createQueryExecutor({finance, knowledge, domains}) {
  if (!finance || typeof finance.execute!=='function') throw new Error('ACERTTA_FINANCE_EXECUTOR_REQUIRED');
  if (!knowledge || typeof knowledge.search!=='function') throw new Error('ACERTTA_KNOWLEDGE_REQUIRED');
  function execute(name, args, context) {
    if (!Number.isSafeInteger(context?.userId) || context.userId<1) return bad('Não foi possível confirmar a identidade da sessão.');
    if (!args || typeof args!=='object' || Array.isArray(args)) return bad('Os parâmetros da consulta não são válidos.');
    if (name==='buscar_manual') {
      if (Object.keys(args).some(key=>key!=='pergunta') || typeof args.pergunta!=='string') return bad('Informe o assunto do manual que deseja consultar.');
      return knowledge.search(args.pergunta,context);
    }
    if(domainDefinitions.some(def=>def.function.name===name)){
      if(!domains || typeof domains.execute!=='function')return bad('Consulta não disponível.');
      return domains.execute(name,args,context);
    }
    if(name!=='consultar_financas' || Object.keys(args).some(key => !FIELDS.has(key))) return bad('Consulta não autorizada.');
    const toolName=Object.prototype.hasOwnProperty.call(FINANCE_TOPICS,args.assunto)?FINANCE_TOPICS[args.assunto]:null;
    if (!toolName) return bad('Tipo de consulta não disponível.');
    const allowed=new Set([...COMMON,...EXTRAS[args.assunto]]);
    if (args.assunto==='compras_recentes' && Object.keys(args).some(key=>key!=='assunto'))
      return bad('Ultimas compras nao recebe periodo: consulta toda a conta por data da compra.');
    if (Object.keys(args).some(key=>!allowed.has(key)))
      return bad('O tipo de consulta escolhido nao aplica um dos filtros pedidos. Escolha uma ferramenta apropriada.');
    if (['pessoa','cartao','descricao','categoria'].some(x=>args[x]!==undefined&&typeof args[x]!=='string')) return bad('Filtro de texto inválido.');
    let chosen = args.mes===undefined && args.ano===undefined
      ? {mes:context.period.month,ano:context.period.year}
      : period(asNumber(args.mes),asNumber(args.ano));
    if (!chosen) return bad('Informe mês e ano válidos para esta consulta.');
    // Se a pessoa falou um mês sem ano após um intervalo explícito, o backend
    // valida o ano implícito pelo contexto, evitando janeiro/2026 após dezembro/2026.
    // O modelo não consegue definir nem modificar esta referência de conversa.
    const implicit=context.implicitPeriod;
    if (implicit && args.mes===implicit.mes && Number.isInteger(implicit.ano)
        && !['consultar_comparativo','consultar_compras_historicas','consultar_compras_recentes'].includes(toolName)) {
      chosen={mes:implicit.mes,ano:implicit.ano};
    }
    if (context.continuationPeriod && !['consultar_comparativo','consultar_compras_historicas','consultar_compras_recentes'].includes(toolName))
      chosen={mes:context.continuationPeriod.mes,ano:context.continuationPeriod.ano};
    const options={mes:chosen.mes,ano:chosen.ano};
    if(args.pessoa!==undefined) options.pessoa=cleanInput(args.pessoa);
    if(args.cartao!==undefined) options.cartao=cleanInput(args.cartao);
    if(args.descricao!==undefined) options.descricao=cleanInput(args.descricao);
    if(args.categoria!==undefined) options.categoria=cleanInput(args.categoria);
    if(args.tipo!==undefined) {
      if(!['gastos','faturas','acertos','categorias','completo'].includes(args.tipo)) return bad('Métrica de comparação não permitida.');
      options.tipo=args.tipo;
    }
    if(args.dia!==undefined){
      if(typeof args.dia!=='string'||!/^20\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/.test(args.dia))return bad('Data informada inválida.');
      const d = new Date(`${args.dia}T00:00:00.000Z`);
      if(Number.isNaN(d.valueOf()) || d.toISOString().slice(0,10)!==args.dia)return bad('Data informada inválida.');
      options.dia=args.dia;
    }
    if(['consultar_comparativo','consultar_compras_historicas','consultar_gastos_filtrados'].includes(toolName) &&
       (args.quantos_meses!==undefined || ['inicio_mes','inicio_ano','fim_mes','fim_ano'].some(k=>args[k]!==undefined))) {
      const count = args.quantos_meses === undefined ? null : asNumber(args.quantos_meses);
      if(args.quantos_meses !== undefined && (count<1 || count>24))return bad('O intervalo deve ter de 1 a 24 meses.');
      const boundaries=['inicio_mes','inicio_ano','fim_mes','fim_ano'].map(k=>args[k]!==undefined);
      if(boundaries.some(Boolean)&&!boundaries.every(Boolean))return bad('Informe o início e o fim completos, com mês e ano.');
      let end=chosen,start=chosen;
      if(boundaries.every(Boolean)){
        start=period(asNumber(args.inicio_mes),asNumber(args.inicio_ano));
        end=period(asNumber(args.fim_mes),asNumber(args.fim_ano));
        if(!start||!end)return bad('Período inicial ou final inválido.');
      } else if(count){
        // "Últimos N meses" é relativo ao calendário local, não ao filtro visual da página.
        const today=localToday(new Date());
        end = args.mes === undefined ? {mes:today.month,ano:today.year}:chosen;
        start=shift(end.mes,end.ano,-count+1);
      } else return bad('Para comparar períodos, informe um intervalo ou a quantidade de meses.');
      const range=rangeMonths(start,end);
      if(range.error||!range.periods?.length)return bad('O intervalo precisa estar em ordem cronológica e ter até 24 meses.');
      options.periodos=range.periods;
      delete options.mes;delete options.ano;
      if(toolName==='consultar_comparativo' && options.tipo==='categorias' && range.periods.length>12) return bad('A comparação por categorias aceita até 12 meses por consulta.');
    }
    if (['consultar_comparativo','consultar_compras_historicas'].includes(toolName) && !options.periodos)
      return bad('Informe um intervalo ou quantidade de meses para a consulta historica.');
    if (toolName==='consultar_parcelas_futuras' || toolName==='consultar_compras_recentes')
      Object.keys(options).forEach(k => delete options[k]);
    if (toolName==='consultar_gastos_filtrados' && !options.descricao && !options.categoria && !options.cartao)
      return bad('Para esse gasto especifico, informe uma descricao, categoria ou cartao.');
    // Nunca aceitar filtros que o calculo solicitado ignora: isso poderia atribuir
    // indevidamente o total geral de gastos a uma compra ou categoria especifica.
    if ((options.descricao && !['consultar_gastos_filtrados','consultar_compras','consultar_compras_historicas'].includes(toolName)) ||
        (options.categoria && toolName!=='consultar_gastos_filtrados') ||
        (options.cartao && !['consultar_gastos_filtrados','consultar_faturas'].includes(toolName)))
      return bad('Esse tipo de consulta nao aplica os filtros solicitados. Use gastos_filtrados para somar compras especificas.');
    if (toolName==='consultar_compras_recentes' && Object.keys(args).some(k=>k!=='assunto'))
      return bad('Para as ultimas compras, use somente o assunto compras_recentes, sem mes ou filtros.');
    const cost=options.periodos?.length||1;
    if (context.budget && (!Number.isInteger(context.budget.remaining) || context.budget.remaining<cost))
      return bad('O limite de meses por pergunta foi atingido. Peça uma comparação mais curta.');
    if (context.budget) context.budget.remaining-=cost;
    try {
      const output=finance.execute(toolName,options,{userId:context.userId,period:context.period});
      if(!output?.ok)return bad(String(output?.response||'Consulta não disponível.').slice(0,250));
      // O Resumo é o destino de referência para valores individuais, cartões e acertos.
      // Análises permanece o destino das categorias e tendências agregadas.
      const page=toolName==='consultar_comparativo'
        ? (options.tipo==='categorias'?'analytics':'summary')
        : (toolName.includes('categoria')?'analytics':toolName==='consultar_faturas'?'cards-overview':
            toolName.includes('compra') || toolName==='consultar_gastos_filtrados' || toolName==='consultar_gastos_dia' || toolName==='consultar_gastos_por_dia'?'month':
            toolName==='consultar_parcelas_futuras'?'cards-overview':'summary');
      const selected=options.periodos?.at(-1)||output.evidence?.periods?.at(-1)||chosen;
      const href=`/${page}/${selected.ano}/${selected.mes}`;
      return {ok:true,response:String(output.response||'').slice(0,2800),
        evidence:{topic:args.assunto,filters:{pessoa:options.pessoa||'',cartao:options.cartao||'',descricao:options.descricao||'',categoria:options.categoria||'',tipo:options.tipo||''},
          periods:options.periodos||[{mes:chosen.mes,ano:chosen.ano}],...(output.evidence||{})},
        references:knownRoute(href,!!context.isAdmin)?[{label:{summary:'Resumo','cards-overview':'Cartões e faturas',analytics:'Análises',month:'Compras'}[page],href}]:[]};
    } catch(err) {
      // Do not leak SQL, identifiers, secrets or stacktraces through model tool results.
      console.warn('[acertta] Falha numa consulta autorizada:',String(err?.code||'ACERTTA_QUERY_UNAVAILABLE').slice(0,60));
      return bad('Os dados solicitados não estão disponíveis neste momento.');
    }
  }
  return {execute};
}
const definitions=[
  {type:'function',function:{name:'consultar_financas',description:'Consulta FINANCEIRA do usuário autenticado, inclusive os acertos DELE com pessoas da rede (quanto uma pessoa pagou, deve e falta receber). Consultar Rafael nos acertos do usuário NÃO significa acessar a conta privada de Rafael. Para varios meses use comparativo; para acertos por pessoa use acertos ou comparativo com tipo acertos. Para gasto com item, produto ou categoria ESPECIFICA use gastos_filtrados com descricao ou categoria, nunca gastos geral. Para as ultimas compras sem limite de mes use compras_recentes, sem mes/ano. Para datas e parcelas use respectivos assuntos. O servidor fixa a identidade. Não envie IDs de usuários, SQL nem tabelas.',parameters:{type:'object',properties:{assunto:{type:'string',enum:Object.keys(FINANCE_TOPICS)},mes:{type:'integer'},ano:{type:'integer'},pessoa:{type:'string'},cartao:{type:'string'},descricao:{type:'string'},categoria:{type:'string',description:'Nome da categoria no AcerttaPay para filtrar gastos pessoais.'},dia:{type:'string',description:'Data da compra em AAAA-MM-DD'},tipo:{type:'string',enum:['gastos','faturas','acertos','categorias','completo']},inicio_mes:{type:'integer'},inicio_ano:{type:'integer'},fim_mes:{type:'integer'},fim_ano:{type:'integer'},quantos_meses:{type:'integer',description:'Número de meses até 24 para comparar, a partir do mês atual caso mês/ano não sejam informados.'}},required:['assunto'],additionalProperties:false}}},
  {type:'function',function:{name:'buscar_manual',description:'Busca no manual oficial como usar o AcerttaPay, suas telas, botões, regras e rotas de navegação. Consulte antes de ensinar passos ou indicar links.',parameters:{type:'object',properties:{pergunta:{type:'string',description:'Assunto ou dúvida sobre a utilização do aplicativo.'}},required:['pergunta'],additionalProperties:false}}}
];
definitions.push(...domainDefinitions);
module.exports={createQueryExecutor,definitions,FINANCE_TOPICS};
