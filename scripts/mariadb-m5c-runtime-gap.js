#!/usr/bin/env node
'use strict';
// Source-only architectural readiness evidence. NO database, network or env.
const fs=require('node:fs');const path=require('node:path');
const ROOT=path.resolve(__dirname,'..');
const FILES=Object.freeze([
  'server.runtime.js','src/pluggy/repository.js','src/pluggy/sync-l5.js',
  'src/pluggy/finance-l4.js','src/pluggy/scheduler-l5.js',
  'src/repositories/import.repository.js','src/repositories/financeControl.repository.js',
  'src/repositories/purchaseLedgerAsync.repository.js'
]);
function inspect(root=ROOT){
  const result=FILES.map(file=>{
    const text=fs.readFileSync(path.join(root,file),'utf8');
    return {file,sqlitePrepare:(text.match(/\.prepare\s*\(/g)||[]).length,
      syncTransactions:(text.match(/\.transaction\s*\(/g)||[]).length,
      sqliteModuleImports:(text.match(/require\(['"](?:\.\.?\/)*db['"]\)/g)||[]).length};
  });
  return {status:'BLOCKED_NOT_CUTOVER_READY',version:'8.16.0',sourceOnly:true,
    sqliteOperational:true,estimatedByStaticCalls:true,files:result,
    cutoffAllowed:false,notes:'Static counts, not a measure of SQL execution or runtime coverage.'};
}
if(require.main===module){
  if(process.argv.length!==3||process.argv[2]!=='--check'){
    console.error('M5C_SOURCE_READONLY_ONLY');process.exitCode=1;
  }else console.log('M5C_RUNTIME_GAP '+JSON.stringify(inspect()));
}
module.exports={inspect,FILES};
