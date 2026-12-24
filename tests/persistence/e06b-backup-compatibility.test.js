'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '../..');
const policy = require('../../src/security/backupFilePolicy');
const { createMariaDbConfigRepository } = require('../../src/repositories/mariadbConfig.repository');
const { createMariaDbConfigService } = require('../../src/services/mariadbConfig.service');
const { createMariaDbConfigController } = require('../../src/controllers/mariadbConfig.controller');
const { inspectMariaDbCandidate, EXPECTED } = require('../../src/repositories/mariadbCompatibility.repository');
const schema = require('../../src/persistence/mariadb/schema-snapshot.json');
const config = {host:'192.168.0.124',port:3315,database:'acerttapay_lab',user:'acerttapay_lab_app',password:'secret-only-for-unit-tests'};

function harness() {
 const dir = fs.mkdtempSync(path.join(os.tmpdir(),'acerttapay-e06b-'));
 fs.chmodSync(dir,0o700);
 const env={ACERTTAPAY_MARIADB_SETTINGS_FILE:path.join(dir,'cfg.json'),ACERTTAPAY_MARIADB_SETTINGS_KEY:crypto.randomBytes(32).toString('base64')};
 const repository=createMariaDbConfigRepository({env,appRoot:root,allowTemporaryForTests:true});
 return {repository,env,cleanup:()=>fs.rmSync(dir,{recursive:true,force:true})};
}
function mockConnection({ mode='candidate', badTls=false, wrongDb=false, throwMetadata=false }={}) {
 const state={queries:[],ended:0,released:0,poolOptions:null};
 const collation=mode==='collation'?'utf8mb4_bin':'utf8mb4_nopad_bin';
 const isEmpty=mode==='empty';
 const isPartial=mode==='partial';
 const names=isEmpty?[]:isPartial?schema.tables.slice(0,12).map(t=>t.name):schema.tables.map(t=>t.name);
 const triggerNames=['trg_local_card_share_protect_card','trg_pluggy_l4_no_bulk_delete','trg_pluggy_l4_no_finance_edit'];
 const value=(name)=>isEmpty?0:isPartial?Math.max(1,Math.floor(EXPECTED[name]/4)):EXPECTED[name];
 const connection={async query(sql,args){
   state.queries.push({sql,args});
   if (sql.startsWith('SELECT DATABASE()')) return [{selected_database:wrongDb?'mysql':config.database,server_version:'11.8.9-MariaDB'}];
   if (sql.startsWith('SHOW SESSION')) return [{Variable_name:'Ssl_cipher',Value:badTls?'':'TLS_AES_256_GCM_SHA384'}];
   if (throwMetadata) throw new Error('sensitive server credential was refused');
   if (sql.includes('TABLE_NAME AS name')) return names.map(name=>({name}));
   if (sql.includes('TRIGGER_NAME AS name')) return (isEmpty?[]:isPartial?triggerNames.slice(0,1):triggerNames).map(name=>({name}));
   if (sql.includes('DEFAULT_COLLATION_NAME AS collation')) return [{collation}];
   if (sql.includes('COLLATION_NAME IS NOT NULL')) return [{total:mode==='collation'?1:0}];
   if (sql.includes('TABLE_COLLATION <>')) return [{total:mode==='collation'?1:0}];
   if (sql.includes('information_schema.COLUMNS')) return [{total:value('columns')}];
   if (sql.includes("CONSTRAINT_TYPE='FOREIGN KEY'")) return [{total:value('foreignKeys')}];
   if (sql.includes("CONSTRAINT_TYPE='CHECK'")) return [{total:value('checks')}];
   throw new Error('Unexpected SQL: '+sql);
 },async release(){state.released++;}};
 const driver={createPool(options){state.poolOptions=options;return {async getConnection(){return connection;},async end(){state.ended++;}};}};
 return {driver,state,connection};
}
function httpResponse(){return {statusCode:0,headersSent:false,writableEnded:false,set(){},status(n){this.statusCode=n;return this;},send(){return this;},redirect(code,url){this.statusCode=code;this.redirectTo=url;return this;}};}

