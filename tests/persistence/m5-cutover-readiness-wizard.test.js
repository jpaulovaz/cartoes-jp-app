'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {assessStageReadOnly,safeM5Error}=require('../../src/persistence/mariadb/m5CutoverReadiness');
const {readArgs,run}=require('../../scripts/mariadb-m5-readiness');
const {TARGET}=require('../../src/persistence/mariadb/m4StageMigration');
let ejs;
try { ejs=require('ejs'); } catch (error) { if (error.code!=='MODULE_NOT_FOUND') throw error; }

const src=Array.from({length:93},(_,i)=>({table:'table_'+i,expectedRows:i%7}));
const sum=src.reduce((n,s)=>n+s.expectedRows,0);
const plan={counts:{total_rows:sum}};
const source={prepare(){return{};}};
const lease={query:async sql=>{throw new Error('Unexpected DB operation: '+sql);}};
function inject(overrides={}){
  return {sourceManifest:()=>src,schemaInspector:async()=>({tables:93}),
    stageCounter:async(_lease,s)=>s.expectedRows,
    compareRows:async()=>sum,autoIncrementInspector:async()=>56,...overrides};
}

test('M5: same 93 tables, exact content and sequences => read-only parity, no engine switch',async()=>{
  let inspected=0,counts=0,compared=0;
  const report=await assessStageReadOnly(source,plan,lease,inject({
    schemaInspector:async()=>{inspected++;},stageCounter:async(_,s)=>{counts++;return s.expectedRows;},
    compareRows:async()=>{compared++;return sum;}
  }));
  assert.equal(report.status,'match');assert.equal(report.tables,93);
  assert.equal(report.sourceRows,sum);assert.equal(report.stageRows,sum);
  assert.equal(report.comparedRows,sum);assert.equal(report.writes,0);assert.equal(report.engineSwitched,false);
  assert.equal(inspected,1);assert.equal(counts,93);assert.equal(compared,1);
});

test('M5: new SQLite records => stage stale and no full row fetch',async()=>{
  let compared=0;
  const report=await assessStageReadOnly(source,plan,lease,inject({
    stageCounter:async(_lease,s)=>s.table==='table_4'?s.expectedRows+1:s.expectedRows,
    compareRows:async()=>{compared++;throw Error('M5_MUST_NOT_COMPARE');}
  }));
  assert.equal(report.status,'stale');assert.equal(report.countDriftTables,1);
  assert.equal(report.stageRows,sum+1);assert.equal(report.contentDrift,false);
  assert.equal(compared,0);assert.equal(report.writes,0);
});

test('M5: same counts but different financial row => stale, no raw values',async()=>{
  const report=await assessStageReadOnly(source,plan,lease,inject({
    compareRows:async()=>{throw new Error('E08B_DESTINATION_CONTENT_MISMATCH');}
  }));
  assert.equal(report.status,'stale');assert.equal(report.contentDrift,true);
  assert.equal(report.countDriftTables,0);assert.equal(JSON.stringify(report).includes('SECRET'),false);
});

test('M5: SQL/driver failures and invalid schema are not reclassified as routine drift',async()=>{
  await assert.rejects(()=>assessStageReadOnly(source,plan,lease,inject({
    schemaInspector:async()=>{throw Error('M4_FOREIGN_KEY_SHAPE_DRIFT');}
  })),/M4_FOREIGN_KEY_SHAPE_DRIFT/);
  await assert.rejects(()=>assessStageReadOnly(source,plan,lease,inject({
    compareRows:async()=>{throw Object.assign(Error('password and SQL PRIVATE'),{code:'ER_ACCESS_DENIED_ERROR',errno:1045});}
  })),/password and SQL PRIVATE/);
});

test('M5: refuse unsafe counts, incomplete manifest and stale source plan',async()=>{
  await assert.rejects(()=>assessStageReadOnly(source,plan,lease,inject({
    stageCounter:async()=>Number.MAX_SAFE_INTEGER+5
  })),/M5_UNSAFE_ROW_COUNT/);
  await assert.rejects(()=>assessStageReadOnly(source,plan,lease,inject({sourceManifest:()=>src.slice(1)})),/M5_EXPECTED_93_TABLES/);
  await assert.rejects(()=>assessStageReadOnly(source,{counts:{total_rows:0}},lease,inject()),/M5_SOURCE_PLAN_DRIFT/);
});

test('M5: safe error object never contains SQL, password, or remote address',()=>{
  const error=Object.assign(new Error('at user root password=abc'),{code:'ER_ACCESS_DENIED_ERROR',errno:1045});
  const safe=safeM5Error(error);
  assert.deepEqual(safe,{code:'M5_READONLY_FAILED',driverCode:'ER_ACCESS_DENIED_ERROR',driverErrno:1045});
  assert.doesNotMatch(JSON.stringify(safe),/root|password|192\.168/);
});

