/* AcerttaPay 8.2.1 - financial cards and drawer. Business rules are server-side. */
(() => {
 'use strict';
 const root=document.querySelector('[data-finance-control]');
 if(!root)return;
 let parsed;
 try{parsed=JSON.parse(document.getElementById('ac-finance-data').textContent)}catch(error){console.error('[finance-control] Falha ao ler dados.',error);return}
 const view=parsed.view,csrf=parsed.csrf,pages={receipt:1,fixed:1,variable:1};
 const labels={receipt:'recebimento',fixed:'despesa fixa',variable:'despesa variável'};
 const titleCase={receipt:'Recebimento',fixed:'Despesa fixa',variable:'Despesa variável'};
 const drawer=document.getElementById('ac-finance-drawer'),confirm=document.getElementById('ac-finance-confirm');
 const form=document.getElementById('ac-finance-form'),fields=drawer.querySelector('[data-finance-fields]'),actions=drawer.querySelector('[data-finance-actions]');
 const errorNode=drawer.querySelector('[data-finance-error]');
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const money=c=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(c||0)/100);
 const fmtInput=c=>money(c);
 const shortDate=d=>d?`${d.slice(8,10)}/${d.slice(5,7)}`:'—';
 const displayDate=iso=>/^\d{4}-\d{2}-\d{2}$/.test(String(iso||''))?`${iso.slice(8,10)}/${iso.slice(5,7)}/${iso.slice(0,4)}`:'';
 function parseDateField(value){
  const raw=String(value||'').trim(),br=raw.match(/^(\d{2})\/(\d{2})\/(\d{4})$/),iso=raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const date=br?`${br[3]}-${br[2]}-${br[1]}`:iso?raw:'';
  if(!date)return null;
  const d=new Date(date+'T12:00:00Z');
  return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===date?date:null;
 }
 const dateInput=(name,value)=>`<span class="ac-finance-date-wrap"><input type="text" name="${name}" value="${esc(displayDate(value))}" placeholder="DD/MM/AAAA" inputmode="numeric" autocomplete="off" data-finance-date required maxlength="10"><span class="ac-finance-calendar" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="18" height="18"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18"/></svg></span><input type="date" class="ac-finance-native-picker" data-finance-picker aria-label="Escolher data no calendário" value="${esc(value||'')}" tabindex="-1"></span>`;
 const maskValue=input=>{
  const digits=String(input.value).replace(/\D/g,'').slice(0,14);
  const cents=Number(digits||'0');
  input.value=money(cents);
  input.setSelectionRange?.(input.value.length,input.value.length);
 };

 const monthLabel=ym=>{const [y,m]=ym.split('-');return `${['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'][Number(m)-1]} de ${y}`;};
 const localToday=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
 const list=type=>type==='receipt'?view.receipts:type==='fixed'?view.fixed:view.variables;
 const categoryName=id=>view.categories.find(c=>Number(c.id)===Number(id))?.name||'';
 const status=item=>item.paused?'Pausada':item.paid_at?'Paga':item.event_date<localToday()?'Vencida':'Pendente';
 const button=(act,type,id,title,symbol)=>`<button type="button" data-finance-act="${act}" data-type="${type}" data-id="${id}" aria-label="${title}" title="${title}" ${view.isClosed?'disabled':''}>${symbol}</button>`;
 function rowHtml(item,type){
  const state=status(item);
  const day=type==='fixed'?`dia ${String(item.day_of_month).padStart(2,'0')}`:shortDate(item.event_date);
  let controls=button('edit',type,item.id,'Editar','✎');
  if(type!=='receipt'&&!item.paused)controls+=button('payment',type,item.id,item.paid_at?'Desfazer pagamento':'Marcar como pago',item.paid_at?'↶':'✓');
  if(type!=='fixed')controls+=button('delete',type,item.id,'Excluir','×');
  const visibleState=type==='receipt'?'':`<small><span class="ac-finance-pill ${state==='Pausada'?'paused':state==='Vencida'?'overdue':''}">${state}</span></small>`;
  return `<div class="ac-finance-row"><div><strong title="${esc(item.description)}">${esc(item.description)}</strong><small>${esc(categoryName(item.category_id))}</small>${visibleState}</div><div class="fin-date">${esc(day)}</div><div class="fin-value">${item.paused?'—':esc(money(item.amount_cents))}</div><div class="fin-actions">${controls}</div></div>`;
 }
 function renderType(type){
  const rows=list(type), total=rows.length,pageCount=Math.max(1,Math.ceil(total/15));pages[type]=Math.max(1,Math.min(pageCount,pages[type]));
  const shown=rows.slice((pages[type]-1)*15,pages[type]*15);
  root.querySelector(`[data-finance-rows="${type}"]`).innerHTML=shown.length?shown.map(r=>rowHtml(r,type)).join(''):`<div class="ac-finance-empty">Nenhum lançamento neste mês</div>`;
  root.querySelector(`[data-finance-footer="${type}"]`).innerHTML=`<small>${total} ${total===1?'lançamento':'lançamentos'}</small>${pageCount>1?`<div class="ac-finance-pager"><button type="button" data-finance-page="${type}" data-step="-1" ${pages[type]===1?'disabled':''} aria-label="Página anterior">‹</button><span>${pages[type]} / ${pageCount}</span><button type="button" data-finance-page="${type}" data-step="1" ${pages[type]===pageCount?'disabled':''} aria-label="Próxima página">›</button></div>`:''}`;
 }
 ['receipt','fixed','variable'].forEach(renderType);
 let pending=null,previousFocus=null,submitBusy=false,confirmJob=null;
 const field=(label,element,wide=false)=>`<label class="${wide?'wide':''}">${label}${element}</label>`;
 const input=(name,type,value='',extra='')=>`<input id="ac-fin-${name}" name="${name}" type="${type}" value="${esc(value)}" ${extra}>`;
 const categorySelect=id=>`<select name="category_id" data-op-rich-select data-rich-searchable="1"><option value="">Sem categoria</option>${view.categories.filter(c=>Number(c.active)===1||Number(c.id)===Number(id)).map(c=>`<option value="${c.id}" ${Number(c.id)===Number(id)?'selected':''}>${esc(c.name)}</option>`).join('')}</select>`;
 const note=v=>`<textarea name="note" rows="3" maxlength="500">${esc(v)}</textarea>`;
 const bankSelect=row=>{
  if(!view.banks.length)return '';
  const oldValue=row?.bank_item_id&&row?.bank_account_id?`${row.bank_item_id}|${row.bank_account_id}`:null;
  const unavailable=oldValue&&!view.banks.some(b=>`${b.item_id}|${b.account_id}`===oldValue);
  return field('Banco (opcional)',`<select name="bank" data-op-rich-select><option value="">Nenhum</option>${unavailable?`<option value="${esc(oldValue)}" selected data-bank-unavailable="1">Conta anterior (indisponível)</option>`:''}${view.banks.map(b=>{const v=`${b.item_id}|${b.account_id}`;return `<option value="${esc(v)}" ${v===oldValue?'selected':''}>${esc(b.institution_name||b.name)} · ${esc(b.name)}${b.number_last4?' ••••'+esc(b.number_last4):''}</option>`}).join('')}</select>`,true);
 };
 const buttons=primary=>`<button type="button" data-finance-dismiss>Cancelar</button><button class="primary" type="submit">${primary}</button>`;
 function openDrawer(title,html,buttonsHtml,ctx){
  if(view.isClosed)return alertClosed();
  form.onchange=null;
  pending=ctx;previousFocus=document.activeElement;drawer.querySelector('h2').textContent=title;fields.innerHTML=html;actions.innerHTML=buttonsHtml;window.enhanceOpRichSelects?.(fields);errorNode.hidden=true;drawer.hidden=false;document.body.classList.add('ac-finance-modal-open');
  // Mobile/PWA: do not summon the keyboard while the sheet is rising.
  if(!window.matchMedia('(max-width:767px)').matches && !document.body.classList.contains('op-device-phone'))
   drawer.querySelector('input:not([type="hidden"]),select,textarea')?.focus({preventScroll:true});
 }
 function closeDrawer(){if(submitBusy)return;drawer.hidden=true;pending=null;document.body.classList.remove('ac-finance-modal-open');previousFocus?.focus?.({preventScroll:true});}
 function alertClosed(){if(typeof window.showAppToast==='function')window.showAppToast('Este mês está fechado.',{tone:'error'});else window.alert('Este mês está fechado.');}
 function showError(message){errorNode.textContent=message;errorNode.hidden=false;}
 function findRecord(type,id){return list(type).find(r=>String(r.id)===String(id));}
 function openOneoff(type,row){
  const date=row?.event_date||(view.month===localToday().slice(0,7)?localToday():'');
  const html=field('Nome',input('description','text',row?.description||'','required maxlength="90" autocomplete="off"'),true)
   +field('Valor (R$)',input('amount','text',row?fmtInput(row.amount_cents):'','required inputmode="numeric" data-finance-money placeholder="R$ 0,00"'))
   +field(type==='receipt'?'Data do recebimento':'Vencimento',dateInput('event_date',date))
   +field('Categoria',categorySelect(row?.category_id),true)
   +(type==='receipt'?bankSelect(row):'')
   +field('Observação (opcional)',note(row?.note||''),true);
  openDrawer(row?`Editar ${labels[type]}`:type==='variable'?'Nova despesa variável':'Novo recebimento',html,buttons(row?'Salvar alterações':type==='receipt'?'Registrar recebimento':'Cadastrar despesa'),{action:row?'editOneoff':'createOneoff',type,id:row?.id||null});
 }
 function durationControl(row){return `<div class="wide"><label>Até quando?</label><div class="ac-finance-options"><label><input type="radio" name="duration" value="until" ${!row?.duration_months?'checked':''}> Até encerrar</label><label><input type="radio" name="duration" value="months" ${row?.duration_months?'checked':''}> Por meses</label></div></div>${field('Quantidade de meses',input('duration_months','number',row?.duration_months||12,'min="1" max="240" step="1"'))}`;}
 function openFixed(row){
  const has=!!row;let html=field('Nome',input('description','text',row?.description||'','required maxlength="90"'),true)
   +field('Valor mensal (R$)',input('amount','text',row?fmtInput(row.base_amount_cents):'','required inputmode="numeric" data-finance-money placeholder="R$ 0,00"'))
   +field('Dia do vencimento',input('day_of_month','number',row?.day_of_month||5,'min="1" max="31" required'))
   +field('Categoria',categorySelect(row?.category_id),true)
   +(!has?field('Início',input('start_month','month',view.month,'required'),true):'')
   +durationControl(row)
   +field('Observação (opcional)',note(row?.note||''),true)
   +(has?`<div class="wide"><label>Aplicar alteração</label><div class="ac-finance-options"><label><input type="radio" name="scope" value="from" checked> Este mês e os próximos</label><label><input type="radio" name="scope" value="only"> Só este mês (valor)</label></div></div><div class="ac-finance-status wide">Status <span class="${row.paused?'paused':''}">${row.paused?'Pausada':'Ativa'}</span></div>`:'');
  const controls=buttons(has?'Salvar alterações':'Cadastrar despesa')+(has?`<button type="button" data-finance-command="${row.paused?'resume':'pause'}">${row.paused?'Reativar':'Pausar'}</button><button type="button" class="destructive" data-finance-command="end">Encerrar</button>`:'');
  openDrawer(has?'Editar despesa fixa':'Nova despesa fixa',html,controls,{action:has?'editFixed':'createFixed',type:'fixed',id:row?.id||null});
  const sync=()=>{
   const only=form.querySelector('input[name="scope"]:checked')?.value==='only';
   form.querySelectorAll('[name="description"],[name="day_of_month"],[name="category_id"],[name="note"],[name="duration"],[name="duration_months"]').forEach(el=>{el.disabled=!!only;el.__opRichSync?.();});
   const months=form.querySelector('[name="duration_months"]');if(months){const byMonth=form.querySelector('input[name="duration"]:checked')?.value==='months';months.closest('label').hidden=!byMonth||!!only;}
  };
  form.onchange=sync;
  sync();
 }
 function openPayment(type,row){
  const html=`<div class="wide"><strong>${esc(row.description)}</strong><div>${money(row.amount_cents)} · vence ${shortDate(row.event_date)}</div></div>`
   +field('Data do pagamento',dateInput('paid_at',localToday()),true);
  openDrawer('Registrar pagamento',html,buttons('Confirmar pagamento'),{action:'pay',type,id:row.id});
 }
 function openNew(type){if(!labels[type])return;if(type==='fixed')openFixed(null);else openOneoff(type,null)}
 window.AcFinanceV820={openNew};
 root.addEventListener('click',event=>{
  const btn=event.target.closest('button');if(!btn)return;
  const page=btn.dataset.financePage;if(page){pages[page]+=Number(btn.dataset.step);renderType(page);return}
  const newType=btn.dataset.financeNew;if(newType){openNew(newType);return}
  const action=btn.dataset.financeAct;if(!action)return;
  const type=btn.dataset.type,row=findRecord(type,btn.dataset.id);if(!row)return;
  if(view.isClosed)return alertClosed();
  if(action==='edit'){type==='fixed'?openFixed(row):openOneoff(type,row);return}
  if(action==='payment'){
    if(row.paid_at)askConfirm('Desfazer pagamento?',`Marcar ${row.description} como pendente?`,()=>send(type==='fixed'?`/finance-control/fixed/${row.id}/action`:`/finance-control/oneoffs/${row.id}/payment`,type==='fixed'?{action:'unpay',month:view.month}:{paid_at:''}));
    else openPayment(type,row);
    return;
  }
  if(action==='delete')askConfirm(`Excluir ${labels[type]}?`,`Excluir ${row.description}?`,()=>send(`/finance-control/oneoffs/${row.id}/delete`,{kind:type}));
 });
 function askConfirm(title,message,job){confirmJob=job;confirm.querySelector('h2').textContent=title;confirm.querySelector('p').textContent=message;confirm.hidden=false;confirm.querySelector('[data-finance-confirm]').focus();}
 function cancelConfirm(){confirm.hidden=true;confirmJob=null}
 confirm.querySelectorAll('[data-finance-cancel]').forEach(b=>b.addEventListener('click',cancelConfirm));
 confirm.querySelector('[data-finance-confirm]').addEventListener('click',async()=>{const job=confirmJob;if(!job||submitBusy)return;const ok=await job();if(!ok)cancelConfirm();});
 drawer.addEventListener('click',event=>{if(event.target.closest('[data-finance-dismiss]'))closeDrawer();});
 document.addEventListener('keydown',event=>{if(event.key!=='Escape')return;if(!confirm.hidden)cancelConfirm();else if(!drawer.hidden)closeDrawer()});
 function formData(){
  const fd=new FormData(form),obj=Object.fromEntries(fd.entries());
  const bank=String(obj.bank||'');
  if(Object.hasOwn(obj,'bank')){
   const old=pending?.id?findRecord('receipt',pending.id):null;
   const oldValue=old?.bank_item_id&&old?.bank_account_id?`${old.bank_item_id}|${old.bank_account_id}`:null;
   const chosen=form.querySelector('[name="bank"]')?.selectedOptions?.[0];
   if(chosen?.dataset.bankUnavailable==='1'&&bank===oldValue){/* keep previous association untouched */}
   else if(bank){const ix=bank.indexOf('|');obj.bank_item_id=bank.slice(0,ix);obj.bank_account_id=bank.slice(ix+1)}
   else{obj.bank_item_id=null;obj.bank_account_id=null;}
  }
  delete obj.bank;
  for(const name of ['event_date','paid_at']){
   if(!Object.hasOwn(obj,name))continue;
   const parsed=parseDateField(obj[name]);
   if(!parsed){showError('Informe uma data válida (DD/MM/AAAA).');form.querySelector(`[name="${name}"]`)?.focus();return null;}
   obj[name]=parsed;
  }
  return obj;
 }
 form.addEventListener('input',event=>{
  const el=event.target;
  if(el.matches('[data-finance-money]'))maskValue(el);
  if(el.matches('[data-finance-date]')){const picker=el.closest('.ac-finance-date-wrap')?.querySelector('[data-finance-picker]');const value=parseDateField(el.value);if(picker&&value)picker.value=value;}
 });
 form.addEventListener('change',event=>{
  if(event.target.matches('[data-finance-picker]')){const input=event.target.closest('.ac-finance-date-wrap')?.querySelector('[data-finance-date]');if(input)input.value=displayDate(event.target.value);}
 });
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(submitBusy||!pending)return;
  if(!form.reportValidity())return;
  const data=formData();if(!data)return;let path;
  switch(pending.action){
   case 'createOneoff':path='/finance-control/oneoffs';data.kind=pending.type;break;
   case 'editOneoff':path=`/finance-control/oneoffs/${pending.id}/edit`;data.kind=pending.type;break;
   case 'createFixed':path='/finance-control/fixed';break;
   case 'editFixed':path=`/finance-control/fixed/${pending.id}/edit`;data.month=view.month;break;
   case 'pay':path=pending.type==='fixed'?`/finance-control/fixed/${pending.id}/action`:`/finance-control/oneoffs/${pending.id}/payment`;if(pending.type==='fixed'){data.month=view.month;data.action='pay'}break;
   default:return;
  }
  await send(path,data,event.submitter);
 });
 actions.addEventListener('click',event=>{
  const b=event.target.closest('[data-finance-command]');if(!b||!pending)return;
  const mode=b.dataset.financeCommand;
  const paid=findRecord('fixed',pending.id)?.paid_at;
  const when=(paid&&(mode==='pause'||mode==='end'))?'do próximo mês':'deste mês';
  askConfirm(mode==='pause'?'Pausar despesa?':mode==='resume'?'Reativar despesa?':'Encerrar despesa?',`${mode==='end'?'Encerrar':mode==='pause'?'Pausar':'Reativar'} a partir ${when}?`,()=>send(`/finance-control/fixed/${pending.id}/action`,{month:view.month,action:mode}));
 });
 async function send(url,data,target=null){
  if(submitBusy)return false;
  submitBusy=true;errorNode.hidden=true;
  const nodes=[...drawer.querySelectorAll('button'),...confirm.querySelectorAll('button'),...root.querySelectorAll('button')];
  const disabled=nodes.map(el=>el.disabled);
  const busy=target||(!confirm.hidden?confirm.querySelector('[data-finance-confirm]'):actions.querySelector('button[type="submit"]'));
  const previous=busy?.innerHTML;
  if(busy){busy.innerHTML='<span class="ac-finance-loading-indicator" aria-hidden="true"></span>Processando…';busy.setAttribute('aria-busy','true');}
  nodes.forEach(b=>b.disabled=true);
  try{
   const response=await fetch(url,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'manual',headers:{'Content-Type':'application/json','Accept':'application/json','X-Requested-With':'AcerttaPay'},body:JSON.stringify({...data,_csrf:csrf})});
   if(response.type==='opaqueredirect'||response.status>=300&&response.status<400)throw new Error('Entre novamente para continuar.');
   const result=await response.json().catch(()=>null);
   if(!response.ok||!result?.ok)throw new Error(result?.message||'Não foi possível salvar.');
   window.location.reload();
   return true;
  }catch(error){const message=error.message||'Não foi possível salvar.';if(!drawer.hidden)showError(message);else if(typeof window.showAppToast==='function')window.showAppToast(message,{tone:'error'});else window.alert(message);return false;}
  finally{submitBusy=false;nodes.forEach((b,i)=>b.disabled=disabled[i]);if(busy){busy.innerHTML=previous;busy.removeAttribute('aria-busy');}}
 }

 const params=new URLSearchParams(location.search),newType=params.get('finance_new');
 if(newType&&labels[newType]){history.replaceState(null,'',location.pathname);window.setTimeout(()=>openNew(newType),80)}
})();
