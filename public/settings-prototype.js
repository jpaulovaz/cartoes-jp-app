/* AcerttaPay 8.0.53 - /settings: faithful prototype UI with production contracts.
 * No mock state, fake persistence or copied global navigation.
 */
(() => {
'use strict';
const root=document.getElementById('apSettings');
if(!root)return;
const dataNode=document.getElementById('apSettingsState');
if(!dataNode)return;
const state=JSON.parse(dataNode.textContent);
let current='inicio',globalSearch='',modalType='',modalContext=null,photoCrop=null,photoUrl='',pushStatus='loading';
const ALIASES={home:'inicio',profile:'perfil','profile-photo':'perfil',alerts:'alertas',categories:'categorias',security:'seguranca','app-security':'seguranca',rede:'rede',pix:'pix',pluggy:'pluggy'};
const iconPaths={
 database:'<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 4 18 4 18 0V5M3 12c0 4 18 4 18 0"/>',
 house:'<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z"/>',
 shopping:'<path d="M3 4h2l2.5 11h10l3-8H6"/><circle cx="9" cy="20" r="1"/><circle cx="17" cy="20" r="1"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',
 card:'<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20"/>',
 more:'<circle cx="12" cy="5" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="12" cy="19" r="1.3"/>',
 gear:'<path d="M10 2h4l.4 2.3 2.1 1.2 2.2-.8 2 3.4-1.8 1.6v2.5l1.8 1.6-2 3.4-2.2-.8-2.1 1.2L14 22h-4l-.4-2.3-2.1-1.2-2.2.8-2-3.4 1.8-1.6v-2.5l-1.8-1.6 2-3.4 2.2.8 2.1-1.2Z"/><circle cx="12" cy="12" r="3"/>',
 users:'<circle cx="9" cy="8" r="3"/><path d="M3.5 20v-1.5A4.5 4.5 0 0 1 8 14h2a4.5 4.5 0 0 1 4.5 4.5V20Z"/><path d="M16 5a3 3 0 0 1 0 6M17 14a4 4 0 0 1 4 4v2"/>',
 user:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
 bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 9h18c0-1-3-2-3-9M10 21h4"/>',
 bellOff:'<path d="m2 2 20 20M18 8a6 6 0 0 0-11.5-2.4M6 12c0 2.5-3 4-3 5h14M10 21h4M18 11c0 1.8.6 3.2 1.5 4.3"/>',
 tag:'<path d="M20.7 13.3 13 21 3 11V3h8l9.7 9.7a.8.8 0 0 1 0 .6Z"/><circle cx="8" cy="8" r="1.3"/>',
 wallet:'<rect x="2" y="5" width="20" height="16" rx="3"/><path d="M2 9h20M17 14h3"/>',
 shield:'<path d="m12 2 9 4v6c0 5-3.5 8-9 10-5.5-2-9-5-9-10V6Z"/><path d="m8.5 12 2.4 2.3 4.6-5"/>',
 link:'<path d="M10 13a5 5 0 0 0 7 .1l2-2a5 5 0 1 0-7-7l-2 2M14 11a5 5 0 0 0-7-.1l-2 2a5 5 0 1 0 7 7l2-2"/>',
 right:'<path d="m9 18 6-6-6-6"/>',left:'<path d="m15 18-6-6 6-6"/>',down:'<path d="m6 9 6 6 6-6"/>',
 search:'<circle cx="11" cy="11" r="7"/><path d="m16 16 5 5"/>',close:'<path d="M6 6l12 12M18 6 6 18"/>',check:'<path d="m5 12 4 4L19 6"/>',
 edit:'<path d="m4 16 12-12 4 4-12 12-5 1zM14 6l4 4"/>',camera:'<path d="M4 7h4l2-3h4l2 3h4v13H4Z"/><circle cx="12" cy="13" r="4"/>',
 moon:'<path d="M20 15.5A8.5 8.5 0 0 1 8.5 4 8.5 8.5 0 1 0 20 15.5Z"/>',sun:'<circle cx="12" cy="12" r="4"/><path d="M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M20 4l-1.5 1.5m-13 13L4 20"/>',
 device:'<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',key:'<circle cx="8" cy="15" r="5"/><path d="m12 11 8-8 2 2-2 2 1.5 1.5-3 3L17 10l-3 3"/>',
 eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
 lock:'<rect x="4" y="10" width="16" height="12" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3"/>',
 info:'<circle cx="12" cy="12" r="10"/><path d="M12 11v6M12 7h.01"/>',
 exit:'<path d="M9 4H4v16h5M14 8l4 4-4 4M8 12h10"/>',
 refresh:'<path d="M20 11a8 8 0 0 0-14.5-4L3 9m0-5v5h5M4 13a8 8 0 0 0 14.5 4l2.5-2m0 5v-5h-5"/>',
 trash:'<path d="M4 7h16M10 4h4M6 7l1 14h10l1-14M10 11v6m4-6v6"/>',
 upload:'<path d="M12 16V3m0 0L7 8m5-5 5 5M4 16v4h16v-4"/>',
 sparkle:'<path d="m12 2 1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8Z"/>',
 mail:'<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m3 7 9 7 9-7"/>',
 phone:'<path d="M7 3H4a2 2 0 0 0-2 2c0 9.4 7.6 17 17 17a2 2 0 0 0 2-2v-3l-6-3-3 3a15 15 0 0 1-7-7l3-3Z"/>',
 checkCircle:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
 layers:'<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 9h8M8 13h8"/>'
};
function ico(name, size=19){return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${iconPaths[name]||iconPaths.info}</svg>`}
function esc(input){return String(input ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
const NAV=[{id:'inicio',label:'Visão geral',icon:'house'}, {id:'perfil',label:'Perfil',icon:'user'}, {id:'alertas',label:'Alertas',icon:'bell'}, {id:'categorias',label:'Categorias',icon:'tag'}, {id:'pix',label:'Receber por Pix',icon:'wallet'}, {id:'seguranca',label:'Segurança',icon:'shield'}, {id:'pluggy',label:'Pluggy',icon:'link'}, {id:'rede',label:'Minha Rede',icon:'users'}];
const GROUPS=[{title:'Conta',ids:['perfil','rede']},{title:'Preferências',ids:['alertas','categorias']},{title:'Recebimentos',ids:['pix']},{title:'Proteção e integração',ids:['seguranca','pluggy']}];
const SUBS={perfil:'Seus dados e fotografia',rede:'Seu perfil social e contatos',alertas:'Notificações do aplicativo',categorias:'Organização das compras',pix:'Chave usada nos recebimentos',seguranca:'PIN e aparelhos autorizados',pluggy:'Credenciais e webhooks'};
const TERMS={perfil:'perfil conta nome email e-mail telefone foto avatar editar dados contato',rede:'rede contatos amizades social recado rapido assinatura',alertas:'alertas notificações push lembretes vencimento datas amizade',categorias:'categorias compras classificação editar criar remover renomear',pix:'pix chave cpf cnpj cidade estado receber whatsapp',seguranca:'segurança pin passkey aparelhos desbloqueio senha proteção bloqueio',pluggy:'pluggy open finance webhook credenciais banco secret passaporte integração'};
if (state.installDatabaseAdmin) {
 NAV.push({id:'database',label:'Banco de dados',icon:'database',href:'/admin?section=database'});
 GROUPS.push({title:'Administração',ids:['database']});
 SUBS.database='Conexão MariaDB e banco ativo';
 TERMS.database='mariadb sqlite banco dados conexão servidor sql administrador';
}
function avatar(size='md'){const initials=(String(state.name||'AP').trim().split(/\s+/).slice(0,2).map(w=>w.charAt(0).toUpperCase()).join('')||'AP');return `<span class="avatar ${size}">${state.photo?`<img src="${esc(state.photo)}" alt="Foto de ${esc(state.name)}">`:esc(initials)}</span>`;}
function rowGo(id,desc=null){const n=NAV.find(x=>x.id===id);const inner=`<span class="glyph">${ico(n.icon)}</span><span class="setting-copy"><strong>${esc(n.label)}</strong><small>${esc(desc||SUBS[id]||'')}</small></span>${ico('right',16)}`;return n.href?`<a class="setting-row" href="${esc(n.href)}">${inner}</a>`:`<button class="setting-row" type="button" data-go="${id}">${inner}</button>`;}
function settingsSide(){return `<nav class="settings-side" aria-label="Seções de configurações"><div class="side-title">Minha conta</div>${NAV.map(n=>n.href?`<a class="section-link" href="${esc(n.href)}">${ico(n.icon)}<span>${esc(n.label)}</span></a>`:`<button class="section-link ${current===n.id?'selected':''}" data-go="${n.id}" type="button">${ico(n.icon)}<span>${esc(n.label)}</span></button>`).join('')}</nav>`;}
function headerFor(id,extra=''){const item=NAV.find(n=>n.id===id);return `<button class="view-back" data-go="inicio">${ico('left')} Configurações</button><div class="view-top"><div class="view-head"><h2>${esc(item?.label||'Configurações')}</h2><p>${esc(extra||SUBS[id]||'')}</p></div></div>`;}
function home(){return `<div class="page-intro"><div><h1>Configurações</h1><p class="desc">Sua conta, do seu jeito.</p></div></div><section class="profile-spotlight" aria-label="Resumo de perfil">${avatar('lg')}<div class="spotlight-body"><h2>${esc(state.name)}</h2><p>${esc(state.email)}</p><p class="social-phrase">${esc(state.signature)}</p></div><button class="btn quiet spotlight-action" data-go="perfil" type="button">${ico('edit',14)} Editar</button></section><div class="settings-search">${ico('search')}<input id="settingsQuery" type="search" placeholder="Buscar configuração" aria-label="Buscar nas configurações" value="${esc(globalSearch)}" autocomplete="off"><button class="clear-search ${globalSearch?'':'hidden'}" id="clearSettingsQuery" aria-label="Limpar pesquisa" data-action="clear-search">${ico('close',16)}</button></div><div id="homeLists" class="group-grid">${GROUPS.map(group=>`<section class="setting-group"><h3 class="group-title">${group.title}</h3><div class="group-panel">${group.ids.map(id=>rowGo(id)).join('')}</div></section>`).join('')}</div><div id="homeSearchResults" class="search-results ${globalSearch?'':'hidden'}"></div>`;}
function switchBtn(attr, checked, label){return `<button type="button" class="setting-switch" role="switch" aria-label="${esc(label)}" aria-checked="${checked?'true':'false'}" ${attr}></button>`;}
function maskPix(v){const x=String(v||'');return x.length>10?x.slice(0,2)+'••••'+x.slice(-4):x||'—'}
function applySearch(preserveFocus=true){const q=(document.getElementById('settingsQuery')?.value??globalSearch).trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g,'');globalSearch=q;const listing=document.getElementById('homeLists'),results=document.getElementById('homeSearchResults');if(!listing||!results)return;document.getElementById('clearSettingsQuery')?.classList.toggle('hidden',!q);listing.classList.toggle('hidden',!!q);results.classList.toggle('hidden',!q);if(!q){results.innerHTML='';return;}const matching=NAV.filter(n=>n.id!=='inicio'&&[n.label,SUBS[n.id],TERMS[n.id]].join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().includes(q));results.innerHTML=`<div class="search-result-title">${matching.length} ${matching.length===1?'resultado':'resultados'}</div>${matching.length?matching.map(n=>n.href?`<a class="search-result-row" href="${esc(n.href)}">${ico(n.icon)}<span>${esc(n.label)}</span><small>${esc(SUBS[n.id])}</small>${ico('right',15)}</a>`:`<button class="search-result-row" type="button" data-go="${n.id}">${ico(n.icon)}<span>${n.label}</span><small>${esc(SUBS[n.id])}</small>${ico('right',15)}</button>`).join(''):'<div class="empty">Nenhuma configuração encontrada.</div>'}`;}

// Each subsection reproduces the prototype's surfaces and controls. The values
// and form targets below belong to the authenticated application, never to a mock.
function profileInlineRow(fieldId,label,display){
 const nameField=fieldId==='name'?`<input class="form-control" name="name" value="${esc(state.name)}" maxlength="160" autocomplete="name" required aria-label="Nome exibido">`:hidden('name',state.name);
 const emailField=fieldId==='email'?`<input class="form-control" name="email" value="${esc(state.email)}" maxlength="180" type="email" autocomplete="email" aria-label="E-mail">`:hidden('email',state.email);
 const phoneField=fieldId==='phone'?`<div class="asp-inline-phone"><label class="field"><span>País e DDI</span><select class="form-control" name="phone_country" data-op-rich-select data-rich-searchable="1" data-rich-search-placeholder="Buscar país ou DDI" aria-label="País e DDI" autocomplete="tel-country-code">${countryOptions()}</select></label><label class="field"><span>Telefone</span><input class="form-control" type="tel" name="phone" value="${esc(state.phone)}" autocomplete="tel-national" inputmode="tel" placeholder="DDD + número"></label></div>`:hidden('phone_country',state.country)+hidden('phone',state.phone);
 const editor=fieldId==='name'?nameField:fieldId==='email'?emailField:phoneField;
 return `<div class="info-row asp-editable-row" data-profile-row="${fieldId}">
 <div class="info-main"><strong>${esc(label)}</strong></div><span class="info-value" data-profile-value>${esc(display||'Não informado')}</span>
 <button class="btn xsmall quiet asp-pencil" type="button" data-action="edit-profile-inline" data-field="${fieldId}" aria-expanded="false" aria-label="Editar ${esc(label)}" title="Editar ${esc(label)}">${ico('edit',15)}</button>
 <form class="asp-inline-editor" data-asp-form="profile-inline" data-field="${fieldId}" method="post" action="/people" hidden>
 ${hidden('id',state.personId)}${hidden('profile_section','identity')}${hidden('identity_field',fieldId)}${hidden('return_to','/settings#profile')}
 ${fieldId==='name'?editor+phoneField+emailField:fieldId==='email'?nameField+phoneField+editor:nameField+editor+emailField}
 <div class="asp-inline-buttons"><button class="asp-inline-action asp-confirm" type="submit" aria-label="Confirmar ${esc(label)}" title="Confirmar">${ico('check',18)}</button><button class="asp-inline-action" type="button" data-action="cancel-profile-inline" aria-label="Cancelar edição de ${esc(label)}" title="Cancelar">${ico('close',18)}</button></div>
 <span class="asp-inline-error" role="alert" hidden></span></form></div>`;
}
function profileView(){
 const photoDefault=state.photoMode==='manual'||(state.photoMode==='none'&&state.googlePhoto);
 const photoRemove=!!state.photo;
 return `${headerFor('perfil','Identidade e dados de contato')}
 <section class="section-panel"><div class="panel-heading"><div><h3 class="panel-title">Dados pessoais</h3><p class="panel-description">Informações da sua conta.</p></div></div>
 ${profileInlineRow('name','Nome exibido',state.name)}
 ${profileInlineRow('email','E-mail',state.email)}
 ${profileInlineRow('phone','País e telefone',state.phoneDisplay)}</section>
 <section class="section-panel"><div class="panel-heading"><div><h3 class="panel-title">Foto do perfil</h3><p class="panel-description">Exibida na sua conta e na Minha Rede.</p></div></div>
 <div class="panel-body"><div class="inline-profile">${avatar('lg')}<div style="flex:1;min-width:0"><div class="name">${esc(state.name)}</div><div class="extra">Sua imagem de identificação</div></div><button class="btn xsmall" data-modal="photo" type="button">${ico('camera',15)} Alterar foto</button></div>
 <div class="form-actions">${photoDefault?'<button class="btn quiet xsmall" type="button" data-action="default-photo">Foto padrão</button>':''}${photoRemove?'<button class="btn quiet xsmall" type="button" data-action="remove-photo">Remover foto</button>':''}</div></div></section>
 <section class="section-panel"><div class="panel-heading"><div><h3 class="panel-title">Perfil social</h3><p class="panel-description">O Recado rápido é editado em Minha Rede.</p></div><button class="btn xsmall" data-go="rede" type="button">Abrir Minha Rede ${ico('right',13)}</button></div>
 <div class="info-row"><div class="info-main"><strong>Recado rápido</strong><span class="info-sub">Visível aos seus amigos autorizados</span></div><span class="info-value">${esc(state.signature||'Não informado')}</span></div></section>`;
}
function alertsView(){return `${headerFor('alertas','Escolha o que deseja receber')}
 <section class="section-panel"><div class="panel-heading"><div><h3 class="panel-title">Alertas neste aparelho</h3><p class="panel-description">Permissão para receber notificações.</p></div><button class="btn xsmall asp-push-button" id="aspPushToggle" type="button" data-action="toggle-push" disabled aria-live="polite">${ico('bell',14)} Verificando...</button></div>
 <div class="info-row"><div class="info-main"><strong>Notificações push</strong><span class="info-sub">Confira a permissão deste aparelho</span></div><span class="status-text muted" id="aspPushStatus">Verificando permissão...</span></div></section>
 <section class="section-panel"><form method="post" action="/people/notification-preferences" id="aspAlertsForm"><input type="hidden" name="return_to" value="/settings#alerts"><div class="panel-heading"><h3 class="panel-title">Preferências de notificação</h3></div>
 ${state.alertGroups.map(g=>`<label class="info-row asp-checkrow"><span class="info-main"><strong>${esc(g.title)}</strong><span class="info-sub">${esc(g.description)}</span></span><input class="setting-switch asp-switch" type="checkbox" name="pref_${esc(g.key)}" value="1" aria-label="Receber alertas de ${esc(g.title)}" ${state.alerts[g.key]?'checked':''}></label>`).join('')}
 <div class="panel-body"><div class="form-actions"><button class="btn primary" type="submit">Salvar alertas</button></div></div></form></section>`}
function categoriesView(){return `${headerFor('categorias','Classifique suas compras com facilidade')}
 <section class="section-panel"><div class="panel-heading"><div><h3 class="panel-title">Minhas categorias</h3><p class="panel-description">Gerencie os nomes usados nos lançamentos.</p></div><button class="btn primary xsmall" type="button" data-modal="add-category">${ico('plus',14)} Adicionar</button></div>
 ${state.categories.length?state.categories.map(c=>`<div class="category-row asp-editable-category" data-category-row="${esc(c.id)}"><span class="cat-dot"></span><strong data-category-value>${esc(c.name)}</strong><small>${c.usage?`${c.usage} ${c.usage===1?'compra':'compras'}`:'Sem compras'}</small><div class="cat-actions"><button class="btn xsmall quiet" type="button" data-action="edit-category-inline" data-id="${esc(c.id)}" aria-expanded="false" aria-label="Renomear ${esc(c.name)}">${ico('edit',14)}</button><button class="btn xsmall quiet" type="button" data-action="remove-category" data-id="${esc(c.id)}" aria-label="Remover ${esc(c.name)}">${ico('trash',14)}</button></div>
 <form class="asp-inline-editor" data-asp-form="category-inline" method="post" action="/purchase-categories/${encodeURIComponent(c.id)}/rename" hidden><input class="form-control" type="text" name="name" value="${esc(c.name)}" maxlength="60" required aria-label="Novo nome da categoria"><div class="asp-inline-buttons"><button class="asp-inline-action asp-confirm" type="submit" aria-label="Confirmar nome da categoria">${ico('check',18)}</button><button class="asp-inline-action" type="button" data-action="cancel-category-inline" aria-label="Cancelar edição">${ico('close',18)}</button></div><span class="asp-inline-error" role="alert" hidden></span></form></div>`).join(''):'<div class="empty">Nenhuma categoria cadastrada.</div>'}
 <div class="section-note">Categorias removidas deixam de aparecer nos novos lançamentos. Compras e recorrências existentes são preservadas.</div></section>`}
function selectOptions(arr,active){return arr.map(x=>`<option value="${esc(x.value??x.code)}" ${(String(x.value??x.code)===String(active))?'selected':''}>${esc(x.label)}</option>`).join('')}
function pixInlineField(id,label,control,display,help='',full=false){
 return `<div class="field asp-pix-field${full?' full':''}" data-pix-field="${esc(id)}">
 <span class="asp-pix-field-label">${esc(label)}</span><div class="asp-pix-value-wrap">
 <span class="asp-pix-value" data-pix-value>${esc(display||'Não informado')}</span>
 <button class="btn xsmall quiet asp-pix-pencil" type="button" data-action="edit-pix-inline" aria-label="Editar ${esc(label)}" aria-expanded="false" title="Editar ${esc(label)}">${ico('edit',15)}</button>
 <div class="asp-pix-editor" hidden>${control}
 <div class="asp-inline-buttons"><button class="asp-inline-action asp-confirm" type="button" data-action="apply-pix-inline" aria-label="Confirmar ${esc(label)}" title="Confirmar">${ico('check',18)}</button><button class="asp-inline-action" type="button" data-action="cancel-pix-inline" aria-label="Cancelar edição de ${esc(label)}" title="Cancelar">${ico('close',18)}</button></div></div></div>${help}</div>`;
}
function pixView(){
 const keys=[['cpf','CPF'],['cnpj','CNPJ'],['email','E-mail'],['phone','Celular'],['evp','Chave aleatória']].map(([value,label])=>({value,label}));
 const keyTypeName=keys.find(x=>x.value===state.pix.type)?.label||'Escolha o tipo';
 const stateName=state.pixStates.find(x=>String(x.code)===String(state.pix.state))?.label||state.pix.state;
 return `${headerFor('pix','Seu recebimento compartilhado')}
 <section class="section-panel asp-pix-panel"><form method="post" action="/settings/pix" id="aspPixForm" autocomplete="on">
 <input type="hidden" name="id" value="${esc(state.personId)}"><input type="hidden" name="profile_section" value="pix"><input type="hidden" name="return_to" value="/settings#pix">
 <div class="panel-heading"><div><h3 class="panel-title">Disponibilizar Pix nesta conta</h3><p class="panel-description">Chave usada nos resumos e cobranças compartilhados.</p></div><input class="setting-switch asp-switch" type="checkbox" name="pix_enabled" value="1" aria-label="Disponibilizar Pix" ${state.pix.enabled?'checked':''} id="aspPixToggle"></div>
 <div class="panel-body"><div class="asp-pix-grid" id="aspPixFields" ${!state.pix.enabled?'hidden':''}>
 ${pixInlineField('type','Tipo da chave',`<select class="form-control" name="pix_key_type" id="aspPixType" data-op-rich-select aria-label="Tipo da chave Pix"><option value="">Escolha o tipo</option>${selectOptions(keys,state.pix.type)}</select>`,keyTypeName)}
 ${pixInlineField('key','Chave Pix',`<input class="form-control" name="pix_key_value" id="aspPixKey" value="${esc(state.pix.key)}" placeholder="Informe a chave" autocomplete="off" aria-label="Chave Pix">`,state.pix.key,`<small class="asp-field-help" id="aspPixHelp"></small>`)}
 ${pixInlineField('state','Estado',`<select class="form-control" name="pix_state" id="aspPixState" data-op-rich-select aria-label="Estado para Pix">${selectOptions(state.pixStates,state.pix.state)}</select>`,stateName)}
 ${pixInlineField('city','Cidade',`<input class="form-control" name="pix_city" id="aspPixCity" value="${esc(state.pix.city)}" autocomplete="address-level2" aria-label="Cidade para Pix"><datalist id="aspPixCities"></datalist>`,state.pix.city)}
 ${pixInlineField('label','Nome exibido no Pix',`<input class="form-control" name="pix_label" value="${esc(state.pix.label)}" placeholder="Nome do recebedor" aria-label="Nome exibido no Pix">`,state.pix.label,'',true)}
 </div><div id="aspPixDisabledHint" class="section-note" ${state.pix.enabled?'hidden':''}>Ative o Pix para configurar uma chave de recebimento.</div>
 <div class="asp-pix-footer"><div class="asp-pix-summary"><span class="asp-pix-saved"><strong>Configuração salva</strong><span aria-hidden="true"> · </span>${state.pix.enabled?`${esc(keyTypeName)} · ${esc(maskPix(state.pix.key))}`:'Pix desativado'}</span><small class="asp-pix-save-hint">Confirme cada edição e depois salve as alterações.</small></div><button class="btn primary" type="submit">Salvar Pix</button></div></div></form></section>`;
}
function securityView(){const devices=state.devices||[];return `${headerFor('seguranca','Proteja o acesso à sua conta')}
 <section class="section-panel"><div class="panel-heading"><div><h3 class="panel-title">PIN do aplicativo</h3><p class="panel-description">Proteção adicional na abertura do AcerttaPay.</p></div><span class="status-text ${state.pinEnabled?'':'muted'}">${state.pinEnabled?'Ativo':'Desativado'}</span></div>
 <div class="info-row"><div class="info-main"><strong>Proteção por PIN</strong><span class="info-sub">${state.pinEnabled?'Bloqueio numérico configurado':'Nenhum PIN configurado'}</span></div><button class="btn xsmall" type="button" data-modal="pin">${state.pinEnabled?'Alterar PIN':'Criar PIN'}</button></div>
 <div class="info-row"><div class="info-main"><strong>Tempo até bloquear</strong><span class="info-sub">Proteção automática quando inativo</span></div><button class="btn xsmall" type="button" data-modal="idle">${esc(state.idleLabel)} ${ico('right',13)}</button></div>
 ${state.pinEnabled?'<div class="panel-body"><div class="form-actions"><button class="btn danger xsmall" type="button" data-modal="disable-pin">Desativar PIN</button></div></div>':''}</section>
 <section class="section-panel"><div class="panel-heading"><div><h3 class="panel-title">Desbloqueio no aparelho</h3><p class="panel-description">Passkeys vinculadas a dispositivos autorizados.</p></div>${state.passkeyCanRegister?`<button class="btn primary xsmall" id="appPasskeyRegisterButton" type="button">${ico('plus',14)} Adicionar</button>`:state.passkeyLimitReached?'<span class="status-text muted">Limite atingido</span>':''}</div>
 <p id="appPasskeyFeedback" class="asp-feedback" role="status" aria-live="polite"></p>
 ${devices.length?devices.map(d=>`<div class="info-row"><div class="info-main"><strong>${esc(d.name)}</strong><span class="info-sub">Adicionado em ${esc(d.details)} · ${esc(d.last)}</span></div><button class="btn danger xsmall" type="button" data-action="delete-device" data-id="${esc(d.id)}">Remover</button></div>`).join(''):'<div class="empty">Nenhum aparelho autorizado.</div>'}
 <div class="section-note">O desbloqueio do dispositivo usa a segurança do próprio aparelho.</div></section>`;}
function pluggyView(){const p=state.pluggy;return `${headerFor('pluggy','Open Finance e configurações técnicas')}
 <section class="section-panel"><div class="panel-heading"><div><h3 class="panel-title">Integração Pluggy</h3><p class="panel-description">Credenciais individuais e consultas bancárias.</p></div><a class="btn xsmall" href="/pluggy">Gerenciar instituições ${ico('right',13)}</a></div>
 <div class="info-row"><div class="info-main"><strong>Credenciais</strong><span class="info-sub">${p.configured?(p.suffix?'Client ID final '+esc(p.suffix):'Client ID configurado'):'Nenhuma credencial cadastrada'}</span></div><span class="status-text ${p.configured?'':'muted'}">${p.configured?'Configuradas':'Pendentes'}</span></div>
 ${p.configured?`<div class="info-row"><div class="info-main"><strong>Consultas da integração</strong><span class="info-sub">Ative ou pause as consultas globais.</span></div><form method="post" action="/pluggy/credentials/toggle"><input type="hidden" name="_csrf" value="${esc(p.csrf)}"><input type="hidden" name="enabled" value="${p.enabled?'0':'1'}"><button type="submit" class="setting-switch" role="switch" aria-label="${p.enabled?'Pausar':'Retomar'} consultas Pluggy" aria-checked="${p.enabled}"></button></form></div>`:''}
 ${!p.keyReady?'<div class="section-note asp-warning">A chave de criptografia do servidor está pendente. Não informe segredos até a configuração técnica estar concluída.</div>':''}
 <div class="panel-body"><div class="form-actions"><button class="btn" type="button" data-modal="credentials">${ico('key',14)} ${p.configured?'Alterar credenciais':'Cadastrar credenciais'}</button>${p.configured?'<button class="btn danger" type="button" data-modal="remove-credentials">Remover credenciais</button>':''}</div></div></section>
 <section class="section-panel"><div class="panel-heading"><div><h3 class="panel-title">Webhook da conta</h3><p class="panel-description">Receba eventos do seu Passaporte Pluggy.</p></div><span class="status-text ${p.webhook?'':'muted'}">${p.webhook?'Ativo':'Desligado'}</span></div>
 ${!p.configured?'<div class="section-note asp-warning">Configure suas credenciais antes de ativar o webhook.</div>':''}
 <form id="aspWebhookForm" method="post" action="/pluggy/webhook-config" autocomplete="off"><input type="hidden" name="_csrf" value="${esc(p.csrf)}">
 ${[['enabled','Receber webhooks','',p.webhook],['autoSync','Sincronizar por webhook','O ciclo de 6 horas continua como contingência.',p.autoSync],['notifyOwner','Notificações de eventos','Somente para o proprietário da integração.',p.notify]].map(([name,label,sub,on])=>`<label class="info-row asp-checkrow"><span class="info-main"><strong>${label}</strong>${sub?`<span class="info-sub">${sub}</span>`:''}</span><input class="setting-switch asp-switch" type="checkbox" name="${name}" value="1" ${on?'checked':''} ${name==='enabled'&&(!p.configured||!p.keyReady)?'disabled':''} aria-label="${label}"></label>`).join('')}
 <div class="panel-body"><div class="alert-inline">${ico('info')} <span>Endpoint: <code>${esc(p.endpoint)}</code>. Segredos protegidos no servidor.</span></div><div class="form-actions"><button class="btn" type="button" data-modal="webhook">${ico('key',14)} Secrets e rotação</button><button class="btn primary" type="submit" ${p.keyReady?'':'disabled'}>Salvar webhook</button></div></div></form></section>`;}
function networkView(){const people=state.networkContacts||[];return `${headerFor('rede','Sua identidade social no AcerttaPay')}
 <section class="section-panel"><div class="panel-heading"><h3 class="panel-title">Meu perfil na rede</h3><button class="btn xsmall" type="button" data-modal="signature">${ico('edit',14)} Editar recado</button></div>
 <div class="panel-body"><div class="inline-profile">${avatar('lg')}<div><div class="name">${esc(state.name)}</div><div class="extra">${esc(state.signature||'Sem recado rápido')}</div></div></div></div>
 <div class="section-note">O Recado rápido também aparece na Minha Rede, respeitando as regras de privacidade.</div></section>
 <section class="section-panel"><div class="panel-heading"><h3 class="panel-title">Pessoas da sua rede</h3><a class="btn xsmall" href="/people">Abrir Minha Rede ${ico('right',13)}</a></div>
 ${people.length?people.map(person=>`<div class="info-row"><div class="info-main"><strong>${esc(person.name)}</strong><span class="info-sub">${person.active?'Amizade ativa':'Convite pendente'}</span></div><span class="status-text ${person.active?'':'muted'}">${person.active?'Amigo':'Pendente'}</span></div>`).join(''):'<div class="empty">Nenhuma amizade ou convite pendente.</div>'}</section>`;}

function hidden(name,value){return `<input type="hidden" name="${esc(name)}" value="${esc(value??'')}">`}
function field(label,name,value='',options={}){return `<label class="field ${options.full?'full':''}"><span>${esc(label)}</span><input class="form-control" name="${esc(name)}" type="${options.type||'text'}" value="${esc(value)}" ${options.required?'required':''} ${options.maxlength?`maxlength="${options.maxlength}"`:''} ${options.minlength?`minlength="${options.minlength}"`:''} ${options.pattern?`pattern="${options.pattern}"`:''} ${options.inputmode?`inputmode="${options.inputmode}"`:''} ${options.placeholder?`placeholder="${esc(options.placeholder)}"`:''} ${options.autocomplete?`autocomplete="${options.autocomplete}"`:'autocomplete="off"'}></label>`}
function formActions(label='Salvar',danger=false){return `<div class="dialog-actions"><button class="btn" type="button" data-action="close-modal">Cancelar</button><button class="btn ${danger?'danger':'primary'}" type="submit">${esc(label)}</button></div>`}
function modalFrame(title,subtitle,body,wide=false){return `<div class="modal-overlay ap-form-sheet" data-action="close-overlay"><div class="dialog ap-form-sheet__panel ${wide?'wide':''}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="dialog-top"><div><h3>${esc(title)}</h3>${subtitle?`<p>${esc(subtitle)}</p>`:''}</div><button class="icon-button dialog-close" type="button" data-action="close-modal" aria-label="Fechar">${ico('close')}</button></div><div class="dialog-body">${body}</div></div></div>`}
function realForm(action,content,{dataType='',extra=''}={}){return `<form method="post" action="${esc(action)}" ${dataType?`data-asp-form="${dataType}"`:''} ${extra}>${content}</form>`}
const countryOptions=()=>state.countries.map(c=>`<option value="${esc(c.code)}" ${c.code===state.country?'selected':''}>${esc(c.label)}</option>`).join('');
const pinInput=(label,name,max=state.pinMax)=>field(label,name,'',{type:'password',required:true,maxlength:max,inputmode:'numeric',autocomplete:'one-time-code',pattern:'[0-9]*'});
function showModal(type,context=null){
  if(modalType)closeModal();
  modalType=type;modalContext=context;
  let title='',subtitle='',body='',wide=false;
  const p=state.pluggy;
  switch(type){
  case 'photo':
    title='Foto do perfil';subtitle='Prévia e enquadramento, sem enviar arquivos.';
    body=realForm('/people/profile-photo',`<div class="asp-photo-summary"><div class="asp-photo-stage" id="aspPhotoStage" aria-label="Prévia circular da foto. Após escolher, arraste para enquadrar"><span id="aspPhotoPlaceholder">${avatar('lg')}</span><img id="aspPhotoImage" alt="Foto para ajustar" draggable="false" hidden></div><label class="field"><span>Escolher foto</span><input id="aspPhotoFile" class="form-control" type="file" name="profile_photo" accept="image/png,image/jpeg,image/webp,image/gif" required></label></div>
    <label class="field asp-photo-zoom"><span>Zoom da prévia</span><input type="range" min="1" max="3" step="0.01" id="aspPhotoZoom" value="1" disabled></label>
    <p class="asp-field-help" id="aspPhotoFeedback" role="status">Escolha uma imagem para ajustar a prévia; o envio ocorrerá somente após aplicar.</p>${hidden('return_to','/settings#profile')}
    <div class="dialog-actions"><button class="btn" type="button" data-action="close-modal">Cancelar</button><button class="btn primary" type="submit" id="aspPhotoSubmit">Aplicar foto</button></div>`,{dataType:'photo',extra:'enctype="multipart/form-data"'});
    break;
  case 'signature':{
    title='Editar recado rápido';subtitle='Uma mensagem curta na sua identidade social.';
    body=realForm('/people',`${hidden('id',state.personId)}${hidden('profile_section','signature')}${hidden('return_to','/settings#rede')}
    <label class="field"><span>Recado rápido</span><textarea class="form-control asp-signature" name="profile_signature_text" maxlength="60" rows="3" placeholder="Escreva algo sobre você...">${esc(state.signature)}</textarea></label>
    <div class="section-note">Até 60 caracteres. O recado segue as permissões da Minha Rede.</div>${formActions('Salvar recado')}`);break;
  }
  case 'add-category':title='Nova categoria';body=realForm('/purchase-categories',`${field('Nome da categoria','name','',{required:true,maxlength:60,placeholder:'Ex.: Academia'})}${formActions('Adicionar')}`,{dataType:'category'});break;
  case 'remove-category':{
    const cat=state.categories.find(c=>String(c.id)===String(context));if(!cat)return closeModal();
    title='Remover categoria';subtitle=cat.usage?`Esta categoria está vinculada a ${cat.usage} ${cat.usage===1?'compra':'compras'}.`:'Esta categoria não possui compras associadas.';
    body=realForm(`/purchase-categories/${encodeURIComponent(cat.id)}/remove`,`<p class="asp-dialog-info">A categoria deixará de aparecer nos novos lançamentos. As compras${cat.recurring?' e recorrências':''} já vinculadas manterão o histórico.</p>${formActions('Remover categoria',true)}`,{dataType:'category'});break;
  }
  case 'pin':{
    title=state.pinEnabled?'Alterar PIN':'Criar PIN';subtitle='Proteção adicional na abertura do aplicativo.';
    body=realForm('/people/security/pin/setup',`${hidden('return_to','/settings#security')}${hidden('mode',state.pinEnabled?'change':'create')}
    <div class="form-grid">${state.pinEnabled?`<div class="full">${pinInput('PIN atual','current_pin')}</div>`:''}${pinInput('Novo PIN','pin')}${pinInput('Confirmar PIN','pin_confirm')}</div>
    <label class="field"><span>Depois de quanto tempo travar de novo</span><select class="form-control" name="pin_idle_seconds" data-op-rich-select aria-label="Tempo de bloqueio">${selectOptions(state.idleOptions,state.idle)}</select></label>
    <div class="section-note">Utilize ${state.pinMin} a ${state.pinMax} números. Sequências simples não são aceitas.</div>${formActions('Salvar PIN')}`);break;
  }
  case 'idle':title='Tempo de bloqueio';subtitle='Selecione quando a tela deve solicitar PIN.';
    body=realForm('/people/security/pin/idle',`${hidden('return_to','/settings#security')}<label class="field"><span>Bloqueio após inatividade</span><select class="form-control" name="pin_idle_seconds" data-op-rich-select aria-label="Tempo de bloqueio">${selectOptions(state.idleOptions,state.idle)}</select></label>${state.pinEnabled?pinInput('PIN atual','current_pin'):''}${formActions('Salvar tempo')}`);break;
  case 'disable-pin':title='Desativar PIN';subtitle='A proteção numérica do aplicativo será desativada.';
    body=realForm('/people/security/pin/disable',`${hidden('return_to','/settings#security')}${pinInput('PIN atual','current_pin')}<p class="asp-dialog-info">Confirme usando seu PIN atual. O desbloqueio do dispositivo e as demais medidas de segurança não são alterados.</p>${formActions('Desativar PIN',true)}`);break;
  case 'delete-device':{
    const device=state.devices.find(d=>String(d.id)===String(context));if(!device)return closeModal();
    title='Remover aparelho';subtitle=`${device.name} deixará de poder desbloquear por passkey.`;
    body=realForm(`/people/security/passkeys/${encodeURIComponent(device.id)}/delete`,`${hidden('return_to','/settings#security')}<p class="asp-dialog-info">Confirme a exclusão deste aparelho. Seu PIN continuará funcionando normalmente.</p>${formActions('Remover aparelho',true)}`);break;
  }
  case 'credentials':title='Credenciais Pluggy';subtitle='Os segredos são validados e protegidos no servidor.';
    body=realForm('/pluggy/credentials',`${hidden('_csrf',p.csrf)}${field(p.configured?'Novo Client ID':'Client ID','client_id','',{required:true,maxlength:180,autocomplete:'off'})}${field(p.configured?'Novo Client Secret':'Client Secret','client_secret','',{type:'password',required:true,maxlength:1000,autocomplete:'new-password'})}
    <p class="asp-dialog-info">O Client Secret não é exibido novamente depois de salvo.</p><div class="dialog-actions"><button class="btn" type="button" data-action="close-modal">Cancelar</button><button class="btn primary" type="submit" ${p.keyReady?'':'disabled'}>Validar e salvar</button></div>`);break;
  case 'remove-credentials':if(!p.configured)return closeModal();
    title='Remover credenciais Pluggy';subtitle='A integração deixará de consultar suas instituições.';
    body=realForm('/pluggy/credentials/remove',`${hidden('_csrf',p.csrf)}${hidden('confirm_remove','1')}<p class="asp-dialog-info">As compras e os cartões já importados permanecem preservados. Confirme para interromper as consultas e remover as credenciais.</p>${formActions('Remover credenciais',true)}`);break;
  case 'webhook':{
    title='Secrets e rotação do webhook';subtitle='Os campos vazios preservam os valores armazenados. Os secrets nunca são exibidos.';wide=true;
    const webhook=document.getElementById('aspWebhookForm');
    const checked=name=>!!webhook?.elements.namedItem(name)?.checked;
    const toggles=[['enabled',checked('enabled')],['autoSync',checked('autoSync')],['notifyOwner',checked('notifyOwner')]].filter(([key])=>key!=='enabled'||(p.configured&&p.keyReady)).map(([key,flag])=>flag?hidden(key,'1'):'').join('');
    const secretField=(label,name,configured,clearField,info)=>`<div class="asp-secret-field"><label class="field" for="asp-${name}"><span>${esc(label)}</span><input id="asp-${name}" class="form-control" type="password" name="${name}" maxlength="1000" autocomplete="new-password" placeholder="${configured?'Configurado — deixe vazio para manter':'Ainda não configurado'}"></label><div class="asp-secret-meta"><small>${esc(info)}</small>${configured?`<button class="btn xsmall danger" type="button" data-action="request-secret-clear" data-secret="${clearField}">${ico('trash',13)} Limpar</button>`:''}</div><div class="asp-clear-confirm" data-secret-confirm="${clearField}" hidden><span>Remover ${esc(label.toLowerCase())} ao salvar?</span><button class="btn xsmall danger" data-action="confirm-secret-clear" type="button" data-secret="${clearField}">Confirmar limpeza</button><button class="btn xsmall quiet" data-action="cancel-secret-clear" type="button" data-secret="${clearField}">Cancelar</button></div><div class="asp-clear-pending" data-secret-pending="${clearField}" hidden><span>${ico('info',14)} Limpeza pendente. Será aplicada somente ao salvar.</span><button class="btn xsmall" data-action="undo-secret-clear" type="button" data-secret="${clearField}">Desfazer</button></div><input type="hidden" name="${clearField}" value="1" disabled></div>`;
    body=realForm('/pluggy/webhook-config',`${hidden('_csrf',p.csrf)}${toggles}
    <div class="asp-webhook-guide"><strong>${ico('info',15)} Para que servem estes dados?</strong><p>Os secrets protegem o recebimento de eventos da Pluggy pelo AcerttaPay.</p><p><b>Secret do header:</b> crie uma chave com <code>openssl rand -hex 32</code>. No Dashboard Pluggy, em Aplicações → Configurar → Webhooks, cadastre-a no cabeçalho <code>X-AcerttaPay-Webhook-Secret</code> e repita o valor aqui.</p><p><b>Signing secret:</b> na mesma área, escolha <b>Gerar secret de assinatura</b>. Copie o valor <code>whsec_...</code> exibido uma única vez e cole aqui.</p><p><b>Valores anteriores:</b> preencha somente durante uma rotação, para aceitar temporariamente o secret antigo enquanto atualiza o novo. Não divulgue essas chaves.</p></div>
    <div class="asp-secret-grid">${secretField('Secret do header','headerSecret',p.headerSecret,'clearHeaderSecret','Criado por você; enviado no header personalizado do webhook.')}${secretField('Signing secret da Pluggy','signingSecret',p.signingSecret,'clearSigningSecret','Gerado pela Pluggy; comprova autenticidade e integridade dos eventos.')}${secretField('Secret anterior do header','headerSecretPrevious',p.headerSecretPrevious,'clearHeaderSecretPrevious','Opcional durante a troca do valor do header.')}${secretField('Signing secret anterior','signingSecretPrevious',p.signingSecretPrevious,'clearSigningSecretPrevious','Opcional durante a rotação do whsec_.')}</div>
    <div class="dialog-actions"><button class="btn" type="button" data-action="close-modal">Cancelar</button><button class="btn primary" type="submit" ${p.keyReady?'':'disabled'}>Salvar webhook</button></div>`,{dataType:'webhook'});break;
  }
  default:return;
  }
  root.querySelector('#apSettingsModal').innerHTML=modalFrame(title,subtitle,body,wide);
  document.body.classList.add('asp-modal-open');
  const dialog=root.querySelector('#apSettingsModal [role="dialog"]');
  const first=dialog?.querySelector('input:not([type=hidden]),select,button');
  const phoneDialog=window.matchMedia('(max-width:767px)').matches || document.body.classList.contains('op-device-phone');
  // Keep accessible focus on a non-editable control, without opening the keyboard.
  (phoneDialog ? dialog?.querySelector('[data-action="close-modal"]') || dialog : first || dialog)?.focus({preventScroll:true});
  if (typeof window.enhanceOpRichSelects==='function') window.enhanceOpRichSelects(dialog);
}
function closeModal(){if(photoUrl){URL.revokeObjectURL(photoUrl);photoUrl=''}photoCrop=null;modalType='';modalContext=null;root.querySelector('#apSettingsModal').innerHTML='';document.body.classList.remove('asp-modal-open')}
function postAction(url,options={}){
 const form=document.createElement('form');form.method='post';form.action=url;
 for(const [key,value] of Object.entries(options)){const inp=document.createElement('input');inp.type='hidden';inp.name=key;inp.value=String(value);form.append(inp)}
 root.append(form);form.submit();
}
function toast(text,error=false){const node=root.querySelector('#apSettingsToast');if(!node)return;node.textContent=String(text||'');node.classList.toggle('asp-toast-error',!!error);node.classList.add('visible');window.clearTimeout(toast.timer);toast.timer=window.setTimeout(()=>node.classList.remove('visible'),4500)}
function applyPushStatus(){
 const button=document.getElementById('aspPushToggle'),status=document.getElementById('aspPushStatus');
 if(!button)return;
 const options={enabled:['Ativado','Ativo neste aparelho','bell','is-active',false,'Desativar alertas'],idle:['Desativado','Permissão disponível. Ative para receber.','bellOff','is-inactive',false,'Ativar alertas'],blocked:['Bloqueado','Permissão bloqueada no navegador.','bellOff','is-inactive',true,'Alertas bloqueados'],unsupported:['Indisponível','Este navegador não oferece alertas push.','bellOff','is-unsupported',true,'Alertas indisponíveis'],loading:['Verificando...','Verificando permissão do aparelho...','bell','is-loading',true,'Verificando alertas']};
 const [label,detail,icon,statusClass,disabled,aria]=options[pushStatus]||options.loading;
 button.className='btn xsmall asp-push-button '+statusClass;
 button.innerHTML=ico(icon,14)+' '+label;
 button.disabled=disabled;button.setAttribute('aria-label',aria);
 if(status){status.textContent=detail;status.className='status-text '+(pushStatus==='enabled'?'':'muted')}
}
document.addEventListener('acerttapay:push-state',event=>{
 pushStatus=String(event?.detail?.state||'unsupported');applyPushStatus();
});
function closeInlineEditor(row,kind){
 if(!row)return;
 const form=row.querySelector('.asp-inline-editor');if(!form||form.dataset.busy==='1')return;
 form.reset();form.hidden=true;row.classList.remove('is-editing');
 const trigger=row.querySelector(kind==='profile'?'[data-action="edit-profile-inline"]':'[data-action="edit-category-inline"]');
 if(trigger){trigger.setAttribute('aria-expanded','false');trigger.focus({preventScroll:true})}
 const error=form.querySelector('.asp-inline-error');if(error){error.hidden=true;error.textContent=''}
}
function openInlineEditor(row,kind){
 if(!row)return;
 root.querySelectorAll('.asp-editable-row.is-editing, .asp-editable-category.is-editing').forEach(active=>{
  if(active!==row)closeInlineEditor(active,active.matches('.asp-editable-row')?'profile':'category');
 });
 const form=row.querySelector('.asp-inline-editor');if(!form)return;
 row.classList.add('is-editing');form.hidden=false;
 const trigger=row.querySelector(kind==='profile'?'[data-action="edit-profile-inline"]':'[data-action="edit-category-inline"]');
 trigger?.setAttribute('aria-expanded','true');
 const first=form.querySelector('input:not([type="hidden"]),select');first?.focus({preventScroll:true});first?.select?.();
 window.enhanceOpRichSelects?.(form);
}
async function submitInlineEditor(form,kind){
 if(form.dataset.busy==='1')return;
 const error=form.querySelector('.asp-inline-error');if(error){error.hidden=true;error.textContent=''}
 const controls=[...form.querySelectorAll('input,select,button')];
 const data=new URLSearchParams(new FormData(form));
 const entry=data.get('name')?.trim();
 if(kind==='category'&&!entry){if(error){error.textContent='Informe o nome da categoria.';error.hidden=false}return}
 form.dataset.busy='1';controls.forEach(el=>el.disabled=true);
 const controller=new AbortController();const timeout=window.setTimeout(()=>controller.abort(),20000);
 try{
  const response=await fetch(form.action,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8','Accept':'application/json','X-Requested-With':'acerttapay','X-AcerttaPay-Async':'1'},body:data.toString(),signal:controller.signal});
  const result=await response.json().catch(()=>({}));
  if(!response.ok||!result.ok)throw new Error(result.message||'Não foi possível salvar.');
  if(kind==='profile'){
   if(!result.identity)throw new Error('Não foi possível confirmar a atualização.');
   state.name=String(result.identity.name||'');state.email=String(result.identity.email||'');
   state.phone=String(result.identity.phone||'');state.country=String(result.identity.country||state.country);
   state.phoneDisplay=String(result.identity.phoneDisplay||'');
  }else{
   const row=form.closest('[data-category-row]');const item=state.categories.find(c=>String(c.id)===String(row?.dataset.categoryRow));
   if(item)item.name=entry;
  }
  render();toast(result.message||'Alteração salva.');
 }catch(err){
  if(error){error.textContent=err?.name==='AbortError'?'A operação demorou demais. Tente novamente.':(err.message||'Não foi possível salvar.');error.hidden=false}
 }finally{
  window.clearTimeout(timeout);form.dataset.busy='0';controls.forEach(el=>el.disabled=false);
 }
}
function secretClearControl(action,clearField){
 const form=document.querySelector('form[data-asp-form="webhook"]');
 if(!form||!['clearHeaderSecret','clearSigningSecret','clearHeaderSecretPrevious','clearSigningSecretPrevious'].includes(clearField))return;
 const input=form.elements.namedItem(clearField),confirm=form.querySelector(`[data-secret-confirm="${clearField}"]`),pending=form.querySelector(`[data-secret-pending="${clearField}"]`);
 const textField=form.elements.namedItem(clearField.replace(/^clear/,c=>'').replace(/^([A-Z])/,(_,c)=>c.toLowerCase()));
 if(!(input instanceof HTMLInputElement)||!(textField instanceof HTMLInputElement))return;
 if(action==='request-secret-clear'){confirm.hidden=false;return}
 if(action==='cancel-secret-clear'){confirm.hidden=true;return}
 if(action==='confirm-secret-clear'){
  textField.value='';textField.disabled=true;input.disabled=false;confirm.hidden=true;pending.hidden=false;
  return;
 }
 if(action==='undo-secret-clear'){
  input.disabled=true;textField.disabled=false;pending.hidden=true;confirm.hidden=true;
 }
}
function pixControl(field){return field?.querySelector('input:not([type="hidden"]),select')||null;}
function pixDisplay(field){
 const control=pixControl(field),value=field?.querySelector('[data-pix-value]');
 if(!control||!value)return;
 const text=control instanceof HTMLSelectElement?(control.selectedOptions[0]?.textContent||''):control.value;
 value.textContent=String(text||'Não informado');
}
function closePixEditor(field,apply=false){
 if(!field||!field.classList.contains('is-editing'))return;
 const control=pixControl(field),snapshot=field.__pixSnapshot;
 if(!apply&&control&&snapshot){
  control.value=snapshot.value;
  if(field.dataset.pixField==='state'){
   const city=document.getElementById('aspPixCity');
   if(city){city.value=snapshot.city||'';pixDisplay(city.closest('[data-pix-field]'));}
  }
  if(field.dataset.pixField==='state')control.dataset.pixUndoing='1';
  control.dispatchEvent(new Event('change',{bubbles:true}));
  delete control.dataset.pixUndoing;
  if(typeof control.__opRichSync==='function')control.__opRichSync();
 }
 if(apply)pixDisplay(field);
 field.classList.remove('is-editing');field.querySelector('.asp-pix-editor').hidden=true;
 const pencil=field.querySelector('.asp-pix-pencil');pencil?.setAttribute('aria-expanded','false');
 delete field.__pixSnapshot;
 pencil?.focus({preventScroll:true});
}
function openPixEditor(field){
 const form=field?.closest('#aspPixForm');if(!form||!form.querySelector('#aspPixToggle')?.checked)return;
 form.querySelectorAll('.asp-pix-field.is-editing').forEach(row=>{if(row!==field)closePixEditor(row,false)});
 const control=pixControl(field);if(!control)return;
 field.__pixSnapshot={value:control.value,city:form.querySelector('#aspPixCity')?.value||''};
 field.classList.add('is-editing');field.querySelector('.asp-pix-editor').hidden=false;
 field.querySelector('.asp-pix-pencil')?.setAttribute('aria-expanded','true');
 window.enhanceOpRichSelects?.(field);
 const target=field.querySelector('.op-rich-select-toggle')||control;
 target.focus({preventScroll:true});if(target===control&&typeof control.select==='function')control.select();
}
function bindPixFields(){const form=document.getElementById('aspPixForm');if(!form)return;
 const enabled=form.querySelector('#aspPixToggle'),fields=form.querySelector('#aspPixFields'),hint=form.querySelector('#aspPixDisabledHint');
 const key=form.querySelector('#aspPixKey'),keyType=form.querySelector('#aspPixType'),help=form.querySelector('#aspPixHelp');
 const st=form.querySelector('#aspPixState'),city=form.querySelector('#aspPixCity'),list=form.querySelector('#aspPixCities');
 const syncEnabled=()=>{
  if(!enabled.checked)fields.querySelectorAll('.asp-pix-field.is-editing').forEach(row=>closePixEditor(row,false));
  fields.hidden=!enabled.checked;hint.hidden=enabled.checked;
  fields.querySelectorAll('input,select').forEach(el=>el.disabled=!enabled.checked);
  fields.querySelectorAll('.op-rich-select-toggle').forEach(el=>el.disabled=!enabled.checked);
 };
 const syncKey=()=>{const info={cpf:['numeric','CPF com ou sem pontuação',14],cnpj:['numeric','CNPJ com ou sem pontuação',18],phone:['numeric','Informe DDD + número, com ou sem máscara.',15],email:['email','Informe o e-mail completo cadastrado no banco.',254],evp:['text','Cole a chave aleatória completa.',80]};const [mode,msg,max]=info[keyType.value]||['text','Informe sua chave Pix.',254];key.inputMode=mode;key.maxLength=max;help.textContent=msg};
 const syncCity=(force=false)=>{const options=(state.pixCities[st.value]||[]).map(x=>typeof x==='string'?x:x.name||x.label||x.value||'').filter(Boolean);list.replaceChildren(...options.map(text=>{const o=document.createElement('option');o.value=text;return o}));if(force&&options.length&&!options.includes(city.value))city.value=options[0];pixDisplay(city.closest('[data-pix-field]'))};
 enabled.addEventListener('change',syncEnabled);keyType.addEventListener('change',syncKey);st.addEventListener('change',()=>syncCity(st.dataset.pixUndoing!=='1'));
 syncKey();syncCity(false);
 window.enhanceOpRichSelects?.(form);syncEnabled();
}
function render(){
 const view={inicio:home,perfil:profileView,alertas:alertsView,categorias:categoriesView,pix:pixView,seguranca:securityView,pluggy:pluggyView,rede:networkView}[current]||home;
 root.querySelector('#apSettingsApp').innerHTML=`<div class="content-wrap"><div class="settings-grid">${settingsSide()}<div class="setting-view" id="settingView" aria-live="polite">${view()}</div></div></div>`;
 if(current==='inicio'&&globalSearch)applySearch(false);
 if(current==='pix')bindPixFields();
 if(current==='alertas')applyPushStatus();
 if(current==='seguranca')bindAppPasskeySecurityControls();
}
function fromHash(){let requested='';try{requested=decodeURIComponent(location.hash.slice(1))}catch(_e){}
 current=NAV.some(n=>n.id===requested)?requested:(ALIASES[requested]||'inicio');
 closeModal();render();if(requested==='profile-photo'&&current==='perfil')showModal('photo');
}
function navTo(id){const next=NAV.some(n=>n.id===id)?id:'inicio';if(location.hash==='#'+next){current=next;closeModal();render();window.scrollTo({top:0,behavior:'instant'});return}location.hash=next}
async function submitCategory(form){const submit=form.querySelector('button[type=submit]');if(submit)submit.disabled=true;
 try{
  const response=await fetch(form.action,{method:'POST',credentials:'same-origin',headers:{'Accept':'application/json','X-Requested-With':'acerttapay'},body:new URLSearchParams(new FormData(form))});
  const result=await response.json().catch(()=>({}));
  if(!response.ok||result.ok===false)throw Error(result.message||'Não foi possível alterar a categoria.');
  // Reload even when the URL already points at #categories: otherwise
  // a same-fragment navigation can leave the previous list on screen.
  window.location.reload();
 }catch(error){toast(error?.message||'Não foi possível alterar a categoria.',true);if(submit)submit.disabled=false}
}
// Real upload keeps server-side image validation and sends a properly cropped JPEG.
  function loadImageElement(src) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Não foi possível carregar a imagem.'));
      image.src = src;
    });
  }

  function clampPhotoCropOffset(state) {
    if (!state || !state.image) return;
    const stageSize = Math.max(1, state.stageSize || 1);
    const displayedWidth = (state.image.naturalWidth || state.image.width || 1) * state.scale;
    const displayedHeight = (state.image.naturalHeight || state.image.height || 1) * state.scale;
    const maxOffsetX = Math.max(0, (displayedWidth - stageSize) / 2);
    const maxOffsetY = Math.max(0, (displayedHeight - stageSize) / 2);
    state.offsetX = Math.max(-maxOffsetX, Math.min(maxOffsetX, state.offsetX || 0));
    state.offsetY = Math.max(-maxOffsetY, Math.min(maxOffsetY, state.offsetY || 0));
  }

  function applyPhotoCropTransforms(state) {
    if (!state || !state.stage || !state.imageElement || !state.image) return;
    const stageSize = Math.max(1, state.stage.clientWidth || state.stageSize || 1);
    state.stageSize = stageSize;
    clampPhotoCropOffset(state);
    // Position relative to the circular stage's top-left corner. The image
    // and the exported canvas must use the same scaled-image coordinates.
    // The previous centered CSS transform mixed unscaled 50% offsets with
    // scaling and cropped the wrong part of the selected photograph.
    const imgWidth = state.image.naturalWidth || state.image.width || 1;
    const imgHeight = state.image.naturalHeight || state.image.height || 1;
    state.imageElement.style.left = '0';
    state.imageElement.style.top = '0';
    state.imageElement.style.transformOrigin = 'top left';
    state.imageElement.style.transform = `translate(${(stageSize - imgWidth * state.scale) / 2 + state.offsetX}px, ${(stageSize - imgHeight * state.scale) / 2 + state.offsetY}px) scale(${state.scale})`;
  }

  async function createPreparedPhotoFromCrop(state) {
    const stageSize = Math.max(1, state.stageSize || state.stage.clientWidth || 1);
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    const factor = 512 / stageSize;
    ctx.scale(factor, factor);
    const naturalWidth = state.image.naturalWidth || state.image.width || 1;
    const naturalHeight = state.image.naturalHeight || state.image.height || 1;
    const displayedWidth = naturalWidth * state.scale;
    const displayedHeight = naturalHeight * state.scale;
    const x = (stageSize / 2) + state.offsetX - (displayedWidth / 2);
    const y = (stageSize / 2) + state.offsetY - (displayedHeight / 2);
    ctx.drawImage(state.image, x, y, displayedWidth, displayedHeight);

    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob((value) => value ? resolve(value) : reject(new Error('Não consegui preparar a foto.')), 'image/jpeg', 0.9);
    });

    return {
      file: new File([blob], ((state.originalFile?.name || 'perfil').replace(/\.[^.]+$/, '') || 'perfil') + '.jpg', { type: 'image/jpeg' }),
      previewUrl: canvas.toDataURL('image/jpeg', 0.9)
    };
  }


  function bindAppPasskeySecurityControls() {
    const registerButton = document.getElementById('appPasskeyRegisterButton');
    const feedback = document.getElementById('appPasskeyFeedback');
    if (!(feedback instanceof HTMLElement)) return;

    const hasClientSupport = !!(window.PublicKeyCredential && window.isSecureContext && navigator.credentials && typeof navigator.credentials.create === 'function');

    const setFeedback = (message, tone = 'slate') => {
      const safeMessage = String(message || '').trim();
      feedback.textContent = safeMessage;
      feedback.classList.remove('text-ap-neutral-600', 'text-ap-accent-700', 'text-ap-positive-700', 'text-amber-700', 'text-rose-700', 'dark:text-ap-neutral-300', 'dark:text-ap-accent-200', 'dark:text-ap-positive-200', 'dark:text-amber-200', 'dark:text-rose-200');
      if (tone === 'violet') {
        feedback.classList.add('text-ap-accent-700', 'dark:text-ap-accent-200');
      } else if (tone === 'emerald') {
        feedback.classList.add('text-ap-positive-700', 'dark:text-ap-positive-200');
      } else if (tone === 'amber') {
        feedback.classList.add('text-amber-700', 'dark:text-amber-200');
      } else if (tone === 'rose') {
        feedback.classList.add('text-rose-700', 'dark:text-rose-200');
      } else {
        feedback.classList.add('text-ap-neutral-600', 'dark:text-ap-neutral-300');
      }
      feedback.classList.toggle('hidden', !safeMessage);
    };

    function base64UrlToUint8Array(value) {
      const safe = String(value || '').replace(/-/g, '+').replace(/_/g, '/');
      const padded = safe + '='.repeat((4 - (safe.length % 4 || 4)) % 4);
      const binary = window.atob(padded);
      return Uint8Array.from(binary, (char) => char.charCodeAt(0));
    }

    function bufferToBase64Url(value) {
      const bytes = value instanceof ArrayBuffer ? new Uint8Array(value) : value instanceof Uint8Array ? value : new Uint8Array([]);
      let binary = '';
      bytes.forEach((byte) => {
        binary += String.fromCharCode(byte);
      });
      return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
    }

    function toPublicKeyCredentialJSON(value) {
      if (value instanceof ArrayBuffer) {
        return bufferToBase64Url(value);
      }
      if (ArrayBuffer.isView(value)) {
        return bufferToBase64Url(value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength));
      }
      if (Array.isArray(value)) {
        return value.map((entry) => toPublicKeyCredentialJSON(entry));
      }
      if (value && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, toPublicKeyCredentialJSON(entry)]));
      }
      return value;
    }

    function serializeAuthenticatorResponse(response) {
      if (!response || typeof response !== 'object') {
        return {};
      }

      if (typeof response.toJSON === 'function') {
        try {
          return response.toJSON();
        } catch (_error) {
          // segue para o fallback manual logo abaixo
        }
      }

      const payload = {
        clientDataJSON: response.clientDataJSON ? bufferToBase64Url(response.clientDataJSON) : undefined
      };

      if ('attestationObject' in response && response.attestationObject) {
        payload.attestationObject = bufferToBase64Url(response.attestationObject);
      }

      if ('authenticatorData' in response && response.authenticatorData) {
        payload.authenticatorData = bufferToBase64Url(response.authenticatorData);
      }

      if ('signature' in response && response.signature) {
        payload.signature = bufferToBase64Url(response.signature);
      }

      if ('userHandle' in response) {
        payload.userHandle = response.userHandle ? bufferToBase64Url(response.userHandle) : null;
      }

      if (typeof response.getTransports === 'function') {
        try {
          const transports = response.getTransports();
          if (Array.isArray(transports) && transports.length) {
            payload.transports = transports.filter(Boolean);
          }
        } catch (_error) {
          // alguns navegadores podem não deixar consultar isso aqui, então deixa quietinho
        }
      }

      return payload;
    }

    function serializePublicKeyCredential(credential) {
      if (!credential || typeof credential !== 'object') {
        return {};
      }

      if (typeof credential.toJSON === 'function') {
        try {
          return credential.toJSON();
        } catch (_error) {
          // fallback manual para navegadores que tropeçam nessa serialização
        }
      }

      const clientExtensionResults = typeof credential.getClientExtensionResults === 'function'
        ? credential.getClientExtensionResults()
        : undefined;

      return {
        id: String(credential.id || '').trim() || undefined,
        rawId: credential.rawId ? bufferToBase64Url(credential.rawId) : undefined,
        type: String(credential.type || '').trim() || 'public-key',
        authenticatorAttachment: credential.authenticatorAttachment || undefined,
        clientExtensionResults: clientExtensionResults && Object.keys(clientExtensionResults).length
          ? toPublicKeyCredentialJSON(clientExtensionResults)
          : undefined,
        response: serializeAuthenticatorResponse(credential.response)
      };
    }

    function decodeRegistrationOptions(options) {
      const publicKey = options ? JSON.parse(JSON.stringify(options)) : {};
      if (publicKey.challenge) publicKey.challenge = base64UrlToUint8Array(publicKey.challenge);
      if (publicKey.user && publicKey.user.id) publicKey.user.id = base64UrlToUint8Array(publicKey.user.id);
      if (Array.isArray(publicKey.excludeCredentials)) {
        publicKey.excludeCredentials = publicKey.excludeCredentials
          .filter((credential) => credential && credential.id)
          .map((credential) => ({
            ...credential,
            type: credential.type || 'public-key',
            id: base64UrlToUint8Array(credential.id)
          }));
      }
      return publicKey;
    }

    function buildPasskeyDeviceLabel() {
      const parts = [];
      const uaData = navigator.userAgentData || null;
      const platform = uaData && uaData.platform ? uaData.platform : navigator.platform;
      const safePlatform = String(platform || '').trim();
      if (/iphone|ipad|ipod/i.test(navigator.userAgent)) {
        parts.push('iPhone');
      } else if (/android/i.test(navigator.userAgent)) {
        parts.push('Android');
      } else if (/mac/i.test(safePlatform)) {
        parts.push('Mac');
      } else if (/win/i.test(safePlatform)) {
        parts.push('Windows');
      } else if (/linux/i.test(safePlatform)) {
        parts.push('Linux');
      }
      const standalone = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches;
      if (standalone || navigator.standalone) {
        parts.push('app');
      }
      return parts.join(' · ') || 'Este aparelho';
    }

    if (!(registerButton instanceof HTMLButtonElement)) {
      if (!hasClientSupport && feedback.textContent.trim()) {
        setFeedback('Se este navegador for compatível, você poderá configurar o desbloqueio por digital ou rosto.', 'slate');
      }
      return;
    }

    if (!hasClientSupport) {
      registerButton.disabled = true;
      registerButton.setAttribute('aria-disabled', 'true');
      setFeedback('Neste navegador ou endereço ainda não rolou liberar o desbloqueio pelo aparelho.', 'amber');
      return;
    }

    registerButton.addEventListener('click', async () => {
      if (registerButton.disabled) return;
      const defaultLabel = buildPasskeyDeviceLabel();
      registerButton.disabled = true;
      registerButton.textContent = 'Preparando...';
      setFeedback('Deixa comigo: estou preparando este aparelho.', 'violet');

      try {
        const optionsResponse = await fetch('/people/security/passkeys/register/options', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            'X-AcerttaPay-Async': '1'
          },
          body: JSON.stringify({ label: defaultLabel })
        });
        const optionsPayload = await optionsResponse.json().catch(() => ({}));
        if (!optionsResponse.ok || !optionsPayload.ok || !optionsPayload.options) {
          throw new Error(optionsPayload.message || 'Não consegui preparar este aparelho agora.');
        }

        const credential = await navigator.credentials.create({ publicKey: decodeRegistrationOptions(optionsPayload.options) });
        if (!(credential instanceof PublicKeyCredential)) {
          throw new Error('Esse aparelho não devolveu o preparo completo agora.');
        }

        const verifyResponse = await fetch('/people/security/passkeys/register/verify', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            'X-AcerttaPay-Async': '1'
          },
          body: JSON.stringify({
            ...serializePublicKeyCredential(credential),
            label: defaultLabel
          })
        });
        const verifyPayload = await verifyResponse.json().catch(() => ({}));
        if (!verifyResponse.ok || !verifyPayload.ok) {
          throw new Error(verifyPayload.message || 'Não consegui confirmar este aparelho agora.');
        }

        setFeedback(verifyPayload.message || 'Pronto, este aparelho já entrou na sua lista de desbloqueio.', 'emerald');
        window.setTimeout(() => {
          window.location.href = '/settings#security';
        }, 240);
      } catch (error) {
        console.warn('[passkey-register]', { name: error?.name || null, message: error?.message || null, raw: error || null });
        const safeMessage = error && typeof error === 'object' && 'name' in error && error.name === 'NotAllowedError'
          ? 'Tudo certo. Parece que esse preparo foi cancelado antes de terminar.'
          : (error && error.message) ? error.message : 'Não consegui preparar este aparelho agora.';
        setFeedback(safeMessage, 'rose');
      } finally {
        registerButton.disabled = false;
        registerButton.textContent = 'Adicionar neste aparelho';
      }
    });
  }


