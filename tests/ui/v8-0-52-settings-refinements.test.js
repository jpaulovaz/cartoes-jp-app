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
const appJs = read('public/app.js');
const { createPeopleService } = require('../../src/services/people.service');
const { createPeopleController } = require('../../src/controllers/people.controller');
const phone = require('../../src/phone');

test('8.0.52 altera somente o campo de identidade selecionado, usando os valores atuais do banco', () => {
  let stored = { id: 7, profile_kind:'self', name:'Nome Atual', email:'atual@exemplo.com', phone:'+5521999999999' };
  const history = [];
  const repo = {
    getEditablePerson: () => ({...stored}),
    updatePerson: (userId, personId, payload) => {
      assert.equal(userId, 10); assert.equal(personId, 7);
      history.push({...payload}); stored = {...stored, ...payload};
    }
  };
  const service = createPeopleService({
    repository: repo,
    isSelfPersonRow: person => person?.profile_kind === 'self',
    resolvePeopleSettingsRedirectTarget: (_req, fallback) => fallback,
    DEFAULT_PHONE_COUNTRY:'BR',
    normalizeEmail: value => String(value || '').trim().toLowerCase(),
    normalizePhoneForStorage: phone.normalizePhoneForStorage,
    findPersonByNameForUser: () => false
  });
  const req = { get: key => key.toLowerCase() === 'x-acerttapay-async' ? '1' : '' };
  const save = (identity_field, values) => service.savePerson({userId:10, body: {id:7,profile_section:'identity',identity_field,...values},req});
  let result = save('name', {name:'Novo Nome',email:'ataque@exemplo.com',phone:'1234'});
  assert.equal(result.flash.type,'success');
  assert.equal(stored.name,'Novo Nome');
  assert.equal(stored.email,'atual@exemplo.com','a edição de nome preserva o e-mail salvo no servidor');
  assert.equal(stored.phone,'+5521999999999','a edição de nome não regrava o telefone');
  assert.equal(result.identity.phoneDisplay.length > 0, true);
  stored.email = 'alterado-em-outra-aba@exemplo.com';
  result = save('phone',{name:'DADO VELHO',email:'DADO VELHO',phone:'21988887777',phone_country:'BR'});
  assert.equal(result.flash.type,'success');
  assert.equal(stored.name,'Novo Nome');
  assert.equal(stored.email,'alterado-em-outra-aba@exemplo.com');
  assert.match(stored.phone,/^\+55/);
  result = save('email',{name:'DADO VELHO',email:'  NOVO@EXEMPLO.COM ',phone:'0000'});
  assert.equal(result.flash.type,'success');
  assert.equal(stored.email,'novo@exemplo.com');
  assert.equal(stored.name,'Novo Nome');
  assert.equal(history.length,3);
});

test('8.0.52 não persiste telefone inválido nem envia sucesso falso', () => {
  const updated = [];
  const service = createPeopleService({
    repository: {
      getEditablePerson: () => ({id:7, profile_kind:'self',name:'Nome Atual',email:'a@b.com',phone:''}),
      updatePerson: (...args) => updated.push(args)
    },
    isSelfPersonRow: person => person?.profile_kind === 'self',
    resolvePeopleSettingsRedirectTarget: (_req, fallback) => fallback,
    DEFAULT_PHONE_COUNTRY:'BR',
    normalizeEmail: value => String(value || '').trim(),
    normalizePhoneForStorage: phone.normalizePhoneForStorage,
    findPersonByNameForUser: () => false
  });
  const result = service.savePerson({userId:10, body: {id:7,profile_section:'identity',identity_field:'phone',phone:'12',phone_country:'BR'},req:{get: () => '1'}});
  assert.equal(result.flash.type,'error');
  assert.equal(updated.length,0);
  const fakeController = createPeopleController({service,profilePhotoUpload:{single:()=>()=>{}},setFlash:()=>{}});
  const req = {user:{id:10},body:{id:7,profile_section:'identity',identity_field:'phone',phone:'12',phone_country:'BR'},get:()=> '1'};
  const res = {statusCode:200,status(n){this.statusCode=n;return this},json(x){this.result=x;return this},redirect(){throw new Error('edição inline não deve redirecionar')}};
  fakeController.savePerson(req,res);
  assert.equal(res.statusCode,422);
  assert.deepEqual(res.result.ok,false);
  assert.equal(res.result.identity,undefined);
});

