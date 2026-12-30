'use strict';
const {createFinanceControlRepository}=require('../repositories/financeControl.repository');
const MONTH_RE=/^(20\d{2}|21\d{2})-(0[1-9]|1[0-2])$/;
const DATE_RE=/^(20\d{2}|21\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
class FinanceError extends Error {constructor(message,status=400){super(message);this.status=status;}}
const fail=message=>{throw new FinanceError(message)};
function parseMonth(value){const v=String(value||'');if(!MONTH_RE.test(v))fail('Escolha um mês válido.');return v;}
function parseDate(value){const v=String(value||'');if(!DATE_RE.test(v)||!Number.isFinite(Date.parse(v))||new Date(`${v}T12:00:00Z`).toISOString().slice(0,10)!==v)fail('Informe uma data válida.');return v;}
function toMoney(value){
  const v=String(value??'').trim().replace(/^R\$\s*/,'').replace(/\s/g,'');
  if(!v||!(/^(?:\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)$/.test(v)))fail('Informe um valor válido.');
  const grouped=/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(v);
  const canonical=grouped?v.replace(/\./g,'').replace(',','.'):v.replace(',','.');
  const cents=Math.round(Number(canonical)*100);
  if(!Number.isSafeInteger(cents)||cents<1||cents>999999999999)fail('Informe um valor maior que zero.');
  return cents;
}
const toMonth=date=>String(date).slice(0,7);
function shiftMonth(value,delta){const [y,m]=parseMonth(value).split('-').map(Number);const dt=new Date(Date.UTC(y,m-1+delta,1));return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth()+1).padStart(2,'0')}`;}
function lastDay(value){const [y,m]=parseMonth(value).split('-').map(Number);return new Date(Date.UTC(y,m,0)).getUTCDate();}
function dueDate(value,day){return `${parseMonth(value)}-${String(Math.min(Number(day),lastDay(value))).padStart(2,'0')}`;}
function displayMonth(value){const [y,m]=value.split('-').map(Number);return `${['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'][m-1]} de ${y}`;}
function endExclusive(plan){let result=plan.duration_months?shiftMonth(plan.start_month,Number(plan.duration_months)):null;if(plan.ends_before && (!result||plan.ends_before<result))result=plan.ends_before;return result;}
function includesMonth(plan,month){const end=endExclusive(plan);return plan.start_month<=month&&(!end||month<end);}
function versionFor(versions,month){return versions.filter(v=>v.effective_month<=month).slice(-1)[0]||null;}
function localDate(){const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const f=key=>parts.find(p=>p.type===key)?.value;return `${f('year')}-${f('month')}-${f('day')}`;}
function createFinanceControlService({db,repository}={}){
 const repo=repository||createFinanceControlRepository(db);
 const tr=fn=>repo.transaction(fn);
 function isClosed(userId,month){return new Set(repo.closedMonths(userId)).has(month);}
 function ensureOpen(userId,months){const locked=new Set(repo.closedMonths(userId));const hits=[...new Set(months)].filter(v=>locked.has(v)).sort();if(hits.length)fail(`${hits.map(displayMonth).join(', ')} ${hits.length===1?'está fechado':'estão fechados'}. Reabra ${hits.length===1?'o mês':'os meses'} para continuar.`);}
 function ensureRange(userId,start,end){const affected=repo.closedMonths(userId).filter(m=>m>=start && (!end||m<end));ensureOpen(userId,affected);}
 function categoryId(userId,value,prior=null){if(value==null||value==='')return null;const id=Number(value);if(!Number.isInteger(id)||id<=0)fail('Escolha uma categoria válida.');const rec=repo.category(userId,id);if(!rec || (!Number(rec.active) && Number(prior)!==id))fail('Categoria indisponível.');return id;}
 function bankInfo(userId,data){if(!data.bank_item_id&&!data.bank_account_id)return {bank_item_id:null,bank_account_id:null};if(!data.bank_item_id||!data.bank_account_id||!repo.bank(userId,String(data.bank_item_id),String(data.bank_account_id)))fail('Escolha uma conta bancária válida.');return {bank_item_id:String(data.bank_item_id),bank_account_id:String(data.bank_account_id)};}
 function validateCommon(userId,data,previous={}){const description=String(data.description||'').replace(/\s+/g,' ').trim();if(!description||description.length>90)fail('Informe uma descrição de até 90 caracteres.');const note=String(data.note||'').trim();if(note.length>500)fail('A observação deve ter até 500 caracteres.');return {description,amount_cents:toMoney(data.amount),category_id:categoryId(userId,data.category_id,previous.category_id),note};}
 function fixedContext(userId,id,month){const plan=repo.plan(userId,Number(id));if(!plan)fail('Despesa não encontrada.');const versions=repo.versions(userId,plan.id), payments=repo.payments(userId,plan.id),pauses=repo.pauses(userId,plan.id),overrides=repo.overrides(userId,plan.id);const instance=includesMonth(plan,month)?buildFixed(plan,month,{versions,payments,pauses,overrides}):null;return {plan,versions,payments,pauses,overrides,instance};}
 function buildFixed(plan,month,data){
  if(!includesMonth(plan,month))return null;
  const version=versionFor(data.versions,month);if(!version)return null;
  const payment=data.payments.find(v=>v.month_key===month);
  const pause=data.pauses.find(p=>p.start_month<=month&&(!p.ends_before||month<p.ends_before));
  const amountOverride=data.overrides.find(o=>o.month_key===month);
  const amount=Number(amountOverride?.amount_cents??version.amount_cents);
  return {id:plan.id,type:'fixed',description:payment?.description||version.description,amount_cents:payment?Number(payment.amount_cents):(pause?0:amount),base_amount_cents:amount,
    event_date:payment?.due_date||dueDate(month,version.day_of_month),day_of_month:Number(version.day_of_month),category_id:payment?.category_id??version.category_id??null,
    note:payment?.note||version.note||'',paid_at:payment?.paid_at||null,paused:!!pause&&!payment,start_month:plan.start_month,duration_months:plan.duration_months,ends_before:plan.ends_before};
 }
 function monthView(userId,year,month){const selected=parseMonth(`${year}-${String(month).padStart(2,'0')}`);const list=repo.listOneoffs(userId,selected);const receipts=list.filter(r=>r.kind==='receipt').map(row=>({...row,type:'receipt',paused:false}));const variables=list.filter(r=>r.kind==='variable').map(row=>({...row,type:'variable',paused:false}));const fixed=[];
  for(const plan of repo.plans(userId)) {if(!includesMonth(plan,selected))continue;const ctx=fixedContext(userId,plan.id,selected);if(ctx.instance)fixed.push(ctx.instance);}
  fixed.sort((a,b)=>a.event_date.localeCompare(b.event_date)||a.id-b.id);
  const summary=rows=>({total:rows.reduce((s,r)=>s+Number(r.amount_cents),0),paid:rows.reduce((s,r)=>s+(r.paid_at?Number(r.amount_cents):0),0),count:rows.length});
  const r=summary(receipts),f=summary(fixed),v=summary(variables);
  return {month:selected,isClosed:isClosed(userId,selected),receipts, fixed, variables,summary:{receipts:{...r,largest:Math.max(0,...receipts.map(v=>Number(v.amount_cents)))},fixed:{...f,pending:f.total-f.paid},variables:{...v,pending:v.total-v.paid}},categories:repo.categories(userId),banks:repo.banks(userId)};
 }
 function saveOneoff(userId,kind,data,id=null){if(!['receipt','variable'].includes(kind))fail('Tipo inválido.');const old=id?repo.oneoff(userId,Number(id)):null;if(id&&(!old||old.kind!==kind))fail('Lançamento não encontrado.');const basic=validateCommon(userId,data,old||{});const date=parseDate(data.event_date);const months=[toMonth(date)];if(old){months.push(toMonth(old.event_date));if(old.paid_at)months.push(toMonth(old.paid_at));}ensureOpen(userId,months);const bank=kind==='receipt'?((old && !Object.hasOwn(data,'bank_item_id') && !Object.hasOwn(data,'bank_account_id')) ? {bank_item_id:old.bank_item_id||null,bank_account_id:old.bank_account_id||null}:bankInfo(userId,data)):{bank_item_id:null,bank_account_id:null};const remindOnDate=kind==='receipt' && (date>localDate() || (old && Number(old.remind_on_date)===1 && date===old.event_date)) ? 1 : 0;const row={...basic,...bank,event_date:date,kind,remind_on_date:remindOnDate};return tr(()=>id?repo.updateOneoff(userId,id,row):repo.createOneoff(userId,row));}
 function deleteOneoff(userId,kind,id){const old=repo.oneoff(userId,Number(id));if(!old||old.kind!==kind)fail('Lançamento não encontrado.');ensureOpen(userId,[toMonth(old.event_date),...(old.paid_at?[toMonth(old.paid_at)]:[])]);return tr(()=>repo.deleteOneoff(userId,id));}
 function payOneoff(userId,id,paidAt){const old=repo.oneoff(userId,Number(id));if(!old||old.kind!=='variable')fail('Despesa não encontrada.');const newDate=paidAt?parseDate(paidAt):null;ensureOpen(userId,[toMonth(old.event_date),...(old.paid_at?[toMonth(old.paid_at)]:[]),...(newDate?[toMonth(newDate)]:[])]);return tr(()=>repo.setOneoffPaid(userId,id,newDate));}
 function createFixed(userId,data){const common=validateCommon(userId,data);const start=parseMonth(data.start_month);const day=Number(data.day_of_month);if(!Number.isInteger(day)||day<1||day>31)fail('Escolha um dia entre 1 e 31.');const duration=data.duration==='months'?Number(data.duration_months):null;if(data.duration!=='months'&&data.duration!=='until')fail('Selecione a duração.');if(duration!==null&&(!Number.isInteger(duration)||duration<1||duration>240))fail('Informe a duração entre 1 e 240 meses.');const end=duration?shiftMonth(start,duration):null;ensureRange(userId,start,end);return tr(()=>{const id=repo.createPlan(userId,start,duration);repo.upsertVersion(userId,id,start,{...common,day_of_month:day});return id;});}
 function editFixed(userId,id,month,data){month=parseMonth(month);const ctx=fixedContext(userId,id,month);if(!ctx.instance)fail('Despesa não encontrada neste mês.');const scope=data.scope==='only'?'only':'from';ensureOpen(userId,[month]);if(ctx.instance.paid_at)fail('Este mês já foi pago. Desfaça o pagamento antes de editar.');const value=toMoney(data.amount);
  if(scope==='only'){return tr(()=>repo.upsertOverride(userId,id,month,value));}
  const end=endExclusive(ctx.plan);ensureRange(userId,month,end);
  if(ctx.payments.some(p=>p.month_key>=month&&(!end||p.month_key<end)))fail('Há meses pagos neste período. Ajuste a alteração para depois deles.');
  const common=validateCommon(userId,data,ctx.instance),day=Number(data.day_of_month);
  if(!Number.isInteger(day)||day<1||day>31)fail('Escolha um dia entre 1 e 31.');
  let duration;
  if(data.duration==='months'){duration=Number(data.duration_months);if(!Number.isInteger(duration)||duration<1||duration>240)fail('Informe a duração entre 1 e 240 meses.');}
  else if(data.duration==='until')duration=null;
  else duration=ctx.plan.duration_months;
  const newEnd=duration?shiftMonth(ctx.plan.start_month,duration):ctx.plan.ends_before;
  if(newEnd && newEnd<=month)fail('A duração precisa incluir este mês.');
  if(newEnd && newEnd<(end||'9999-12'))ensureRange(userId,newEnd,end);
  return tr(()=>{repo.upsertVersion(userId,id,month,{...common,day_of_month:day});repo.setDuration(userId,id,duration);});
 }
 function paidGuard(userId,ctx,start,end){const paid=ctx.payments.filter(p=>p.month_key>=start&&(!end||p.month_key<end));if(paid.length)fail(`Há pagamentos a partir de ${displayMonth(paid[0].month_key)}. Preserve esses meses antes de continuar.`);}
 function fixedCommand(userId,id,month,action,paidAt=null){month=parseMonth(month);const ctx=fixedContext(userId,id,month);if(!ctx.instance)fail('Despesa não encontrada neste mês.');ensureOpen(userId,[month]);const end=endExclusive(ctx.plan);
  if(action==='pay'){
    if(ctx.instance.paused)fail('Despesa pausada.');if(ctx.instance.paid_at)fail('Despesa já paga.');const date=parseDate(paidAt);ensureOpen(userId,[toMonth(date)]);
    return tr(()=>repo.payFixed(userId,id,month,date,{amount_cents:ctx.instance.amount_cents,due_date:ctx.instance.event_date,description:ctx.instance.description,category_id:ctx.instance.category_id,note:ctx.instance.note}));
  }
  if(action==='unpay'){if(!ctx.instance.paid_at)fail('Pagamento não encontrado.');ensureOpen(userId,[toMonth(ctx.instance.paid_at)]);return tr(()=>repo.unpayFixed(userId,id,month));}
  if(action==='pause'){
    const effective=ctx.instance.paid_at?shiftMonth(month,1):month;
    if(end&&effective>=end)fail('Esta despesa já está no fim do prazo.');if(ctx.pauses.some(p=>!p.ends_before))fail('Despesa já pausada.');
    ensureRange(userId,effective,end);paidGuard(userId,ctx,effective,end);return tr(()=>repo.pause(userId,id,effective));
  }
  if(action==='resume'){
    const ongoing=ctx.pauses.find(p=>!p.ends_before&&p.start_month<=month);if(!ongoing)fail('Despesa não está pausada.');
    ensureRange(userId,month,end);return tr(()=>ongoing.start_month===month?repo.deletePause(userId,ongoing.id):repo.resume(userId,ongoing.id,month));
  }
  if(action==='end'){
    const effective=ctx.instance.paid_at?shiftMonth(month,1):month;
    if(end&&effective>=end)fail('Despesa já terminou.');ensureRange(userId,effective,end);paidGuard(userId,ctx,effective,end);
    return tr(()=>repo.setEnd(userId,id,effective));
  }
  fail('Ação inválida.');
 }
 function cashFlow(userId,year,month){
  const last=parseMonth(`${year}-${String(month).padStart(2,'0')}`);
  const start=shiftMonth(last,-11),end=shiftMonth(last,1);
  const movementMap=new Map();
  for(const row of repo.cashMovements(userId,start,end)){
   const key=row.month_key;
   if(!movementMap.has(key))movementMap.set(key,{income:0,paid:0});
   if(row.kind==='income')movementMap.get(key).income+=Number(row.amount_cents||0);
   else movementMap.get(key).paid+=Number(row.amount_cents||0);
  }
  const variablePending=new Map(repo.unpaidVariables(userId,start,end).map(r=>[r.month_key,Number(r.amount_cents||0)]));
  const plans=repo.plans(userId).map(plan=>({plan,versions:repo.versions(userId,plan.id),
   payments:repo.payments(userId,plan.id),pauses:repo.pauses(userId,plan.id),overrides:repo.overrides(userId,plan.id)}));
  const points=[];
  for(let i=0;i<12;i++){
   const key=shiftMonth(start,i),[y,m]=key.split('-').map(Number);
   const realized=movementMap.get(key)||{income:0,paid:0};
   const pendingVariable=variablePending.get(key)||0;
   let pendingFixed=0;
   for(const ctx of plans){
    if(!includesMonth(ctx.plan,key))continue;
    const item=buildFixed(ctx.plan,key,ctx);
    if(item&&!item.paused&&!item.paid_at)pendingFixed+=Number(item.amount_cents||0);
   }
   points.push({year:y,month:m,key,income_cents:realized.income,total_outflow_cents:realized.paid,
    result_cents:realized.income-realized.paid,pending_cents:pendingVariable+pendingFixed,
    pending_fixed_cents:pendingFixed,pending_variable_cents:pendingVariable});
  }
  return {points,current:points[11]};
 }
 return {monthView,cashFlow,saveOneoff,deleteOneoff,payOneoff,createFixed,editFixed,fixedCommand,localDate};
}
module.exports={createFinanceControlService,FinanceError,parseMonth,parseDate,toMoney,shiftMonth,dueDate,endExclusive};
