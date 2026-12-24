'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { createMariaDbConfigRepository } = require('../../src/repositories/mariadbConfig.repository');
const { createMariaDbConfigService, validateConfig } = require('../../src/services/mariadbConfig.service');
const { createMariaDbConfigController, isMariaDbInstallationAdmin } = require('../../src/controllers/mariadbConfig.controller');

const valid = { host:'192.168.0.124',port:'3315',database:'acerttapay_e04c_scratch', user:'acerttapay_lab_app',password:'local-only-SECRET-1234' };
function harness() {
 const dir = fs.mkdtempSync(path.join(os.tmpdir(),'acerttapay-e06-'));
 fs.chmodSync(dir,0o700);
 const file = path.join(dir,'config.json');
 const env = { ACERTTAPAY_MARIADB_SETTINGS_FILE:file,
   ACERTTAPAY_MARIADB_SETTINGS_KEY:crypto.randomBytes(32).toString('base64') };
 const repository = createMariaDbConfigRepository({env,appRoot:__dirname,allowTemporaryForTests:true});
 return {dir,file,env,repository,cleanup:()=>fs.rmSync(dir,{recursive:true,force:true})};
}

test('E06: sem chave e caminho privado a configuração falha fechada',()=>{
 const h=harness();try {
  const missing=createMariaDbConfigRepository({env:{ACERTTAPAY_MARIADB_SETTINGS_FILE:h.file},appRoot:__dirname,allowTemporaryForTests:true});
  assert.equal(missing.ready(),false);
  assert.throws(()=>missing.write(valid),/E06_ENCRYPTION_KEY/);
  assert.equal(fs.existsSync(h.file),false);
  const exposed=createMariaDbConfigRepository({env:{...h.env,ACERTTAPAY_MARIADB_SETTINGS_FILE:path.join(__dirname,'secrets.json')},appRoot:__dirname,allowTemporaryForTests:true});
  assert.equal(exposed.ready(),false);
 }finally{h.cleanup();}
});

test('E06: AES-256-GCM guarda credenciais fora do SQLite, arquivo 0600 e estado sem segredos',()=>{
 const h=harness();try {
  h.repository.write({...valid,sslCa:'-----BEGIN CERTIFICATE-----\ntest\n-----END CERTIFICATE-----'});
  const raw=fs.readFileSync(h.file,'utf8');
  assert.doesNotMatch(raw,/local-only-SECRET-1234|acerttapay_lab_app|BEGIN CERTIFICATE/);
  assert.equal(fs.statSync(h.file).mode&0o777,0o600);
  assert.deepEqual(h.repository.read().password,valid.password);
  const state=createMariaDbConfigService({repository:h.repository}).state();
  assert.equal(state.configured,true);
  assert.equal(state.engineActive,'sqlite');
  assert.equal(state.mariaDbActive,false);
  assert.equal(state.migrationAvailable,false);
  assert.equal(JSON.stringify(state).includes(valid.password),false);
  assert.equal(JSON.stringify(state).includes('BEGIN CERTIFICATE'),false);
 }finally{h.cleanup();}
});

test('E06: chave trocada e ciphertext adulterado rejeitados, sem fallback para plaintext',()=>{
 const h=harness();try {
  h.repository.write(valid);
  const wrong=createMariaDbConfigRepository({env:{...h.env,ACERTTAPAY_MARIADB_SETTINGS_KEY:crypto.randomBytes(32).toString('base64')},appRoot:__dirname,allowTemporaryForTests:true});
  assert.throws(()=>wrong.read());
  const payload=JSON.parse(fs.readFileSync(h.file,'utf8'));
  payload.tag=crypto.randomBytes(16).toString('base64');
  fs.writeFileSync(h.file,JSON.stringify(payload));
  assert.throws(()=>h.repository.read());
  assert.equal(createMariaDbConfigService({repository:h.repository}).state().storageError,true);
 }finally{h.cleanup();}
});

