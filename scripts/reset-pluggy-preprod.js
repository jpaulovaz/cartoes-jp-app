'use strict';

/**
 * RESET PLUGGY EM PRE-PRODUCAO (por usuario).
 * - Sem --apply: somente leitura, sem abrir banco para escrita.
 * - Com --apply: backup SQLite consistente, confirmacao e transacao atomica.
 * - Preserva TODAS as credenciais, cards locais/manuais, compras manuais,
 *   importacoes PDF/CSV, pessoas, categorias e configuracoes.
 * - Remove snapshots/Items/contas/cartoes remotos, vinculos, politicas,
 *   auditoria Pluggy, compras originadas no Pluggy e projecoes compartilhadas.
 * - Nunca adivinha quais cards locais seriam "cartoes Pluggy".
 */
const fs=require('node:fs');
const path=require('node:path');
const {planReset,applyReset,TABLES}=require('../src/pluggy/reset-lab-l4a');

function argsOf(argv){
  const out={apply:false,includeshared:false,preprod:false};
  for(let i=0;i<argv.length;i++){
    const a=argv[i];
    if(['--apply','--include-shared','--preprod'].includes(a))out[a.slice(2).replaceAll('-','')]=true;
    else if(['--db','--user-id','--backup','--confirm'].includes(a)){
      if(!argv[i+1]||argv[i+1].startsWith('--'))throw new Error('Falta valor para '+a);
      out[a.slice(2).replaceAll('-','')]=argv[++i];
    }else if(a==='--help'||a==='-h')out.help=true;
    else throw new Error('Opcao desconhecida: '+a);
  }
  return out;
}
function exists(db,name){return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);}
function count(db,sql,...params){return Number(db.prepare(sql).get(...params)?.n||0);}
function inspect(db,userId){
  const plan=planReset(db,userId);
  const running=exists(db,'pluggy_sync_runs')?count(db,"SELECT COUNT(*) AS n FROM pluggy_sync_runs WHERE user_id=? AND status='RUNNING'",userId):0;
  const guards=exists(db,'pluggy_financial_write_guards')?count(db,'SELECT COUNT(*) AS n FROM pluggy_financial_write_guards WHERE user_id=?',userId):0;
  let crossUser=0;
  for(const table of ['pluggy_shared_financial_links','pluggy_card_ending_shares','pluggy_card_shares']){
    if(exists(db,table))crossUser+=count(db,`SELECT COUNT(*) AS n FROM ${table}
      WHERE (owner_user_id=? AND recipient_user_id<>?) OR (recipient_user_id=? AND owner_user_id<>?)`,userId,userId,userId,userId);
  }
  const localManual=count(db,`SELECT COUNT(*) AS n FROM transactions t WHERE t.user_id=? AND NOT EXISTS(
    SELECT 1 FROM pluggy_financial_links l WHERE l.user_id=t.user_id AND l.local_txn_id=t.id AND l.state='active')`,userId);
  const localCards=count(db,'SELECT COUNT(*) AS n FROM cards WHERE user_id=?',userId);
  return {...plan,running,guards,crossUser,localManual,localCards};
}
function verifyEmpty(db,userId){
  const remaining={};
  for(const table of TABLES){if(exists(db,table)){
    const n=count(db,`SELECT COUNT(*) AS n FROM "${table}" WHERE user_id=?`,userId);
    if(n)remaining[table]=n;
  }}
  for(const [table,where] of [
    ['pluggy_duplicate_cases','viewer_user_id=? OR owner_user_id=?'],
    ['pluggy_card_ending_shares','owner_user_id=? OR recipient_user_id=?'],
    ['pluggy_card_shares','owner_user_id=? OR recipient_user_id=?'],
    ['pluggy_shared_financial_links','owner_user_id=? OR recipient_user_id=?']]){
    if(exists(db,table)){
      const n=count(db,`SELECT COUNT(*) AS n FROM "${table}" WHERE ${where}`,userId,userId);
      if(n)remaining[table]=n;
    }
  }
  if(Object.keys(remaining).length)throw new Error('Reset incompleto: '+JSON.stringify(remaining));
  if(db.pragma('foreign_key_check').length)throw new Error('foreign_key_check encontrou inconsistencias');
}
async function run({argv=process.argv.slice(2),Database=null,log=console}={}){
  const opt=argsOf(argv);
  if(opt.help){log.log(`Uso:\n  node scripts/reset-pluggy-preprod.js --db /caminho/app.db --user-id 1\n  node scripts/reset-pluggy-preprod.js --db /caminho/app.db --user-id 1 --apply --preprod --confirm RESET-PLUGGY-1 --backup /caminho/backup-pre-reset.db\n  Adicione --include-shared SOMENTE se o dry-run listar projecoes de outros usuarios.`);return {help:true};}
  if(!opt.db||!opt.userid||!Number.isSafeInteger(Number(opt.userid))||Number(opt.userid)<1)
    throw new Error('Informe --db /caminho/app.db e --user-id N');
  const userId=Number(opt.userid),dbPath=path.resolve(opt.db);
  if(!fs.existsSync(dbPath)||!fs.statSync(dbPath).isFile())throw new Error('Banco nao encontrado: '+dbPath);
  const Db=Database||require('better-sqlite3');
  const db=new Db(dbPath,{readonly:!opt.apply,fileMustExist:true});
  try{
    db.pragma('foreign_keys = ON');
    const plan=inspect(db,userId);
    log.log(JSON.stringify({mode:opt.apply?'APPLY':'DRY_RUN',userId,pluggyRows:plan.counts,
      importedPurchases:plan.activePurchases,allocations:plan.allocations,
      sharedRecipients:plan.counts.pluggy_shared_local_transactions||0,crossUser:plan.crossUser,
      localCardsPreserved:plan.localCards,manualPurchasesPreserved:plan.localManual,
      credentialsPreserved:plan.credentialsKept,linkedLocalCardsPreserved:plan.cards.map(x=>({id:x.id,name:x.name})),
      runningSyncs:plan.running,writeGuards:plan.guards},null,2));
    if(!opt.apply){log.log('SIMULACAO: nenhuma alteracao foi feita.');return {mode:'dry-run',plan};}
    if(!opt.preprod||opt.confirm!==`RESET-PLUGGY-${userId}`)
      throw new Error('Para aplicar, use --preprod --confirm RESET-PLUGGY-'+userId);
    if(plan.running||plan.guards)throw new Error('Sincronizacao em andamento: pare a aplicacao e repita o dry-run.');
    if(plan.crossUser&&!opt.includeshared)throw new Error('Existem projecoes de outros usuarios. Exige --include-shared e revisao humana.');
    if(!opt.backup)throw new Error('Informe --backup /caminho/novo-backup.db (obrigatorio).');
    const backupPath=path.resolve(opt.backup);
    if(backupPath===dbPath||fs.existsSync(backupPath)||!fs.existsSync(path.dirname(backupPath)))
      throw new Error('Backup deve ser arquivo NOVO em diretorio existente, diferente do banco original.');
    // better-sqlite3: backup() gera copia consistente mesmo com WAL.
    await db.backup(backupPath);
    fs.chmodSync(backupPath,0o600); // o backup contem credenciais criptografadas e dados pessoais
    if(!fs.existsSync(backupPath)||fs.statSync(backupPath).size<4096)throw new Error('Backup nao confirmado. Abortando.');
    const backup=new Db(backupPath,{readonly:true,fileMustExist:true});
    try{
      if(backup.pragma('integrity_check',{simple:true})!=='ok')throw new Error('Backup invalido. Abortando.');
    }finally{backup.close();}
    const originalCred=db.prepare('SELECT * FROM pluggy_credentials WHERE user_id=?').get(userId)||null;
    const result=applyReset(db,userId);
    verifyEmpty(db,userId);
    const afterCred=db.prepare('SELECT * FROM pluggy_credentials WHERE user_id=?').get(userId)||null;
    if(JSON.stringify(originalCred)!==JSON.stringify(afterCred))throw new Error('Credenciais alteradas indevidamente');
    log.log('RESET CONCLUIDO. Backup: '+backupPath);
    return {mode:'apply',result,backupPath};
  }finally{db.close();}
}
if(require.main===module){run().catch(e=>{console.error('[RESET PLUGGY] ABORTADO:',e.message);process.exitCode=1;});}
module.exports={run,argsOf,inspect,verifyEmpty};
