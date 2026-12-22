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
})();
document.querySelectorAll('[data-institution-logo]').forEach(function(image){
  image.addEventListener('error',function(){
    const fallback=image.dataset.fallbackSrc||'';
    const stage=Number(image.dataset.fallbackStage||0);
    if(stage===0&&fallback&&image.src!==fallback){image.dataset.fallbackStage='1';image.src=fallback;return;}
    if(stage<2){image.dataset.fallbackStage='2';image.src='/institutions/default.svg';}
  });
});

