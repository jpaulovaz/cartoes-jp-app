'use strict';

// Parser deterministico para referencias temporais em portugues; a IA nao define escopo de usuario.
const MONTHS = ['janeiro','fevereiro','marco','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
const WORD_NUMBERS = {um:1,uma:1,dois:2,duas:2,tres:3,quatro:4,cinco:5,seis:6,sete:7,oito:8,nove:9,dez:10,onze:11,doze:12,quinze:15,vinte:20};
const normalize = input => String(input||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
const MAX_MONTHS=24;
function shift(month,year,offset) {
  const d=new Date(Date.UTC(year,month-1+offset,1));
  return {mes:d.getUTCMonth()+1,ano:d.getUTCFullYear()};
}
function rangeMonths(first,last) {
  const len=(last.ano-first.ano)*12+last.mes-first.mes+1;
  if (len<1 || len>MAX_MONTHS) return {error:`Posso comparar até ${MAX_MONTHS} competências por consulta. Informe um intervalo menor.`,periods:[]};
  return {periods:Array.from({length:len},(_,i)=>shift(first.mes,first.ano,i))};
}
function localToday(now) {
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(p=>[p.type,p.value]));
  return {year:Number(parts.year),month:Number(parts.month),day:Number(parts.day)};
}
function dateFromParts(day,month,year) {
  if (!Number.isSafeInteger(day)||!Number.isSafeInteger(month)||!Number.isSafeInteger(year)||year<2000||year>2100) return null;
  const d=new Date(Date.UTC(year,month-1,day));
  if (d.getUTCFullYear()!==year||d.getUTCMonth()+1!==month||d.getUTCDate()!==day) return null;
  return `${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
}
function monthNamePeriod(text,base) {
  const found=[];
  const re=new RegExp(`\\b(${MONTHS.join('|')})\\b(?:\\s+(?:de|do))?\\s*(20\\d{2})?`,'g');
  let m;
  while ((m=re.exec(text))) {
    const month=MONTHS.indexOf(m[1])+1;
    const year=m[2]?Number(m[2]):base.ano;
    found.push({mes:month,ano:year});
  }
  return found;
}
function periodIntent(question,selected,now=new Date()) {
  const text=normalize(question);
  const base={mes:Number(selected.month),ano:Number(selected.year)};
  const today=localToday(now);
  const calendar={mes:today.month,ano:today.year};
  if (!Number.isSafeInteger(base.mes)||base.mes<1||base.mes>12||base.ano<2000||base.ano>2100) throw new Error('ACERTTA_INVALID_SELECTED_PERIOD');
  const finish=(kind,periods,extra={})=>({kind,periods, ...extra});
  const dateMatch=text.match(/\b(?:dia\s+)?(\d{1,2})\s*[\/-]\s*(\d{1,2})\s*[\/-]\s*(20\d{2})\b/);
  if (dateMatch) {
    const date=dateFromParts(Number(dateMatch[1]),Number(dateMatch[2]),Number(dateMatch[3]));
    if (!date) return finish('error',[],{error:'A data informada não é válida.'});
    return finish('day',[{mes:Number(dateMatch[2]),ano:Number(dateMatch[3])}],{day:date});
  }
  if (/\b(hoje|ontem|anteontem)\b/.test(text)) {
    const t=localToday(now);
    const shiftDay=/\banteontem\b/.test(text)?-2:/\bontem\b/.test(text)?-1:0;
    const d=new Date(Date.UTC(t.year,t.month-1,t.day+shiftDay));
    const date=dateFromParts(d.getUTCDate(),d.getUTCMonth()+1,d.getUTCFullYear());
    return finish('day',[{mes:d.getUTCMonth()+1,ano:d.getUTCFullYear()}],{day:date});
  }
  const onlyDay=text.match(/\b(?:no|do|dia)\s+dia\s+(\d{1,2})\b|\bdia\s+(\d{1,2})\b/);
  if (onlyDay) {
    const monthMatch=monthNamePeriod(text,base)[0];
    const slash=text.match(/\b(0?[1-9]|1[0-2])\s*[\/-]\s*(20\d{2})\b/);
    const p=monthMatch|| (slash?{mes:Number(slash[1]),ano:Number(slash[2])}:base);
    const day=dateFromParts(Number(onlyDay[1]||onlyDay[2]),p.mes,p.ano);
    if (!day) return finish('error',[],{error:'A data informada não é válida.'});
    return finish('day',[p],{day});
  }
  const nMatch=text.match(/\b(?:ultim[oa]s?|proxim[oa]s?)\s+(\d{1,2}|[a-z]+)\s+mes(?:es)?\b/);
  if (nMatch) {
    const n=Number(nMatch[1]) || WORD_NUMBERS[nMatch[1]];
    if (!Number.isSafeInteger(n)||n<1||n>MAX_MONTHS) return finish('error',[],{error:`Informe entre 1 e ${MAX_MONTHS} meses por consulta.`});
    const forward=/proxim/.test(nMatch[0]);
    const first=forward?shift(calendar.mes,calendar.ano,1):shift(calendar.mes,calendar.ano,-n+1);
    return finish('range',rangeMonths(first,forward?shift(calendar.mes,calendar.ano,n):calendar).periods);
  }
  if (/\b(ultimo trimestre|trimestre passado)\b/.test(text)) return finish('range',rangeMonths(shift(calendar.mes,calendar.ano,-2),calendar).periods);
  if (/\b(ultimo semestre|semestre passado)\b/.test(text)) return finish('range',rangeMonths(shift(calendar.mes,calendar.ano,-5),calendar).periods);
  if (/\b(ultimo ano|ultimos doze meses|ultimos 12 meses)\b/.test(text)) return finish('range',rangeMonths(shift(calendar.mes,calendar.ano,-11),calendar).periods);
  const twoSlash=[...text.matchAll(/\b(0?[1-9]|1[0-2])\s*[\/-]\s*(20\d{2})\b/g)].map(m=>({mes:Number(m[1]),ano:Number(m[2])}));
  const namePeriods=monthNamePeriod(text,base);
  const yearsInQuestion=[...text.matchAll(/\b20\d{2}\b/g)].map(m=>Number(m[0]));
  if(namePeriods.length>=2 && yearsInQuestion.length===1)for(const item of namePeriods)item.ano=yearsInQuestion[0];
  if ((/\b(entre|de|desde)\b/.test(text) && /\b(a|ate|e)\b/.test(text)) && (twoSlash.length>=2 || namePeriods.length>=2)) {
    const ends=twoSlash.length>=2?twoSlash:namePeriods;
    const r=rangeMonths(ends[0],ends[1]);
    return r.error?finish('error',[],{error:r.error}):finish('range',r.periods);
  }
  const relative=/\b(mes passado|mes anterior|mes retrasado|proximo mes|mes que vem)\b/.exec(text);
  if (relative) {
    const amount=relative[0]==='mes retrasado'?-2:/proximo|que vem/.test(relative[0])?1:-1;
    return finish('single',[shift(calendar.mes,calendar.ano,amount)]);
  }
  if (/\b(ano passado|ano anterior|este ano|nesse ano)\b/.test(text) && namePeriods.length===0 && !twoSlash.length) {
    const year=calendar.ano-(/passado|anterior/.test(text)?1:0);
    return finish('range',rangeMonths({mes:1,ano:year},{mes:12,ano:year}).periods);
  }
  // Um ano isolado, em pergunta financeira, significa o ano inteiro.
  const yearOnly=text.match(/\b(?:em|no|ano|de)\s+(20\d{2})\b/);
  if (yearOnly && namePeriods.length===0 && twoSlash.length===0) {
    const year=Number(yearOnly[1]);
    return finish('range',rangeMonths({mes:1,ano:year},{mes:12,ano:year}).periods);
  }
  if (/\b(?:mes atual|este mes|nesse mes|mes de agora)\b/.test(text)) return finish('single',[calendar]);
  if (twoSlash.length) return finish('single',[twoSlash[0]]);
  if (namePeriods.length) return finish('single',[namePeriods[0]]);
  return finish('single',[base]);
}
module.exports={periodIntent, shift, rangeMonths, localToday, normalize, MAX_MONTHS};
