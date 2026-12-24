/* First-installation database choice. Fail-closed until MariaDB runtime/pairing is ready. */
(function(){
  'use strict';
  const root=document.querySelector('[data-ap-initial-db-wizard]');
  if(!root)return;
  const form=document.getElementById('afSetupForm');
  const radios=Array.from(root.querySelectorAll('input[name="installation_mode"]'));
  const panels=Array.from(root.querySelectorAll('[data-ap-initial-panel]'));
  const button=form?.querySelector('[data-ap-initial-submit]');
  const initialIdentitySections=form?.querySelector('.af-setup-grid');
  const status=root.querySelector('[data-ap-initial-db-feedback]');
  if(!form||!button||!status)return;
  function render(){
    const selected=radios.find(r=>r.checked)?.value||'sqlite';
    panels.forEach(panel=>{panel.hidden=panel.dataset.apInitialPanel!==selected;});
    // A secondary node inherits identity and OAuth configuration only after secure pairing.
    // This branch remains disabled in the backend until pairing has been implemented.
    if(initialIdentitySections)initialIdentitySections.style.display=selected==='existing'?'none':'';
    const supported=selected==='sqlite';
    button.disabled=!supported;
    button.textContent=supported?'Concluir instalação SQLite':'Aguardando suporte MariaDB';
    status.textContent=supported
      ? 'Instalação SQLite disponível; nenhum dado anterior será migrado.'
      : 'Escolha registrada para orientação. Este modo ainda não pode ser finalizado nesta versão.';
  }
  radios.forEach(r=>r.addEventListener('change',render));
  form.addEventListener('submit',event=>{
    if(!radios.some(r=>r.checked&&r.value==='sqlite')){event.preventDefault();render();}
  });
  render();
})();
