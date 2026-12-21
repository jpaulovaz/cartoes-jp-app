'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=rel=>fs.readFileSync(path.join(root,rel),'utf8');
const view=read('views/admin.ejs');
const js=read('public/admin-prototype.js');
const css=read('public/admin-prototype.css');
const pix=read('public/settings-prototype.js');
const {SETTING_DEFINITIONS,SETTING_SECTIONS}=require('../../src/appConfig');

test('55 definições reais organizadas em 8 setores sem duplicações',()=>{
 assert.equal(SETTING_DEFINITIONS.length,55);
 assert.equal(SETTING_SECTIONS.length,8);
 const match=view.match(/const fieldGroups = (\{[\s\S]*?\n  \});/);
 assert.ok(match,'fieldGroups inexistente');
 const map=Function('return '+match[1])();
 const actual=new Set();
 for(const section of SETTING_SECTIONS){
  const byGroup=(map[section.key]||[]).flatMap(group=>group[2]);
  assert.equal(byGroup.length,new Set(byGroup).size,'duplicidade em '+section.key);
  const expected=SETTING_DEFINITIONS.filter(d=>d.section===section.key).map(d=>d.key);
  assert.deepEqual(new Set(byGroup),new Set(expected),'incompleto: '+section.key);
  byGroup.forEach(key=>actual.add(key));
 }
 assert.equal(actual.size,55);
});
test('Admin não renderiza parciais visuais antigos',()=>{
 assert.match(view,/partials\/admin-v2\/overview/);
 assert.match(view,/partials\/admin-v2\/access/);
 assert.match(view,/partials\/admin-v2\/dialogs/);
 assert.doesNotMatch(view,/partials\/admin\/(?:access-section|setting-field|sidebar)/);
 assert.match(view,/\/admin\/messages/);
});
test('Credenciais protegidas e mantidas quando editor vazio',()=>{
 const secrets=SETTING_DEFINITIONS.filter(d=>d.secret);
 assert.equal(secrets.length,7);
 secrets.forEach(s=>{assert.equal(s.maskedInAdmin,true,s.key);assert.equal(s.preserveWhenBlank,true,s.key)});
 const field=read('views/partials/admin-v2/field.ejs');
 assert.match(field,/secret\?'':String\(field\.value\|\|''\)/);
 assert.match(field,/name="__clear_<%=key%>"/);
 assert.match(read('src/services/adminCore.service.js'),/const preserveStoredSecret = definition\.preserveWhenBlank/);
});
test('Edição contextual por lápis e salvamento nas rotas existentes',()=>{
 assert.match(view,/action="\/admin\/settings\/<%= section %>"/);
 const field=read('views/partials/admin-v2/field.ejs');
 ['data-au-edit','data-au-apply','data-au-cancel','data-au-hidden-value'].forEach(s=>assert.ok(field.includes(s),s));
 ['function openField','function applyField','function closeField','changed = false'].forEach(s=>assert.ok(js.includes(s),s));
});
test('Acessos, convites e autorizações mantêm endpoints reais',()=>{
 const dialog=read('views/partials/admin-v2/dialogs.ejs');
 const access=read('views/partials/admin-v2/access-actions.ejs');
 for(const uri of ['/admin/add-user','/admin/update-user/','/admin/remove-user/','/resend-welcome'])assert.ok((dialog+access+js).includes(uri),uri);
 assert.match(dialog,/name="can_import"/);
 assert.match(dialog,/name="send_welcome_email"/);
});
test('SMTP, push, Drive, restauro e SQLite continuam acessíveis',()=>{
 const text=['email','push','backup','database'].map(x=>read('views/partials/admin-v2/'+x+'.ejs')).join('\n')+read('views/partials/admin-v2/dialogs.ejs');
 for(const uri of ['/admin/email/test-connection','/admin/email/send-test','/admin/backup/run','/admin/backup/restore','/admin/backup/google/connect','/admin/backup/google/disconnect','/admin/backup/download/','/admin/database/optimize','/admin/database/vacuum'])assert.ok(text.includes(uri),uri);
 assert.match(text,/name="backup_zip"/);
 assert.match(text,/backupPanel\.frequencyLabel/);
 assert.match(js,/word: 'COMPACTAR'/);
 assert.match(js,/RESTAURAR/);
});
test('Visão geral mostra estados verdadeiros, sem badges falsos',()=>{
 const txt=read('views/partials/admin-v2/overview.ejs');
 assert.match(txt,/statusCards/);assert.match(txt,/card\.status/);assert.match(txt,/card\.text/);
 assert.match(txt,/overviewStats/);
 assert.doesNotMatch(txt,/Simulado|Dados fictícios/);
});
test('Adaptação visual do protótipo, acessível em mobile e temas',()=>{
 assert.match(css,/html\.dark \.admin-v2/);
 assert.match(css,/@media \(max-width:760px\)/);
 assert.match(css,/\.admin-v2 \.au-dialog-overlay/);
 assert.match(css,/\.admin-v2 \.au-drawer/);
 assert.match(js,/data-au-nav-search/);
});
test('Pix inclui cinco ajustes e instrução contextual por tipo',()=>{
 for(const k of ['cpf','cnpj','phone','email','evp'])assert.match(pix,new RegExp(k+':\\['));
 assert.match(pix,/id="aspPixCity"[^>]*><datalist/);
 assert.doesNotMatch(pix,/id="aspPixCity"[^>]*list="/);
 assert.match(read('public/settings-prototype.css'),/\.asp-pix-field\.is-editing\{position:relative;z-index:32\}/);
 assert.match(read('public/app.js'),/select\.closest\('\.asp-pix-panel'\) \? '120000'/);
});
test('Versão, cache e documentação coerentes',()=>{
 const pkg=JSON.parse(read('package.json')),lock=JSON.parse(read('package-lock.json'));
 assert.equal(pkg.version,'8.0.55');assert.equal(lock.version,pkg.version);assert.equal(lock.packages[''].version,pkg.version);
 assert.match(read('public/sw.js'),/v8\.0\.55-admin-prototype1/);
 assert.match(read('README.md'),/Atualização 8\.0\.55/);
 assert.match(read('docs/releases/8.0.55.md'),/55 parâmetros/);
});
test('Salvar uma seção mantém segredo existente quando editor é deixado vazio',()=>{
 const {createAdminCoreService}=require('../../src/services/adminCore.service');
 const config=require('../../src/appConfig');
 const values={GOOGLE_CLIENT_ID:'id-demo',GOOGLE_CLIENT_SECRET:'SEGREDO_PERSISTIDO_DE_TESTE',GOOGLE_CALLBACK_URL:'https://exemplo.test/auth/google/callback'};
 const repository={
  isAdminUser:()=>true,
  getSettingSection:config.getSettingSection,
  getSettingDefinitionsBySection:config.getSettingDefinitionsBySection,
  getSettingValue:key=>values[key]??'',
  sanitizeSettingValue:config.sanitizeSettingValue,
  updateAppSettings:next=>Object.assign(values,next),
  isGoogleAuthConfigured:()=>true,
  getFriendlyErrorMessage:e=>e.message
 };
 const service=createAdminCoreService({repository});
 const result=service.saveSettingsSection(1,'google',{
  GOOGLE_CLIENT_ID:'id-atualizado',GOOGLE_CALLBACK_URL:values.GOOGLE_CALLBACK_URL,GOOGLE_CLIENT_SECRET:''
 });
 assert.equal(result.state?.error,undefined);
 assert.equal(values.GOOGLE_CLIENT_ID,'id-atualizado');
 assert.equal(values.GOOGLE_CLIENT_SECRET,'SEGREDO_PERSISTIDO_DE_TESTE');
});
test('Limpeza explícita de segredo é transmitida ao service, sem ação automática',()=>{
 const {createAdminCoreService}=require('../../src/services/adminCore.service');
 const config=require('../../src/appConfig');
 const values={GOOGLE_CLIENT_ID:'id-demo',GOOGLE_CLIENT_SECRET:'SEGREDO_TESTE',GOOGLE_CALLBACK_URL:'https://exemplo.test/auth/google/callback'};
 const repository={isAdminUser:()=>true,getSettingSection:config.getSettingSection,getSettingDefinitionsBySection:config.getSettingDefinitionsBySection,getSettingValue:key=>values[key]??'',sanitizeSettingValue:config.sanitizeSettingValue,updateAppSettings:next=>Object.assign(values,next),isGoogleAuthConfigured:()=>true,getFriendlyErrorMessage:e=>e.message};
 const service=createAdminCoreService({repository});
 const result=service.saveSettingsSection(1,'google',{GOOGLE_CLIENT_ID:values.GOOGLE_CLIENT_ID,GOOGLE_CLIENT_SECRET:'',GOOGLE_CALLBACK_URL:values.GOOGLE_CALLBACK_URL,__clear_GOOGLE_CLIENT_SECRET:'1'});
 assert.equal(result.state?.error,undefined);
 assert.equal(values.GOOGLE_CLIENT_SECRET,'');
});
