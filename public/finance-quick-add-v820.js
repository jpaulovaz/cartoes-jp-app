/* Global Mobile/PWA + selection: falls back to the existing purchase form if unavailable. */
(() => {
 'use strict';
 const opener=document.querySelector('[data-global-purchase-open]');
 if(!opener)return;
 let bypass=false,lastFocus=null;
 const menu=document.createElement('div');
 menu.className='ac-quick-menu';menu.id='ac-quick-menu';menu.hidden=true;
 opener.setAttribute('aria-controls',menu.id);
 opener.setAttribute('aria-expanded','false');
 const quickIcon = (kind) => {
  const paths = {
    purchase:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h3"/>',
    receipt:'<path d="M12 3v14m-4-4 4 4 4-4"/><path d="M4 19h16"/>',
    fixed:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-13 5h4"/>',
    variable:'<path d="M7 3h10l4 4v14H3V7z"/><path d="M7 12h10M7 16h7"/>'
  };
  if (kind === 'acertta') return '<span class="ac-quick-action-icon ac-quick-action-icon--acertta" aria-hidden="true"><img src="/acertta-rosto.png?v=8.10.2" width="32" height="32" alt=""></span>';
  return `<span class="ac-quick-action-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[kind]||''}</svg></span>`;
};
menu.innerHTML=`<button type="button" class="ac-quick-shade" data-quick-close aria-label="Fechar"></button><section class="ac-quick-sheet" role="dialog" aria-modal="true" aria-label="Ações rápidas" tabindex="-1"><div class="ac-quick-bar"></div><div class="ac-quick-head"><h2>O que deseja fazer?</h2><button type="button" class="ac-quick-dismiss" data-quick-close aria-label="Fechar">×</button></div><button type="button" data-quick-action="purchase">${quickIcon('purchase')}<span>Nova compra</span></button><button type="button" data-quick-action="receipt">${quickIcon('receipt')}<span>Novo recebimento</span></button><button type="button" data-quick-action="fixed">${quickIcon('fixed')}<span>Nova despesa fixa</span></button><button type="button" data-quick-action="variable">${quickIcon('variable')}<span>Nova despesa variável</span></button><button type="button" data-quick-action="acertta">${quickIcon('acertta')}<span>Conversar com o Acertta IA</span></button><button type="button" class="ac-quick-cancel" data-quick-close>Cancelar</button></section>`;
 document.body.appendChild(menu);
 let closing=false;
 const close=(next=null)=>{
  if(closing)return;closing=true;menu.querySelector('.ac-quick-sheet')?.classList.add('is-closing');
  const done=()=>{menu.hidden=true;menu.querySelector('.ac-quick-sheet')?.classList.remove('is-closing');
   document.body.classList.remove('ac-quick-open');opener.setAttribute('aria-expanded','false');closing=false;
   if(typeof next==='function')next();else lastFocus?.focus?.({preventScroll:true})};
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)done();else window.setTimeout(done,195);
 };
 document.addEventListener('click',e=>{
  const add=e.target.closest('[data-global-purchase-open]');
  if(!add||bypass||!document.body.classList.contains('op-device-phone'))return;
  e.preventDefault();e.stopImmediatePropagation();e.stopPropagation();
  if(closing)return;lastFocus=add;menu.hidden=false;opener.setAttribute('aria-expanded','true');document.body.classList.add('ac-quick-open');menu.querySelector('[data-quick-action]')?.focus({preventScroll:true});
 },true);
 menu.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.hasAttribute('data-quick-close')){close();return}
  const type=b.dataset.quickAction;if(!type)return;
  close(()=>{
   if(type==='acertta'){window.location.assign('/acertta');return}
   if(type==='purchase'){bypass=true;try{opener.click()}finally{bypass=false}return}
   if(window.AcFinanceV820?.openNew){window.AcFinanceV820.openNew(type);return}
   const dashboard=document.querySelector('.op-bottom-nav__link[data-nav-key="painel"]')?.getAttribute('href');
   const target=dashboard&&/^\/detalhamento\/\d{4}\/\d{1,2}$/.test(dashboard)?dashboard:'/detalhamento';
   window.location.assign(`${target}?finance_new=${encodeURIComponent(type)}`);
  });
 });
 document.addEventListener('keydown',e=>{if(menu.hidden)return;if(e.key==='Escape'){e.preventDefault();close()}});
})();
