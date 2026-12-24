#!/usr/bin/env node
'use strict';
/**
 * Opt-in M3 full 93-table **TEMPORARY** rehearsal. --check performs SELECT
 * only; --exercise-temp requires an explicit acknowledgement that REAL data
 * from the immutable private snapshot is sent over TLS to the scratch schema.
 * Never writes to an operational schema, never commits, never switches engine.
 */
const fs=require('node:fs');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {createScratchPool,assertScratchOptions,SCRATCH}=require('../src/persistence/mariadb/scratchPool');
const {readConfig,verifySchema}=require('./mariadb-e05b-live-smoke');
const {checkScratchEmpty,single}=require('./mariadb-e08c-full-schema-live-rehearsal');
const {scanReadOnly,validateBatchSize}=require('../src/persistence/mariadb/e08bTransfer');
const {referenceMatrix,validatePlan}=require('../src/persistence/mariadb/e07dMatrix');
const {LOCK,makeJournal,createShadows,removeShadows,transferSnapshot,validateSourceSnapshot}=require('../src/persistence/mariadb/m3FullTransfer');

const ACK='AUTORIZO_DADOS_REAIS_APENAS_TEMPORARIOS';
function privateFile(file,baseName,{appDb=false}={}){
  if(!path.isAbsolute(file)||path.basename(file)!==baseName)throw new Error('M3_FILE_PATH_INVALID');
  const st=fs.lstatSync(file),dir=path.dirname(file),parent=fs.lstatSync(dir);
  if(!st.isFile()||st.isSymbolicLink()|| (st.mode&0o077)!==0||
     st.uid!==process.getuid() ||!parent.isDirectory()||parent.isSymbolicLink()||
     (parent.mode&0o077)!==0||parent.uid!==process.getuid())
    throw new Error('M3_PRIVATE_FILE_REQUIRED');
  if(appDb&&path.basename(dir)!=='data')throw new Error('M3_SNAPSHOT_DIRECTORY_REQUIRED');
  return file;
}
function readArgs(args=process.argv.slice(2),env=process.env){
  if(args.length!==5 && args.length!==7)throw new Error('M3_USAGE');
  if(!['--check','--exercise-temp'].includes(args[0])||args[1]!=='--source'||
     args[3]!=='--plan')throw new Error('M3_USAGE');
  if(args.length===7 && args[5]!=='--ack')throw new Error('M3_USAGE');
  if(args[0]==='--check'&&args.length!==5)throw new Error('M3_CHECK_REJECTS_ACK');
  if(args[0]==='--exercise-temp'&&(args.length!==7||args[6]!==ACK))
    throw new Error('M3_EXPLICIT_REAL_DATA_ACK_REQUIRED');
  const source=privateFile(args[2],'app.db',{appDb:true});
  const planFile=privateFile(args[4],'E07B_Planejamento_Readonly.json');
  // A private snapshot under a separate directory: never the live repo or
  // historical /opt installation. A deliberately immutable snapshot is used.
  const sourceReal=fs.realpathSync(source),repo=path.resolve(__dirname,'..');
  if(sourceReal.startsWith(repo+path.sep)||sourceReal.startsWith('/opt/cartoes-jp-app/'))
    throw new Error('M3_OPERATIONAL_SQLITE_FORBIDDEN');
  const plan=JSON.parse(fs.readFileSync(planFile,'utf8'));
  validatePlan(plan,referenceMatrix());
  const {config}=readConfig(env,['--check']);
  assertScratchOptions(config);
  return {mode:args[0],source,plan,config,batchSize:32};
}
async function run(options,{driver,output=console.log,onPhase=()=>{},stop=()=>false,sourceDb,
  checkEmpty=checkScratchEmpty,verify=verifySchema}={}){
  const {config,plan,source,mode}=options;
  if(!['--check','--exercise-temp'].includes(mode))throw new Error('M3_USAGE');
  assertScratchOptions(config);
  validatePlan(plan,referenceMatrix());
  validateBatchSize(options.batchSize||32);
  if(!driver||typeof driver.createPool!=='function')throw new Error('M3_DRIVER_REQUIRED');
  const ownDb=!sourceDb;
  const db=sourceDb||new DatabaseSync(source,{readOnly:true});
  let pool,lease,observer,locked=false,stage='sqlite',journal=makeJournal(),result;
  let mainError,cleanupError;
  try{
    onPhase(stage);
    const manifest=validateSourceSnapshot(db,plan);
    const report=scanReadOnly(db,plan,{batchSize:options.batchSize||32});
    onPhase(stage='scratch_check');
    pool=createScratchPool(config,{driver,largeTransfer:mode==='--exercise-temp'});
    lease=await pool.getConnection();
    await verify(lease);await checkEmpty(lease);
    output('M3_READONLY_PASS '+JSON.stringify({tables:93,rows:report.rows,values:report.values,
      sourceRoundTrip:true,scratchOnly:true,tls:true,permanentTablesEmpty:true,realDataSent:false}));
    if(mode==='--exercise-temp'){
      observer=await pool.getConnection();
      await verify(observer);await checkEmpty(observer);
      const ids=await Promise.all([single(lease,'SELECT CONNECTION_ID() AS id'),single(observer,'SELECT CONNECTION_ID() AS id')]);
      if(String(ids[0].id)===String(ids[1].id))throw new Error('M3_SESSIONS_NOT_ISOLATED');
      onPhase(stage='lock');
      const got=await single(lease,'SELECT GET_LOCK(?,0) AS acquired',[LOCK]);
      if(Number(got.acquired)!==1)throw new Error('M3_TEST_LOCK_UNAVAILABLE');
      locked=true;
      await checkEmpty(observer);
      onPhase(stage='temporary_clone');
      await createShadows(lease,manifest,journal,name=>onPhase('temporary_clone',name));
      await checkEmpty(observer);
      onPhase(stage='temporary_reconcile');
      db.exec('BEGIN');
      try{
        result=await transferSnapshot(db,lease,manifest,{batchSize:options.batchSize||32,
          stop,onTable:name=>onPhase('temporary_reconcile',name),
          onTableDone:name=>onPhase('reconcile_done',name)});
      }finally{db.exec('ROLLBACK');}
      await checkEmpty(observer);
      onPhase(stage='cleanup');
    }
  }catch(e){
    mainError=e;
    if(e&&typeof e==='object'&&!e.m3Context)e.m3Context={step:stage};
  }
  finally{
    if(lease&&journal){try{await removeShadows(lease,journal);}catch(e){
      if(e&&typeof e==='object')e.m3Context={step:'temp_drop'};
      cleanupError ||= e;
    }}
    // After rollback/shadow cleanup the *first* connection now sees the base
    // tables again; independent observer always sees the permanent originals.
    if(!mainError && !cleanupError && lease){
      try{await checkEmpty(lease);if(observer)await checkEmpty(observer);}
      catch(e){if(e&&typeof e==='object')e.m3Context={step:'permanent_check'};cleanupError ||= e;}
    }
    if(locked&&lease){
      try{
        const release=await single(lease,'SELECT RELEASE_LOCK(?) AS released',[LOCK]);
        if(Number(release.released)!==1)throw new Error('M3_LOCK_RELEASE_FAILED');
      }catch(e){if(e&&typeof e==='object')e.m3Context={step:'lock_release'};cleanupError ||= e;}
    }
    for(const l of [observer,lease])if(l){
      try{if((mainError||cleanupError)&&typeof l.destroy==='function')await l.destroy();
        else await l.release();}catch(e){if(e&&typeof e==='object')e.m3Context={step:'connection_release'};cleanupError ||= e;}
    }
    if(pool)try{await pool.end();}catch(e){if(e&&typeof e==='object')e.m3Context={step:'pool_end'};cleanupError ||= e;}
    if(ownDb)try{db.close();}catch(e){if(e&&typeof e==='object')e.m3Context={step:'sqlite_close'};cleanupError ||= e;}
  }
  if(cleanupError)throw new Error('M3_CLEANUP_INCOMPLETE',{cause:cleanupError});
  if(mainError)throw mainError;
  if(mode==='--exercise-temp'){
    if(!result||result.tables!==93||result.permanentWrites!==0)throw new Error('M3_RESULT_INVALID');
    output('M3_FULL_93_TABLE_PARITY_PASS '+JSON.stringify(result)+' TEMP_ONLY_CLEANUP_COMPLETE');
  }
  return result||{tables:93,rows:plan.counts.total_rows,readOnly:true};
}
function safeFailure(e){
  for(let x=e,n=0;x&&n<5;x=x.cause,n++){
    const s=String(x.message||'');
    if(/^M3_[A-Z0-9_]+$/.test(s))return s;
    if(/^E08B_[A-Z0-9_]+(?: |$)/.test(s))return s.split(' ')[0];
    if(/^E07D_[A-Z0-9_]+(?: |$)/.test(s))return s.split(' ')[0];
  }
  return 'M3_UNEXPECTED_FAILURE';
}
function safeDiagnostics(e){
  const data={};
  for(let x=e,n=0;x&&n<6;x=x.cause,n++){
    const ctx=x.m3Context;
    if(ctx&&typeof ctx==='object'){
      if(typeof ctx.step==='string'&&/^(?:begin|table|batch_insert_and_compare|table_count|totals|rollback|rollback_verify|sqlite|scratch_check|lock|temporary_clone|temporary_reconcile|cleanup|temp_drop|permanent_check|lock_release|connection_release|pool_end|sqlite_close)$/.test(ctx.step))
        data.step=ctx.step;
      if(Number.isInteger(ctx.tableIndex)&&ctx.tableIndex>=1&&ctx.tableIndex<=93)
        data.tableIndex=ctx.tableIndex;
    }
    if(typeof x.code==='string' && /^(?:ER_[A-Z0-9_]{2,70}|ECONNRESET|ETIMEDOUT|EPIPE|PROTOCOL_CONNECTION_LOST)$/.test(x.code))
      data.driverCode=x.code;
    if(Number.isInteger(x.errno)&&x.errno>=1&&x.errno<=999999)
      data.driverErrno=x.errno;
    if(['TypeError','RangeError','SqlError','Error'].includes(x.name))data.kind=x.name;
  }
  return data;
}
if(require.main===module){
  (async()=>{
    const opts=readArgs();
    const driver=require('mariadb');
    let interrupted=false;
    process.on('SIGINT',()=>{interrupted=true;});
    process.on('SIGTERM',()=>{interrupted=true;});
    const progress={temporary_clone:0,temporary_reconcile:0,reconcile_done:0};
    let last='';
    await run(opts,{driver,stop:()=>interrupted,onPhase:(phase,table)=>{
      if(phase!==last&&['sqlite','scratch_check','lock','temporary_clone','temporary_reconcile','cleanup'].includes(phase)){
        console.log('M3_PHASE '+phase);last=phase;
      }
      if(table&&Object.hasOwn(progress,phase)){
        progress[phase]++;if(progress[phase]%10===0||progress[phase]===93)
          console.log((phase==='reconcile_done'?'M3_COMPLETED ':'M3_PROGRESS ')+
            JSON.stringify({phase,tables:progress[phase],total:93}));
      }
    }});
    if(interrupted)throw new Error('M3_INTERRUPTED');
  })().catch(e=>{console.error('M3_FAIL '+safeFailure(e)+' '+JSON.stringify(safeDiagnostics(e)));process.exitCode=1;});
}
module.exports={ACK,readArgs,privateFile,run,safeFailure,safeDiagnostics};
