'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=(rel)=>fs.readFileSync(path.join(root,rel),'utf8');
const settings=read('views/settings.ejs');
const css=read('public/settings-social.css');
const js=read('public/settings-social.js');
const part=(name)=>read(`views/partials/settings/${name}-section.ejs`);

test('8.0.50 usa navegação contextual e apresenta cada área independente, sem exibir formulários todos na capa',()=>{
  assert.match(settings,/data-settings-home/);
  assert.match(settings,/data-settings-detail hidden/);
  assert.match(settings,/data-settings-search/);
  for(const key of ['profile','rede','alerts','categories','pix','security','pluggy']) {
    assert.match(settings,new RegExp('data-settings-panel="'+key+'"'));
    assert.match(js,new RegExp(key+':\\['));
  }
  assert.match(settings,/data-settings-editor-backdrop hidden/);
  assert.match(css,/\.ss-root \.ssv-card/);
  assert.match(js,/aria-current/);
});

test('8.0.50 Perfil edita nome, e-mail e telefone separadamente pelo lápis preservando o formulário original',()=>{
  for(const field of ['name','email','phone']) {
    assert.match(settings,new RegExp('data-settings-editor-field="'+field+'"'));
    assert.match(css,new RegExp('data-settings-field="'+field+'"'));
  }
  assert.match(js,/function openEditor\(name, field/);
  assert.match(js,/window\.resetSelfIdentityForm/);
  assert.match(js,/identityForm\?\.reset\(\)/);
  assert.match(js,/root\.dataset\.settingsField=selected/);
  assert.match(part('profile'),/action="\/people"/);
  for(const key of ['name="name"','name="email"','name="phone"','name="id"','name="profile_section"','name="return_to"'])assert.ok(part('profile').includes(key),key);
  assert.match(settings,/data-settings-editor-open="photo"/);
});

test('8.0.50 Alertas preserva push e preferências individuais com seus nomes e destino',()=>{
  const a=part('alerts');
  assert.match(a,/data-push-toggle/);assert.match(a,/data-push-public-key/);
  assert.match(a,/action="\/people\/notification-preferences"/);
  assert.match(a,/notificationPreferenceGroups\.forEach/);
  assert.match(a,/name="pref_<%= group\.key %>"/);
  assert.match(a,/type="checkbox"/);
  assert.match(a,/name="return_to" value="\/settings#alerts"/);
});

test('8.0.50 Categorias mostra lista compacta, mas respeita formulário e mutações originais',()=>{
  const c=part('categories');
  assert.match(c,/ssv-category-row/);
  assert.match(c,/data-settings-category-edit/);
  assert.match(c,/data-settings-category-remove/);
  assert.match(c,/id="purchaseCategoryManagerModal"/);
  assert.match(c,/data-category-list/);
  assert.match(c,/action="\/purchase-categories"/);
  assert.match(c,/data-category-rename-form/);
  assert.match(c,/data-category-remove-form/);
  assert.match(js,/new MutationObserver/);
  assert.match(js,/data-settings-category-edit/);
});

test('8.0.50 Pix mantém campo de ativação, retorno e parâmetros completos sem resumo duplicado',()=>{
  const p=part('pix');assert.match(p,/action="\/settings\/pix"/);
  for(const n of ['id','profile_section','return_to','pix_enabled','pix_key_type','pix_key_value','pix_state','pix_city','pix_label'])assert.ok(p.includes(`name="${n}"`),`Pix campo ${n}`);
  assert.match(p,/selfPixKeyType === 'phone'/);
  assert.match(p,/data-pix-phone-help/);
  assert.match(p,/class="ssv-card op-settings-pix-panel"/);
  assert.doesNotMatch(p,/op-settings-pix-summary-card--compact/);
});

test('8.0.50 Segurança mantém PIN, tempo, passkeys e confirmações',()=>{
  const s=part('security');
  for(const endpoint of ['/people/security/pin/setup','/people/security/pin/idle','/people/security/passkeys/'])assert.ok(s.includes(endpoint),endpoint);
  for(const id of ['appPinManageModal','appPinIdleModal','appPasskeyRegisterButton'])assert.ok(s.includes(id),id);
  assert.match(s,/data-confirm-prompt/);
  assert.match(s,/data-app-pin-open/);
  assert.match(s,/ssv-card/);
});

test('8.0.50 Pluggy mantém operações pessoais, CSRF, segredos privados e confirmação de remoção',()=>{
  const p=part('pluggy');
  for(const endpoint of ['/pluggy/credentials/toggle','/pluggy/credentials','/pluggy/credentials/remove','/pluggy/webhook-config'])assert.ok(p.includes(`action="${endpoint}"`),endpoint);
  for(const field of ['_csrf','client_id','client_secret','headerSecret','signingSecret','clearHeaderSecret','clearSigningSecret','headerSecretPrevious','signingSecretPrevious','confirm_remove'])assert.ok(p.includes(`name="${field}"`),field);
  assert.match(p,/data-pluggy-remove-credentials/);
  assert.match(p,/data-pluggy-remove-credentials-form/);
  assert.match(p,/X-AcerttaPay-Webhook-Secret/);
  assert.match(p,/data-settings-webhook-secrets hidden/);
  assert.match(p,/data-settings-credentials-editor hidden/);
  assert.match(read('public/app.js'),/Remover credenciais Pluggy\?/);
  assert.match(read('src/pluggy/routes.js'),/confirm_remove/);
  assert.doesNotMatch(p,/value="<%=\s*w\.(?:headerSecret|signingSecret)/);
});

test('8.0.50 considera tela pequena, tema escuro e cache atualizado',()=>{
  assert.match(css,/@media \(max-width:767px\)/);
  assert.match(css,/html\.dark|:root\[data-theme/);
  assert.match(css,/ssv-photo-area/);
  assert.match(css,/\.ss-root a\.ssv-btn \{ text-decoration:none; \}/);
  assert.match(settings,/settings-social\.css\?v=8\.0\.50/);
  assert.match(settings,/settings-social\.js\?v=8\.0\.50/);
  const sw=read('public/sw.js');
  assert.match(sw,/v8\.0\.50-settings-prototype-complete1/);
  assert.ok(sw.includes("'/settings-social.css'"));
  assert.equal(JSON.parse(read('package.json')).version,'8.0.50');
  assert.equal(JSON.parse(read('package-lock.json')).version,'8.0.50');
});
