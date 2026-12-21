/* AcerttaPay 8.0.50 - navegacao contextual de /settings.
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
  const identityForm = document.getElementById('selfIdentityForm');
  const fieldHeadline = document.querySelector('[data-settings-field-heading]');
  const fieldHelp = document.querySelector('[data-settings-field-help]');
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
    root.dataset.settingsField='';
    overlay.hidden=true;
    editorClose.hidden=true;
    document.body.classList.remove('ss-settings-modal-open');
  }
  window.OPSettingsCloseEditor=closeEditor;
  function openEditor(name, field='') {
    if (!['identity','photo'].includes(name)) return;
    if (currentView!=='profile') location.hash='profile';
    // Cada lapis abre apenas o campo correspondente. Os demais valores
    // permanecem no formulario original para preservar o contrato do POST /people.
    if (name==='identity') {
      if (typeof window.resetSelfIdentityForm==='function') window.resetSelfIdentityForm();
      else identityForm?.reset();
    }
    const names={name:['Editar nome','Altere seu nome exibido.'],email:['Editar e-mail','Altere o e-mail da sua conta.'],phone:['Editar telefone','Altere o país e telefone associados à conta.']};
    const selected=Object.hasOwn(names,field) ? field : '';
    root.dataset.settingsField=selected;
    if(fieldHeadline)fieldHeadline.textContent=names[selected]?.[0]||'Editar dados pessoais';
    if(fieldHelp)fieldHelp.textContent=names[selected]?.[1]||'Atualize suas informações.';
    root.dataset.settingsEditor=name;
    overlay.hidden=false;
    editorClose.hidden=false;
    document.body.classList.add('ss-settings-modal-open');
    requestAnimationFrame(()=>{
      const input=name==='identity' ? document.getElementById(({name:'selfName',email:'selfEmail',phone:'selfPhone'})[selected]||'selfName') : document.getElementById('profilePhotoInput');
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
    if(open){event.preventDefault();openEditor(open.dataset.settingsEditorOpen,open.dataset.settingsEditorField||'');return;}
    if(event.target.closest('[data-settings-close-editor]') || event.target.closest('[data-settings-editor-backdrop]')){
      event.preventDefault();closeEditor();
    }
  });
  // Gestao de categorias: a lista compacta e uma apresentacao fiel ao
  // gerenciador original, sem duplicar endpoints ou confirmar exclusao aqui.
  const manager = document.getElementById('purchaseCategoryManagerModal');
  const originalCategoryList=manager?.querySelector('[data-category-list]');
  const categorySummary=root.querySelector('[data-settings-panel="categories"] .ssv-card');
  const iconEdit='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M16 4 20 8 9 19l-5 1 1-5L16 4Z"/></svg>';
  const iconRemove='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v6m4-6v6"/></svg>';
  function getCategoryId(row) { return (row.querySelector('[data-category-rename-form]')?.getAttribute('action')||'').match(/\/purchase-categories\/(\d+)\/rename$/)?.[1]||''; }
  function syncCategoryRows() {
    if (!originalCategoryList||!categorySummary) return;
    const rows=Array.from(originalCategoryList.querySelectorAll('[data-category-row]'));
    categorySummary.querySelectorAll('.ssv-category-row,.ssv-empty').forEach(node=>node.remove());
    rows.forEach(row=>{
      const id=getCategoryId(row);
      const name=row.querySelector('[data-category-name]')?.textContent?.trim()||'Categoria';
      const usage=row.querySelector('.op-settings-category-row__meta')?.textContent?.trim()||'';
      const entry=document.createElement('div');entry.className='ssv-category-row';
      const dot=document.createElement('span');dot.className='ssv-category-dot';dot.setAttribute('aria-hidden','true');
      const title=document.createElement('span');title.className='ssv-category-name';const strong=document.createElement('strong');strong.textContent=name;title.append(strong);
      const meta=document.createElement('small');meta.textContent=usage;
      const edit=document.createElement('button');edit.type='button';edit.className='ssv-icon-btn';edit.dataset.settingsCategoryEdit=id;edit.setAttribute('aria-label',`Renomear ${name}`);edit.innerHTML=iconEdit;
      const remove=document.createElement('button');remove.type='button';remove.className='ssv-icon-btn ssv-danger-text';remove.dataset.settingsCategoryRemove=id;remove.setAttribute('aria-label',`Remover ${name}`);remove.innerHTML=iconRemove;
      entry.append(dot,title,meta,edit,remove);categorySummary.append(entry);
    });
    if(!rows.length){const empty=document.createElement('p');empty.className='ssv-empty';empty.textContent='Nenhuma categoria cadastrada.';categorySummary.append(empty);}
  }
  if(originalCategoryList){new MutationObserver(()=>syncCategoryRows()).observe(originalCategoryList,{childList:true,subtree:true,characterData:true});}
  root.addEventListener('click',(event)=>{
    const action=event.target.closest('[data-settings-category-edit],[data-settings-category-remove]');
    if(action){
      event.preventDefault();
      const id=action.dataset.settingsCategoryEdit||action.dataset.settingsCategoryRemove;
      const modalRow=Array.from(originalCategoryList?.querySelectorAll('[data-category-row]')||[]).find(row=>getCategoryId(row)===id);
      root.querySelector('[data-category-manager-open]')?.click();
      if(modalRow){
        modalRow.scrollIntoView({block:'nearest'});
        const target=action.hasAttribute('data-settings-category-edit')?modalRow.querySelector('[data-category-rename-open]'):modalRow.querySelector('[data-category-remove-form] button');
        if(action.hasAttribute('data-settings-category-edit'))target?.click();else target?.focus();
      }
    }
    const credentials=event.target.closest('[data-settings-open-credentials]');
    if(credentials){const target=root.querySelector('[data-settings-credentials-editor]');if(target){target.hidden=!target.hidden;if(!target.hidden)target.querySelector('input:not([type=hidden])')?.focus();}}
    if(event.target.closest('[data-settings-close-credentials]'))root.querySelector('[data-settings-credentials-editor]').hidden=true;
    if(event.target.closest('[data-settings-open-secrets]')){
      const target=root.querySelector('[data-settings-webhook-secrets]');if(target){target.hidden=!target.hidden;if(!target.hidden)target.querySelector('input[type=password]')?.focus();}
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
