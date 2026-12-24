#!/usr/bin/env node
'use strict';
/** M5-A stage comparison. SELECT only: no DDL, commit, sync, or engine switch. */
const fs=require('node:fs');
const {DatabaseSync}=require('node:sqlite');
const {parseArgs:parseM4Args,sourceUnchanged}=require('./mariadb-m4-stage');
const {createStagePool}=require('../src/persistence/mariadb/m4StageMigration');
const {assessStageReadOnly,safeM5Error}=require('../src/persistence/mariadb/m5CutoverReadiness');

function readArgs(argv=process.argv.slice(2),env=process.env){
  if(argv.length!==5||argv[0]!=='--compare-stage'||argv[1]!=='--source'||argv[3]!=='--plan')
    throw new Error('M5_USAGE');
  // Reuses the audited M4 path, plan, exact destination and TLS guards.
  return parseM4Args(['--verify-stage',...argv.slice(1)],env);
}
async function run(opts,{driver,output=console.log,sourceDb,assess=assessStageReadOnly}={}){
  if(!opts||!opts.config||!opts.plan||!opts.source)throw new Error('M5_OPTIONS_REQUIRED');
  if(!driver||typeof driver.createPool!=='function')throw new Error('M5_DRIVER_REQUIRED');
  if(!sourceUnchanged(opts))throw new Error('M5_SNAPSHOT_CHANGED');
  const owned=!sourceDb;
  const db=sourceDb||new DatabaseSync(opts.source,{readOnly:true});
  let pool,conn,result,problem,cleanup;
  try{
    pool=createStagePool(opts.config,{driver,largeTransfer:true});
    conn=await pool.getConnection();
    result=await assess(db,opts.plan,conn);
    if(!sourceUnchanged(opts))throw new Error('M5_SNAPSHOT_CHANGED');
  }catch(error){problem=error;}
  finally{
    if(conn)try{
      if(problem&&typeof conn.destroy==='function')await conn.destroy();
      else await conn.release();
    }catch(error){cleanup ||= error;}
    if(pool)try{await pool.end();}catch(error){cleanup ||= error;}
    if(owned)try{db.close();}catch(error){cleanup ||= error;}
  }
  if(cleanup)throw new Error('M5_CONNECTION_CLEANUP_FAILED',{cause:cleanup});
  if(problem)throw problem;
  if(!result||!['match','stale'].includes(result.status))throw new Error('M5_INVALID_RESULT');
  output((result.status==='match'?'M5_STAGE_PARITY_READONLY_PASS ':'M5_STAGE_STALE ')+
    JSON.stringify(result)+' NO_ENGINE_SWITCH');
  return result;
}
if(require.main===module){
  (async()=>{
    const opts=readArgs();
    const result=await run(opts,{driver:require('mariadb')});
    if(result.status==='stale')process.exitCode=2;
  })().catch(error=>{
    console.error('M5_FAIL '+JSON.stringify(safeM5Error(error)));
    process.exitCode=1;
  });
}
module.exports={readArgs,run};
