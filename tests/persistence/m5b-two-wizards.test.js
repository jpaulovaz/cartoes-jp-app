'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createAuthService}=require('../../src/services/auth.service');
const {createMariaDbConfigController}=require('../../src/controllers/mariadbConfig.controller');
const {assessStageReadOnly}=require('../../src/persistence/mariadb/m5CutoverReadiness');
let ejs;
try{ejs=require('ejs');}catch(error){if(error.code!=='MODULE_NOT_FOUND')throw error;}
const root=path.resolve(__dirname,'../..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
function setupHarness(){
  const saves=[];
  const svc=createAuthService({repository:{completeInitialSetup:payload=>saves.push(payload)},
    isInitialSetupRequired:()=>true,normalizeEmail:x=>String(x||'').trim().toLowerCase(),
    GOOGLE_SETUP_KEYS:['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','GOOGLE_CALLBACK_URL'],
    getSettingDefinition:()=>({}),getSettingValue:()=>'',sanitizeSettingValue:(_d,s)=>s,
    buildSeedValue:()=>'',currentConfigTimestamp:()=>new Date('2026-12-24'),refreshRuntimeSettings:()=>{}
  });
  const form={admin_name:'Tester',admin_email:'test@example.com',GOOGLE_CLIENT_ID:'id',GOOGLE_CLIENT_SECRET:'secret',GOOGLE_CALLBACK_URL:'https://example.org/auth/google/callback'};
  return {svc,saves,form};
}
test('M5-B: instalação inicial é separada da migração e mantém SQLite disponível',()=>{
  const {svc,saves,form}=setupHarness();
  assert.equal(svc.buildSetupForm({}).installation_mode,'sqlite');
  svc.completeInitialSetupFromBody({...form,installation_mode:'sqlite'});
  assert.equal(saves.length,1);
  for(const mode of ['mariadb','existing']){
    assert.throws(()=>svc.completeInitialSetupFromBody({...form,installation_mode:mode}),err=>{
      assert.equal(err.status,422);
      assert.equal(err.form.installation_mode,mode);
      return true;
    });
  }
  assert.equal(saves.length,1,'no database bootstrap when unsupported choice selected');
  assert.throws(()=>svc.completeInitialSetupFromBody({...form,installation_mode:'drop-all'}),/Selecione um tipo válido/);
});

test('M5-B: telas separadas: primeiro setup com três tipos, admin somente migrador',()=>{
  const setup=read('views/setup.ejs'),admin=read('views/partials/admin-v2/mariadb.ejs');
  const migrator=read('views/partials/admin-v2/mariadb-wizard.ejs');
  assert.match(setup,/name="installation_mode" value="sqlite"/);
  assert.match(setup,/name="installation_mode" value="mariadb"/);
  assert.match(setup,/name="installation_mode" value="existing"/);
  assert.match(setup,/Google OAuth/);
  assert.doesNotMatch(setup,/sqlite-to-mariadb|AUTORIZO_COPIA_PERMANENTE/);
  assert.match(migrator,/Migrar esta instalação: SQLite/);
  assert.doesNotMatch(migrator,/data-ap-m5-flow="(?:new|join)"/);
  assert.match(admin,/Visão somente leitura/);
  assert.doesNotMatch(admin,/<form\b/);
  assert.match(migrator,/data-ap-m5-step="2"[\s\S]*?<form[^>]*id="apM5ConnectionForm"/);
  assert.match(migrator,/name="wizardFlow" value="sqlite-to-mariadb"/);
  for(const op of ['CREATE DATABASE','CREATE USER','GRANT'])assert.match(migrator,new RegExp(op));
  assert.doesNotMatch(migrator,/formaction="[^\"]*(?:activate|cutover|create-user)"/);
});

test('M5-B: backend impede gravação e teste fora do fluxo do migrador',async()=>{
  let saves=0,tests=0;
  const controller=createMariaDbConfigController({
    service:{save(){saves++;},async test(){tests++;return{mariaDbVersion:'11.8.9-MariaDB'};},async inspectCompatibility(){return {status:'empty'};}},
    isAdminUser:()=>true,
    env:{ACERTTAPAY_MARIADB_ADMIN_USER_ID:'9',ACERTTAPAY_MARIADB_SETUP_CODE:'m5b-secret-code-requires-20-chars'}
  });
  const req=(flow)=>({user:{id:9},body:{wizardFlow:flow,setupCode:'m5b-secret-code-requires-20-chars'},session:{}});
  const res=()=>({statusCode:null,location:'',set(){},status(n){this.statusCode=n;return this;},send(){return this;},redirect(n,url){this.statusCode=n;this.location=url;return this;}});
  let response=res();controller.save(req(''),response);assert.equal(response.statusCode,403);assert.equal(saves,0);
  response=res();await controller.test(req(''),response);assert.equal(response.statusCode,403);assert.equal(tests,0);
  response=res();controller.save(req('sqlite-to-mariadb'),response);assert.equal(response.statusCode,303);assert.equal(saves,1);
  assert.match(response.location,/mariaDbStep=2#apMariaDbWizard/);
  response=res();await controller.test(req('sqlite-to-mariadb'),response);assert.equal(response.statusCode,303);assert.equal(tests,1);
});

test('M5-B: relatório de drift identifica somente tabela e progresso sem expor valores',async()=>{
  const manifest=Array.from({length:93},(_,i)=>({table:'table_'+i,expectedRows:2}));
  const report=await assessStageReadOnly({prepare(){}},{counts:{total_rows:186}},{query:async()=>[]},{
    sourceManifest:()=>manifest,schemaInspector:async()=>true,stageCounter:async()=>2,
    compareRows:async(_db,_conn,_manifest,options)=>{
      options.onTable('table_0');
      options.onTable('table_1');
      throw new Error('E08B_DESTINATION_CONTENT_MISMATCH');
    },autoIncrementInspector:async()=>56
  });
  assert.equal(report.status,'stale');assert.equal(report.firstDifferentTable,'table_2');
  assert.equal(report.comparedTables,2);assert.equal(report.comparedRows,4);
  assert.equal(report.writes,0);assert.equal(report.engineSwitched,false);
  assert.doesNotMatch(JSON.stringify(report),/password|secret|transactionId|value=/i);
});

test('M5-B: EJS renderizado mantém senhas ausentes e controles dentro de cada assistente',{
  skip:ejs?false:'EJS unavailable in isolated environment'
},()=>{
  const m={enabled:true,configured:true,setupCodeReady:true,storageError:false,csrf:'safe-csrf',
    port:3315,host:'db.internal',database:'stage',user:'readonly',passwordConfigured:true,caConfigured:true};
  const html=ejs.render(read('views/partials/admin-v2/mariadb.ejs'),{mariaDbSetup:m,ico:()=>''},{filename:path.join(root,'views/partials/admin-v2/mariadb.ejs')});
  assert.match(html,/id="apMariaDbConfig"/);
  assert.match(html,/id="apMariaDbWizard"/);
  assert.ok(html.indexOf('id="apMariaDbConfig"')<html.indexOf('id="apMariaDbWizard"'));
  assert.ok(html.indexOf('data-ap-m5-step="2"')<html.indexOf('id="apM5ConnectionForm"'));
  assert.doesNotMatch(html,/name="password"[^>]+value="[^\"]+"/);
  const setupForm={installation_mode:'mariadb',admin_name:'',admin_email:'',GOOGLE_CLIENT_ID:'',GOOGLE_CLIENT_SECRET:'',GOOGLE_CALLBACK_URL:''};
  const setupHtml=ejs.render(read('views/setup.ejs'),{title:'Setup',form:setupForm,googleReady:false,setupSecretConfigured:false,error:null,success:null});
  assert.match(setupHtml,/value="mariadb" checked/);
  assert.match(setupHtml,/data-ap-initial-db-wizard/);
});


test('M5-B: prévia de dois wizards é GET-only em loopback e não grava dados',async()=>{
  const http=require('node:http');
  const {createPreviewServer}=require('../../scripts/mariadb-m5b-wizard-preview');
  let renders=0;
  const srv=createPreviewServer({renderFile(_file,locals,done){renders++;done(null,'<section>prévia sintética</section>');}});
  await new Promise(resolve=>srv.listen(0,'127.0.0.1',resolve));
  try{
    const port=srv.address().port;
    const request=(route,method='GET')=>new Promise((resolve,reject)=>{
      const req=http.request({host:'127.0.0.1',port,path:route,method},res=>{
        let body='';res.on('data',c=>body+=c);res.on('end',()=>resolve({status:res.statusCode,body}));
      });req.on('error',reject);req.end();
    });
    assert.equal((await request('/setup')).status,200);
    const admin=await request('/admin?section=database');
    assert.equal(admin.status,200);assert.match(admin.body,/Administração/);
    assert.equal((await request('/admin','POST')).status,405);
    assert.equal((await request('/admin/database/mariadb/save','POST')).status,405);
    assert.equal((await request('/unknown')).status,404);
    assert.equal(renders,2);
    assert.equal(srv.address().address,'127.0.0.1');
  }finally{await new Promise(resolve=>srv.close(resolve));}
});


test('M5-B: contrato de pareamento exige URL, admin, consentimento e janela de 30 minutos (ainda bloqueado)',()=>{
  const spec=read('docs/roadmaps/CONTRATO_WIZARDS_E_PAREAMENTO.md');
  const plan=read('docs/roadmaps/PLANO_MARIADB_LABORATORIO.md');
  const setup=read('views/setup.ejs');
  const js=read('public/setup-installation-wizard.js');
  assert.match(spec,/EXATAMENTE DOIS WIZARDS|wizard inicial já existente/);
  assert.match(spec,/URL HTTPS da instância existente/);
  assert.match(spec,/30 minutos/);
  assert.match(spec,/consentimento administrativo/);
  assert.match(spec,/MESMO banco MariaDB/);
  assert.match(spec,/sessões distribuídas/);
  assert.match(spec,/não.*Google Client ID/i);
  assert.match(spec,/não implementados/);
  assert.match(plan,/FONTE NORMATIVA/);
  assert.match(setup,/URL HTTPS da instância existente/);
  assert.match(setup,/30 minutos/);
  assert.match(js,/selected==='existing'\?'none'/);
  assert.match(js,/selected==='sqlite'/);
});