test('E06: arquivo de credenciais com permissões abertas é recusado',()=>{
 const h=harness();try {
  h.repository.write(valid);fs.chmodSync(h.file,0o644);
  assert.equal(h.repository.ready(),false);
  assert.throws(()=>h.repository.read(),/PERMISSIONS/);
 }finally{h.cleanup();}
});

test('E06: path simbólico e pasta sem modo privado são recusados',()=>{
 const h=harness();try {
  fs.chmodSync(h.dir,0o755);assert.equal(h.repository.ready(),false);
  fs.chmodSync(h.dir,0o700);
  fs.symlinkSync('/etc/hosts',h.file);
  assert.equal(h.repository.ready(),false);
 }finally{h.cleanup();}
});

test('E06: somente administrador designado é autorizado',()=>{
 const env={ACERTTAPAY_MARIADB_ADMIN_USER_ID:'5'};
 assert.equal(isMariaDbInstallationAdmin(5,(id)=>id===5,env),true);
 assert.equal(isMariaDbInstallationAdmin(6,()=>true,env),false);
 assert.equal(isMariaDbInstallationAdmin(5,()=>false,env),false);
 assert.equal(isMariaDbInstallationAdmin(5,()=>true,{}),false);
});

test('E06: valida campos, bloqueia host local e bancos de sistema',()=>{
 assert.equal(validateConfig(valid).port,3315);
 assert.throws(()=>validateConfig({...valid,host:'localhost'}));
 assert.throws(()=>validateConfig({...valid,host:'127.0.0.1'}));
 assert.throws(()=>validateConfig({...valid,host:'metadata.google.internal/abc'}));
 assert.throws(()=>validateConfig({...valid,database:'mysql'}));
 assert.throws(()=>validateConfig({...valid,port:'70000'}));
 assert.throws(()=>validateConfig({...valid,sslCa:'../ca.pem'}));
});

test('E06: salvar e atualizar sem repetir senha preserva credencial criptografada',()=>{
 const h=harness();try {
  const service=createMariaDbConfigService({repository:h.repository});
  service.save(valid,5);
  service.save({...valid,port:'3316',password:''},5);
  assert.equal(h.repository.read().port,3316);
  assert.equal(h.repository.read().password,valid.password);
  assert.equal(service.state().passwordConfigured,true);
 }finally{h.cleanup();}
});

function fakeDriver({tls='TLS_AES_256_GCM_SHA384',db=valid.database,version='11.8.9-MariaDB',fail=false}={}){
 const state={queries:[],options:null,released:0,ended:0};
 return {state,driver:{createPool(options){state.options=options;return {async getConnection(){if(fail)throw new Error('credential [sensitive] failed');return {async query(sql){state.queries.push(sql);return sql.startsWith('SELECT')?[{selected_database:db,server_version:version}]:[{Variable_name:'Ssl_cipher',Value:tls}];},async release(){state.released++;}};},async end(){state.ended++;}};}}};
}
test('E06: teste real é somente leitura, verifica TLS e encerra pool',async()=>{
 const h=harness();try {
  const f=fakeDriver();const service=createMariaDbConfigService({repository:h.repository,driver:f.driver});
  const result=await service.test(valid);
  assert.equal(result.ok,true);
  assert.equal(f.state.options.ssl.rejectUnauthorized,true);
  assert.equal(f.state.options.multipleStatements,false);
  assert.equal(f.state.options.bigIntAsNumber,false);
  assert.equal(f.state.options.connectionLimit,1);
  assert.deepEqual(f.state.queries,[
   'SELECT DATABASE() AS selected_database, VERSION() AS server_version',
   "SHOW SESSION STATUS LIKE 'Ssl_cipher'"]);
  assert.equal(f.state.released,1);assert.equal(f.state.ended,1);
  assert.equal(fs.existsSync(h.file),false);
 }finally{h.cleanup();}
});