async function openPhotoCrop(file){
 const feedback=root.querySelector('#aspPhotoFeedback');
 if(!file||!file.type.startsWith('image/')){toast('Selecione uma imagem PNG, JPEG, WEBP ou GIF.',true);return}
 if(photoUrl)URL.revokeObjectURL(photoUrl);
 photoUrl=URL.createObjectURL(file);
 try{
  const img=await loadImageElement(photoUrl);
  const stage=root.querySelector('#aspPhotoStage');
  const display=root.querySelector('#aspPhotoImage');
  display.src=photoUrl;display.hidden=false;
  root.querySelector('#aspPhotoPlaceholder').hidden=true;
  root.querySelector('#aspPhotoZoom').disabled=false;
  const stageSize=Math.max(1,stage.clientWidth||240);
  const scale=Math.max(stageSize/(img.naturalWidth||1),stageSize/(img.naturalHeight||1));
  photoCrop={originalFile:file,image:img,stage,imageElement:display,stageSize,baseScale:scale,scale,offsetX:0,offsetY:0,stagePointerId:null};
  applyPhotoCropTransforms(photoCrop);
  feedback.textContent='Arraste para centralizar e ajuste o zoom. A foto não foi enviada ainda.';
 }catch(error){feedback.textContent='Não foi possível carregar esta imagem.';toast(feedback.textContent,true);photoCrop=null}
}
root.addEventListener('change',event=>{
 const el=event.target;
 if(el.id==='aspPhotoFile'){openPhotoCrop(el.files?.[0]).catch(err=>toast(err.message,true))}
});
root.addEventListener('input',event=>{
 if(event.target.id==='settingsQuery'){applySearch(false);return}
 if(event.target.id==='aspPhotoZoom'&&photoCrop){photoCrop.scale=photoCrop.baseScale*Math.max(1,Number(event.target.value||1));applyPhotoCropTransforms(photoCrop)}
});
root.addEventListener('pointerdown',event=>{
 if(event.target.closest('#aspPhotoStage')&&photoCrop){const s=photoCrop;s.stagePointerId=event.pointerId;s.dragStartX=event.clientX;s.dragStartY=event.clientY;s.dragOriginX=s.offsetX;s.dragOriginY=s.offsetY;s.stage.setPointerCapture?.(event.pointerId)}
});
root.addEventListener('pointermove',event=>{
 if(!photoCrop||photoCrop.stagePointerId!==event.pointerId)return;
 photoCrop.offsetX=photoCrop.dragOriginX+(event.clientX-photoCrop.dragStartX);
 photoCrop.offsetY=photoCrop.dragOriginY+(event.clientY-photoCrop.dragStartY);
 applyPhotoCropTransforms(photoCrop);
});
for(const evt of ['pointerup','pointercancel','lostpointercapture'])root.addEventListener(evt,event=>{
 if(!photoCrop||photoCrop.stagePointerId!==event.pointerId)return;
 const stage=photoCrop.stage;if(stage.hasPointerCapture?.(event.pointerId))stage.releasePointerCapture(event.pointerId);photoCrop.stagePointerId=null;
});
window.addEventListener('resize',()=>{
 if(!photoCrop)return;
 const s=photoCrop;const next=Math.max(1,s.stage.clientWidth||s.stageSize);if(next===s.stageSize)return;
 const ratio=next/s.stageSize;s.stageSize=next;s.baseScale=Math.max(next/s.image.naturalWidth,next/s.image.naturalHeight);
 s.scale=s.baseScale*Math.max(1,Number(root.querySelector('#aspPhotoZoom')?.value||1));s.offsetX*=ratio;s.offsetY*=ratio;applyPhotoCropTransforms(s);
});
root.addEventListener('submit',async event=>{
 const form=event.target;
 if(form.id==='aspPixForm'){if(form.querySelector('.asp-pix-field.is-editing')){event.preventDefault();toast('Confirme ou cancele a edição antes de salvar o Pix.',true)}return}
 if(form.matches('form[data-asp-form="category"]')){event.preventDefault();await submitCategory(form);return}
 if(form.matches('form[data-asp-form="profile-inline"]')){event.preventDefault();await submitInlineEditor(form,'profile');return}
 if(form.matches('form[data-asp-form="category-inline"]')){event.preventDefault();await submitInlineEditor(form,'category');return}
 if(form.matches('form[data-asp-form="webhook"]')){
  const clearCurrent=['clearHeaderSecret','clearSigningSecret'];
  const clearing=clearCurrent.filter(name=>!form.elements.namedItem(name)?.disabled);
  const enabled=form.elements.namedItem('enabled')?.value==='1';
  if(enabled&&clearing.length){
   const p=state.pluggy;
   if(clearing.includes('clearHeaderSecret')&&p.headerSecret){event.preventDefault();toast('Com webhook ativo, desfaça a limpeza e informe um novo secret do header; ou desative o webhook antes de limpar.',true);return}
   if(clearing.includes('clearSigningSecret')&&p.signingSecret){event.preventDefault();toast('Com webhook ativo, desfaça a limpeza e informe um novo signing secret; ou desative o webhook antes de limpar.',true);return}
  }
 }
 if(!form.matches('form[data-asp-form="photo"]'))return;
 event.preventDefault();const file=form.querySelector('#aspPhotoFile')?.files?.[0];
 if(!file){toast('Escolha uma foto antes de aplicar.',true);return}
 const button=form.querySelector('#aspPhotoSubmit');button.disabled=true;button.textContent='Enviando foto...';
 const feedback=form.querySelector('#aspPhotoFeedback');
 const abort=new AbortController();const timeout=window.setTimeout(()=>abort.abort(),30000);
 try{
  const prepared=photoCrop?await createPreparedPhotoFromCrop(photoCrop):{file};
  const data=new FormData(form);data.delete('profile_photo');data.append('profile_photo',prepared.file,prepared.file.name||'perfil.jpg');
  const response=await fetch('/people/profile-photo',{method:'POST',credentials:'same-origin',headers:{'X-AcerttaPay-Async':'1'},body:data,signal:abort.signal});
  const result=await response.json().catch(()=>({}));
  if(!response.ok||result.ok===false)throw Error(result.message||'Não foi possível enviar a foto.');
  window.location.assign('/settings#profile');
 }catch(error){feedback.textContent=error.name==='AbortError'?'O envio demorou demais e foi cancelado.':error.message||'Não foi possível enviar a foto.';toast(feedback.textContent,true);button.disabled=false;button.textContent='Aplicar foto'}finally{window.clearTimeout(timeout)}
});
root.addEventListener('click',event=>{
 const target=event.target;
 const go=target.closest('[data-go]');if(go){event.preventDefault();navTo(go.dataset.go);return}
 const pop=target.closest('[data-modal]');if(pop){event.preventDefault();showModal(pop.dataset.modal,pop.dataset.id||null);return}
 const action=target.closest('[data-action]');if(!action)return;
 const a=action.dataset.action;
 if(a==='close-overlay'){if(target===action)closeModal();return}
 if(a==='close-modal'){closeModal();return}
 if(a==='clear-search'){globalSearch='';const el=root.querySelector('#settingsQuery');if(el){el.value='';el.focus()}applySearch();return}
 if(a==='edit-pix-inline'){openPixEditor(action.closest('[data-pix-field]'));return}
 if(a==='apply-pix-inline'){closePixEditor(action.closest('[data-pix-field]'),true);return}
 if(a==='cancel-pix-inline'){closePixEditor(action.closest('[data-pix-field]'),false);return}
 if(a==='edit-profile-inline'){openInlineEditor(action.closest('[data-profile-row]'),'profile');return}
 if(a==='cancel-profile-inline'){closeInlineEditor(action.closest('[data-profile-row]'),'profile');return}
 if(a==='edit-category-inline'){openInlineEditor(action.closest('[data-category-row]'),'category');return}
 if(a==='cancel-category-inline'){closeInlineEditor(action.closest('[data-category-row]'),'category');return}
 if(a==='remove-category'){showModal(a,action.dataset.id);return}
 if(['request-secret-clear','cancel-secret-clear','confirm-secret-clear','undo-secret-clear'].includes(a)){secretClearControl(a,action.dataset.secret);return}
 if(a==='delete-device'){showModal(a,action.dataset.id);return}
 if(a==='default-photo'){postAction('/people/profile-photo/use-default',{return_to:'/settings#profile'});return}
 if(a==='remove-photo'){postAction('/people/profile-photo/remove',{return_to:'/settings#profile'});return}
 if(a==='toggle-push'){
  const button=document.querySelector('[data-notification-center] [data-push-toggle]')||document.querySelector('[data-push-toggle]');
  if(button){button.click()}else toast('Abra a central de notificações para configurar os alertas deste aparelho.',true);
  return;
 }
});
window.addEventListener('hashchange',()=>{fromHash();window.scrollTo({top:0,behavior:'instant'})});
document.addEventListener('keydown',event=>{
 if(event.key==='Escape'&&!modalType){const pixRow=root.querySelector('.asp-pix-field.is-editing');if(pixRow){event.preventDefault();closePixEditor(pixRow,false);return}const row=root.querySelector('.asp-editable-row.is-editing, .asp-editable-category.is-editing');if(row){event.preventDefault();closeInlineEditor(row,row.matches('.asp-editable-row')?'profile':'category')}return}
 if(event.key!=='Escape'||!modalType)return;
 event.preventDefault();closeModal();
});
// A settings-only observer provides real theme parity without a second theme switch.
fromHash();
})();
