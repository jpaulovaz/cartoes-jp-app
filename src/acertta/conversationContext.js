'use strict';

// Date and topic continuity is calculated from this user's conversation only.
// It does NOT determine authorization or choose a financial query from keywords.
const {normalize,periodIntent}=require('./periods');
const MONTHS=['janeiro','fevereiro','marco','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
const FINANCIAL_CONTEXT=/\b(?:gasto\w*|pag\w*|receb\w*|fatura\w*|acerto\w*|rateio\w*|compra\w*|saldo\w*|valor\w*|despesa\w*|compar\w*|cart\w*|parcela\w*|dev\w*|falta\w*|receber)\b/;
function recentFinancialContext(history) {
  return (history||[]).filter(m=>m.role==='user').slice(-3).some(m=>FINANCIAL_CONTEXT.test(normalize(m.content)));
}
function inferredImplicitMonth(question,history,selected,now=new Date()) {
  const text=normalize(question);
  if(/\b20\d{2}\b|\b(?:passado|passada|anterior|retrasado|retrasada|proximo|proxima|que vem)\b/.test(text))return null;
  const mentions=MONTHS.map((name,index)=>({name,mes:index+1})).filter(p=>new RegExp(`\\b${p.name}\\b`).test(text));
  if(mentions.length!==1)return null;
  const past=(history||[]).filter(m=>m.role==='user').slice().reverse();
  for(const m of past){
    const historical=normalize(m.content);
    const explicit=/\b20\d{2}\b/.test(historical) || /\b(?:ultim|proxim|trimestre|semestre|ano passado)\w*/.test(historical);
    if(!explicit)continue;
    const intent=periodIntent(m.content,selected,now);
    if(intent.kind==='error'||!intent.periods?.length)continue;
    const anchor=intent.periods.at(-1);
    const candidates=[-1,0,1].map(n=>({mes:mentions[0].mes,ano:anchor.ano+n}));
    const diff=p=>(p.ano-anchor.ano)*12+p.mes-anchor.mes;
    candidates.sort((a,b)=>Math.abs(diff(a))-Math.abs(diff(b))||diff(b)-diff(a));
    return {mes:mentions[0].mes,ano:candidates[0].ano};
  }
  return null;
}
function responseConflictsWithImplicitPeriod(answer,implicit){
  if(!implicit || !Number.isInteger(implicit.mes) || !Number.isInteger(implicit.ano))return false;
  const text=normalize(answer);
  const name=MONTHS[implicit.mes-1];
  if(!name)return false;
  const named=new RegExp(`\\b${name}\\s+(?:de\\s+)?(20\\d{2})\\b`,'g');
  for(const m of text.matchAll(named))if(Number(m[1])!==implicit.ano)return true;
  const numeric=new RegExp(`\\b0?${implicit.mes}\\/(20\\d{2})\\b`,'g');
  for(const m of text.matchAll(numeric))if(Number(m[1])!==implicit.ano)return true;
  return false;
}
// Perguntas curtas sobre outra pessoa herdam o ultimo mes explicitado na conversa
// DO USUARIO, nao um valor presente numa resposta gerada pelo modelo.
function inferredContinuationMonth(question,history,selected,now=new Date()) {
  const q=normalize(question);
  if(!/^(?:e\b|mas\s+e\b|quanto\s+ao?\b|quanto\s+os\s+dois\b|dess[aeo]s?\b)/.test(q))return null;
  if(/\b20\d{2}\b|\b(?:janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|passado|proximo)\b/.test(q))return null;
  const prior=(history||[]).filter(m=>m.role==='user').slice().reverse();
  for(const m of prior) {
    const t=normalize(m.content);
    if(!/\b20\d{2}\b|\b(?:ultimos?|mes passado|proximo mes)\b/.test(t))continue;
    const intent=periodIntent(m.content,selected,now);
    if(intent.kind!=='error' && intent.periods?.length)return intent.periods.at(-1);
  }
  return null;
}
// Preserva o mes em perguntas referenciais sobre pessoa ou lista anterior.
// Somente perguntas do proprio usuario estabelecem o periodo de referencia.
function inferredReferencedMonth(question,history,selected,now=new Date()){
  const q=normalize(question);
  if(/\b20\d{2}\b|\b(?:mes passado|proximo mes|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b/.test(q))return null;
  if(!/\b(?:dele|dela|dessas|desses|desse|dessa|daquelas|daqueles)\b/.test(q))return null;
  const prior=(history||[]).filter(m=>m.role==='user').slice().reverse();
  for(const m of prior){
    if(!/\b20\d{2}\b/.test(normalize(m.content)))continue;
    const intent=periodIntent(m.content,selected,now);
    if(intent.kind!=='error'&&intent.periods?.length===1)return intent.periods[0];
  }
  return null;
}
module.exports={recentFinancialContext,inferredImplicitMonth,inferredContinuationMonth,inferredReferencedMonth,responseConflictsWithImplicitPeriod};
