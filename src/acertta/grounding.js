'use strict';

// Guards conservadores de coerencia entre a pergunta e o ESCOPO da consulta.
// Nao escolhem ferramentas nem calculam valores: impedem que um total geral,
// outra pessoa ou outro periodo sejam apresentados como resposta especifica.
const {normalize}=require('./periods');
const MONTHS=['janeiro','fevereiro','marco','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
const norm=value=>normalize(value).replace(/\s+/g,' ').trim();
const singular=value=>norm(value).replace(/s\b/g,'');
function extractSpecificSpend(question) {
  const text=norm(question);
  if(!/\b(?:gastei|gasto|gastos|despesa|despesas|consumi|consumo)\b/.test(text))return '';
  const found=text.match(/\b(?:gastei|gasto|gastos|despesa|despesas|consumi|consumo)\b.{0,32}?\b(?:com|em)\s+(.+?)(?=\s+(?:em|no|na|durante)\s+(?:janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|20\d{2}|\d{1,2}\/20\d{2})|[?!.]|$)/);
  if(!found)return '';
  const term=found[1].replace(/^(?:o|a|os|as)\s+/,'').trim();
  if(!term||/^(?:mes|ano|periodo|cartao|cartoes|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b/.test(term))return '';
  return singular(term);
}
function extractPerson(question,continuation=false) {
  const text=String(question||'').trim();
  const re=continuation
    ? /^(?:e|mas e)\s+(?:o|a)\s+([^?.,!]{2,85})\s*[?!.]?$/i
    : /\b(?:quanto|o que|queria saber quanto|quero saber quanto)\s+(?:(?:o|a)\s+)?([^?.,!]{2,85}?)\s+(?:me deve|ja me pagou|pagou|deve|ainda deve)\b/i;
  const m=text.match(re);
  return m?norm(m[1]).replace(/\s+$/,''):'';
}
function requestedPeriod(question,implicit=null) {
  const text=norm(question);
  const named=new RegExp(`\\b(${MONTHS.join('|')})\\s+(?:de\\s+)?(20\\d{2})\\b`).exec(text);
  if(named)return {mes:MONTHS.indexOf(named[1])+1,ano:Number(named[2])};
  const slash=text.match(/\b(0?[1-9]|1[0-2])\s*\/\s*(20\d{2})\b/);
  if(slash)return {mes:Number(slash[1]),ano:Number(slash[2])};
  return implicit;
}
function requirements(question,implicit=null,history=[]) {
  const text=norm(question);
  const latest=/\b(?:ultimas?|recentes?)\s+compras?\b|\bcompras?\s+(?:mais\s+)?(?:recentes?|ultimas?)\b/.test(text);
  const prior=(history||[]).filter(m=>m.role==='user').map(m=>String(m.content||'')).slice(-8);
  const continuation=/^(?:e\b|mas e\b|dess[aeo]s?\b|quanto\s+os\s+dois\b|qual\s+foi\b)/.test(text) && prior.length>0;
  const person=extractPerson(question,continuation);
  // Referencias a elementos da conversa anterior sao restricoes sobre a
  // evidencia; nao podem autorizar consultas a outras contas.
  const combined=/\b(?:os dois|ambos|juntos)\b/.test(text) && /\b(?:deve|devem|receber|pagou|pagaram)\b/.test(text);
  const people=[];
  if(combined)for(const q of prior.slice().reverse()){
    const name=extractPerson(q,/^(?:e|mas e)\b/i.test(q.trim()));
    if(name&&!people.includes(name))people.push(name);
    if(people.length===2)break;
  }
  const isSubset=/\b(?:dessas|desses|daquelas|daqueles|entre essas|entre esses)\b/.test(text);
  // "as compras dele" aponta para a ultima pessoa mencionada PELO USUARIO.
  // Respostas geradas pelo modelo nao podem estabelecer autorizacao ou identidade.
  const purchases=/\b(?:compra|compras|comprou)\b/.test(text);
  const possessive=purchases && /\b(?:dele|dela|desse participante|dessa pessoa)\b/.test(text);
  const directPurchases=purchases?text.match(/\bcompras?\s+(?:de|do|da)\s+([^?.,!]{2,80})/):null;
  const directName=directPurchases&&!/^(?:cartao|mes|ano|categoria|periodo|hoje|ontem|dezembro|janeiro)\b/.test(directPurchases[1])?directPurchases[1].replace(/\s+(?:em|no|na|dos|das)\b.*$/,'').trim():'';
  const referencedPerson=possessive?prior.slice().reverse().map(q=>extractPerson(q,/^(?:e|mas e)\b/i.test(q.trim()))).find(Boolean)||'':'';
  const personPurchases=directName||referencedPerson;
  const unresolvedPerson=Boolean(possessive&&!personPurchases);
  const prevRecent=prior.slice(-6).some(q=>/\b(?:ultimas?|recentes?)\s+compras?\b|\bcompras?\s+(?:mais\s+)?(?:recentes?|ultimas?)\b/.test(norm(q)));
  const inheritedSpend=continuation&&!person&&!combined?prior.slice().reverse().map(extractSpecificSpend).find(Boolean)||'':'';
  const isComparison=/\b(?:compare|comparativo|comparacao)\b/.test(text) ||
    (/\bmedia\s+mensal\b/.test(text) && /\bmeses\b/.test(text));
  const prevSpent=prior.slice(-5).some(q=>/\b(?:gastos pessoais|meus gastos|gastei)\b/.test(norm(q)));
  const carrySpent=continuation && /^(?:e\b|mas e\b)/.test(text) && prevSpent;
  return {latest:latest||(isSubset&&prevRecent),recentSubset:isSubset&&prevRecent,
    personPurchases,unresolvedPerson,
    specificSpend:extractSpecificSpend(question)||inheritedSpend,person,
    people:people.length===2?people:[],comparison:isComparison,
    metric:carrySpent||/\b(?:gastos pessoais|meus gastos)\b/.test(text)||(/\bmedia\s+mensal\b/.test(text)&&prevSpent)?'gastos':'',
    period:requestedPeriod(question,implicit)};
}
function sameFilter(haystack,needle) {
  const h=singular(haystack),n=singular(needle);
  return Boolean(h&&n&&h.includes(n));
}
function matchesEvidence(fact,req) {
  const e=fact?.evidence||{};
  const filters=e.filters||{};
  const periods=e.periods||[];
  if(!fact?.ok)return false;
  if(req.unresolvedPerson)return false;
  if(req.personPurchases && (e.topic!=='pesquisa_compras' || !sameFilter(filters.pessoa,req.personPurchases)))return false;
  if(req.recentSubset && (e.topic!=='pesquisa_compras'||e.scope!=='recentes'||e.subset!==true))return false;
  if(req.latest && !req.personPurchases && !req.recentSubset && !(e.topic==='compras_recentes'||(e.topic==='pesquisa_compras'&&e.scope==='recentes')))return false;
  if(req.comparison && e.topic!=='comparativo')return false;
  if(req.metric==='gastos' && !['gastos','gastos_filtrados','comparativo'].includes(e.topic))return false;
  if(req.metric==='gastos' && e.topic==='comparativo' && filters.tipo!=='gastos')return false;
  if(req.specificSpend && (e.topic!=='gastos_filtrados' ||
    ![filters.descricao,filters.categoria].some(value=>sameFilter(value,req.specificSpend))))return false;
  if(req.person && (!['acertos','comparativo'].includes(e.topic) ||
    !sameFilter(filters.pessoa,req.person)))return false;
  if(req.period && e.topic!=='compras_recentes' && e.scope!=='recentes' && periods.length &&
      !periods.some(p=>p.mes===req.period.mes&&p.ano===req.period.ano))return false;
  return true;
}
function groundedFacts(facts,req) {
  const valid=facts.filter(f=>f.kind==='finance' && matchesEvidence(f,req));
  if(!req.people?.length)return valid;
  const selected=req.people.map(name=>valid.find(f=>f.evidence?.topic==='acertos' && sameFilter(f.evidence.filters?.pessoa,name)));
  if(selected.some(f=>!f))return [];
  // Somar apenas saldos pendentes ja calculados pelo painel, em centavos, da
  // mesma competencia e da mesma conta autorizada. Nunca usar fatura no lugar.
  const months=selected.map(f=>JSON.stringify(f.evidence.periods?.[0]||{}));
  if(months.some(m=>m!==months[0]))return [];
  const values=selected.map(f=>f.evidence.metrics?.find(x=>x.name==='remaining')?.cents);
  if(values.some(n=>!Number.isSafeInteger(n)))return [];
  const sum=values.reduce((a,b)=>a+b,0);
  if(!Number.isSafeInteger(sum))return [];
  const value='R$ '+(sum/100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
  const aggregate={ok:true,kind:'finance',response:`Total pendente das duas pessoas consultadas: ${value}.`,
    evidence:{topic:'acertos_agregados',people:req.people,periods:selected[0].evidence.periods,
      metrics:[{name:'remaining_total',cents:sum}],parts:values}};
  return [...selected,aggregate];
}
module.exports={requirements,matchesEvidence,groundedFacts,extractSpecificSpend,extractPerson,requestedPeriod};