test('8.0.52 Perfil e Categorias usam editor inline, sem modais de renomeação', () => {
  for (const action of ['edit-profile-inline','cancel-profile-inline','edit-category-inline','cancel-category-inline']) assert.ok(js.includes(action), action);
  for (const field of ['name','email','phone']) assert.ok(js.includes(`profileInlineRow('${field}'`),field);
  for (const field of ['profile_section','identity_field','phone_country']) assert.ok(js.includes(field),field);
  assert.ok(js.includes('data-op-rich-select data-rich-searchable="1" data-rich-search-placeholder="Buscar país ou DDI"'));
  assert.match(js,/async function submitInlineEditor\(form,kind\)/);
  assert.match(js,/data-asp-form="category-inline"/);
  assert.match(js,/data-modal="add-category"/);
  assert.match(js,/case 'remove-category'/);
  assert.doesNotMatch(js,/data-modal="edit-profile"/);
  assert.doesNotMatch(js,/case 'rename-category'/);
  assert.match(css,/\.asp-inline-editor/);
  assert.match(css,/\.asp-inline-phone/);
});

test('8.0.52 foto utiliza a mesma coordenada de recorte no preview e canvas', () => {
  assert.match(js,/aspPhotoStage/);
  assert.match(js,/aspPhotoImage/);
  assert.match(js,/aspPhotoZoom/);
  assert.match(js,/createPreparedPhotoFromCrop/);
  assert.match(js,/imageElement\.style\.transformOrigin = 'top left'/);
  assert.match(js,/\(stageSize - imgWidth \* state\.scale\) \/ 2/);
  assert.match(js,/ctx\.drawImage\(state\.image, x, y, displayedWidth, displayedHeight\)/);
  assert.match(css,/\.asp-photo-stage\{[^}]*border-radius:50%/);
  assert.match(css,/\.asp-photo-summary/);
});

test('8.0.52 switches e push utilizam estados reais e tamanho uniforme', () => {
  assert.match(css,/input\.asp-switch\s*\{[^}]*min-height:23px;max-height:23px;height:23px/);
  assert.match(css,/button\.setting-switch\s*\{[^}]*min-height:23px/);
  assert.match(js,/Ativado/);
  assert.match(js,/Desativado/);
  assert.match(js,/Bloqueado/);
  assert.match(js,/Indisponível/);
  assert.match(js,/acerttapay:push-state/);
  assert.match(appJs,/document\.dispatchEvent\(new CustomEvent\('acerttapay:push-state'/);
  assert.match(js,/aspPushToggle/);
  for (const form of ['aspAlertsForm','aspPixToggle','aspWebhookForm']) assert.ok(js.includes(form),form);
});

test('8.0.52 PIN usa o mesmo rich-select de importação', () => {
  assert.match(js,/name="pin_idle_seconds" data-op-rich-select/g);
  assert.match(js,/window\.enhanceOpRichSelects/);
  assert.match(appJs,/select\.dataset\.richSearchPlaceholder/);
});

test('8.0.52 tutorial e limpeza Pluggy mantêm chaves fora do HTML e aplicam somente no salvar', () => {
  for(const fragment of ['asp-webhook-guide','openssl rand -hex 32','X-AcerttaPay-Webhook-Secret','whsec_','Valores anteriores']) assert.ok(js.includes(fragment),fragment);
  for(const action of ['request-secret-clear','cancel-secret-clear','confirm-secret-clear','undo-secret-clear']) assert.ok(js.includes(action),action);
  for(const field of ['clearHeaderSecret','clearSigningSecret','clearHeaderSecretPrevious','clearSigningSecretPrevious']) assert.ok(js.includes(field),field);
  assert.match(js,/name="\$\{clearField\}" value="1" disabled/);
  assert.match(js,/input\.disabled=false;confirm\.hidden=true;pending\.hidden=false/);
  assert.match(js,/input\.disabled=true;textField\.disabled=false/);
  assert.match(js,/\/pluggy\/webhook-config/);
  assert.match(js,/hidden\('_csrf',p\.csrf\)/);
  assert.doesNotMatch(view,/\bheaderSecret:\s*spWebhooks\.headerSecret\s*[,}]/);
  assert.match(view,/headerSecretConfigured/);
});

test('8.0.52 sincroniza versão, lockfile, assets, cache e release notes', () => {
  const pkg=JSON.parse(read('package.json'));
  const lock=JSON.parse(read('package-lock.json'));
  assert.equal(pkg.version,'8.0.52');
  assert.equal(lock.version,pkg.version);
  assert.equal(lock.packages[''].version,pkg.version);
  assert.match(read('public/sw.js'),/v8\.0\.52-settings-inline1/);
  assert.match(view,/data-settings-prototype="8\.0\.52"/);
  assert.match(view,/settings-prototype\.css\?v=8\.0\.52/);
  assert.match(read('docs/releases/8.0.52.md'),/8\.0\.52/);
  assert.match(read('README.md'),/8\.0\.52/);
});