// No historical backup should be allowed to overwrite the current .env.
test('E06-B: backup policy explicitly refuses .env and private configuration',()=>{
 assert.deepEqual(policy.RESTORABLE_SESSION_FILES,['sessions.sqlite','sessions.sqlite-shm','sessions.sqlite-wal']);
 assert.equal(policy.assertAllowedBackupFiles([{logicalPath:'data/app.db'},{logicalPath:'sessions.sqlite'}]),true);
 for(const file of ['.env','data/.env','mariadb-config.json','../.env','secrets/e06-admin.env']) {
   assert.throws(()=>policy.assertAllowedBackupFiles([{logicalPath:'data/app.db'},{logicalPath:file}]),/UNAPPROVED/);
 }
 assert.throws(()=>policy.assertAllowedBackupFiles([{logicalPath:'sessions.sqlite'}]),/DATABASE_MISSING/);
 assert.throws(()=>policy.assertAllowedBackupFiles([{logicalPath:'data/app.db'},{logicalPath:'data/app.db'}]),/UNAPPROVED/);
});
test('E06-B: backup creation and legacy restore both obey the new allowlist',()=>{
 const code=fs.readFileSync(path.join(root,'server.runtime.js'),'utf8');
 assert.match(code,/assertAllowedBackupFiles\(manifest\.files\)/);
 assert.match(code,/for \(const fileName of RESTORABLE_SESSION_FILES\)/);
 assert.doesNotMatch(code,/copyFileIfExists\(path\.join\(__dirname, '\.env'\)/);
 assert.doesNotMatch(code,/const restorableFiles\s*=\s*\[[^\]]*'\.env'/);
 assert.equal(policy.BACKUP_DATA_FILES.includes('.env'),false);
});

test('E06-B: no connection is made when importing the inspection repository',()=>{
 assert.equal(typeof inspectMariaDbCandidate,'function');
 assert.equal(schema.tables.length,93);
 assert.deepEqual(EXPECTED,{tables:93,columns:1018,foreignKeys:85,checks:38,triggers:3});
});
test('E06-B: saved config and empty MariaDB are reported without DDL',async()=>{
 const h=harness();try {
   h.repository.write(config);
   const f=mockConnection({mode:'empty'});
   const service=createMariaDbConfigService({repository:h.repository,driver:f.driver});
   const result=await service.inspectCompatibility();
   assert.equal(result.status,'empty');
   assert.equal(result.counts.tables,0);
   assert.equal(result.migrationAuthorized,false);
   assert.equal(f.state.ended,1);assert.equal(f.state.released,1);
   assert.equal(f.state.poolOptions.ssl.rejectUnauthorized,true);
   assert.equal(f.state.poolOptions.multipleStatements,false);
   assert.equal(f.state.poolOptions.bigIntAsNumber,false);
   assert(f.state.queries.every(({sql,args})=>/^(SELECT|SHOW)\b/i.test(sql)));
   assert(f.state.queries.slice(2).every(({args})=>args?.[0]===config.database));
 }finally{h.cleanup();}
});
test('E06-B: complete candidate is not treated as permission to migrate',async()=>{
 const f=mockConnection();const result=await inspectMariaDbCandidate(f.connection,config.database);
 assert.equal(result.status,'candidate');
 assert.equal(result.defaultCollation,'utf8mb4_nopad_bin');
 assert.equal(result.migrationAuthorized,false);
 assert.deepEqual(result.counts,EXPECTED);
});
test('E06-B: partial or non-NOPAD schema is rejected conservatively',async()=>{
 for(const mode of ['partial','collation']){
  const f=mockConnection({mode});
  const result=await inspectMariaDbCandidate(f.connection,config.database);
  assert.equal(result.status,'incomplete');
  assert.equal(result.migrationAuthorized,false);
 }
});
test('E06-B: connection rejects missing TLS or database mismatch and releases resources',async()=>{
 const h=harness();try {
 h.repository.write(config);
 for(const setup of [{badTls:true},{wrongDb:true},{throwMetadata:true}]){
  const f=mockConnection(setup);const svc=createMariaDbConfigService({repository:h.repository,driver:f.driver});
  await assert.rejects(svc.inspectCompatibility());
  assert.equal(f.state.ended,1);assert.equal(f.state.released,1);
 }
 }finally{h.cleanup();}
});
test('E06-B: no saved credential fails before connecting',async()=>{
 const h=harness();try {
  const f=mockConnection();const svc=createMariaDbConfigService({repository:h.repository,driver:f.driver});
  await assert.rejects(svc.inspectCompatibility(),/PASSWORD_REQUIRED|INVALID_HOST/);
  assert.equal(f.state.poolOptions,null);
 }finally{h.cleanup();}
});
test('E06-B: controller requires designated admin and confirmation, returns safe redirect',async()=>{
 let called=0;
 const controller=createMariaDbConfigController({
  service:{save(){},test:async()=>({}),inspectCompatibility:async()=>{called++;return {status:'empty',counts:{tables:0}};}},
  isAdminUser:()=>true,
  env:{ACERTTAPAY_MARIADB_ADMIN_USER_ID:'1',ACERTTAPAY_MARIADB_SETUP_CODE:'unit-test-admin-approval-0123456789'}
 });
 function req(id,code='unit-test-admin-approval-0123456789'){return {user:{id},body:{wizardFlow:'sqlite-to-mariadb',setupCode:code},session:{}};}
 let res=httpResponse();await controller.compatibility(req(2),res);assert.equal(res.statusCode,403);assert.equal(called,0);
 res=httpResponse();await controller.compatibility(req(1,'wrong'),res);assert.equal(res.statusCode,403);assert.equal(called,0);
 const allowed=req(1);res=httpResponse();await controller.compatibility(allowed,res);
 assert.equal(res.statusCode,303);assert.equal(called,1);
 assert.match(allowed.session.mariaDbNotice.message,/vazio/);
 assert.equal(JSON.stringify(allowed.session).includes('unit-test-admin-approval'),false);
});
test('E06-B: compatibility endpoint keeps auth and CSRF; UI has no migration action',()=>{
 const routes=fs.readFileSync(path.join(root,'src/routes/mariadbConfig.routes.js'),'utf8');
 const view=fs.readFileSync(path.join(root,'views/partials/admin-v2/mariadb.ejs'),'utf8');
 const wizard=fs.readFileSync(path.join(root,'views/partials/admin-v2/mariadb-wizard.ejs'),'utf8');
 assert.match(routes,/router\.post\('\/compatibility', deps\.ensureAuthenticated, csrfCheck, controller\.compatibility\)/);
 assert.match(wizard,/Verificar estrutura/);
 assert.match(wizard,/!mariaDbSetup\.configured/);
 assert.doesNotMatch(view, /<form\b/); // Connection is not freely editable outside wizard.
 assert.doesNotMatch(wizard, /formaction="[^\"]*(?:migrar|ativar)/);
});
