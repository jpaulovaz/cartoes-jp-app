'use strict';
(function(){
  const root=document.querySelector('[data-reconnect-import]');
  if(!root)return;
  const url=root.dataset.importUrl;
  const get=sel=>root.querySelector(sel);
  const listNode=get('[data-import-list]'),summaryNode=get('[data-import-summary]');
  const countNode=get('[data-import-count]'),selectedNode=get('[data-import-selected]');
  const all=get('[data-import-select-all]'),start=get('[data-import-start]'),refresh=get('[data-import-refresh]');
  const jobNode=get('[data-import-job]'),reportNode=get('[data-import-report]');
  const csrf=get('[data-import-csrf]')?.value||'';
  const selected=new Set();
  const fmt=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
  const key=r=>r.account_id+'|'+r.transaction_id;
  const STAGES={queued:'Preparando a importação',collecting:'Consultando a Pluggy',importing:'Importando as compras autorizadas',
    completed:'Importação concluída',failed:'Importação interrompida por erro',interrupted:'Execução interrompida'};
  let view=null,jobId=null,timer=null,busy=false;
  const text=(parent,tag,value,cls)=>{const el=document.createElement(tag);if(cls)el.className=cls;el.textContent=value;parent.appendChild(el);return el;};
  function message(where,value){if(where)where.textContent=value;}
  function disable(state){busy=state;start.disabled=state||!selected.size;refresh.disabled=state;all.disabled=state;}
  function updateSelected(){
    const visible=view?.credit||[];
    const available=visible.filter(r=>r.state==='ready');
    const n=available.filter(r=>selected.has(key(r))).length;
    message(selectedNode,`${n} selecionada${n===1?'':'s'}`);
    all.checked=!!available.length&&n===available.length;
    all.indeterminate=n>0&&n<available.length;
    disable(busy);
  }
  function paintList(){
    listNode.replaceChildren();
    const entries=view?.credit||[];
    if(!entries.length){text(listNode,'p','Nenhuma compra aguardando importação neste lote.','ap-reconnect-import-empty');return;}
    for(const row of entries){
      const line=document.createElement('label');line.className='ap-reconnect-import-row';
      const check=document.createElement('input');check.type='checkbox';check.disabled=row.state!=='ready'||busy;
      check.checked=selected.has(key(row));check.setAttribute('aria-label','Selecionar '+(row.description||'transação'));
      check.addEventListener('change',()=>{if(check.checked)selected.add(key(row));else selected.delete(key(row));updateSelected();});
      const info=document.createElement('span');info.className='ap-reconnect-import-row-copy';
      text(info,'strong',row.description||'Transação Pluggy');
      text(info,'small',[row.date,row.card_name,row.state==='ready'?'Pronta para conferir':row.state==='unmapped'?'Cartão não vinculado':'Protegida'].filter(Boolean).join(' · '));
      text(line,'span','', 'ap-reconnect-import-cell-check').appendChild(check);
      line.appendChild(info);text(line,'strong',fmt.format((Number(row.amount_cents)||0)/100),'ap-reconnect-import-amount');
      listNode.appendChild(line);
    }
    updateSelected();
  }
  function showReport(job){
    reportNode.replaceChildren();
    const report=job?.report;if(!report||!['completed','failed','interrupted'].includes(job.status))return;
    const totals=[`${report.created||0} importada(s)`,`${report.already||0} já existente(s)`,
      `${report.duplicate_review||0} em duplicidade`,`${report.blocked||0} bloqueada(s)`,
      `${report.not_available||0} não retornada(s) pela Pluggy`].join(' · ');
    text(reportNode,'p',totals,'ap-reconnect-import-totals');
    if(report.results?.length){
      const details=document.createElement('details');
      const summary=document.createElement('summary');summary.textContent='Ver resultado de cada compra';details.appendChild(summary);
      const body=document.createElement('div');body.className='ap-reconnect-import-results';
      const labels={created:'Importada',already:'Já existente',duplicate_review:'Possível duplicidade',
        blocked:'Bloqueada',not_available:'Não retornada'};
      for(const r of report.results){
        const item=document.createElement('p');
        item.textContent=[r.date,r.description,labels[r.status]||r.status,r.reason].filter(Boolean).join(' · ');
        body.appendChild(item);
      }
      details.appendChild(body);reportNode.appendChild(details);
    }
  }
  function showJob(job){
    if(!job){jobNode.classList.add('hidden');return;}
    jobNode.classList.remove('hidden');
    jobNode.textContent=(STAGES[job.status]||'Estado da importação')+(job.errorCode?' · '+job.errorCode:'');
    showReport(job);
    if(['queued','collecting','importing'].includes(job.status)){
      jobId=job.id;disable(true);schedule();
    }else{
      jobId=null;disable(false);
    }
  }
  function schedule(){clearTimeout(timer);if(jobId)timer=setTimeout(poll,2000);}
  async function json(path,opts){
    const response=await fetch(path,{credentials:'same-origin',cache:'no-store',headers:{accept:'application/json',...(opts?.body?{'content-type':'application/json'}:{})},...opts});
    const data=await response.json();
    if(!response.ok||!data.ok)throw Error(data.error||'Não foi possível consultar o servidor.');
    return data;
  }
  async function poll(){
    if(!jobId)return;
    try{
      const data=await json(url+'/jobs/'+encodeURIComponent(jobId));
      if(data.job){showJob(data.job);if(!jobId)await load({preserveReport:true});}
    }catch(_){message(jobNode,'Sem resposta do servidor. A operação pode continuar. Use Atualizar lista antes de repetir.');schedule();}
  }
  async function load({preserveReport=false}={}){
    try{
      const data=await json(url);
      view=data;
      if(data.summary.approved_credit||data.summary.approved_bank||data.job)root.classList.remove('hidden');
      else {root.classList.add('hidden');return;}
      const valid=new Set(data.credit.filter(r=>r.state==='ready').map(key));
      for(const id of [...selected])if(!valid.has(id))selected.delete(id);
      message(countNode,`${data.summary.ready} disponível(is)`);
      message(summaryNode,`${data.summary.approved_credit} compras autorizadas · ${data.summary.already} já vinculada(s) · ${data.summary.blocked} protegida(s)`+
        (data.summary.approved_bank?` · ${data.summary.approved_bank} movimentação(ões) bancária(s) fora deste lote`:'')+
        (data.capped?' · Exibindo até 250 por lote':'') );
      paintList();
      if(data.job&&!jobId)showJob(data.job);
      else if(!preserveReport)reportNode.replaceChildren();
    }catch(error){root.classList.remove('hidden');message(summaryNode,error.message);}
  }
  all.addEventListener('change',()=>{if(!view||busy)return;
    for(const row of view.credit.filter(r=>r.state==='ready')){
      if(all.checked)selected.add(key(row));else selected.delete(key(row));
    }
    paintList();
  });
  refresh.addEventListener('click',()=>load({preserveReport:true}));
  start.addEventListener('click',async()=>{
    if(busy||!view||!selected.size)return;
    const entries=view.credit.filter(r=>r.state==='ready'&&selected.has(key(r)))
      .map(r=>({account_id:r.account_id,transaction_id:r.transaction_id}));
    if(!entries.length)return;
    if(!confirm(`Importar ${entries.length} compra(s) previamente autorizada(s)?\n\nO sistema verificará novamente faturas, cartão, meses fechados e duplicidades. As compras bloqueadas ficarão preservadas para revisão.`))return;
    disable(true);
    try{
      const response=await json(url+'/start',{method:'POST',body:JSON.stringify({_csrf:csrf,confirm:'yes',digest:view.digest,entries})});
      selected.clear();showJob(response.job);paintList();
    }catch(error){message(jobNode,error.message);jobNode.classList.remove('hidden');disable(false);await load({preserveReport:true});}
  });
  load();
})();
