'use strict';

// E08-H - compras manuais, competencia, parcelas e rateio LOCAL MariaDB opt-in.
// Nao executa compartilhamento entre usuarios, Pluggy ou sincronizacao externa.
const { createPurchaseLedgerAsyncRepository } = require('../repositories/purchaseLedgerAsync.repository');

const MAX_ID = BigInt(Number.MAX_SAFE_INTEGER);
const asId = value => {
  const text = typeof value === 'bigint' ? String(value) : String(value ?? '').trim();
  if (!/^[1-9]\d*$/.test(text) || BigInt(text) > MAX_ID) throw new Error('Identificador inválido.');
  return Number(text);
};
function cents(value, { positive = false } = {}) {
  let raw;
  if (typeof value === 'bigint') raw = value;
  else if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) throw new Error('Valor monetário impreciso.');
    raw = BigInt(value);
  } else if (/^-?\d+$/.test(String(value ?? '').trim())) raw = BigInt(String(value).trim());
  else throw new Error('Valor monetário inválido.');
  if (raw > MAX_ID || raw < -MAX_ID || (positive && raw <= 0n)) throw new Error('Valor monetário fora do limite permitido.');
  return Number(raw);
}
function centsInput(raw) {
  if(typeof raw === 'number' && !Number.isSafeInteger(raw)) throw new Error('Valor monetário impreciso.');
  const text = String(raw ?? '').trim();
  if (!text || /^-/.test(text) || !/^(?:R\$\s*)?[\d.,\s]+$/.test(text)) throw new Error('Informe um valor válido.');
  const digits = text.replace(/\D/g, '');
  if (!digits) throw new Error('Informe um valor válido.');
  return cents(digits, { positive:true });
}
function dateOnly(raw) {
  const value = String(raw ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Data da compra inválida.');
  const [year, month, day] = value.split('-').map(Number);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) throw new Error('Data da compra inválida.');
  const dt = new Date(Date.UTC(year, month-1, day));
  if (dt.getUTCFullYear()!==year || dt.getUTCMonth()!==month-1 || dt.getUTCDate()!==day) throw new Error('Data da compra inválida.');
  return value;
}
function monthKey(year,month) {
  if (!Number.isSafeInteger(Number(year)) || Number(year)<2000 || Number(year)>2100 ||
      !Number.isSafeInteger(Number(month)) || Number(month)<1 || Number(month)>12) throw new Error('Competência inválida.');
  return `${Number(year)}-${String(Number(month)).padStart(2,'0')}`;
}
function monthFrom(value) {
  const text=String(value ?? '').trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(text)) throw new Error('Competência inválida.');
  const [year,month] = text.split('-').map(Number);
  monthKey(year,month);
  return {year,month};
}
function shift(year,month,delta) {
  const dt = new Date(Date.UTC(year,month-1+delta,1));
  return monthFrom(`${dt.getUTCFullYear()}-${String(dt.getUTCMonth()+1).padStart(2,'0')}`);
}
function firstDue({first_due, date, close_day, due_day}) {
  if (String(first_due || '').trim()) return monthFrom(first_due);
  const [year,month,day] = dateOnly(date).split('-').map(Number);
  const close = Number(close_day),due=Number(due_day);
  if (![close,due].every(v=>Number.isInteger(v)&&v>=1&&v<=31)) throw new Error('O cartão precisa de dias de fechamento e vencimento válidos.');
  const lastDay = new Date(Date.UTC(year,month,0)).getUTCDate();
  const offset=(close>due?1:0)+(day>=Math.min(close,lastDay)?1:0);
  return shift(year,month,offset);
}
function equalShares(total, personIds) {
  const safe = cents(total);
  const ids = [...new Set(personIds.map(asId))];
  if (!ids.length) return new Map();
  const base = Math.floor(safe / ids.length);
  let remain = safe - (base * ids.length);
  const result=new Map();
  ids.forEach(id=>{const bonus=remain?Math.sign(remain):0;result.set(id,base+bonus);remain-=bonus;});
  if (ids.reduce((s,id)=>s+BigInt(result.get(id)),0n)!==BigInt(safe)) throw Error('PURCHASE_ALLOCATION_MATH');
  return result;
}
function normalizePeople(raw) {
  const list = Array.isArray(raw) ? raw : (raw == null ? [] : [raw]);
  const ids = [...new Set(list.map(asId))];
  if (ids.length>100) throw new Error('Pessoas demais na distribuição.');
  return ids;
}
function amountFromShare(raw) {
  if (typeof raw === 'number' && !Number.isSafeInteger(raw)) throw new Error('Valor do rateio impreciso.');
  const text=String(raw ?? '').trim();
  if (!text || !/^(?:R\$\s*)?[\d.,\s]+$/.test(text)) throw new Error('Valor do rateio inválido.');
  const digits=text.replace(/\D/g,'');
  if(!digits) throw new Error('Valor do rateio inválido.');
  return cents(digits);
}
function exactShares(total, ids, amounts) {
  const sign=BigInt(cents(total))<0n?-1:1;
  const result=new Map();let sum=0n;
  for (const id of ids) {
    const raw=amounts?.[id] ?? amounts?.[String(id)];
    const amount=amountFromShare(raw);
    if (amount<0) throw new Error('Informe valores positivos para cada pessoa.');
    sum+=BigInt(amount);
    result.set(id,amount*sign);
  }
  if (sum!==BigInt(Math.abs(cents(total)))) throw new Error('A distribuição precisa fechar exatamente o valor da compra.');
  return result;
}

