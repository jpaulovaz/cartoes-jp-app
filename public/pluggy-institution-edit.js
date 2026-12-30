'use strict';
(function(){
  const modal=document.querySelector('[data-institution-name-modal]');
  const opener=document.querySelector('[data-institution-name-open]');
  if(!modal||!opener)return;
  const closers=Array.from(modal.querySelectorAll('[data-institution-name-close]'));
  const customInput=modal.querySelector('input[name="custom_name"]');
  const search=modal.querySelector('[data-directory-search]');
  const results=modal.querySelector('[data-directory-results]');
  const serverInput=modal.querySelector('[data-directory-server-id]');
  const save=modal.querySelector('[data-directory-save]');
  const currentName=modal.querySelector('[data-directory-current-name]');
  const currentLegal=modal.querySelector('[data-directory-current-legal]');
  const currentLogo=modal.querySelector('[data-directory-current-logo]');
  let timer=null,requestSeq=0;
  function setOpen(open){
    modal.classList.toggle('hidden',!open);
    modal.setAttribute('aria-hidden',open?'false':'true');
    document.body.classList.toggle('overflow-hidden',open);
    if(open)checkLatestOperation();
    if(open && !window.matchMedia('(max-width:767px)').matches && !document.body.classList.contains('op-device-phone'))setTimeout(function(){search?.focus();},0);
  }
  function closeResults(){results?.classList.add('hidden');}
  function escapeHtml(value){return String(value||'').replace(/[&<>'"]/g,function(ch){return {'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[ch];});}
  function render(rows){
    if(!results)return;
    results.innerHTML='';
    if(!rows.length){results.innerHTML='<div class="px-3 py-3 text-sm text-ap-neutral-500">Nenhum resultado.</div>';results.classList.remove('hidden');return;}
    rows.forEach(function(row){
      const button=document.createElement('button');
      button.type='button';
      button.className='op-directory-picker-option';
      button.setAttribute('role','option');
      button.innerHTML='<span class="op-directory-picker-logo">'+(row.logoAvailable?'<img src="'+escapeHtml(row.logoPath)+'" alt="" loading="lazy">':'<span aria-hidden="true">▣</span>')+'</span><span class="min-w-0 flex-1 text-left"><strong class="block truncate">'+escapeHtml(row.friendlyName)+'</strong><span class="block truncate text-xs text-ap-neutral-500 dark:text-ap-neutral-400">'+escapeHtml(row.legalName)+(row.registrationNumber?' · '+escapeHtml(row.registrationNumber):'')+'</span></span>';
      button.addEventListener('click',function(){
        serverInput.value=row.authorisationServerId||'';
        save.disabled=!serverInput.value;
        search.value=row.friendlyName||'';
        if(currentName)currentName.textContent=row.friendlyName||'';
        if(currentLegal)currentLegal.textContent=row.legalName||'';
        if(currentLogo&&row.logoAvailable)currentLogo.src=row.logoPath;
        closeResults();
      });
      results.appendChild(button);
    });
    results.classList.remove('hidden');
  }
  async function lookup(){
    if(!search||!results)return;
    const seq=++requestSeq;
    const q=search.value.trim();
    results.innerHTML='<div class="px-3 py-3 text-sm text-ap-neutral-500">Buscando...</div>';
    results.classList.remove('hidden');
    try{
      const response=await fetch('/pluggy/directory/search?q='+encodeURIComponent(q),{headers:{accept:'application/json'}});
      const payload=response.ok?await response.json():{results:[]};
      if(seq!==requestSeq)return;
      render(Array.isArray(payload.results)?payload.results:[]);
    }catch(_){if(seq===requestSeq)render([]);}
  }
  opener.addEventListener('click',function(){setOpen(true);});
  closers.forEach(function(button){button.addEventListener('click',function(){setOpen(false);});});
  modal.addEventListener('click',function(event){if(event.target===modal)setOpen(false);});
  document.addEventListener('click',function(event){if(results&&!results.contains(event.target)&&event.target!==search)closeResults();});
  document.addEventListener('keydown',function(event){if(event.key==='Escape'){if(results&&!results.classList.contains('hidden'))closeResults();else if(modal.getAttribute('aria-hidden')==='false')setOpen(false);}});
  search?.addEventListener('focus',lookup);
  search?.addEventListener('input',function(){serverInput.value='';save.disabled=true;clearTimeout(timer);timer=setTimeout(lookup,180);});
  customInput?.addEventListener('keydown',function(event){if(event.key==='Enter')event.stopPropagation();});
  // The remote Item replacement is separate from saving the official name.
  const replaceForm=modal.querySelector('[data-item-id-preview-form]');
  const replaceResult=modal.querySelector('[data-item-id-preview-result]');
  const replaceConfirm=modal.querySelector('[data-item-id-confirm-form]');
  const replaceInput=replaceForm?.querySelector('[name="new_item_id"]');
  const replaceButton=replaceForm?.querySelector('[data-item-id-preview-button]');
  const confirmToken=replaceConfirm?.querySelector('[data-item-id-token]');
  const confirmCheck=replaceConfirm?.querySelector('[data-item-id-confirm-check]');
  const confirmPhrase=replaceConfirm?.querySelector('[data-item-id-confirm-phrase]');
  const confirmButton=replaceConfirm?.querySelector('[data-item-id-confirm-button]');
  function resetReplacement(){
    replaceConfirm?.classList.add('hidden');
    if(confirmToken)confirmToken.value='';
    if(confirmCheck)confirmCheck.checked=false;
    if(confirmPhrase)confirmPhrase.value='';
    if(confirmButton)confirmButton.disabled=true;
  }
  replaceInput?.addEventListener('input',resetReplacement);
  const updateConfirmation=()=>{
    if(confirmButton)confirmButton.disabled=!(confirmToken?.value&&confirmCheck?.checked&&confirmPhrase?.value.trim()==='SUBSTITUIR');
  };
  confirmCheck?.addEventListener('change',updateConfirmation);
  confirmPhrase?.addEventListener('input',updateConfirmation);
  replaceForm?.addEventListener('submit',async function(event){
    event.preventDefault();
    resetReplacement();
    if(!replaceInput?.value.trim()||!replaceForm.reportValidity())return;
    if(replaceResult){replaceResult.classList.remove('hidden');replaceResult.textContent='Conferindo a conexão e os vínculos existentes na Pluggy...';}
    if(replaceButton)replaceButton.disabled=true;
    try{
      const response=await fetch(replaceForm.action,{method:'POST',credentials:'same-origin',
        headers:{accept:'application/json','Content-Type':'application/x-www-form-urlencoded'},
        body:new URLSearchParams(new FormData(replaceForm))});
      const data=await response.json();
      if(data.ok&&data.token){
        const c=data.counts||{};
        const impacts=[
          ['Compras vinculadas',c.pluggy_financial_links],
          ['Grupos de parcelas',c.pluggy_installment_groups],
          ['Parcelas vinculadas',c.pluggy_installment_members],
          ['Compartilhamentos/regras',Number(c.purchase_share_pluggy_rules||0)+Number(c.pluggy_shared_financial_links||0)+Number(c.pluggy_card_shares||0)],
          ['Movimentações bancárias',c.pluggy_bank_transactions],
          ['Eventos de webhook',c.pluggy_webhook_events]
        ];
        const r=data.review||{};
        const lines=[
          'Contas reconhecidas: '+Number(r.accountsMapped||0)+'. Transações associáveis: '+Number(r.transactionsMapped||0)+'. Faturas associáveis: '+Number(r.billsMapped||0)+'.',
          'Em revisão: '+Number(r.quarantined||0)+' transações novas sem correspondência segura. Histórico sem correspondência: '+Number(r.unmatchedHistorical||0)+' transações e '+Number(r.unmatchedHistoricalBills||0)+' faturas (preservados).',
          'Vínculos preservados: '+(impacts.filter(([,n])=>Number(n)>0).map(([label,n])=>label+': '+Number(n)).join('; ')||'nenhuma dependência adicional')+'.',
          'A sincronização automática ficará pausada. As contas bancárias poderão ser reativadas após a revisão.'
        ];
        if(replaceResult)replaceResult.textContent=lines.join(' ');
        confirmToken.value=data.token;
        replaceConfirm?.classList.remove('hidden');
      }else{
        const reasons=Array.isArray(data.blockers)?data.blockers.map(b=>b.message).filter(Boolean):[];
        if(replaceResult)replaceResult.textContent=[data.error||'A substituição foi bloqueada. Nenhum dado foi alterado.',...reasons].join(' ');
      }
    }catch(_){if(replaceResult)replaceResult.textContent='Não foi possível concluir a validação. Nenhuma alteração foi realizada.';}
    finally{if(replaceButton)replaceButton.disabled=false;}
  });
  // A replacement is tracked by SQLite, not by this browser's connection.
  const operationBox=modal.querySelector('[data-item-id-operation]');
  const operationTitle=operationBox?.querySelector('[data-item-id-operation-title]');
  const operationMessage=operationBox?.querySelector('[data-item-id-operation-message]');
  const operationRefresh=operationBox?.querySelector('[data-item-id-operation-refresh]');
  const operationReload=operationBox?.querySelector('[data-item-id-operation-reload]');
  const operationUrl=operationBox?.dataset.itemIdOperationUrl;
  let operationTimer=null,operationId=null,operationRunning=false,recoveryPolling=false;
  const stages={
    queued:['Substituicao confirmada','Preparando a operacao no servidor. Nao e necessario manter esta pagina aberta.'],
    validating:['Validando a conexao','Reconferindo dados e correspondencias antes de gravar.'],
    backing_up:['Protegendo os dados','Criando e verificando o backup SQLite.'],
    committing:['Gravando a substituicao','Associando os novos identificadores e preservando compras, rateios e parcelas.'],
    completed:['Substituicao concluida','O novo Item ID foi registrado. A sincronizacao automatica permanece pausada para revisao. Recarregue a pagina para conferir.'],
    failed:['Substituicao nao concluida','A operacao falhou. Confira o estado da conexao antes de validar novamente.'],
    interrupted:['Operacao interrompida','O processo foi interrompido. Confira o Item ID atual e valide novamente apenas se ele continuar antigo.']
  };
  function renderOperation(op){
    if(!operationBox||!op){
      operationBox?.classList.add('hidden');
      return;
    }
    operationId=op.id;
    recoveryPolling=false;
    const active=['queued','validating','backing_up','committing'].includes(op.status);
    operationRunning=active;
    const [title,message]=stages[op.status]||stages.interrupted;
    operationBox.classList.remove('hidden');
    operationBox.dataset.status=op.status;
    if(operationTitle)operationTitle.textContent=title;
    if(operationMessage)operationMessage.textContent=message+(op.backupCreated&&op.status!=='completed'?' Backup gerado.':'');
    operationReload?.classList.toggle('hidden',op.status!=='completed');
    if(replaceButton)replaceButton.disabled=active;
    if(confirmButton)confirmButton.disabled=true;
    if(active)replaceConfirm?.classList.add('hidden');
    if(!active&&op.status!=='completed')resetReplacement();
  }
  function schedulePoll(){
    clearTimeout(operationTimer);
    if(operationRunning||recoveryPolling)operationTimer=setTimeout(checkLatestOperation,1800);
  }
  async function checkLatestOperation(){
    if(!operationUrl)return;
    clearTimeout(operationTimer);
    try{
      const response=await fetch(operationUrl+'/latest',{credentials:'same-origin',
        cache:'no-store',headers:{accept:'application/json'}});
      if(!response.ok)throw new Error('state-unavailable');
      const data=await response.json();
      const op=data.operation;
      // Old completed jobs do not need to remain on every visit.
      if(op&&Date.now()-Date.parse(op.createdAt)<24*60*60*1000)renderOperation(op);
      else if(!operationRunning){
        recoveryPolling=false;
        renderOperation(null);
        if(replaceButton)replaceButton.disabled=false;
      }
    }catch(_){
      if((operationRunning||recoveryPolling)&&operationMessage)
        operationMessage.textContent='Sem resposta do servidor. A operacao pode continuar; o estado sera consultado novamente.';
    }
    schedulePoll();
  }
  operationRefresh?.addEventListener('click',checkLatestOperation);
  operationReload?.addEventListener('click',()=>window.location.reload());
  replaceConfirm?.addEventListener('submit',async function(event){
    event.preventDefault();
    if(operationRunning)return;
    if(!confirmCheck?.checked||confirmPhrase?.value.trim()!=='SUBSTITUIR'||!confirmToken?.value)return;
    if(!replaceConfirm.reportValidity())return;
    if(confirmButton)confirmButton.disabled=true;
    if(replaceResult){replaceResult.classList.remove('hidden');replaceResult.textContent='Registrando a substituicao. Consulte o andamento abaixo.';}
    try{
      const response=await fetch(replaceConfirm.action,{method:'POST',credentials:'same-origin',
        headers:{accept:'application/json','Content-Type':'application/x-www-form-urlencoded'},
        body:new URLSearchParams(new FormData(replaceConfirm))});
      const data=await response.json();
      if(!response.ok||!data.ok||!data.operation){
        if(replaceResult)replaceResult.textContent=data.error||'A operacao nao foi iniciada. Valide novamente.';
        resetReplacement();
        await checkLatestOperation();
        return;
      }
      renderOperation(data.operation);
      schedulePoll();
    }catch(_){
      if(replaceResult)replaceResult.textContent='A resposta da confirmacao nao chegou. Nao envie novamente; consultaremos o estado da operacao.';
      recoveryPolling=true;
      if(operationBox)operationBox.classList.remove('hidden');
      if(operationTitle)operationTitle.textContent='Verificando o resultado';
      if(operationMessage)operationMessage.textContent='O servidor pode continuar processando mesmo sem resposta do navegador.';
      // If the proxy dropped the response after the enqueue, polling will find it.
      await checkLatestOperation();
      if(!operationRunning)resetReplacement();
    }
  });
  checkLatestOperation();
  // Optional per-transaction review is available only after the Item changes.
  const review=modal.querySelector('[data-item-id-review]');
  const reviewList=review?.querySelector('[data-item-id-review-list]');
  const reviewButton=review?.querySelector('[data-item-id-review-load]');
  const reviewUrl=review?.dataset.reviewUrl;
  let reviewOffset=0;
  const currency=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
  async function decideReview(row,decision){
    const message=decision==='independent'
      ? 'Este registro será tratado como lançamento independente na próxima sincronização. Confirme apenas se não representar uma compra já existente.'
      : 'Este registro será ignorado na nova conexão; o histórico local será preservado.';
    if(!window.confirm(message))return;
    const phrase=window.prompt('Digite REVISADO para confirmar a decisão sobre esta transação:');
    if(phrase!=='REVISADO')return;
    try{
      const body=new URLSearchParams({_csrf:replaceForm?.querySelector('[name="_csrf"]')?.value||'',
        account_id:row.remote_account_id,transaction_id:row.remote_transaction_id,
        decision,confirm_phrase:phrase});
      const response=await fetch(reviewUrl,{method:'POST',credentials:'same-origin',
        headers:{accept:'application/json','Content-Type':'application/x-www-form-urlencoded'},body});
      const result=await response.json();
      if(!result.ok)throw new Error(result.error||'Não foi possível registrar a revisão.');
      reviewOffset=0;await loadReview();
    }catch(e){if(reviewList)reviewList.textContent=e.message||'Falha ao registrar a revisão.';}
  }
  async function loadReview(){
    if(!reviewUrl||!reviewList)return;
    reviewList.textContent='Carregando...';
    try{
      const response=await fetch(reviewUrl+'?offset='+reviewOffset,{credentials:'same-origin',headers:{accept:'application/json'}});
      const data=await response.json();if(!data.ok)throw new Error(data.error||'Erro ao carregar revisão.');
      reviewList.textContent='';
      const count=document.createElement('p');count.className='text-xs text-ap-neutral-500 dark:text-ap-neutral-400';
      count.textContent=Number(data.total||0)+' transações aguardando revisão';reviewList.appendChild(count);
      if(!data.rows?.length)return;
      data.rows.forEach(function(row){
        const box=document.createElement('div');box.className='rounded-lg border border-ap-neutral-200 p-2 dark:border-ap-neutral-700';
        const description=document.createElement('p');description.className='break-words text-sm font-semibold';
        description.textContent=row.description||'Transação Pluggy';box.appendChild(description);
        const meta=document.createElement('p');meta.className='mt-1 text-xs text-ap-neutral-500 dark:text-ap-neutral-400';
        meta.textContent=[row.transaction_date||'Sem data',
          row.amount_cents==null?'Sem valor':currency.format(Number(row.amount_cents)/100),
          row.reason==='AMBIGUOUS_HISTORY'?'Possível duplicidade':'Sem correspondência antiga'].join(' · ');
        box.appendChild(meta);
        const actions=document.createElement('div');actions.className='mt-2 flex flex-wrap gap-2';
        for(const [decision,label] of [['ignored','Ignorar'],['independent','Confirmar como nova']]){
          const button=document.createElement('button');button.type='button';button.className='op-btn op-btn-ghost op-btn--compact';
          button.textContent=label;button.addEventListener('click',()=>decideReview(row,decision));actions.appendChild(button);
        }
        box.appendChild(actions);reviewList.appendChild(box);
      });
      if(reviewOffset+data.rows.length<Number(data.total||0)){
        const more=document.createElement('button');more.type='button';more.className='op-btn op-btn-ghost op-btn--compact';more.textContent='Ver próximas';
        more.addEventListener('click',()=>{reviewOffset+=data.rows.length;loadReview();});reviewList.appendChild(more);
      }
      if(reviewOffset>0){
        const back=document.createElement('button');back.type='button';back.className='op-btn op-btn-ghost op-btn--compact';back.textContent='Voltar ao início';
        back.addEventListener('click',()=>{reviewOffset=0;loadReview();});reviewList.appendChild(back);
      }
    }catch(e){reviewList.textContent=e.message||'Falha ao carregar registros.';}
  }
  reviewButton?.addEventListener('click',()=>{reviewOffset=0;loadReview();});

})();
document.querySelectorAll('[data-institution-logo]').forEach(function(image){
  image.addEventListener('error',function(){
    const fallback=image.dataset.fallbackSrc||'';
    const stage=Number(image.dataset.fallbackStage||0);
    if(stage===0&&fallback&&image.src!==fallback){image.dataset.fallbackStage='1';image.src=fallback;return;}
    if(stage<2){image.dataset.fallbackStage='2';image.src='/institutions/default.svg';}
  });
});

