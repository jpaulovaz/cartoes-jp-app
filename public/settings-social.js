/* AcerttaPay 8.0.49 - navegacao contextual de /settings.
 * Os formularios originais continuam responsaveis pela validacao e persistencia. */
(() => {
  'use strict';
  const root = document.querySelector('[data-settings-social]');
  if (!root) return;
  const home = root.querySelector('[data-settings-home]');
  const detail = root.querySelector('[data-settings-detail]');
  const heading = root.querySelector('[data-settings-section-title]');
  const subtitle = root.querySelector('[data-settings-section-subtitle]');
  const panels = Array.from(root.querySelectorAll('[data-settings-panel]'));
  const nav = Array.from(root.querySelectorAll('[data-settings-nav-link]'));
  const search = root.querySelector('[data-settings-search]');
  const clearSearch = root.querySelector('[data-settings-clear-search]');
  const groups = Array.from(root.querySelectorAll('[data-settings-group]'));
  const emptySearch = root.querySelector('[data-settings-no-results]');
  const overlay = root.querySelector('[data-settings-editor-backdrop]');
  const editorClose = root.querySelector('[data-settings-close-editor]');
  const sections = {
    profile:['Perfil','Seus dados e fotografia'],
    rede:['Minha Rede','Seu perfil social e contatos'],
    alerts:['Alertas','Notificações da sua conta'],
    categories:['Categorias','Organização das compras'],
    pix:['Receber por Pix','Chave usada nos recebimentos'],
    security:['Segurança','PIN e aparelhos autorizados'],
    pluggy:['Pluggy','Credenciais e webhooks']
  };
  const aliases = { 'profile-photo':'profile', 'app-security':'security' };
  const normalize = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').trim();

  function viewFromHash() {
    const requested = decodeURIComponent(location.hash.slice(1));
    const value = aliases[requested] || requested;
    return Object.hasOwn(sections,value) ? value : 'home';
  }
  let currentView='home';
  function closeEditor() {
    root.dataset.settingsEditor='';
    overlay.hidden=true;
    editorClose.hidden=true;
    document.body.classList.remove('ss-settings-modal-open');
  }
  window.OPSettingsCloseEditor=closeEditor;
  function openEditor(name) {
    if (!['identity','photo'].includes(name)) return;
    if (currentView!=='profile') location.hash='profile';
    root.dataset.settingsEditor=name;
    overlay.hidden=false;
    editorClose.hidden=false;
    document.body.classList.add('ss-settings-modal-open');
    requestAnimationFrame(()=>{
      const input=name==='identity' ? document.getElementById('selfName') : document.getElementById('profilePhotoInput');
      input?.focus({preventScroll:true});
    });
  }
  function render(view, scroll=true) {
    currentView=view;
    closeEditor();
    root.dataset.settingsView=view;
    const isHome=view==='home';
    home.hidden=!isHome;
    detail.hidden=isHome;
    panels.forEach(panel=>{panel.dataset.settingsActive=String(!isHome && panel.dataset.settingsPanel===view);});
    const [label,description]=sections[view]||[];
    if(heading)heading.textContent=label||'';
    if(subtitle)subtitle.textContent=description||'';
    nav.forEach(link=>{
      const isActive=link.dataset.settingsNavLink===view;
      link.classList.toggle('is-active',isActive);
      if(isActive)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
    });
    if(scroll) window.scrollTo({top:0,behavior:'instant'});
  }
  function fromLocation(scroll=true) {
    const original=decodeURIComponent(location.hash.slice(1));
    const view=viewFromHash();
    render(view,scroll);
    if(original==='profile-photo' && view==='profile')openEditor('photo');
  }
  root.querySelectorAll('[data-settings-back]').forEach(button=>button.addEventListener('click',()=>{
    location.hash='';
    if(!location.hash)render('home',true);
  }));
  root.addEventListener('click',event=>{
    const open=event.target.closest('[data-settings-editor-open]');
    if(open){event.preventDefault();openEditor(open.dataset.settingsEditorOpen);return;}
    if(event.target.closest('[data-settings-close-editor]') || event.target.closest('[data-settings-editor-backdrop]')){
      event.preventDefault();closeEditor();
    }
  });
  window.addEventListener('hashchange',()=>fromLocation(true));
  window.addEventListener('popstate',()=>fromLocation(true));
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape' && root.dataset.settingsEditor){closeEditor();editorClose?.focus();}
  });
  function applySearch() {
    const q=normalize(search?.value);
    if(clearSearch)clearSearch.hidden=!q;
    let visible=0;
    groups.forEach(group=>{
      const links=Array.from(group.querySelectorAll('[data-settings-searchable]'));
      let groupVisible=0;
      links.forEach(link=>{
        const hit=!q||normalize(link.dataset.settingsSearchable).includes(q);
        link.hidden=!hit;
        if(hit){visible++;groupVisible++;}
      });
      group.hidden=groupVisible===0;
    });
    if(emptySearch)emptySearch.hidden=visible>0;
  }
  search?.addEventListener('input',applySearch);
  search?.addEventListener('search',applySearch);
  clearSearch?.addEventListener('click',()=>{search.value='';applySearch();search.focus();});
  fromLocation(false);
  applySearch();
})();
