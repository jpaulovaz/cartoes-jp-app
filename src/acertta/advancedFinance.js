'use strict';
const {shift,rangeMonths,normalize}=require('./periods');
const {money,selectByName}=require('./finance');
const SUM=(rows,key)=>rows.reduce((n,row)=>n+Number(row[key]||0),0);
const label=p=>`${String(p.mes).padStart(2,'0')}/${p.ano}`;
const safeNumber=value=>Number.isSafeInteger(Number(value))?Number(value):0;
function createAdvancedTools({getSummary,getAnalytics,insights}) {
  function execute(name,args,context) {
    const person=String(args?.pessoa||'').trim().slice(0,80);
    if (name==='consultar_comparativo') {
      const periods=Array.isArray(args?.periodos)?args.periodos:[];
      if (!periods.length||periods.length>24||periods.some(p=>!Number.isInteger(p.mes)||p.mes<1||p.mes>12||!Number.isInteger(p.ano)||p.ano<2000||p.ano>2100)) return {ok:false,response:'Informe um intervalo de até 24 competências.'};
      const metric=['gastos','faturas','acertos','categorias','completo'].includes(args.tipo)?args.tipo:'completo';
      const needAnalytics=metric==='gastos'||metric==='categorias'||metric==='completo';
      if(metric==='categorias'&&periods.length>12)return {ok:false,response:'Para comparar categorias, selecione até 12 competências por consulta, para manter a resposta rápida.'};
      const needSummary=metric==='faturas'||metric==='acertos'||metric==='completo'||!!person;
      const monthly=[];
      let foundPerson=false;
      const trendMap=new Map();
      if (needAnalytics && metric!=='categorias' && periods.length>1) {
        // A tela /analytics ja gera uma serie dos ultimos 12 meses. Reutilizar 1 a 2 consultas,
        // evitando reconstruir toda a view-model a cada competencia e bloquear o event loop.
        for(let i=periods.length-1;i>=0;i-=12) {
          const anchor=periods[i];
          const trend=getAnalytics(context.userId,anchor.mes,anchor.ano)?.analyticsCharts?.monthlyTrend;
          if(Array.isArray(trend)) for(const point of trend) {
            if(Number.isSafeInteger(Number(point?.total_cents)))trendMap.set(`${point.year}-${point.month}`,Number(point.total_cents));
          }
        }
      }
      const aggregateCategories=new Map();
      const firstCategories=new Map(),lastCategories=new Map();
      for (const period of periods) {
        const summary=needSummary?getSummary(context.userId,period.mes,period.ano):null;
        const trendKey=`${period.ano}-${period.mes}`;
        const analytics=needAnalytics && (!trendMap.has(trendKey) || metric==='categorias')?getAnalytics(context.userId,period.mes,period.ano):null;
        if (needSummary && (!summary||!Array.isArray(summary.personPanel)||!Array.isArray(summary.cardsPanel))) return {ok:false,response:`Não consegui consultar ${label(period)} com segurança.`};
        const r={period,spent:0,due:0,paid:0,attributed:0,received:0,remaining:0};
        if (needAnalytics) {
          const kpi=trendMap.has(trendKey)?trendMap.get(trendKey):analytics?.analyticsCharts?.kpis?.totalSpentCents;
          if (!Number.isSafeInteger(Number(kpi))) return {ok:false,response:`Não consegui consultar os gastos pessoais de ${label(period)}.`};
          r.spent=Number(kpi);
          if (metric==='categorias') for (const category of analytics.analyticsCharts?.categories||[]) {
            const name=String(category.label||'Sem categoria').slice(0,90);
            aggregateCategories.set(name,(aggregateCategories.get(name)||0)+safeNumber(category.total_cents));
            if (period===periods[0]) firstCategories.set(name,safeNumber(category.total_cents));
            if (period===periods.at(-1)) lastCategories.set(name,safeNumber(category.total_cents));
          }
        }
        if (needSummary) {
          r.due=SUM(summary.cardsPanel,'total_cents');r.paid=SUM(summary.cardsPanel,'paid_cents');
          let persons=summary.personPanel;
          if (person) {
            const {match}=selectByName(persons,person,'person_name');
            persons=match?[match]:[];
            if (match)foundPerson=true;
          }
          r.attributed=SUM(persons,'total_cents');r.received=SUM(persons,'paid_cents');
          r.remaining=persons.reduce((sum,p)=>sum+Math.max(0,safeNumber(p.total_cents)-safeNumber(p.paid_cents)),0);
        }
        monthly.push(r);
      }
      if (person&&!foundPerson) return {ok:true,response:`Não encontrei acertos de ${person} na sua conta entre ${label(periods[0])} e ${label(periods.at(-1))}.`};
      if (metric==='categorias') {
        const list=[...aggregateCategories].sort((a,b)=>b[1]-a[1]).slice(0,12);
        const deltas=[...new Set([...firstCategories.keys(),...lastCategories.keys()])].map(name=>[name,(lastCategories.get(name)||0)-(firstCategories.get(name)||0)]).sort((a,b)=>b[1]-a[1]);
        return {ok:true,response:`Categorias da sua parte nos gastos entre ${label(periods[0])} e ${label(periods.at(-1))}:\n${list.map(([name,cents])=>`${name}: ${money(cents)}`).join('\n')||'Nenhum gasto categorizado.'}\nVariação das categorias (primeiro vs. último mês):\n${deltas.slice(0,5).map(([name,cents])=>`${name}: ${cents>=0?'+':''}${money(cents)}`).join('\n')||'Sem variação.'}\nPeríodo de ${periods.length} competências.`};
      }
      let key=metric==='gastos'?'spent':metric==='faturas'?'due':metric==='acertos'?'attributed':'spent';
      const summaryLine=r => metric==='faturas' ? `${label(r.period)}: faturas ${money(r.due)} · pagas ${money(r.paid)} · restantes ${money(r.due-r.paid)}`
        : metric==='acertos' ? `${label(r.period)}: atribuído ${money(r.attributed)} · recebido ${money(r.received)} · falta ${money(r.remaining)}`
          : metric==='gastos'?`${label(r.period)}: minha parte ${money(r.spent)}`
            : `${label(r.period)}: gastos pessoais ${money(r.spent)} · faturas ${money(r.due)} · acertos pendentes ${money(r.remaining)}`;
      const total=SUM(monthly,key);const avg=Math.round(total/monthly.length);
      const first=monthly[0][key],last=monthly.at(-1)[key];
      const difference=last-first;
      const percentage=first===0?'não aplicável':`${Math.round(difference*100/Math.abs(first))}%`;
      const caption=person?`Acertos de ${person}`:metric==='faturas'?'Faturas':metric==='acertos'?'Acertos':metric==='gastos'?'Gastos pessoais':'Comparativo financeiro';
      const maxRow=monthly.reduce((best,row)=>!best||row[key]>best[key]?row:best,null);
      const minRow=monthly.reduce((best,row)=>!best||row[key]<best[key]?row:best,null);
      return {ok:true,response:`${caption}: ${label(periods[0])} a ${label(periods.at(-1))} (${periods.length} competências)\n${monthly.map(summaryLine).join('\n')}\n\n${key==='spent'?'Total da minha parte':key==='due'?'Total das faturas':'Total atribuído'}: ${money(total)}\nMédia mensal: ${money(avg)}\nMaior mês: ${label(maxRow.period)} (${money(maxRow[key])}). Menor mês: ${label(minRow.period)} (${money(minRow[key])}).\nVariação do primeiro para o último mês: ${money(difference)} (${percentage}).${metric==='completo'?'\nGastos pessoais e faturas são indicadores diferentes; não devem ser somados.':''}`};
    }
    if (name==='consultar_gastos_dia') {
      const date=String(args?.dia||'');
      if (!/^20\d\d-\d\d-\d\d$/.test(date)) return {ok:false,response:'Informe uma data no formato dia/mês/ano.'};
      const rows=insights.byDay(context.userId,date);
      if (!rows.length) return {ok:true,response:`Nenhuma compra com data registrada em ${date.slice(8,10)}/${date.slice(5,7)}/${date.slice(0,4)} na sua conta.`};
      const total=SUM(rows,'amount_cents');const self=SUM(rows,'self_cents');const noAllocation=rows.filter(r=>Number(r.allocations_count)===0).length;
      return {ok:true,response:`Compras registradas em ${date.slice(8,10)}/${date.slice(5,7)}/${date.slice(0,4)} (data da compra, não competência da fatura):\n${rows.length} compra(s), total integral ${money(total)}.\nSua parte identificada nos rateios: ${money(self)}.${noAllocation?` ${noAllocation} compra(s) sem rateio registrado; não somei essas compras à sua parte.`:''}\n${rows.slice(0,12).map(r=>`${r.description} · ${r.card_name}: ${money(r.amount_cents)} (sua parte: ${money(r.self_cents)})`).join('\n')}${rows.length>12?`\nOutras ${rows.length-12} compras não listadas.`:''}`};
    }
    if (name==='consultar_gastos_por_dia') {
      const p=args?.periodo;
      if (!p||!Number.isInteger(p.mes)||p.mes<1||p.mes>12||!Number.isInteger(p.ano)||p.ano<2000||p.ano>2100) return {ok:false,response:'Informe uma competência válida.'};
      const rows=insights.byDaysInMonth(context.userId,p.mes,p.ano);
      if(!rows.length)return {ok:true,response:`Não há compras registradas por data em ${label(p)}.`};
      return {ok:true,response:`Compras por data registrada em ${label(p)} (não são datas de competência):\n${rows.map(r=>`${r.date.slice(8,10)}: ${money(r.total_cents)} integral · sua parte ${money(r.self_cents)} (${r.count} compras)`).join('\n')}\nTotal integral: ${money(SUM(rows,'total_cents'))}; sua parte identificada: ${money(SUM(rows,'self_cents'))}. Valores sem rateio próprio não entram na sua parte.`};
    }
    if (name==='consultar_media_diaria') {
      const p=args?.periodo;
      if (!p||!Number.isInteger(p.mes)||p.mes<1||p.mes>12||!Number.isInteger(p.ano)||p.ano<2000||p.ano>2100) return {ok:false,response:'Informe uma competência válida.'};
      const total=getAnalytics(context.userId,p.mes,p.ano)?.analyticsCharts?.kpis?.totalSpentCents;
      if (!Number.isSafeInteger(Number(total))) return {ok:false,response:'Não foi possível calcular essa média.'};
      const days=new Date(Date.UTC(p.ano,p.mes,0)).getUTCDate();
      return {ok:true,response:`Sua parte nos gastos de ${label(p)}: ${money(total)}.\nMédia por dia do calendário (${days} dias): ${money(Math.round(Number(total)/days))}.\nEssa média é por competência de fatura, não representa a soma exata das compras em cada data.`};
    }
    if (name==='consultar_parcelas_futuras') {
      const rawRows=insights.installments(context.userId);
      const truncated=rawRows.length>=10000;
      const rows=rawRows.filter(r=>Number.isInteger(Number(r.year))&&Number.isInteger(Number(r.month))&&Number(r.month)>=1&&Number(r.month)<=12);
      if (!rows.length) return {ok:true,response:'Não encontrei parcelas vinculadas a um plano de parcelamento nos seus cartões. Recorrências são diferentes de parcelas.'};
      const groups=new Map();
      for (const row of rows) {
        const key=String(row.parent_txn_id||row.id);
        if (!groups.has(key)) groups.set(key,[]);
        groups.get(key).push(row);
      }
      const p=context.period;
      const valid=[...groups.values()].filter(g=>g.some(r=>r.parent_txn_id!=null)).map(g=>{
        const last=g.reduce((a,b)=>Number(a.year)*12+Number(a.month)>=Number(b.year)*12+Number(b.month)?a:b);
        const future=g.filter(r=>Number(r.year)*12+Number(r.month)>=p.year*12+p.month);
        return {last,card:String(last.card_name),name:String(last.description),count:g.length, futureCount:future.length,futureTotal:SUM(future,'amount_cents')};
      }).sort((a,b)=>(b.last.year*12+b.last.month)-(a.last.year*12+a.last.month));
      if (!valid.length) return {ok:true,response:'Não encontrei famílias de parcelas ligadas por `parent_txn_id` na sua conta.'};
      const latest=valid[0].last;
      return {ok:true,response:`Pelas parcelas já registradas nos seus cartões, o ${truncated?'maior vencimento encontrado (levantamento parcial)':'último vencimento de competência'} é ${label({mes:latest.month,ano:latest.year})}.\n${valid.length} grupo(s) de parcelas, ${SUM(valid,'futureCount')} parcelas da competência atual em diante, total integral ${money(SUM(valid,'futureTotal'))}.\n\nÚltimos parcelamentos:\n${valid.slice(0,12).map(g=>`${g.name} · ${g.card}: até ${label({mes:g.last.month,ano:g.last.year})} (${g.futureCount} parcelas atuais/futuras)`).join('\n')}\n\nNão inclui recorrências nem parcelas que ainda não estejam registradas. Valores são integrais, antes de rateios.`};
    }
    if (name==='consultar_compras_historicas') {
      const periods=Array.isArray(args?.periodos)?args.periodos:[];
      if (!periods.length||periods.length>24)return {ok:false,response:'Informe até 24 competências para pesquisar.'};
      const text=String(args?.descricao||'').slice(0,70);
      const rows=insights.history(context.userId,periods[0],periods.at(-1),text);
      return {ok:true,response:rows.length?`Compras registradas nas suas competências entre ${label(periods[0])} e ${label(periods.at(-1))}${text?` contendo “${text}”`:''}:\n${rows.length}${rows.length>=5000?' ou mais':''} registros, ${rows.length>=5000?'subtotal das primeiras 5.000 compras':'valor integral total'} ${money(SUM(rows,'amount_cents'))}.\n${rows.slice(0,18).map(r=>`${label({mes:r.month,ano:r.year})} · ${r.description} · ${r.card_name}: ${money(r.amount_cents)}`).join('\n')}${rows.length>18?'\nExibindo as primeiras 18 compras.':''}\nValores integrais, não necessariamente apenas sua parte.`:`Não encontrei compras nas competências informadas.`};
    }
    return {ok:false,response:'Consulta ainda não disponível.'};
  }
  const descriptions={
    consultar_comparativo:'Compara gastos pessoais, faturas e acertos em ate 24 competencias, inclusive por pessoa e categorias.',
    consultar_gastos_dia:'Consulta compras na data exata da compra e sua parte nos rateios.',
    consultar_gastos_por_dia:'Mostra gastos agrupados pelo dia de compra em um mes.',
    consultar_media_diaria:'Calcula a media diaria dos gastos pessoais de uma competencia.',
    consultar_parcelas_futuras:'Mostra ate quando se estendem os parcelamentos ja registrados nos seus cartoes.',
    consultar_compras_historicas:'Pesquisa compras de ate 24 competencias por descricao.'
  };
  const definitions=Object.entries(descriptions).map(([name,description])=>({type:'function',function:{name,description,parameters:{type:'object',properties:{pessoa:{type:'string'},tipo:{type:'string'},descricao:{type:'string'}},additionalProperties:false}}}));
  return {execute,definitions};
}
module.exports={createAdvancedTools};
