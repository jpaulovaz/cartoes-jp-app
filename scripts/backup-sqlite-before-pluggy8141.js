'use strict';
// Back up the live SQLite database with a WAL-aware SQLite backup, never a raw
// file copy. Default mode is a read-only plan. --execute requires an operator.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {getRuntimeConfig}=require('../src/bootstrap/runtimeConfig');
const {dbPath}=getRuntimeConfig();
const mode=process.argv[2]||'--dry-run';
const backupDir=path.join(process.cwd(),'data','backups','pre-migrate-8.14.1');
if(!['--dry-run','--execute'].includes(mode)){
  process.stderr.write('Uso: node scripts/backup-sqlite-before-pluggy8141.js [--dry-run|--execute]\n');
  process.exit(2);
}
const fileDescription=path.resolve(String(dbPath||''));
if(!dbPath||dbPath===':memory:'||!fs.existsSync(dbPath)){
  process.stderr.write('BLOQUEADO: banco SQLite persistente não encontrado na configuração do ambiente.\n');
  process.exit(1);
}
if(mode==='--dry-run'){
  process.stdout.write(`DRY_RUN: banco de origem: ${fileDescription}\nDRY_RUN: destino privado: ${backupDir}\nDRY_RUN: executar apenas com --execute após confirmar Pré-Produção.\n`);
  process.exit(0);
}
(async()=>{
  let backupFile=null;
  try{
    const Database=require('better-sqlite3');
    const db=require('../src/db');
    fs.mkdirSync(backupDir,{recursive:true,mode:0o700});
    if(fs.lstatSync(backupDir).isSymbolicLink())throw new Error('BACKUP_DIR_SYMLINK');
    fs.chmodSync(backupDir,0o700);
    backupFile=path.join(backupDir,`backup-pre-pluggy8141-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.sqlite`);
    await db.backup(backupFile);
    fs.chmodSync(backupFile,0o600);
    if(!fs.statSync(backupFile).size)throw new Error('BACKUP_EMPTY');
    const verified=new Database(backupFile,{readonly:true,fileMustExist:true});
    let check;
    try{check=verified.pragma('quick_check(1)',{simple:true});}
    finally{verified.close();}
    if(check!=='ok')throw new Error('BACKUP_INTEGRITY_FAILED');
    process.stdout.write(`BACKUP_SQLITE_OK: ${backupFile}\n`);
  }catch(err){
    if(backupFile&&fs.existsSync(backupFile))fs.rmSync(backupFile,{force:true});
    process.stderr.write('BLOQUEADO: backup falhou: '+(err.code||err.message||'UNKNOWN')+'\n');
    process.exitCode=1;
  }
})();
