#!/usr/bin/env node
'use strict';
/** M4 stage: a NEW, deliberately non-operational MariaDB schema ONLY.
 * --check: SELECT only, no row export and no writes.
 * --apply-stage: explicit consent, INSERT 93 tables in one transaction, durable
 * only in stage; separate-connection verification AFTER commit. NEVER cutover.
 */
const fs=require('node:fs');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {privateFile}=require('./mariadb-m3-full-transfer');
const {referenceMatrix,validatePlan}=require('../src/persistence/mariadb/e07dMatrix');
const {scanReadOnly}=require('../src/persistence/mariadb/e08bTransfer');
const {validateSourceSnapshot}=require('../src/persistence/mariadb/m3FullTransfer');
const {TARGET,createStagePool,assertTargetOptions,inspectSchema,allEmpty,stageTransfer,readCompareAll,verifyAutoIncrement}=require('../src/persistence/mariadb/m4StageMigration');
const ACK='AUTORIZO_COPIA_PERMANENTE_APENAS_M4_STAGE_SEM_CORTE';
function parseArgs(argv=process.argv.slice(2),env=process.env){
  if((argv.length!==5&&argv.length!==7)||!['--check','--verify-stage','--apply-stage'].includes(argv[0])||
     argv[1]!=='--source'||argv[3]!=='--plan'||
     (argv.length===7&&(argv[5]!=='--ack'||argv[6]!==ACK))||
     (['--check','--verify-stage'].includes(argv[0])&&argv.length!==5)||
     (argv[0]==='--apply-stage'&&argv.length!==7))throw new Error('M4_USAGE');
  const source=privateFile(argv[2],'app.db',{appDb:true});
  const planPath=privateFile(argv[4],'E07B_Planejamento_Readonly.json');
  const real=fs.realpathSync(source),repo=path.resolve(__dirname,'..');
  if(real.startsWith(repo+path.sep)||real.startsWith('/opt/cartoes-jp-app/')||
     real==='/downloads/acerttapay-recuperado/data/app.db')
    throw new Error('M4_OPERATIONAL_SQLITE_FORBIDDEN');
  const plan=JSON.parse(fs.readFileSync(planPath,'utf8'));
  validatePlan(plan,referenceMatrix());
  let ca;
  const caFile=env.ACERTTAPAY_M4_CA_FILE;
  if(caFile){
    const st=fs.lstatSync(caFile);
    if(!path.isAbsolute(caFile)||!st.isFile()||st.isSymbolicLink())throw new Error('M4_CA_PATH_INVALID');
    ca=fs.readFileSync(caFile);
  }
  const config={host:env.ACERTTAPAY_M4_HOST,port:Number(env.ACERTTAPAY_M4_PORT),
    database:env.ACERTTAPAY_M4_DATABASE,user:env.ACERTTAPAY_M4_USER,
    password:env.ACERTTAPAY_M4_PASSWORD,sslCa:ca};
  assertTargetOptions(config);
  const stat=fs.statSync(source);
  return {mode:argv[0],source,plan,config,ack:argv[6]||null,
    sourceIdentity:{dev:stat.dev,ino:stat.ino,size:stat.size,mtimeMs:stat.mtimeMs}};
}
function sourceUnchanged(opts){
  const st=fs.statSync(opts.source),a=opts.sourceIdentity;
  return st.dev===a.dev&&st.ino===a.ino&&st.size===a.size&&st.mtimeMs===a.mtimeMs;
}
async function run(opts,{driver,output=console.log,onTable=()=>{}}={}){
  const {mode,source,plan,config}=opts;
  if(!['--check','--verify-stage','--apply-stage'].includes(mode))throw new Error('M4_USAGE');
  if(mode==='--apply-stage'&&opts.ack!==ACK)throw new Error('M4_ACK_REQUIRED');
  assertTargetOptions(config);validatePlan(plan,referenceMatrix());
  const db=new DatabaseSync(source,{readOnly:true});
  let pool,lease,observer,report,imported,problem,cleanup;
  try{
    validateSourceSnapshot(db,plan);
    report=scanReadOnly(db,plan,{batchSize:32});
    if(!sourceUnchanged(opts))throw new Error('M4_SOURCE_CHANGED');
    pool=createStagePool(config,{driver,largeTransfer:mode==='--apply-stage'});
    lease=await pool.getConnection();
    await inspectSchema(lease);
    const manifest=validateSourceSnapshot(db,plan);
    if(mode==='--check'||mode==='--apply-stage'){
      await allEmpty(lease,manifest);
      output('M4_STAGE_READONLY_PASS '+JSON.stringify({tables:93,rows:report.rows,values:report.values,
        schema:TARGET,permanentTablesEmpty:true,tls:true,sourceOnlyRead:true,realDataSent:false}));
    }
    if(mode==='--verify-stage'){
      const verified=await readCompareAll(db,lease,manifest,{batchSize:32});
      if(verified!==plan.counts.total_rows)throw new Error('M4_POSTCOMMIT_TOTAL_MISMATCH');
      const ai=await verifyAutoIncrement(lease);
      imported={tables:93,autoIncrementTablesVerified:ai,rows:verified,postCommitComparedRows:verified,durable:true,cutover:false,verifiedReadOnly:true};
    } else if(mode==='--apply-stage'){
      observer=await pool.getConnection();
      if(!sourceUnchanged(opts))throw new Error('M4_SOURCE_CHANGED');
      imported=await stageTransfer(db,lease,observer,plan,{stop:()=>!sourceUnchanged(opts),onTable});
    }
  }catch(e){problem=e;}
  finally{
    for(const conn of [observer,lease])if(conn){try{
      if(problem&&typeof conn.destroy==='function')await conn.destroy();else await conn.release();
    }catch(e){cleanup ||= e;}}
    if(pool)try{await pool.end();}catch(e){cleanup ||= e;}
    try{db.close();}catch(e){cleanup ||= e;}
  }
  if(cleanup)throw new Error('M4_CONNECTION_CLEANUP_FAILED',{cause:cleanup});
  if(problem)throw problem;
  if(imported)output((mode==='--verify-stage'?'M4_STAGE_DURABLE_VERIFIED ':'M4_STAGE_DURABLE_PARITY_PASS ')+JSON.stringify(imported)+' NO_ENGINE_SWITCH');
  return imported||report;
}
function safeError(err){
  const result={code:'M4_UNEXPECTED_FAILURE'};
  for(let e=err,n=0;e&&n<5;e=e.cause,n++){
    if(typeof e.message==='string' && /^M4_[A-Z0-9_]+$/.test(e.message))result.code=e.message;
    if(e.m4Context){
      const c=e.m4Context;
      if(['lock','begin','write','precommit','commit','postcommit','rollback'].includes(c.phase))result.phase=c.phase;
      if(Number.isInteger(c.tableIndex)&&c.tableIndex>=0&&c.tableIndex<=93)result.tableIndex=c.tableIndex;
      if(typeof c.committed==='boolean')result.committed=c.committed;
      if(typeof c.commitAttempted==='boolean')result.commitAttempted=c.commitAttempted;
    }
    if(typeof e.code==='string' && /^(?:ER_[A-Z0-9_]{2,70}|ECONNRESET|ETIMEDOUT|EPIPE)$/.test(e.code))result.driverCode=e.code;
    if(Number.isInteger(e.errno)&&e.errno>=1&&e.errno<1000000)result.driverErrno=e.errno;
  }
  return result;
}
if(require.main===module){
  (async()=>{
    const options=parseArgs();const driver=require('mariadb');let interrupted=false;
    process.on('SIGINT',()=>{interrupted=true;});process.on('SIGTERM',()=>{interrupted=true;});
    await run(options,{driver,onTable:({phase,tableIndex,total})=>{
      if(tableIndex%10===0||tableIndex===total)console.log('M4_PROGRESS '+JSON.stringify({phase,tables:tableIndex,total}));
    }});
    if(interrupted)throw new Error('M4_INTERRUPTED');
  })().catch(e=>{console.error('M4_FAIL '+JSON.stringify(safeError(e)));process.exitCode=1;});
}
module.exports={ACK,parseArgs,sourceUnchanged,run,safeError};
