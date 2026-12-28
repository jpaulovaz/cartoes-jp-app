'use strict';

/**
 * Safe, deliberately fail-closed remote Item ID replacement.
 * The operational local item_id NEVER changes, so purchases, shares, installment
 * groups and bank ledger links continue to refer to the same local identity.
 * Replacement is supported only when all current remote account, bill and
 * transaction IDs survive the replacement. Cross-Item remapping needs a
 * separate, explicitly reviewed reconciliation; guessing by last4 is unsafe.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { createClientForUser } = require('./collector');
const { validateUuid } = require('./client');
const { connectionMetadata } = require('./display');

const MAX_ROWS_TO_HASH = 100000;
const MAX_ACCOUNTS_TO_VALIDATE = 200;
const TTL_MS = 5 * 60 * 1000;
const iso = () => new Date().toISOString();
const error = code => Object.assign(new Error(code), { code });
const digest = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const simple = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
const cents = n => Math.round(Number(n) * 100);
const equalId = (a,b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();
const qid = name => '"' + String(name).replaceAll('"','""') + '"';

const BLOCKER_TEXT = Object.freeze({
  SAME_ITEM: 'O novo Item ID é igual ao identificador remoto atual.',
  ITEM_CONFLICT: 'O novo Item ID já está registrado ou foi vinculado a outra conexão.',
  ITEM_NOT_READY: 'A conexão nova ainda não está atualizada e disponível na Pluggy.',
  ITEM_ID_MISMATCH: 'A Pluggy devolveu um identificador diferente do informado.',
  CONNECTOR_MISMATCH: 'A nova conexão aponta para uma instituição/conector diferente.',
  OWNER_MISMATCH: 'O titular informado pela Pluggy não corresponde ao titular anterior.',
  CLIENT_OWNER_MISMATCH: 'As conexões estão associadas a identificadores de proprietário diferentes.',
  NO_IDENTITY_EVIDENCE: 'Não há identificadores suficientes para comprovar que é a mesma conexão.',
  ACCOUNT_MISSING: 'Contas existentes não foram encontradas com os mesmos identificadores na nova conexão.',
  ACCOUNT_MISMATCH: 'O identificador coincide, mas os dados da conta não correspondem.',
  TRANSACTION_MISSING: 'Transações antigas não foram encontradas com o mesmo identificador na nova conexão.',
  TRANSACTION_DIFFERENT: 'Transações identificadas tiveram valores ou datas divergentes.',
  BILL_MISSING: 'Faturas existentes não foram encontradas com os mesmos identificadores na nova conexão.',
  ACTIVE_OPERATION: 'Existe uma consulta ou tarefa pendente para a conexão. Aguarde antes de substituir.',
  BROKEN_LOCAL_REFERENCE: 'Existem referências locais a contas não identificadas. A troca exige revisão.',
  TOO_MANY_RECORDS: 'Há registros demais para verificar com segurança nesta operação.',
  ITEM_NOT_FOUND: 'A conexão original não foi encontrada na sua conta.',
  MIGRATION_REQUIRED: 'Execute a migration do AcerttaPay antes de usar esta funcionalidade.'
});
function addBlocker(list,code,count=0){
  if(!list.some(x=>x.code===code))list.push({code,message:BLOCKER_TEXT[code]||'Não foi possível garantir a correspondência.',count});
}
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
  const entries=[];
  let total=0;
  const counts={};
  for(const {name} of tables){
    const cols=tableColumns(db,name);
    const reference=cols.has('item_id')?'item_id':cols.has('bank_item_id')?'bank_item_id':null;
    if(!reference)continue;
    const rows=rowsFor(db,name,userId,itemId,reference);
    if(!rows.length)continue;
    total+=rows.length;
    if(total>MAX_ROWS_TO_HASH)throw error('TOO_MANY_RECORDS');
    counts[name]=rows.length;
    // Sort to avoid relying on physical row order in SQLite.
    const hashedRows=rows.map(row=>digest(row)).sort();
    entries.push([name,digest(hashedRows)]);
  }
  return {sha256:digest(entries),counts,total};
}
function activeOperation(db,userId,itemId){
  const running=tableExists(db,'pluggy_sync_runs')&&!!db.prepare(`SELECT 1 FROM pluggy_sync_runs
    WHERE user_id=? AND item_id=? AND status='RUNNING' LIMIT 1`).get(userId,itemId);
  if(running)return true;
  return tableExists(db,'background_jobs')&&!!db.prepare(`SELECT 1 FROM background_jobs
    WHERE user_id=? AND scope_key=? AND status IN ('queued','running') LIMIT 1`)
    .get(userId,`pluggy:${userId}:${itemId}`);
}
function knownRefs(db,userId,itemId){
  return {
    creditAccounts:rowsFor(db,'pluggy_accounts',userId,itemId),
    bankAccounts:rowsFor(db,'pluggy_bank_accounts',userId,itemId),
    creditTx:rowsFor(db,'pluggy_transactions',userId,itemId),
    bankTx:rowsFor(db,'pluggy_bank_transactions',userId,itemId),
    bills:rowsFor(db,'pluggy_bills',userId,itemId),
    links:rowsFor(db,'pluggy_financial_links',userId,itemId)
  };
}
function compareTransaction(row,remote){
  const date=String(remote?.date||'').slice(0,10);
  return Number.isFinite(Number(remote?.amount))&&
    cents(remote.amount)===Number(row.amount_cents)&&
    (!row.transaction_date||(!!date&&String(row.transaction_date).slice(0,10)===date));
}

function createItemIdReplacementService({db,repo,clientFactory=createClientForUser,clientOptions={},backupFn=null,backupRoot=null}={}){
  if(!db||!repo)throw new Error('DB_AND_REPOSITORY_REQUIRED');
  function ensureMigration(){if(!tableColumns(db,'pluggy_items').has('remote_item_id')||!tableExists(db,'pluggy_item_id_change_history'))throw error('MIGRATION_REQUIRED');}

  async function preview(userId,localItemId,newId){
    ensureMigration();
    const localId=validateUuid(localItemId),targetId=validateUuid(newId);
    const item=repo.getItem(userId,localId);
    if(!item)throw error('ITEM_NOT_FOUND');
    const currentId=validateUuid(item.remote_item_id||localId);
    const blockers=[];
    if(targetId===currentId)addBlocker(blockers,'SAME_ITEM');
    const other=db.prepare(`SELECT 1 FROM pluggy_items WHERE item_id=? OR remote_item_id=? LIMIT 1`).get(targetId,targetId);
    if(other)addBlocker(blockers,'ITEM_CONFLICT');
    // A previously retired Item may not be silently reactivated as a new one.
    const previous=db.prepare(`SELECT 1 FROM pluggy_item_id_change_history
      WHERE new_remote_item_id=? OR previous_remote_item_id=? LIMIT 1`).get(targetId,targetId);
    if(previous)addBlocker(blockers,'ITEM_CONFLICT');
    if(activeOperation(db,userId,localId))addBlocker(blockers,'ACTIVE_OPERATION');
    const evidence=localEvidence(db,userId,localId);
    const refs=knownRefs(db,userId,localId);
    const counts={...evidence.counts,creditAccounts:refs.creditAccounts.length,bankAccounts:refs.bankAccounts.length,
      creditTransactions:refs.creditTx.length,bankTransactions:refs.bankTx.length,
      bills:refs.bills.length,financialLinks:refs.links.length};
    const empty={ok:false,blockers,counts,localEvidenceSha:evidence.sha256,remoteEvidenceSha:null,
      localItemId:localId,oldRemoteItemId:currentId,newRemoteItemId:targetId,
      accountsVerified:0,billsVerified:0,transactionsVerified:0,verifiedAt:iso()};
    if(blockers.length)return empty;
    const api=await clientFactory(repo,userId,clientOptions);
    const remote=await api.item(targetId);
    if(!equalId(remote?.id,targetId))addBlocker(blockers,'ITEM_ID_MISMATCH');
    if(String(remote?.status||'').toUpperCase()!=='UPDATED'||
      (remote?.executionStatus&&String(remote.executionStatus).toUpperCase()!=='SUCCESS'))addBlocker(blockers,'ITEM_NOT_READY');
    const remoteAccounts=(await api.allAccounts(targetId)).results;
    if(!Array.isArray(remoteAccounts)||remoteAccounts.length>MAX_ACCOUNTS_TO_VALIDATE)throw error('TOO_MANY_RECORDS');
    const remoteName=simple(remote?.connector?.name);
    const localName=simple(item.connector_name);
    if(localName&&remoteName&&localName!==remoteName)addBlocker(blockers,'CONNECTOR_MISMATCH');
    let oldRemote=null;
    try {oldRemote=await api.item(currentId);}catch(_){/* Old consent may have been revoked. */}
    if(oldRemote&&remote?.connector?.id&&oldRemote?.connector?.id&&
      String(remote.connector.id)!==String(oldRemote.connector.id))addBlocker(blockers,'CONNECTOR_MISMATCH');
    if(oldRemote?.clientUserId&&remote?.clientUserId&&
      String(oldRemote.clientUserId)!==String(remote.clientUserId))addBlocker(blockers,'CLIENT_OWNER_MISMATCH');
    const newOwner=simple(connectionMetadata(remoteAccounts).ownerName);
    const oldOwner=simple(item.owner_name);
    if(oldOwner&&newOwner&&oldOwner!==newOwner)addBlocker(blockers,'OWNER_MISMATCH');
    const remoteAccountsById=new Map(remoteAccounts.filter(a=>a?.id).map(a=>[String(a.id).toLowerCase(),a]));
    const knownAccounts=[...refs.creditAccounts.map(x=>({row:x,kind:'credit'})),...refs.bankAccounts.map(x=>({row:x,kind:'bank'}))];
    const uniqueKnownIds=new Set();
    for(const {row,kind} of knownAccounts){
      const accountId=String(row.account_id||'').toLowerCase();
      uniqueKnownIds.add(accountId);
      const next=remoteAccountsById.get(accountId);
      if(!next){addBlocker(blockers,'ACCOUNT_MISSING');continue;}
      if(kind==='credit'&&(next.type!=='CREDIT'||next.subtype!=='CREDIT_CARD'))addBlocker(blockers,'ACCOUNT_MISMATCH');
      if(kind==='bank'&&next.type==='CREDIT'&&next.subtype==='CREDIT_CARD')addBlocker(blockers,'ACCOUNT_MISMATCH');
      const oldLast4=String(row.last4||row.number_last4||'');
      const nextLast4=String(next.number||'').replace(/\D/g,'').slice(-4);
      if(oldLast4&&nextLast4&&oldLast4!==nextLast4)addBlocker(blockers,'ACCOUNT_MISMATCH');
    }
    // Every operational account link must still resolve under the new Item.
    for(const source of ['pluggy_account_links','pluggy_card_endings','pluggy_installment_groups',
      'pluggy_installment_members','pluggy_financial_links','pluggy_card_ending_shares',
      'pluggy_card_shares','pluggy_shared_financial_links','purchase_share_pluggy_rules']){
      for(const row of rowsFor(db,source,userId,localId)){
        if(row.account_id&&!remoteAccountsById.has(String(row.account_id).toLowerCase()))addBlocker(blockers,'BROKEN_LOCAL_REFERENCE');
      }
    }
    // If there is no local account to compare, old remote must still be
    // accessible and the connector identity must be explicit and equal.
    if(!knownAccounts.length&&(!oldRemote?.connector?.id||!remote?.connector?.id))addBlocker(blockers,'NO_IDENTITY_EVIDENCE');
    const requiredAccounts=new Set([
      ...refs.creditTx.map(x=>String(x.account_id).toLowerCase()),
      ...refs.bankTx.map(x=>String(x.account_id).toLowerCase()),
      ...refs.bills.map(x=>String(x.account_id).toLowerCase()),
      ...refs.links.map(x=>String(x.account_id).toLowerCase())
    ]);
    const remoteTx=new Map(),remoteBills=new Map();
    for(const accountId of requiredAccounts){
      if(!remoteAccountsById.has(accountId)){addBlocker(blockers,'ACCOUNT_MISSING');continue;}
      const transactions=await api.transactions(accountId);
      if(!Array.isArray(transactions.results))throw error('INVALID_TRANSACTIONS_RESPONSE');
      remoteTx.set(accountId,new Map(transactions.results.map(x=>[String(x.id||'').toLowerCase(),x])));
      if(refs.bills.some(x=>String(x.account_id).toLowerCase()===accountId)){
        const bills=await api.bills(accountId);
        if(!Array.isArray(bills.results))throw error('INVALID_BILLS_RESPONSE');
        remoteBills.set(accountId,new Set(bills.results.map(x=>String(x.id||'').toLowerCase())));
      }
    }
    for(const row of [...refs.creditTx,...refs.bankTx]){
      const found=remoteTx.get(String(row.account_id).toLowerCase())?.get(String(row.transaction_id).toLowerCase());
      if(!found){addBlocker(blockers,'TRANSACTION_MISSING');continue;}
      if(!compareTransaction(row,found))addBlocker(blockers,'TRANSACTION_DIFFERENT');
    }
    for(const row of refs.links){
      if(!remoteTx.get(String(row.account_id).toLowerCase())?.has(String(row.transaction_id).toLowerCase()))addBlocker(blockers,'TRANSACTION_MISSING');
    }
    for(const row of refs.bills){
      if(!remoteBills.get(String(row.account_id).toLowerCase())?.has(String(row.bill_id).toLowerCase()))addBlocker(blockers,'BILL_MISSING');
    }
    const verification={remoteId:targetId,connectorId:remote?.connector?.id||null,connectorName:remoteName,
      owner:newOwner,clientUserId:remote?.clientUserId||null,
      accountIds:remoteAccounts.map(a=>String(a.id||'').toLowerCase()).sort(),
      referencedTransactions:[...remoteTx].map(([id,tx])=>[id,[...tx.values()].map(t=>[String(t.id).toLowerCase(),t.date,cents(t.amount)]).sort()]).sort(),
      referencedBills:[...remoteBills].map(([id,ids])=>[id,[...ids].sort()]).sort()};
    return {...empty,ok:blockers.length===0,blockers,remoteEvidenceSha:digest(verification),
      remoteStatus:String(remote?.status||''),remoteExecutionStatus:String(remote?.executionStatus||''),
      remoteUpdatedAt:remote?.lastUpdatedAt||null,remoteConsentExpiresAt:remote?.consentExpiresAt||null,
      accountsVerified:knownAccounts.length,billsVerified:refs.bills.length,
      transactionsVerified:refs.creditTx.length+refs.bankTx.length};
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
    if(!fresh?.ok||fresh.blockers?.length||!expected||!backupFile)throw error('REVALIDATION_REQUIRED');
    if(fresh.localEvidenceSha!==expected.localEvidenceSha||fresh.remoteEvidenceSha!==expected.remoteEvidenceSha||
      fresh.newRemoteItemId!==expected.newRemoteItemId||fresh.oldRemoteItemId!==expected.oldRemoteItemId)throw error('PREVIEW_STALE');
    const tx=db.transaction(()=>{
      const item=repo.getItem(userId,localItemId);
      if(!item||validateUuid(item.remote_item_id||item.item_id)!==expected.oldRemoteItemId)throw error('PREVIEW_STALE');
      if(activeOperation(db,userId,localItemId))throw error('ACTIVE_OPERATION');
      if(localEvidence(db,userId,localItemId).sha256!==expected.localEvidenceSha)throw error('PREVIEW_STALE');
      const now=iso();
      const result=db.prepare(`UPDATE pluggy_items SET remote_item_id=?,remote_item_changed_at=?,
        remote_status=?,execution_status=?,consent_expires_at=?,remote_updated_at=?,
        last_error=NULL,updated_at=? WHERE user_id=? AND item_id=?
        AND COALESCE(remote_item_id,item_id)=?`).run(fresh.newRemoteItemId,now,
          fresh.remoteStatus,fresh.remoteExecutionStatus,fresh.remoteConsentExpiresAt,
          fresh.remoteUpdatedAt,now,userId,localItemId,expected.oldRemoteItemId);
      if(result.changes!==1)throw error('PREVIEW_STALE');
      db.prepare(`INSERT INTO pluggy_item_id_change_history
        (user_id,local_item_id,previous_remote_item_id,new_remote_item_id,verified_at,committed_at,
        local_evidence_sha256,remote_evidence_sha256,accounts_verified,bills_verified,transactions_verified,backup_filename)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(userId,localItemId,expected.oldRemoteItemId,
          fresh.newRemoteItemId,fresh.verifiedAt,now,fresh.localEvidenceSha,
          fresh.remoteEvidenceSha,fresh.accountsVerified,fresh.billsVerified,
          fresh.transactionsVerified,path.basename(backupFile));
      const check=db.prepare('PRAGMA quick_check(1)').get();
      if(!check||!Object.values(check).includes('ok'))throw error('SQLITE_INTEGRITY_FAILED');
      return {previousRemoteItemId:expected.oldRemoteItemId,newRemoteItemId:fresh.newRemoteItemId,
        localItemId,backupFilename:path.basename(backupFile)};
    });
    return tx();
  }
  return {preview,backup,commit,localEvidence};
}
module.exports={createItemIdReplacementService,localEvidence,activeOperation,BLOCKER_TEXT,TTL_MS};
