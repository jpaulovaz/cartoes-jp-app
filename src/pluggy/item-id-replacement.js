'use strict';

/**
 * Safe replacement of a Pluggy remote Item ID with immutable local keys.
 * A new Item can recycle the same bank/card identity while reissuing account,
 * bill and transaction IDs. Reconciliation never guesses ambiguous matches.
 * Unverified remote transactions are quarantined BEFORE another sync runs.
 */
const crypto=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const {createClientForUser}=require('./collector');
const {validateUuid}=require('./client');
const {connectionMetadata}=require('./display');
const {buildReconciliation,hash,norm}=require('./item-reconciliation-v814');

const MAX_ROWS_TO_HASH=100000,MAX_ACCOUNTS_TO_VALIDATE=200,TTL_MS=5*60*1000;
const iso=()=>new Date().toISOString();
const error=code=>Object.assign(new Error(code),{code});
const qid=name=>'"'+String(name).replaceAll('"','""')+'"';
const same=(a,b)=>String(a||'').toLowerCase()===String(b||'').toLowerCase();
const BLOCKER_TEXT=Object.freeze({
  SAME_ITEM:'O novo Item ID é igual ao identificador remoto atual.',
  ITEM_CONFLICT:'O novo Item ID já foi utilizado nesta ou em outra conexão.',
  ITEM_NOT_READY:'A conexão nova ainda não está atualizada na Pluggy.',
  ITEM_ID_MISMATCH:'A Pluggy devolveu um identificador diferente do informado.',
  CONNECTOR_MISMATCH:'A nova conexão pertence a outro conector/instituição.',
  OWNER_MISMATCH:'O titular da conexão nova é diferente do registrado.',
  CLIENT_OWNER_MISMATCH:'A Pluggy informa identificadores de proprietário diferentes.',
  NO_IDENTITY_EVIDENCE:'Não foi possível confirmar identidade, titular e contas com evidências suficientes.',
  ACCOUNT_MISSING:'Não há correspondência comprovável para todas as contas locais.',
  ACCOUNT_AMBIGUOUS:'Mais de uma conta nova pode representar a mesma conta local.',
  ACCOUNT_MISMATCH:'Uma conta com o mesmo ID apresenta dados incompatíveis.',
  BROKEN_LOCAL_REFERENCE:'Há vínculos locais com contas não identificadas. A troca exige revisão.',
  ACTIVE_OPERATION:'Há sincronização ou tarefa ativa nesta conexão.',
  TOO_MANY_RECORDS:'A consulta excede os limites de reconciliação segura.',
  ITEM_NOT_FOUND:'Esta conexão original não foi encontrada na sua conta.',
  MIGRATION_REQUIRED:'Execute npm run migrate antes de usar a substituição de Item ID.',
  UNRESOLVED_REVIEW:'Revise as transações pendentes da substituição anterior antes de iniciar outra.'
});
const add=(list,code,count=0)=>{if(!list.some(x=>x.code===code))list.push({code,message:BLOCKER_TEXT[code]||'A correspondência não foi comprovada.',count});};
function tableExists(db,name){return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);}
function tableColumns(db,name){return new Set(db.prepare(`PRAGMA table_info(${qid(name)})`).all().map(x=>x.name));}
function rowsFor(db,name,userId,itemId,itemColumn='item_id'){
  if(!tableExists(db,name))return [];
  const cols=tableColumns(db,name);
  if(!cols.has(itemColumn))return [];
  const owner=cols.has('owner_user_id')?'owner_user_id':cols.has('user_id')?'user_id':null;
  if(!owner)throw error('UNSCOPED_ITEM_REFERENCE');
  return db.prepare(`SELECT * FROM ${qid(name)} WHERE ${qid(owner)}=? AND ${qid(itemColumn)}=?`).all(userId,itemId);
}
function localEvidence(db,userId,itemId){
  const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
  const entries=[],counts={};let total=0;
  for(const {name} of tables){
    const cols=tableColumns(db,name);
    const reference=cols.has('item_id')?'item_id':cols.has('bank_item_id')?'bank_item_id':null;
    if(!reference)continue;
    const rows=rowsFor(db,name,userId,itemId,reference);
    if(!rows.length)continue;
    total+=rows.length;if(total>MAX_ROWS_TO_HASH)throw error('TOO_MANY_RECORDS');
    counts[name]=rows.length;
    entries.push([name,hash(rows.map(row=>hash(row)).sort())]);
  }
  // Alias tables use local_item_id, intentionally not the legacy item_id column.
  for(const table of ['pluggy_item_account_aliases','pluggy_item_transaction_aliases',
    'pluggy_item_bill_aliases','pluggy_item_replacement_holds','pluggy_item_replacement_legacy']){
    if(!tableExists(db,table))continue;
    const rows=rowsFor(db,table,userId,itemId,'local_item_id');
    entries.push([table,hash(rows.map(row=>hash(row)).sort())]);
    total+=rows.length;if(total>MAX_ROWS_TO_HASH)throw error('TOO_MANY_RECORDS');
  }
  return {sha256:hash(entries),counts,total};
}
function activeOperation(db,userId,itemId){
  if(tableExists(db,'pluggy_sync_runs')&&db.prepare("SELECT 1 FROM pluggy_sync_runs WHERE user_id=? AND item_id=? AND status='RUNNING' LIMIT 1").get(userId,itemId))return true;
  return tableExists(db,'background_jobs')&&!!db.prepare("SELECT 1 FROM background_jobs WHERE user_id=? AND scope_key=? AND status IN ('queued','running') LIMIT 1").get(userId,`pluggy:${userId}:${itemId}`);
}
function createItemIdReplacementService({db,repo,clientFactory=createClientForUser,clientOptions={},backupFn=null,backupRoot=null}={}){
  if(!db||!repo)throw error('DB_AND_REPOSITORY_REQUIRED');
  const ensureMigration=()=>{
    if(!tableColumns(db,'pluggy_items').has('remote_item_id')||!tableColumns(db,'pluggy_items').has('replacement_review_required')||
      !tableExists(db,'pluggy_item_id_change_history')||!tableExists(db,'pluggy_item_account_aliases')||
      !tableExists(db,'pluggy_item_replacement_legacy'))throw error('MIGRATION_REQUIRED');
  };
  async function preview(userId,localItemId,newId){
    ensureMigration();
    const localId=validateUuid(localItemId),targetId=validateUuid(newId);
    const item=repo.getItem(userId,localId);
    if(!item)throw error('ITEM_NOT_FOUND');
    const currentId=validateUuid(item.remote_item_id||localId),blockers=[];
    if(Number(item.replacement_review_required)===1)add(blockers,'UNRESOLVED_REVIEW');
    if(targetId===currentId)add(blockers,'SAME_ITEM');
    if(db.prepare('SELECT 1 FROM pluggy_items WHERE item_id=? OR remote_item_id=? LIMIT 1').get(targetId,targetId))add(blockers,'ITEM_CONFLICT');
    if(db.prepare('SELECT 1 FROM pluggy_item_id_change_history WHERE new_remote_item_id=? OR previous_remote_item_id=? LIMIT 1').get(targetId,targetId))add(blockers,'ITEM_CONFLICT');
    if(activeOperation(db,userId,localId))add(blockers,'ACTIVE_OPERATION');
    const local=localEvidence(db,userId,localId);
    const counts={...local.counts};
    const base={ok:false,blockers,counts,localEvidenceSha:local.sha256,remoteEvidenceSha:null,
      localItemId:localId,oldRemoteItemId:currentId,newRemoteItemId:targetId,
      accountsVerified:0,billsVerified:0,transactionsVerified:0,verifiedAt:iso(),
      reconciliation:null,review:null};
    if(blockers.length)return base;
    const api=await clientFactory(repo,userId,clientOptions);
    const remote=await api.item(targetId);
    if(!same(remote?.id,targetId))add(blockers,'ITEM_ID_MISMATCH');
    if(String(remote?.status||'').toUpperCase()!=='UPDATED'||
       (remote?.executionStatus&&String(remote.executionStatus).toUpperCase()!=='SUCCESS'))add(blockers,'ITEM_NOT_READY');
    if(blockers.length)return base;
    const allAccounts=await api.allAccounts(targetId);
    if(!Array.isArray(allAccounts?.results)||allAccounts.results.length>MAX_ACCOUNTS_TO_VALIDATE)throw error('TOO_MANY_RECORDS');
    const accounts=allAccounts.results,connector=norm(remote?.connector?.name),localConnector=norm(item.connector_name);
    if(!connector||!localConnector||connector!==localConnector)add(blockers,'CONNECTOR_MISMATCH');
    let oldRemote=null;
    try{oldRemote=await api.item(currentId);}catch(_){/* deleted consent cannot be queried */}
    if(oldRemote?.connector?.id&&remote?.connector?.id&&String(oldRemote.connector.id)!==String(remote.connector.id))add(blockers,'CONNECTOR_MISMATCH');
    if(oldRemote?.clientUserId&&remote?.clientUserId&&String(oldRemote.clientUserId)!==String(remote.clientUserId))add(blockers,'CLIENT_OWNER_MISMATCH');
    const owner=norm(connectionMetadata(accounts).ownerName),oldOwner=norm(item.owner_name);
    if(oldOwner&&owner&&owner!==oldOwner)add(blockers,'OWNER_MISMATCH');
    if(blockers.length)return base;
    const plan=await buildReconciliation(db,userId,localId,accounts,api,
      {connectorName:connector,ownerName:oldOwner,remoteOwnerName:owner});
    if(!plan.ok){add(blockers,plan.error||'NO_IDENTITY_EVIDENCE',plan.broken?.length||0);return base;}
    const evidence=hash({remoteId:targetId,connector,owner,connectorId:remote?.connector?.id||null,
      clientUserId:remote?.clientUserId||null,planSha:plan.sha256});
    const review={accountsMapped:plan.accountAliases.length,transactionsMapped:plan.transactionAliases.length,
      billsMapped:plan.billAliases.length,quarantined:plan.holds.length,
      unmatchedHistorical:plan.unmatchedOld,unmatchedHistoricalBills:plan.unmatchedBills,
      autoSyncWillRemainPaused:true,bankAccountsNeedReactivation:plan.accountAliases.filter(a=>a.kind==='bank').length};
    return {...base,ok:true,remoteEvidenceSha:evidence,remoteStatus:String(remote.status),
      remoteExecutionStatus:String(remote.executionStatus||''),remoteUpdatedAt:remote.lastUpdatedAt||null,
      remoteConsentExpiresAt:remote.consentExpiresAt||null,
      accountsVerified:plan.accountsVerified,billsVerified:plan.billsVerified,
      transactionsVerified:plan.transactionsVerified,reconciliation:plan,review};
  }
  async function backup(userId,localItemId){
    const root=path.resolve(backupRoot||path.join(process.cwd(),'data','backups','pluggy-item-replacement'));
    fs.mkdirSync(root,{recursive:true,mode:0o700});
    if(fs.lstatSync(root).isSymbolicLink())throw error('UNSAFE_BACKUP_PATH');
    fs.chmodSync(root,0o700);
    const filename=`item-change-u${Number(userId)}-${String(localItemId).slice(0,8)}-${Date.now()}-${crypto.randomBytes(5).toString('hex')}.sqlite`;
    const file=path.join(root,filename);
    if(backupFn)await backupFn(file);
    else if(typeof db.backup==='function')await db.backup(file);
    else throw error('BACKUP_NOT_AVAILABLE');
    fs.chmodSync(file,0o600);
    if(fs.statSync(file).size<=0)throw error('BACKUP_EMPTY');
    return {path:file,filename};
  }
  function commit(userId,localItemId,fresh,expected,backupFile){
    ensureMigration();
    if(!fresh?.ok||fresh.blockers?.length||!fresh.reconciliation?.ok||!expected||!backupFile)throw error('REVALIDATION_REQUIRED');
    for(const field of ['localEvidenceSha','remoteEvidenceSha','newRemoteItemId','oldRemoteItemId']){
      if(fresh[field]!==expected[field])throw error('PREVIEW_STALE');
    }
    const tx=db.transaction(()=>{
      const item=repo.getItem(userId,localItemId);
      if(!item||validateUuid(item.remote_item_id||item.item_id)!==expected.oldRemoteItemId)throw error('PREVIEW_STALE');
      if(activeOperation(db,userId,localItemId)||localEvidence(db,userId,localItemId).sha256!==expected.localEvidenceSha)throw error('PREVIEW_STALE');
      const now=iso(),plan=fresh.reconciliation;
      const updated=db.prepare(`UPDATE pluggy_items SET remote_item_id=?,remote_item_changed_at=?,
        remote_status=?,execution_status=?,consent_expires_at=?,remote_updated_at=?,
        auto_sync_enabled=0,next_sync_at=NULL,replacement_review_required=?,
        last_checked_at=?,last_error=NULL,updated_at=?
        WHERE user_id=? AND item_id=? AND COALESCE(remote_item_id,item_id)=?`)
        .run(fresh.newRemoteItemId,now,fresh.remoteStatus,fresh.remoteExecutionStatus,
          fresh.remoteConsentExpiresAt,fresh.remoteUpdatedAt,
          plan.holds.length?1:0,
          now,now,userId,localItemId,expected.oldRemoteItemId);
      if(updated.changes!==1)throw error('PREVIEW_STALE');
      const h=db.prepare(`INSERT INTO pluggy_item_id_change_history
        (user_id,local_item_id,previous_remote_item_id,new_remote_item_id,verified_at,committed_at,
        local_evidence_sha256,remote_evidence_sha256,accounts_verified,bills_verified,transactions_verified,backup_filename)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(userId,localItemId,fresh.oldRemoteItemId,
          fresh.newRemoteItemId,fresh.verifiedAt,now,fresh.localEvidenceSha,
          fresh.remoteEvidenceSha,fresh.accountsVerified,fresh.billsVerified,
          fresh.transactionsVerified,path.basename(backupFile));
      const historyId=Number(h.lastInsertRowid);
      const insertAccount=db.prepare(`INSERT INTO pluggy_item_account_aliases
        (user_id,local_item_id,remote_account_id,local_account_id,kind,change_history_id,created_at) VALUES (?,?,?,?,?,?,?)`);
      for(const a of plan.accountAliases){
        const existed=db.prepare(`SELECT local_account_id,kind FROM pluggy_item_account_aliases
          WHERE user_id=? AND local_item_id=? AND remote_account_id=?`).get(userId,localItemId,a.remoteAccountId);
        if(existed){if(existed.local_account_id!==a.localAccountId||existed.kind!==a.kind)throw error('ALIAS_CONFLICT');continue;}
        insertAccount.run(userId,localItemId,a.remoteAccountId,a.localAccountId,a.kind,historyId,now);
      }
      const insertTx=db.prepare(`INSERT INTO pluggy_item_transaction_aliases
        (user_id,local_item_id,remote_account_id,remote_transaction_id,local_account_id,local_transaction_id,kind,change_history_id,created_at)
        VALUES (?,?,?,?,?,?,?,?,?)`);
      for(const a of plan.transactionAliases){
        const existed=db.prepare(`SELECT local_account_id,local_transaction_id,kind FROM pluggy_item_transaction_aliases
          WHERE user_id=? AND local_item_id=? AND remote_account_id=? AND remote_transaction_id=?`)
          .get(userId,localItemId,a.remoteAccountId,a.remoteTransactionId);
        if(existed){if(existed.local_account_id!==a.localAccountId||existed.local_transaction_id!==a.localTransactionId||existed.kind!==a.kind)throw error('ALIAS_CONFLICT');continue;}
        insertTx.run(userId,localItemId,a.remoteAccountId,a.remoteTransactionId,
          a.localAccountId,a.localTransactionId,a.kind,historyId,now);
      }
      const insertBill=db.prepare(`INSERT INTO pluggy_item_bill_aliases
        (user_id,local_item_id,remote_account_id,remote_bill_id,local_account_id,local_bill_id,change_history_id,created_at)
        VALUES (?,?,?,?,?,?,?,?)`);
      for(const a of plan.billAliases){
        const existed=db.prepare(`SELECT local_account_id,local_bill_id FROM pluggy_item_bill_aliases
          WHERE user_id=? AND local_item_id=? AND remote_account_id=? AND remote_bill_id=?`)
          .get(userId,localItemId,a.remoteAccountId,a.remoteBillId);
        if(existed){if(existed.local_account_id!==a.localAccountId||existed.local_bill_id!==a.localBillId)throw error('ALIAS_CONFLICT');continue;}
        insertBill.run(userId,localItemId,a.remoteAccountId,a.remoteBillId,
          a.localAccountId,a.localBillId,historyId,now);
      }
      const insertHold=db.prepare(`INSERT INTO pluggy_item_replacement_holds
        (user_id,local_item_id,remote_account_id,remote_transaction_id,kind,reason,change_history_id,created_at,
         transaction_date,amount_cents,description,status)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`);
      for(const hld of plan.holds){
        const existingAlias=db.prepare(`SELECT 1 FROM pluggy_item_transaction_aliases WHERE user_id=? AND local_item_id=?
          AND remote_account_id=? AND remote_transaction_id=?`).get(userId,localItemId,hld.remoteAccountId,hld.remoteTransactionId);
        if(existingAlias)throw error('ALIAS_CONFLICT');
        const existing=db.prepare(`SELECT kind,transaction_date,amount_cents,description FROM pluggy_item_replacement_holds
          WHERE user_id=? AND local_item_id=? AND remote_account_id=? AND remote_transaction_id=?`)
          .get(userId,localItemId,hld.remoteAccountId,hld.remoteTransactionId);
        if(existing){
          if(existing.kind!==hld.kind||existing.transaction_date!==hld.transactionDate||
            existing.amount_cents!==hld.amountCents||existing.description!==hld.description)throw error('ALIAS_CONFLICT');
          continue; // Previous explicit review remains valid for the same remote record.
        }
        insertHold.run(userId,localItemId,hld.remoteAccountId,hld.remoteTransactionId,
          hld.kind,hld.reason,historyId,now,hld.transactionDate,hld.amountCents,hld.description,hld.status);
      }
      db.prepare('UPDATE pluggy_items SET replacement_review_required=(SELECT CASE WHEN COUNT(*)>0 THEN 1 ELSE 0 END FROM pluggy_item_replacement_holds WHERE user_id=? AND local_item_id=? AND reviewed_at IS NULL) WHERE user_id=? AND item_id=?')
        .run(userId,localItemId,userId,localItemId);
      const insertLegacy=db.prepare(`INSERT OR IGNORE INTO pluggy_item_replacement_legacy
        (user_id,local_item_id,local_account_id,local_record_id,kind,change_history_id,created_at)
        VALUES (?,?,?,?,?,?,?)`);
      for(const l of plan.legacy)insertLegacy.run(userId,localItemId,l.localAccountId,l.localRecordId,l.kind,historyId,now);
      // A previously deleted remote Item may have disabled bank account discovery.
      // Restore *presence*, not the user's former consent to auto-sync the account.
      for(const a of plan.accountAliases.filter(x=>x.kind==='bank')){
        if(tableExists(db,'pluggy_bank_accounts'))db.prepare(`UPDATE pluggy_bank_accounts SET remote_present=1,updated_at=?
          WHERE user_id=? AND item_id=? AND account_id=?`).run(now,userId,localItemId,a.localAccountId);
      }
      const integrity=db.prepare('PRAGMA quick_check(1)').get();
      if(!integrity||!Object.values(integrity).includes('ok'))throw error('SQLITE_INTEGRITY_FAILED');
      return {localItemId,previousRemoteItemId:expected.oldRemoteItemId,newRemoteItemId:fresh.newRemoteItemId,
        backupFilename:path.basename(backupFile),historyId,review:fresh.review,autoSyncEnabled:false};
    });
    // BEGIN IMMEDIATE obtains the SQLite WAL writer reservation before the
    // first read. A DEFERRED transaction reads a snapshot during localEvidence()
    // and can fail with SQLITE_BUSY_SNAPSHOT if another connection writes
    // before our first UPDATE. Never retry a stale snapshot implicitly.
    return tx.immediate();
  }
  return {preview,backup,commit,localEvidence};
}
module.exports={createItemIdReplacementService,localEvidence,activeOperation,BLOCKER_TEXT,TTL_MS};