test('M5: CLI rejects writes, unsupported modes and extra flags',()=>{
  for(const args of [[],['--apply-stage'],['--compare-stage','--source','/tmp/db','--plan'],
    ['--compare-stage','--source','/tmp/db','--plan','/tmp/p','--ack','YES']]){
    assert.throws(()=>readArgs(args,{}),/M5_USAGE/);
  }
});

test('M5: CLI releases read-only MariaDB connection and reports stale vs match',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'m5fixture-'));
  try{
    const location=path.join(dir,'app.db');fs.writeFileSync(location,'fixture');
    const stat=fs.statSync(location);
    const options={source:location,sourceIdentity:{dev:stat.dev,ino:stat.ino,size:stat.size,mtimeMs:stat.mtimeMs},
      plan,config:{database:TARGET,host:'192.168.0.124',port:3315,user:'read_user',password:'SENSITIVE_TEST_PASSWORD'}};
    let released=0,ended=0;
    const fake={createPool:config=>{
      assert.equal(config.ssl.rejectUnauthorized,true);assert.equal(config.multipleStatements,false);
      assert.equal(config.database,TARGET);
      return {async getConnection(){return {query:async()=>[],async release(){released++;}};},async end(){ended++;}};
    }};
    const messages=[];
    const r=await run(options,{driver:fake,sourceDb:source,assess:async()=>({status:'stale',tables:93,sourceRows:sum,stageRows:sum+1,writes:0,engineSwitched:false}),output:s=>messages.push(s)});
    assert.equal(r.status,'stale');assert.match(messages[0],/^M5_STAGE_STALE .*NO_ENGINE_SWITCH$/);
    assert.doesNotMatch(messages.join(''),/SENSITIVE_TEST_PASSWORD/);
    assert.equal(released,1);assert.equal(ended,1);
    fs.appendFileSync(location,'change');
    await assert.rejects(()=>run(options,{driver:fake,sourceDb:source,assess:async()=>({status:'match'})}),/M5_SNAPSHOT_CHANGED/);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('M5: user guide and wizard are static, manually provisioned and admin-only',()=>{
  const root=path.resolve(__dirname,'../..');
  const view=fs.readFileSync(path.join(root,'views/partials/admin-v2/mariadb.ejs'),'utf8');
  const wizard=fs.readFileSync(path.join(root,'views/partials/admin-v2/mariadb-wizard.ejs'),'utf8');
  const js=fs.readFileSync(path.join(root,'public/admin-mariadb-wizard.js'),'utf8');
  assert.match(view,/include\('mariadb-wizard'/);assert.match(view,/<% if \(mariaDbSetup\)/);
  assert.match(wizard,/Migrar esta instalação: SQLite/);
  assert.doesNotMatch(wizard,/data-ap-m5-flow=/); // new/join no longer offered in /admin
  assert.match(wizard,/CREATE DATABASE/);assert.match(wizard,/CREATE USER/);assert.match(wizard,/GRANT/);
  assert.match(wizard,/name="wizardFlow" value="sqlite-to-mariadb"/);
  assert.doesNotMatch(view,/<form[\s\S]*?name="host"/); // no free-edit form outside wizard
  assert.doesNotMatch(wizard,/action=["'][^"']*(?:create-user|activate|cutover|run-sql|migrar)/i);
  assert.doesNotMatch(js,/fetch\s*\(|XMLHttpRequest|localStorage|sessionStorage|\.submit\s*\(/);
  assert.ok(fs.existsSync(path.join(root,'views/partials/admin-v2/mariadb-wizard.ejs')));
});

test('M5: render wizard with actual EJS engine without exposing secrets',{
  skip: ejs ? false : 'EJS dependency not installed in isolated local test environment'
},()=>{
  const root=path.resolve(__dirname,'../..');
  const view=fs.readFileSync(path.join(root,'views/partials/admin-v2/mariadb.ejs'),'utf8');
  const html=ejs.render(view,{mariaDbSetup:{enabled:false,configured:false,setupCodeReady:false,storageError:false,csrf:'csrf-only',port:3306,host:'',database:'',user:'',passwordConfigured:false,caConfigured:false},ico:()=>''},
    {filename:path.join(root,'views/partials/admin-v2/mariadb.ejs')});
  assert.match(html,/apMariaDbWizard/);assert.match(html,/apMariaDbConfig/);assert.match(html,/name="_csrf"/);
  assert.ok(html.indexOf('id="apM5ConnectionForm"')>html.indexOf('id="apMariaDbWizard"'));
  assert.doesNotMatch(html,/name="password"[^>]*value="[^"]+"/);
});
