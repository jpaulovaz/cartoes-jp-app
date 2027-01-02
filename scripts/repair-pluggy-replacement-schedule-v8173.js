#!/usr/bin/env node
'use strict';

// Diagnostic by default. --apply demands an explicit full local Item ID and
// creates a consistent SQLite backup (including WAL state) before any write.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {inspect,apply}=require('../src/pluggy/replacement-schedule-repair-v8173');

function options(argv){
  const flags=new Map();
  for(let index=0;index<argv.length;index++){
    const arg=argv[index];
    if(arg==='--apply'){flags.set('apply',true);continue;}
    if(!['--item','--user-id','--confirm-item'].includes(arg)||!argv[index+1]||argv[index+1].startsWith('--'))
      throw new Error('USE: --item <local UUID/prefix> [--user-id N] [--apply --confirm-item <full local UUID>]');
    flags.set(arg.slice(2),argv[++index]);
  }
  if(!flags.has('item'))throw new Error('MISSING_ITEM');
  return Object.fromEntries(flags);
}
async function main(){
  const args=options(process.argv.slice(2));
  require('dotenv').config();
  const Database=require('better-sqlite3');
  const {dbPath}=require('../src/bootstrap/runtimeConfig').getRuntimeConfig();
  const dryRun=!args.apply;
  const db=new Database(dbPath,{readonly:dryRun,fileMustExist:true,timeout:8000});
  try{
    const state=inspect(db,args.item,args['user-id']??null);
    const {item}=state;
    console.log(JSON.stringify({mode:dryRun?'DRY_RUN':'APPLY_REQUESTED',itemId:item.item_id,userId:item.user_id,
      remoteItemDiffers:item.remote_item_id?.toLowerCase()!==item.item_id?.toLowerCase(),
      autoSyncEnabled:item.auto_sync_enabled,globalReviewFlag:item.replacement_review_required,
      nextSyncAt:item.next_sync_at,lastSuccessAt:item.last_success_at,
      policy:item.policy_mode,policyActive:!!item.policy_activated_at,
      historyCount:state.history,accountAliases:state.aliases,
      activeRuns:state.pendingRuns,activeReplacementOperations:state.activeReplacements,
      holds:state.holds,canRepair:state.canRepair,blockers:state.reasons},null,2));
    if(dryRun){console.log('DRY-RUN: sem alterações no SQLite.');return;}
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(args['confirm-item']||''))||
      String(args['confirm-item']).toLowerCase()!==item.item_id.toLowerCase()) throw new Error('FULL_ITEM_ID_CONFIRMATION_REQUIRED');
    if(!state.canRepair)throw new Error('REPAIR_GUARD_BLOCKED: '+state.reasons.join(','));
    if(dbPath===':memory:')throw new Error('INVALID_DATABASE_FOR_BACKUP');
    const backupDir=path.join(path.dirname(dbPath),'backups','pluggy-schedule-repair');
    fs.mkdirSync(backupDir,{recursive:true,mode:0o700});
    const backup=path.join(backupDir,`before-8173-${item.item_id.slice(0,8)}-${new Date().toISOString().replace(/[:.]/g,'-')}-${crypto.randomBytes(4).toString('hex')}.sqlite`);
    await db.backup(backup);
    fs.chmodSync(backup,0o600);
    console.log('Backup SQLite consistente criado em:',backup);
    const result=apply(db,args.item,args['user-id']??null);
    console.log('REGULARIZACAO_CONFIRMADA:',JSON.stringify(result,null,2));
  }finally{db.close();}
}
main().catch(error=>{console.error('REPARO_NAO_APLICADO:',error.message);process.exitCode=1;});
