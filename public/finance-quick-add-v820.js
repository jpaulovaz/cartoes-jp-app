/* Global Mobile/PWA + selection: falls back to the existing purchase form if unavailable. */
(() => {
 'use strict';
 const opener=document.querySelector('[data-global-purchase-open]');
 if(!opener)return;
 let bypass=false,lastFocus=null;
 const menu=document.createElement('div');
 menu.className='ac-quick-menu';menu.hidden=true;
 menu.innerHTML=`<button type="button" class="ac-quick-shade" data-quick-close aria-label="Fechar"></button><section class="ac-quick-sheet" role="dialog" aria-modal="true" aria-label="Novo lançamento" tabindex="-1"><div class="ac-quick-bar"></div><h2>O que deseja criar?</h2><button type="button" data-quick-action="purchase">Nova compra</button><button type="button" data-quick-action="receipt">Novo recebimento</button><button type="button" data-quick-action="fixed">Nova despesa fixa</button><button type="button" data-quick-action="variable">Nova despesa variável</button><button type="button" class="ac-quick-cancel" data-quick-close>Cancelar</button></section>`;
 document.body.appendChild(menu);
 const close=()=>{menu.hidden=true;document.body.classList.remove('ac-quick-open');lastFocus?.focus?.({preventScroll:true})};
 document.addEventListener('click',e=>{
  const add=e.target.closest('[data-global-purchase-open]');
  if(!add||bypass||!document.body.classList.contains('op-device-phone'))return;
  e.preventDefault();e.stopImmediatePropagation();e.stopPropagation();
  lastFocus=add;menu.hidden=false;document.body.classList.add('ac-quick-open');menu.querySelector('[data-quick-action]')?.focus({preventScroll:true});
 },true);
 menu.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.hasAttribute('data-quick-close')){close();return}
  const type=b.dataset.quickAction;if(!type)return;
  close();
  if(type==='purchase'){bypass=true;try{opener.click()}finally{bypass=false}return}
  if(window.AcFinanceV820?.openNew){window.AcFinanceV820.openNew(type);return}
  const dashboard=document.querySelector('.op-bottom-nav__link[data-nav-key="painel"]')?.getAttribute('href');
  const target=dashboard&&/^\/detalhamento\/\d{4}\/\d{1,2}$/.test(dashboard)?dashboard:'/detalhamento';
  window.location.assign(`${target}?finance_new=${encodeURIComponent(type)}`);
 });
 document.addEventListener('keydown',e=>{if(menu.hidden)return;if(e.key==='Escape'){e.preventDefault();close()}});
})();
