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
    : /\b(?:quanto|o que|queria saber quanto|quero saber quanto)\s+(?:o|a)\s+([^?.,!]{2,85}?)\s+(?:me deve|ja me pagou|pagou|deve|ainda deve)\b/i;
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
  const continuation=/^(?:e\b|mas e\b)/.test(text) && (history||[]).some(m=>m.role==='user');
  const person=extractPerson(question,continuation);
  return {latest,specificSpend:extractSpecificSpend(question),person,period:requestedPeriod(question,implicit)};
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
  if(req.latest && e.topic!=='compras_recentes')return false;
  if(req.specificSpend && (e.topic!=='gastos_filtrados' ||
    ![filters.descricao,filters.categoria].some(value=>sameFilter(value,req.specificSpend))))return false;
  if(req.person && (!['acertos','comparativo'].includes(e.topic) ||
    !sameFilter(filters.pessoa,req.person)))return false;
  if(req.period && e.topic!=='compras_recentes' && periods.length &&
      !periods.some(p=>p.mes===req.period.mes&&p.ano===req.period.ano))return false;
  return true;
}
function groundedFacts(facts,req) {return facts.filter(f=>f.kind==='finance' && matchesEvidence(f,req));}
module.exports={requirements,matchesEvidence,groundedFacts,extractSpecificSpend,extractPerson,requestedPeriod};