test('E06: TLS ausente, banco divergente e falha de conexão são rejeitados e liberam pool',async()=>{
 const h=harness();try {
  for(const setup of [{tls:''},{db:'mysql'},{fail:true}]){
   const f=fakeDriver(setup);const svc=createMariaDbConfigService({repository:h.repository,driver:f.driver});
   await assert.rejects(svc.test(valid));
   assert.equal(f.state.ended,1);
  }
 }finally{h.cleanup();}
});

test('E06: HTTP recusa usuário alheio, não divulga erro do conector e limita testes',async()=>{
 let count=0;let epoch=1000;
 const svc={save(){},async test(){count++;throw new Error('secret PASSWORD');}};
 const controller=createMariaDbConfigController({service:svc,isAdminUser:()=>true,env:{ACERTTAPAY_MARIADB_ADMIN_USER_ID:'5',ACERTTAPAY_MARIADB_SETUP_CODE:'secret-admin-confirm-code-1234'},now:()=>epoch});
 function req(id){return {user:{id},body:{...valid,wizardFlow:'sqlite-to-mariadb',setupCode:'secret-admin-confirm-code-1234'},session:{}};}
 function res(){return {code:null,text:null,location:null,headersSent:false,writableEnded:false,set(){},status(n){this.code=n;return this;},send(x){this.text=x;return this;},redirect(n,u){this.code=n;this.location=u;return this;}};}
 const bad=res();await controller.test(req(4),bad);assert.equal(bad.code,403);assert.equal(count,0);
 for(let i=0;i<5;i++){const r=req(5),out=res();await controller.test(r,out);assert.equal(out.code,303);assert.equal(JSON.stringify(r.session).includes('secret'),false);}
 const tooMany=res();await controller.test(req(5),tooMany);assert.equal(tooMany.code,429);
 assert.equal(count,5);
});

test('E06: UI administrativa sem senha, token CSRF, sem botões de migrar ou selecionar motor',()=>{
 const admin=fs.readFileSync(path.join(__dirname,'../../views/partials/admin-v2/mariadb.ejs'),'utf8');
 const server=fs.readFileSync(path.join(__dirname,'../../server.runtime.js'),'utf8');
 const routes=fs.readFileSync(path.join(__dirname,'../../src/routes/mariadbConfig.routes.js'),'utf8');
 const wizard=fs.readFileSync(path.join(__dirname,'../../views/partials/admin-v2/mariadb-wizard.ejs'),'utf8');
 assert.match(wizard,/type="password"/);assert.doesNotMatch(wizard,/value="<%= mariaDbSetup\.password/);
 assert.match(wizard,/name="_csrf"/);assert.match(routes,/csrfCheck/);
 assert.match(admin,/Banco operacional/);assert.match(admin,/SQLite/);
 assert.doesNotMatch(admin,/action="[^"]*migrar|action="[^"]*ativar/);
 assert.match(server,/isMariaDbInstallAdmin/);
 assert.match(server,/createMariaDbConfigService/);
});

test('E06: segundo fator de confirmação do operador é obrigatório',async()=>{
 let saved=0;const controller=createMariaDbConfigController({
  service:{save(){saved++;},test:async()=>({ok:true,mariaDbVersion:'11.8.9-MariaDB'})},
  isAdminUser:()=>true,
  env:{ACERTTAPAY_MARIADB_ADMIN_USER_ID:'5',ACERTTAPAY_MARIADB_SETUP_CODE:'very-long-secret-admin-code-123456'}
 });
 const out={code:0,set(){},status(n){this.code=n;return this;},send(){return this;},redirect(){throw new Error('MUST_NOT_REDIRECT');}};
 controller.save({user:{id:5},body:{...valid,setupCode:'wrong'},session:{}},out);
 assert.equal(out.code,403);assert.equal(saved,0);
});