function createPurchaseLedgerAsyncService({ persistence, repository } = {}) {
  const repo=repository || createPurchaseLedgerAsyncRepository({persistence});
  const mutate=(userId,fn)=>repo.withMutation(asId(userId),fn);
  const snapshot=fn=>repo.withSnapshot(fn);
  async function requireOpen(r,userId,rows) {
    for(const row of rows) {
      const m=Number(row.due_month ?? row.month),y=Number(row.due_year ?? row.year);
      monthKey(y,m);
      if(await r.isClosed(userId,m,y))throw new Error(`O mês ${String(m).padStart(2,'0')}/${y} está fechado para edição.`);
    }
  }
  async function assertLocal(r,userId,row) {
    if(!row || Number(row.user_id)!==userId) throw new Error('Compra não encontrada.');
    if(row.import_id!=null) throw new Error('Compra importada exige o fluxo bancário específico.');
    if(await r.financialLink(userId,row.id) || await r.financialGuard(userId,row.id))
      throw new Error('Compra Pluggy protegida: operação indisponível neste caminho.');
    if(await r.projection(userId,row.id) || await r.localShareEntry(row.id))
      throw new Error('Compra compartilhada exige conciliação e notificações próprias.');
    // Mesmo uma compra local pode conter rateio legado com contato que se vinculou
    // posteriormente a outra conta: nenhuma mutacao pode contornar a conciliacao.
    const existing = await r.allocations(userId,row.id);
    if(existing.some(a => String(a.status || 'active') === 'deleted' || !Number(a.active)))
      throw new Error('Rateio histórico de contato excluído ou desativado deve ser preservado.');
    await rejectLinkedPeople(r,userId,existing.map(a => asId(a.person_id)));
  }
  async function scope(r,userId,txnId,mode) {
    const source=await r.txn(userId,asId(txnId));
    if(!source) throw new Error('Compra não encontrada.');
    if(source.recurring_rule_id!=null) throw new Error('Recorrência exige atualização conjunta do agendamento e das próximas ocorrências.');
    const kind=String(mode || 'single').trim().toLowerCase();
    if (!['single','future'].includes(kind))throw new Error('Escopo inválido.');
    let rows=[source];
    if(kind==='future') {
      const root=asId(source.parent_txn_id || source.id);
      const all=await r.chain(userId,root);
      const from=monthKey(source.due_year,source.due_month);
      rows=all.filter(row=>monthKey(row.due_year,row.due_month)>=from);
      if(!rows.some(row=>Number(row.id)===Number(source.id)))throw Error('PURCHASE_CHAIN_INCONSISTENT');
    }
    for(const row of rows)await assertLocal(r,userId,row);
    await requireOpen(r,userId,rows);
    return {source,rows};
  }
  async function category(r,userId,id,oldIds=[]) {
    if (id==null || String(id).trim()==='')return null;
    const parsed=asId(id),existing=await r.category(userId,parsed);
    if(!existing || (!Number(existing.active)&&!oldIds.includes(parsed))) throw new Error('Categoria indisponível.');
    return parsed;
  }
  async function rejectLinkedPeople(r,userId,ids) {
    for(const id of ids) if(await r.personLink(userId,id) || await r.emailLinkedPerson(userId,id))
      throw new Error('Contato vinculado a outra conta exige projeção e notificações entre usuários.');
  }
  async function makeManual(userId,form={}) {
    return mutate(userId,async r=>{
      userId=asId(userId);
      const cardId=asId(form.card_id),card=await r.card(userId,cardId);
      if(!card || !Number(card.active))throw new Error('Cartão não encontrado ou desativado.');
      if(await r.sharedCard(userId,cardId))throw new Error('Cartão compartilhado exige propagação transacional entre contas.');
      const when=dateOnly(form.date),description=String(form.description??'').trim();
      if(!description || Buffer.byteLength(description,'utf8')>85)throw new Error('Descrição inválida ou muito longa.');
      const total=centsInput(form.amount);
      const installments=form.installments==null||form.installments===''?1:Number(form.installments);
      if(!Number.isSafeInteger(installments) || installments<1 || installments>120)throw new Error('Quantidade de parcelas inválida.');
      const recurring=['1','true','on','sim'].includes(String(form.is_recurring||'').toLowerCase());
      if(recurring && installments!==1)throw new Error('Recorrência mensal não pode ter várias parcelas.');
      const start=firstDue({first_due:form.first_due,date:when,close_day:card.close_day,due_day:card.due_day});
      const dueMonths=Array.from({length:installments},(_,index)=>shift(start.year,start.month,index));
      await requireOpen(r,userId,dueMonths);
      const categoryId=await category(r,userId,form.purchase_category_id);
      const people=(await r.people(userId)).filter(p=>Number(p.active)===1&&String(p.status||'active')!=='deleted');
      const assign=['1','true','on','sim'].includes(String(form.assign_to_owner||'').toLowerCase());
      const person=assign
        ? people.find(p=>String(p.profile_kind||'')==='self'||Number(p.is_owner)===1)
        : (people.length===1?people[0]:null);
      if(assign&&!person)throw new Error('Perfil próprio indisponível.');
      if(person)await rejectLinkedPeople(r,userId,[asId(person.id)]);
      const now=new Date().toISOString();
      const ruleId=recurring?asId(await r.createRule(userId,cardId,description,total,categoryId,when,start.month,start.year,now)):null;
      const base=Math.floor(total/installments),rem=total%installments;
      const ids=[];let root=null;let sum=0n;
      for(let i=0;i<dueMonths.length;i++) {
        const m=dueMonths[i],amount=(i===installments-1?base+rem:base);
        const desc=installments>1?`${description} (${String(i+1).padStart(2,'0')}/${String(installments).padStart(2,'0')})`:description;
        if(Buffer.byteLength(desc,'utf8')>85)throw new Error('Descrição da parcela muito longa.');
        const id=asId(await r.createTxn(userId,cardId,when,desc,amount,m.month,m.year,root,ruleId,categoryId,now));
        if(root==null)root=id;
        ids.push(id);sum+=BigInt(amount);
        if(person)await r.createAlloc(userId,id,asId(person.id),amount,now);
      }
      if(sum!==BigInt(total))throw Error('PURCHASE_INSTALLMENT_SUM_MISMATCH');
      return {created_ids:ids,first_due:monthKey(start.year,start.month),installments,amount_cents:total,
        recurring_rule_id:ruleId,auto_person_id:person?asId(person.id):null};
    });
  }
  async function setAllocation(userId,txnId,body={}) {
    return mutate(userId,async r=>{
      userId=asId(userId);
      const {source,rows}=await scope(r,userId,txnId,body.apply_scope);
      const ids=normalizePeople(body.person_ids);
      const people=await r.people(userId),valid=new Map(people.map(p=>[asId(p.id),p]));
      for(const id of ids) {
        const person=valid.get(id);
        if(!person || !Number(person.active) || String(person.status||'active')==='deleted')
          throw new Error('Pessoa indisponível para um novo rateio.');
      }
      await rejectLinkedPeople(r,userId,ids);
      for(const row of rows) {
        const old=await r.allocations(userId,row.id);
        if(old.some(a=>String(a.status||'active')==='deleted'||!Number(a.active)))
          throw new Error('Rateio histórico de contato excluído ou desativado deve ser preservado.');
        await rejectLinkedPeople(r,userId,old.map(a=>asId(a.person_id)));
      }
      const mode=String(body.split_mode||'').trim().toLowerCase();
      if(ids.length>1&&!['equal','exact'].includes(mode))throw new Error('Escolha partes iguais ou valores definidos.');
      const amounts=rows.map(row=>cents(row.amount_cents));
      if(mode==='exact'&&ids.length>1&&amounts.some(v=>v!==amounts[0]))
        throw new Error('Valores definidos só podem ser aplicados a parcelas de valor idêntico.');
      const stamp=new Date().toISOString();
      for(let i=0;i<rows.length;i++) {
        const row=rows[i],value=amounts[i];
        const shares=mode==='exact'&&ids.length>1?exactShares(value,ids,body.share_amounts):equalShares(value,ids);
        await r.deleteAllocs(userId,row.id);
        for(const id of ids)await r.createAlloc(userId,row.id,id,shares.get(id),stamp);
        if([...shares.values()].reduce((s,v)=>s+BigInt(v),0n)!==BigInt(value)&&ids.length)
          throw Error('PURCHASE_SHARE_TOTAL_MISMATCH');
      }
      return {affected_count:rows.length,source_id:asId(source.id),person_ids:ids,split_mode:ids.length>1?mode:'equal'};
    });
  }
  async function move(userId,txnId,body={}) {
    return mutate(userId,async r=>{
      userId=asId(userId);
      const {source,rows}=await scope(r,userId,txnId,body.apply_scope);
      if(rows.some(row=>row.recurring_rule_id!=null))throw new Error('Recorrência exige atualização do agendamento original.');
      const target=monthFrom(body.target_month_key);
      const delta=(target.year-Number(source.due_year))*12+target.month-Number(source.due_month);
      const updates=rows.map(row=>({row,dest:shift(Number(row.due_year),Number(row.due_month),delta)}));
      await requireOpen(r,userId,updates.map(v=>v.dest));
      for(const {row,dest} of updates) {
        if(Number(await r.moveTxn(userId,row.id,dest.month,dest.year))!==1)throw Error('PURCHASE_MOVE_CONCURRENT_CHANGE');
      }
      return {affected_count:updates.length,first_due:monthKey(target.year,target.month)};
    });
  }
  async function categorize(userId,txnId,body={}) {
    return mutate(userId,async r=>{
      userId=asId(userId);
      const {rows}=await scope(r,userId,txnId,body.apply_scope);
      const existingIds=rows.map(row=>Number(row.purchase_category_id||0));
      const categoryId=await category(r,userId,body.purchase_category_id,existingIds);
      for(const row of rows) {
        if(Number(await r.categorizeTxn(userId,row.id,categoryId))!==1)throw Error('PURCHASE_CATEGORY_CONCURRENT_CHANGE');
      }
      return {affected_count:rows.length,purchase_category_id:categoryId};
    });
  }
  async function inspect(userId,txnId) {
    userId=asId(userId);return snapshot(async r=>{
      const item=await r.txn(userId,asId(txnId));if(!item)return null;
      const allocs=await r.allocations(userId,item.id);
      return {id:asId(item.id),card_id:asId(item.card_id),description:item.description,
        amount_cents:cents(item.amount_cents),due_month:Number(item.due_month),due_year:Number(item.due_year),
        purchase_category_id:item.purchase_category_id,allocations:allocs.map(a=>({person_id:asId(a.person_id),share_cents:cents(a.share_cents)}))};
    });
  }
  return Object.freeze({makeManual,setAllocation,move,categorize,inspect});
}
module.exports={createPurchaseLedgerAsyncService,firstDue,equalShares,exactShares,centsInput,dateOnly,monthFrom};
