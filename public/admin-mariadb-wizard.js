/* M5-B: migration-only wizard, no network requests or credential storage in JS. */
(function(){
  'use strict';
  const root=document.querySelector('[data-ap-m5-wizard]');
  if(!root)return;
  const sections=Array.from(root.querySelectorAll('[data-ap-m5-step]'));
  const previous=root.querySelector('[data-ap-m5-prev]');
  const next=root.querySelector('[data-ap-m5-next]');
  const status=root.querySelector('[data-ap-m5-progress]');
  const backToConnection=root.querySelector('[data-ap-m5-back-to-connection]');
  const requested=Number(new URLSearchParams(window.location.search).get('mariaDbStep'));
  let step=Number.isInteger(requested)&&requested>=0&&requested<sections.length?requested:0;
  function render(){
    sections.forEach((section,i)=>{section.hidden=i!==step;});
    previous.disabled=step===0;
    next.hidden=step===sections.length-1;
    status.textContent=`Etapa ${step+1} de ${sections.length}`;
  }
  previous.addEventListener('click',()=>{if(step>0){step--;render();}});
  next.addEventListener('click',()=>{if(step<sections.length-1){step++;render();}});
  if(backToConnection)backToConnection.addEventListener('click',()=>{step=2;render();});
  render();
})();
