'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const view = read('views/settings.ejs');
const js = read('public/settings-prototype.js');
const css = read('public/settings-prototype.css');

test('8.0.51 renderiza o protótipo nas 8 áreas, sem os parciais e modais antigos', () => {
  assert.match(view, /id="apSettingsApp"/);
  assert.match(view, /id="apSettingsModal"/);
  assert.match(view, /id="apSettingsState"/);
  assert.doesNotMatch(view, /include\(['"]partials\/settings\//);
  assert.doesNotMatch(view, /settings-social\.(css|js)/);
  for (const name of ['home','profileView','alertsView','categoriesView','pixView','securityView','pluggyView','networkView'])
    assert.match(js, new RegExp('function '+name+'\\('));
  assert.match(js,/settingsSide\(\)/);
  assert.match(js,/function fromHash\(/);
  assert.match(js,/window\.addEventListener\('hashchange'/);
});

test('8.0.51 fornece lápis individual e editores com salvamento real do Perfil', () => {
  assert.match(js,/const labels=\{name:/);
  assert.match(js,/data-modal=\"edit-profile\"/);
  assert.match(js,/data-id="\$\{field\}"/);
  for (const name of ['name','email','phone','phone_country','id','profile_section','return_to'])
    assert.ok(js.includes(`'${name}'`) || js.includes(`name="${name}"`), name);
  assert.ok(js.includes("realForm('/people'"));
  assert.ok(js.includes("realForm('/people/profile-photo'"));
  assert.ok(js.includes("postAction('/people/profile-photo/use-default'"));
  assert.ok(js.includes("postAction('/people/profile-photo/remove'"));
  assert.ok(js.includes('createPreparedPhotoFromCrop'));
  assert.match(js, /new FormData\(form\)/);
});

test('8.0.51 preserva categorias e confirma remoção sem apagar compras', () => {
  for (const endpoint of ['/purchase-categories','/rename','/remove']) assert.ok(js.includes(endpoint),endpoint);
  assert.match(js,/data-modal="add-category"/);
  assert.match(js,/async function submitCategory\(form\)/);
  assert.match(js,/window\.location\.reload\(\)/);
  assert.match(js,/category\.recurring|cat\.recurring/);
  assert.match(js,/Compras e recorrências existentes são preservadas/);
  assert.ok(!view.includes('purchaseCategoryManagerModal'));
});

test('8.0.51 mantém Pix, alertas, PIN, passkey e assinatura com formulários atuais', () => {
  for(const url of ['/settings/pix','/people/notification-preferences','/people/security/pin/setup','/people/security/pin/idle','/people/security/pin/disable','/people/security/passkeys/','/people/security/passkeys/register/options','/people/security/passkeys/register/verify'])
    assert.ok(js.includes(url),url);
  for(const field of ['pix_enabled','pix_key_type','pix_key_value','pix_state','pix_city','pix_label','pin_confirm','current_pin','pin_idle_seconds','profile_signature_text'])
    assert.ok(js.includes(field),field);
  assert.match(js,/function networkView\(/);
  assert.match(js,/data-modal="signature"/);
  assert.match(js,/function bindAppPasskeySecurityControls\(/);
});

test('8.0.51 mantém segredos Pluggy fora da renderização e exige CSRF nas escritas Pluggy', () => {
  for(const url of ['/pluggy/credentials','/pluggy/credentials/toggle','/pluggy/credentials/remove','/pluggy/webhook-config']) assert.ok(js.includes(url),url);
  for(const field of ['client_id','client_secret','headerSecret','signingSecret','headerSecretPrevious','signingSecretPrevious','clearHeaderSecret','confirm_remove']) assert.ok(js.includes(field),field);
  assert.match(view,/Never expose Pluggy secrets, PIN or account credentials/);
  assert.match(view,/headerSecretConfigured/);
  assert.doesNotMatch(view,/headerSecret: spWebhooks\.headerSecret\s*[,}]/);
  assert.match(js,/hidden\('_csrf',p\.csrf\)/);
  assert.match(js,/name="_csrf"/);
  assert.match(js,/type:'password'/);
});

test('8.0.51 usa a geometria do protótipo e modal próprio, inclusive tema, 320px e PWA', () => {
  for(const cls of ['.settings-grid','.setting-view','.section-panel','.info-row','.setting-switch','.modal-overlay','.dialog','.profile-spotlight']) assert.ok(css.includes(cls),cls);
  assert.match(css,/html\.dark|html:not\(\.dark\)/);
  assert.match(css,/z-index:10080/);
  assert.match(css,/safe-area-inset-bottom/);
  assert.match(css,/@media/);
  assert.match(js,/role="dialog" aria-modal="true"/);
  assert.ok(!js.includes('Marina Costa') && !js.includes('Alex Ribeiro'), 'dados fictícios do protótipo não podem ir para produção');
});

test('8.0.51 sincroniza SemVer, lockfile, cache e documentação sem novas dependências', () => {
  const pkg=JSON.parse(read('package.json'));
  const lock=JSON.parse(read('package-lock.json'));
  assert.equal(pkg.version,'8.0.51');
  assert.equal(lock.version,pkg.version);
  assert.equal(lock.packages[''].version,pkg.version);
  const sw=read('public/sw.js');
  assert.match(sw,/v8\.0\.51-settings-fidelity1/);
  assert.ok(sw.includes("'/settings-prototype.css'"));
  assert.ok(sw.includes("'/settings-prototype.js'"));
  assert.match(read('README.md'),/8\.0\.51/);
  assert.match(read('docs/releases/8.0.51.md'),/8\.0\.51/);
});
