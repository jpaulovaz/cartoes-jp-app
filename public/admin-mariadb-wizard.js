/* M5-A: instructional-only wizard; no network requests, credential capture or DB writes. */
(function(){
  'use strict';
  const root=document.querySelector('[data-ap-m5-wizard]');
  if(!root)return;
  const sections=Array.from(root.querySelectorAll('[data-ap-m5-step]'));
  const modes=Array.from(root.querySelectorAll('[data-ap-m5-flow]'));
  const views=Array.from(root.querySelectorAll('[data-ap-m5-flow-panel]'));
  const previous=root.querySelector('[data-ap-m5-prev]');
  const next=root.querySelector('[data-ap-m5-next]');
  const status=root.querySelector('[data-ap-m5-progress]');
  let step=0,flow='new';
  function render(){
    sections.forEach((section,i)=>{section.hidden=i!==step;});
    modes.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.apM5Flow===flow)));
    views.forEach(panel=>{panel.hidden=panel.dataset.apM5FlowPanel!==flow;});
    previous.disabled=step===0;
    next.hidden=step===sections.length-1;
    status.textContent=`Etapa ${step+1} de ${sections.length}`;
  }
  modes.forEach(button=>button.addEventListener('click',()=>{
    flow=button.dataset.apM5Flow;render();
  }));
  previous.addEventListener('click',()=>{if(step>0){step--;render();}});
  next.addEventListener('click',()=>{if(step<sections.length-1){step++;render();}});
  render();
})();
