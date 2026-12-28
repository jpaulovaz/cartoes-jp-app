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
        const lines=[
          'Correspondência confirmada. Os registros existentes permanecerão vinculados à mesma instituição.',
          'Contas verificadas: '+Number(data.verifiedAccounts||0)+'. Faturas: '+Number(data.verifiedBills||0)+'. Transações: '+Number(data.verifiedTransactions||0)+'.',
          'Dependências preservadas: '+(impacts.filter(([,n])=>Number(n)>0).map(([label,n])=>label+': '+Number(n)).join('; ')||'sem registros adicionais detectados')+'.',
          'A referência interna não será alterada. Confira os dados e confirme a substituição abaixo.'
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

})();
document.querySelectorAll('[data-institution-logo]').forEach(function(image){
  image.addEventListener('error',function(){
    const fallback=image.dataset.fallbackSrc||'';
    const stage=Number(image.dataset.fallbackStage||0);
    if(stage===0&&fallback&&image.src!==fallback){image.dataset.fallbackStage='1';image.src=fallback;return;}
    if(stage<2){image.dataset.fallbackStage='2';image.src='/institutions/default.svg';}
  });
});

