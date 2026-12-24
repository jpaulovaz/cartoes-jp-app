'use strict';

// E08-G: camada async independente para homologacao futura sobre MariaDB.
// As regras puras (datas, valores, competencias, duracao) sao reutilizadas
// do servico SQLite homologado. Nao substituir a instancia operacional.
const {createFinanceControlAsyncRepository}=require('../repositories/financeControlAsync.repository');
const {FinanceError,parseMonth,parseDate,toMoney,shiftMonth,dueDate,endExclusive}=require('./financeControl.service');

const fail = message => {throw new FinanceError(message);};
const toMonth = date => String(date).slice(0,7);
const localDate = () => {
  const parts = new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const get = type => parts.find(p=>p.type===type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
};
const displayMonth = value => {const [y,m]=value.split('-').map(Number);return `${[
  'janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'][m-1]} de ${y}`;};

function safeId(value) {
  const s = String(value == null ? '' : value);
  if(!/^[1-9][0-9]*$/.test(s)) fail('Identificador inválido.');
  const id = Number(s);
  if(!Number.isSafeInteger(id)) fail('Identificador fora do intervalo permitido.');
  return id;
}
function safeCents(value) {
  const text=String(value == null ? 0 : value);
  if(!/^-?\d+$/.test(text)) throw Error('FINANCE_AMOUNT_NOT_INTEGER');
  const big=BigInt(text);
  if(big>BigInt(Number.MAX_SAFE_INTEGER)||big<BigInt(Number.MIN_SAFE_INTEGER)) throw Error('FINANCE_AMOUNT_OUT_OF_SAFE_RANGE');
  return Number(big);
}
function sumCents(values) {
  const result=values.reduce((sum, value)=>sum+BigInt(String(safeCents(value))),0n);
  return safeCents(result);
}
function includesMonth(plan,month) {const end=endExclusive(plan);return plan.start_month<=month&&(!end||month<end);}
function versionFor(rows,month) {return rows.filter(v=>v.effective_month<=month).slice(-1)[0]||null;}
function buildFixed(plan,month,ctx) {
  if(!includesMonth(plan,month))return null;
  const version=versionFor(ctx.versions,month);if(!version)return null;
  const payment=ctx.payments.find(v=>v.month_key===month);
  const pause=ctx.pauses.find(p=>p.start_month<=month&&(!p.ends_before||month<p.ends_before));
  const override=ctx.overrides.find(o=>o.month_key===month);
  const amount=safeCents(override?.amount_cents??version.amount_cents);
  return {id:safeId(plan.id),type:'fixed',description:payment?.description||version.description,
    amount_cents:payment?safeCents(payment.amount_cents):(pause?0:amount),base_amount_cents:amount,
    event_date:payment?.due_date||dueDate(month,version.day_of_month),day_of_month:Number(version.day_of_month),
    category_id:payment?.category_id??version.category_id??null,
    note:payment?.note||version.note||'',paid_at:payment?.paid_at||null,paused:!!pause&&!payment,
    start_month:plan.start_month,duration_months:plan.duration_months,ends_before:plan.ends_before};
}

function createFinanceControlAsyncService({persistence,repository}={}) {
  const repo=repository||createFinanceControlAsyncRepository({persistence});
  const tr=(userId,fn)=>repo.withMutation(userId,fn);

  async function closedMonths(r,userId) {return new Set(await r.closedMonths(userId));}
  async function isClosed(r,userId,month) {return (await closedMonths(r,userId)).has(month);}
  async function ensureOpen(r,userId,months) {
    const locked=await closedMonths(r,userId);
    const hits=[...new Set(months)].filter(m=>locked.has(m)).sort();
    if(hits.length) fail(`${hits.map(displayMonth).join(', ')} ${hits.length===1?'está fechado':'estão fechados'}. Reabra ${hits.length===1?'o mês':'os meses'} para continuar.`);
  }
  async function ensureRange(r,userId,start,end) {
    const hits=(await r.closedMonths(userId)).filter(m=>m>=start&&(!end||m<end));
    await ensureOpen(r,userId,hits);
  }
  async function categoryId(r,userId,value,prior=null) {
    if(value==null||value==='')return null;
    const id=safeId(value);
    const record=await r.category(userId,id);
    if(!record || (!Number(record.active) && Number(prior)!==id)) fail('Categoria indisponível.');
    return id;
  }
  async function bankInfo(r,userId,data) {
    if(!data.bank_item_id&&!data.bank_account_id)return {bank_item_id:null,bank_account_id:null};
    if(!data.bank_item_id||!data.bank_account_id ||
      !(await r.bank(userId,String(data.bank_item_id),String(data.bank_account_id)))) fail('Escolha uma conta bancária válida.');
    return {bank_item_id:String(data.bank_item_id),bank_account_id:String(data.bank_account_id)};
  }
  async function validateCommon(r,userId,data,previous={}) {
    const description=String(data.description||'').replace(/\s+/g,' ').trim();
    if(!description||description.length>90)fail('Informe uma descrição de até 90 caracteres.');
    const note=String(data.note||'').trim();if(note.length>500)fail('A observação deve ter até 500 caracteres.');
    return {description,amount_cents:toMoney(data.amount),category_id:await categoryId(r,userId,data.category_id,previous.category_id),note};
  }
  async function fixedContext(r,userId,id,month) {
    const plan=await r.plan(userId,safeId(id));if(!plan)fail('Despesa não encontrada.');
    const versions=await r.versions(userId,plan.id),payments=await r.payments(userId,plan.id),
      pauses=await r.pauses(userId,plan.id),overrides=await r.overrides(userId,plan.id);
    const instance=includesMonth(plan,month)?buildFixed(plan,month,{versions,payments,pauses,overrides}):null;
    return {plan,versions,payments,pauses,overrides,instance};
  }
  const monthView=(userId,year,month)=>repo.withSnapshot(async r=>{
    const selected=parseMonth(`${year}-${String(month).padStart(2,'0')}`);
    const list=await r.listOneoffs(userId,selected);
    const typed=row=>({...row,amount_cents:safeCents(row.amount_cents),type:row.kind,paused:false});
    const receipts=list.filter(v=>v.kind==='receipt').map(typed);
    const variables=list.filter(v=>v.kind==='variable').map(typed);
    const fixed=[];
    for(const plan of await r.plans(userId)){
      if(!includesMonth(plan,selected))continue;
      const ctx=await fixedContext(r,userId,plan.id,selected);
      if(ctx.instance)fixed.push(ctx.instance);
    }
    fixed.sort((a,b)=>a.event_date.localeCompare(b.event_date)||a.id-b.id);
    const summary=rows=>({total:sumCents(rows.map(v=>v.amount_cents)),
      paid:sumCents(rows.filter(v=>v.paid_at).map(v=>v.amount_cents)),count:rows.length});
    const rSum=summary(receipts),fSum=summary(fixed),vSum=summary(variables);
    const rCategories=await r.categories(userId),rBanks=await r.banks(userId);
    return {month:selected,isClosed:await isClosed(r,userId,selected),receipts,fixed,variables,
      summary:{receipts:{...rSum,largest:Math.max(0,...receipts.map(v=>v.amount_cents))},
        fixed:{...fSum,pending:safeCents(BigInt(fSum.total)-BigInt(fSum.paid))},
        variables:{...vSum,pending:safeCents(BigInt(vSum.total)-BigInt(vSum.paid))}},
      categories:rCategories,banks:rBanks};
  });

  const saveOneoff=(userId,kind,data,id=null)=>tr(userId,async r=>{
    if(!['receipt','variable'].includes(kind))fail('Tipo inválido.');
    const itemId=id==null?null:safeId(id);
    const old=itemId?await r.oneoff(userId,itemId):null;
    if(itemId&&(!old||old.kind!==kind))fail('Lançamento não encontrado.');
    const basic=await validateCommon(r,userId,data,old||{});
    const date=parseDate(data.event_date);if(kind==='receipt'&&date>localDate())fail('A data do recebimento não pode ser futura.');
    const months=[toMonth(date)];if(old){months.push(toMonth(old.event_date));if(old.paid_at)months.push(toMonth(old.paid_at));}
    await ensureOpen(r,userId,months);
    const bank=kind==='receipt'?
      ((old&&!Object.hasOwn(data,'bank_item_id')&&!Object.hasOwn(data,'bank_account_id'))?
        {bank_item_id:old.bank_item_id||null,bank_account_id:old.bank_account_id||null}:
        await bankInfo(r,userId,data)):
      {bank_item_id:null,bank_account_id:null};
    const row={...basic,...bank,event_date:date,kind};
    const result=itemId?await r.updateOneoff(userId,itemId,row):await r.createOneoff(userId,row);
    if(itemId&&Number(result)!==1)throw Error('FINANCE_UPDATE_UNCONFIRMED');
    return result;
  });
  const deleteOneoff=(userId,kind,id)=>tr(userId,async r=>{
    const itemId=safeId(id),old=await r.oneoff(userId,itemId);
    if(!old||old.kind!==kind)fail('Lançamento não encontrado.');
    await ensureOpen(r,userId,[toMonth(old.event_date),...(old.paid_at?[toMonth(old.paid_at)]:[])]);
    const result=await r.deleteOneoff(userId,itemId);
    if(Number(result)!==1)throw Error('FINANCE_DELETE_UNCONFIRMED');
    return result;
  });
  const payOneoff=(userId,id,paidAt)=>tr(userId,async r=>{
    const itemId=safeId(id),old=await r.oneoff(userId,itemId);
    if(!old||old.kind!=='variable')fail('Despesa não encontrada.');
    const date=paidAt?parseDate(paidAt):null;
    await ensureOpen(r,userId,[toMonth(old.event_date),...(old.paid_at?[toMonth(old.paid_at)]:[]),...(date?[toMonth(date)]:[])]);
    const result=await r.setOneoffPaid(userId,itemId,date);
    if(Number(result)!==1)throw Error('FINANCE_PAYMENT_UNCONFIRMED');
    return result;
  });
  const createFixed=(userId,data)=>tr(userId,async r=>{
    const common=await validateCommon(r,userId,data),start=parseMonth(data.start_month),day=Number(data.day_of_month);
    if(!Number.isInteger(day)||day<1||day>31)fail('Escolha um dia entre 1 e 31.');
    const duration=data.duration==='months'?Number(data.duration_months):null;
    if(data.duration!=='months'&&data.duration!=='until')fail('Selecione a duração.');
    if(duration!==null&&(!Number.isInteger(duration)||duration<1||duration>240))fail('Informe a duração entre 1 e 240 meses.');
    await ensureRange(r,userId,start,duration?shiftMonth(start,duration):null);
    const id=await r.createPlan(userId,start,duration);
    await r.upsertVersion(userId,id,start,{...common,day_of_month:day});
    return safeId(id);
  });
  const editFixed=(userId,id,month,data)=>tr(userId,async r=>{
    const planId=safeId(id),key=parseMonth(month),ctx=await fixedContext(r,userId,planId,key);
    if(!ctx.instance)fail('Despesa não encontrada neste mês.');
    const scope=data.scope==='only'?'only':'from';
    await ensureOpen(r,userId,[key]);
    if(ctx.instance.paid_at)fail('Este mês já foi pago. Desfaça o pagamento antes de editar.');
    const amount=toMoney(data.amount);
    if(scope==='only')return r.upsertOverride(userId,planId,key,amount);
    const end=endExclusive(ctx.plan);await ensureRange(r,userId,key,end);
    if(ctx.payments.some(p=>p.month_key>=key&&(!end||p.month_key<end)))fail('Há meses pagos neste período. Ajuste a alteração para depois deles.');
    const common=await validateCommon(r,userId,data,ctx.instance),day=Number(data.day_of_month);
    if(!Number.isInteger(day)||day<1||day>31)fail('Escolha um dia entre 1 e 31.');
    let duration;
    if(data.duration==='months'){
      duration=Number(data.duration_months);if(!Number.isInteger(duration)||duration<1||duration>240)fail('Informe a duração entre 1 e 240 meses.');
    }else if(data.duration==='until')duration=null;
    else duration=ctx.plan.duration_months;
    const newEnd=duration?shiftMonth(ctx.plan.start_month,duration):ctx.plan.ends_before;
    if(newEnd&&newEnd<=key)fail('A duração precisa incluir este mês.');
    if(newEnd&&newEnd<(end||'9999-12'))await ensureRange(r,userId,newEnd,end);
    await r.upsertVersion(userId,planId,key,{...common,day_of_month:day});
    return r.setDuration(userId,planId,duration);
  });
  const paidGuard=(ctx,start,end)=>{
    const paid=ctx.payments.filter(p=>p.month_key>=start&&(!end||p.month_key<end));
    if(paid.length)fail(`Há pagamentos a partir de ${displayMonth(paid[0].month_key)}. Preserve esses meses antes de continuar.`);
  };
  const fixedCommand=(userId,id,month,action,paidAt=null)=>tr(userId,async r=>{
    const planId=safeId(id),key=parseMonth(month),ctx=await fixedContext(r,userId,planId,key);
    if(!ctx.instance)fail('Despesa não encontrada neste mês.');
    await ensureOpen(r,userId,[key]);
    const end=endExclusive(ctx.plan);
    if(action==='pay'){
      if(ctx.instance.paused)fail('Despesa pausada.');if(ctx.instance.paid_at)fail('Despesa já paga.');
      const date=parseDate(paidAt);await ensureOpen(r,userId,[toMonth(date)]);
      const changed=await r.payFixed(userId,planId,key,date,{amount_cents:ctx.instance.amount_cents,
        due_date:ctx.instance.event_date,description:ctx.instance.description,
        category_id:ctx.instance.category_id,note:ctx.instance.note});
      if(Number(changed)!==1)throw Error('FINANCE_FIXED_PAY_UNCONFIRMED');
      return changed;
    }
    if(action==='unpay'){
      if(!ctx.instance.paid_at)fail('Pagamento não encontrado.');
      await ensureOpen(r,userId,[toMonth(ctx.instance.paid_at)]);
      const result=await r.unpayFixed(userId,planId,key);
      if(Number(result)!==1)throw Error('FINANCE_FIXED_UNPAY_UNCONFIRMED');
      return result;
    }
    if(action==='pause'){
      const effective=ctx.instance.paid_at?shiftMonth(key,1):key;
      if(end&&effective>=end)fail('Esta despesa já está no fim do prazo.');
      if(ctx.pauses.some(p=>!p.ends_before))fail('Despesa já pausada.');
      await ensureRange(r,userId,effective,end);paidGuard(ctx,effective,end);
      return r.pause(userId,planId,effective);
    }
    if(action==='resume'){
      const ongoing=ctx.pauses.find(p=>!p.ends_before&&p.start_month<=key);
      if(!ongoing)fail('Despesa não está pausada.');
      await ensureRange(r,userId,key,end);
      const result=ongoing.start_month===key ? await r.deletePause(userId,ongoing.id) : await r.resume(userId,ongoing.id,key);
      if(Number(result)!==1)throw Error('FINANCE_RESUME_UNCONFIRMED');
      return result;
    }
    if(action==='end'){
      const effective=ctx.instance.paid_at?shiftMonth(key,1):key;
      if(end&&effective>=end)fail('Despesa já terminou.');
      await ensureRange(r,userId,effective,end);paidGuard(ctx,effective,end);
      const result=await r.setEnd(userId,planId,effective);
      if(Number(result)!==1)throw Error('FINANCE_END_UNCONFIRMED');
      return result;
    }
    fail('Ação inválida.');
  });
  const cashFlow=(userId,year,month)=>repo.withSnapshot(async r=>{
    const last=parseMonth(`${year}-${String(month).padStart(2,'0')}`),start=shiftMonth(last,-11),end=shiftMonth(last,1);
    const movementMap=new Map();
    for(const row of await r.cashMovements(userId,start,end)){
      const key=row.month_key;
      if(!movementMap.has(key))movementMap.set(key,{income:0n,paid:0n});
      if(row.kind==='income')movementMap.get(key).income+=BigInt(String(safeCents(row.amount_cents)));
      else movementMap.get(key).paid+=BigInt(String(safeCents(row.amount_cents)));
    }
    const variablePending=new Map((await r.unpaidVariables(userId,start,end))
      .map(row=>[row.month_key,BigInt(String(safeCents(row.amount_cents)))]));
    const plans=[];
    for(const plan of await r.plans(userId)) plans.push({plan,versions:await r.versions(userId,plan.id),
      payments:await r.payments(userId,plan.id),pauses:await r.pauses(userId,plan.id),overrides:await r.overrides(userId,plan.id)});
    const points=[];
    for(let i=0;i<12;i++){
      const key=shiftMonth(start,i),[year,month]=key.split('-').map(Number);
      const realized=movementMap.get(key)||{income:0n,paid:0n};
      let pending=variablePending.get(key)||0n;
      for(const ctx of plans){
        if(!includesMonth(ctx.plan,key))continue;
        const item=buildFixed(ctx.plan,key,ctx);
        if(item&&!item.paused&&!item.paid_at)pending+=BigInt(item.amount_cents);
      }
      points.push({year,month,key,income_cents:safeCents(realized.income),
        total_outflow_cents:safeCents(realized.paid),result_cents:safeCents(realized.income-realized.paid),
        pending_cents:safeCents(pending)});
    }
    return {points,current:points[11]};
  });
  return Object.freeze({monthView,cashFlow,saveOneoff,deleteOneoff,payOneoff,createFixed,editFixed,fixedCommand,localDate});
}
module.exports={createFinanceControlAsyncService,safeCents,safeId};
