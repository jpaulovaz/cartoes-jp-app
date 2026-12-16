'use strict';
/** Explicit, user-scoped laboratory reset. No app_settings, people or credentials changes. */
const TABLES=[
  'pluggy_category_mappings','pluggy_installment_rules','pluggy_installment_members','pluggy_installment_groups','pluggy_overwrite_audit',
  'pluggy_financial_write_guards','pluggy_audit_events','pluggy_reconciliation_queue','pluggy_seen_transactions','pluggy_remote_absences',
  'pluggy_financial_links','pluggy_review_decisions','pluggy_import_baseline',
  'pluggy_import_policies','pluggy_card_endings','pluggy_account_links',
  'pluggy_transactions','pluggy_bills','pluggy_accounts','pluggy_sync_runs','pluggy_items'
];
const q=(name)=>`"${String(name).replaceAll('"','""')}"`;
function requireUser(db,id){
  if(!Number.isSafeInteger(id)||id<1||!db.prepare('SELECT 1 FROM users WHERE id=?').get(id))throw new Error('USER_ID_INVALID');
}
function listColumns(db,table){return db.prepare(`PRAGMA table_info(${q(table)})`).all().map(x=>x.name);}
function linkedTransactions(db,id){
  return db.prepare(`SELECT l.*, t.user_id AS transaction_user_id,t.raw_json AS transaction_raw_json,
    t.card_id AS transaction_card_id
    FROM pluggy_financial_links l LEFT JOIN transactions t ON t.id=l.local_txn_id
    WHERE l.user_id=? AND l.state='active' ORDER BY l.local_txn_id`).all(id);
}
function inspectDependencies(db,id,linked,cardIds,personIds=[]){
  const activeIds=new Set(linked.map(x=>Number(x.local_txn_id)));
  for(const x of linked){
    if(x.transaction_user_id!==id)throw new Error('BROKEN_LINK_LOCAL_TXN: '+x.local_txn_id);
    let raw;try{raw=JSON.parse(x.transaction_raw_json||'');}catch(_){throw new Error('SOURCE_MARKER_INVALID: '+x.local_txn_id);}
    if(raw.pluggy!==true||raw.itemId!==x.item_id||raw.accountId!==x.account_id||raw.transactionId!==x.transaction_id){
      throw new Error('SOURCE_MARKER_MISMATCH: '+x.local_txn_id);
    }
  }
  // Bank-origin purchase without ledger must never be deleted blindly.
  const userTx=db.prepare('SELECT id,raw_json FROM transactions WHERE user_id=? AND raw_json IS NOT NULL').all(id);
  for(const tx of userTx){
    let raw;try{raw=JSON.parse(tx.raw_json);}catch(_){continue;}
    if(raw?.pluggy===true&&!activeIds.has(Number(tx.id)))throw new Error('ORPHANED_BANK_PURCHASE: '+tx.id);
  }
  // O reset não pode deixar projeções do novo compartilhamento local órfãs.
  if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='local_card_share_entries'").get()){
    const count=Number(db.prepare(`SELECT COUNT(*) AS n FROM local_card_share_entries e
      JOIN local_card_shares s ON s.id=e.share_id
      WHERE s.owner_user_id=? AND e.state<>'removed' AND e.owner_txn_id IN
        (SELECT local_txn_id FROM pluggy_financial_links WHERE user_id=? AND state='active')`).get(id,id).n);
    if(count)throw new Error('LOCAL_CARD_SHARE_DEPENDENCY: encerre/revise '+count+' compartilhamento(s) antes do reset');
  }
  const blockers=[];
  const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(x=>x.name);
  for(const name of tables){
    if(['transactions','allocations','pluggy_financial_links'].includes(name)||name.startsWith('pluggy_'))continue;
    const cols=listColumns(db,name);
    for(const col of cols){
      if(!['transaction_id','txn_id','parent_txn_id'].includes(col))continue;
      const n=Number(db.prepare(`SELECT COUNT(*) AS n FROM ${q(name)} WHERE ${q(col)} IN
        (SELECT local_txn_id FROM pluggy_financial_links WHERE user_id=? AND state='active')`).get(id).n);
      if(n)blockers.push(`${name}.${col}: ${n} referencia(s) a transacoes Pluggy`);
    }
  }
  // Cards may have been linked to pre-existing AcerttaPay cards. NEVER infer origin.
  const linkedCards=db.prepare(`SELECT DISTINCT c.id,c.name,c.user_id FROM cards c
    JOIN pluggy_account_links l ON l.card_id=c.id AND l.user_id=c.user_id
    WHERE l.user_id=? ORDER BY c.id`).all(id);
  const candidates=[];
  for(const card of linkedCards){
    const deps=[];
    for(const name of tables){
      if(name==='pluggy_account_links')continue; // removed during reset
      const cols=listColumns(db,name);
      if(!cols.includes('card_id'))continue;
      const query=name==='transactions'
        ?`SELECT COUNT(*) AS n FROM transactions WHERE card_id=? AND id NOT IN
           (SELECT local_txn_id FROM pluggy_financial_links WHERE user_id=? AND state='active')`
        :`SELECT COUNT(*) AS n FROM ${q(name)} WHERE card_id=?`;
      const n=Number((name==='transactions'?db.prepare(query).get(card.id,id):db.prepare(query).get(card.id)).n);
      if(n)deps.push(`${name}: ${n}`);
    }
    candidates.push({id:card.id,name:card.name,blockers:deps});
  }
  const unique=[...new Set(cardIds)];
  for(const cardId of unique){
    const card=candidates.find(x=>x.id===cardId);
    if(!card)throw new Error('CARD_NOT_LINKED_TO_USER: '+cardId);
    if(card.blockers.length)throw new Error('CARD_HAS_OTHER_REFERENCES: '+cardId+' ('+card.blockers.join('; ')+')');
  }
  const linkedPeople=db.prepare(`SELECT DISTINCT p.id,p.name,p.is_owner,p.user_id FROM people p
    JOIN pluggy_card_endings e ON e.person_id=p.id AND e.user_id=p.user_id
    WHERE e.user_id=? ORDER BY p.id`).all(id);
  const people=[];
  for(const person of linkedPeople){
    const deps=[];
    if(person.is_owner)deps.push('Pessoa titular (is_owner=1)');
    for(const name of tables){
      if(name==='pluggy_card_endings')continue;
      const cols=listColumns(db,name);
      for(const col of cols.filter(x=>x==='person_id'||x.endsWith('_person_id'))){
        const query=name==='allocations'
          ?`SELECT COUNT(*) AS n FROM allocations WHERE ${q(col)}=? AND transaction_id NOT IN
             (SELECT local_txn_id FROM pluggy_financial_links WHERE user_id=? AND state='active')`
          :`SELECT COUNT(*) AS n FROM ${q(name)} WHERE ${q(col)}=?`;
        const n=Number((name==='allocations'?db.prepare(query).get(person.id,id):db.prepare(query).get(person.id)).n);
        if(n)deps.push(`${name}.${col}: ${n}`);
      }
    }
    people.push({id:person.id,name:person.name,blockers:deps});
  }
  const uniquePersons=[...new Set(personIds)];
  for(const personId of uniquePersons){
    const person=people.find(x=>x.id===personId);
    if(!person)throw new Error('PERSON_NOT_LINKED_TO_USER: '+personId);
    if(person.blockers.length)throw new Error('PERSON_HAS_OTHER_REFERENCES: '+personId+' ('+person.blockers.join('; ')+')');
  }
  if(blockers.length)throw new Error('OTHER_REFERENCES_TO_BANK_PURCHASES: '+blockers.join('; '));
  return {activeIds:[...activeIds],cards:candidates,deleteCardIds:unique,people,deletePersonIds:uniquePersons};
}
function planReset(db,userId,{deleteCardIds=[],deletePersonIds=[]}={}){
  requireUser(db,userId);
  const existingTables=TABLES.filter(table=>db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table));
  for(const table of ['pluggy_financial_links','pluggy_review_decisions','pluggy_import_baseline','pluggy_import_policies','pluggy_card_endings','pluggy_account_links','pluggy_transactions','pluggy_bills','pluggy_accounts','pluggy_sync_runs','pluggy_items']){
    if(!existingTables.includes(table))throw new Error('MISSING_TABLE: '+table);
  }
  const counts=Object.fromEntries(existingTables.map(t=>[t,Number(db.prepare(`SELECT COUNT(*) AS n FROM ${q(t)} WHERE user_id=?`).get(userId).n)]));
  if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_card_shares'").get()) {
    counts.pluggy_card_shares=Number(db.prepare('SELECT COUNT(*) AS n FROM pluggy_card_shares WHERE owner_user_id=? OR recipient_user_id=?').get(userId,userId).n);
    counts.pluggy_share_baseline=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_share_baseline'").get()
      ? Number(db.prepare('SELECT COUNT(*) AS n FROM pluggy_share_baseline WHERE share_id IN (SELECT id FROM pluggy_card_shares WHERE owner_user_id=? OR recipient_user_id=?)').get(userId,userId).n) : 0;
  }
  if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_card_ending_shares'").get()) {
    counts.pluggy_card_ending_shares=Number(db.prepare('SELECT COUNT(*) AS n FROM pluggy_card_ending_shares WHERE owner_user_id=? OR recipient_user_id=?').get(userId,userId).n);
    counts.pluggy_ending_share_baseline=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_ending_share_baseline'").get()
      ? Number(db.prepare('SELECT COUNT(*) AS n FROM pluggy_ending_share_baseline WHERE share_id IN (SELECT id FROM pluggy_card_ending_shares WHERE owner_user_id=? OR recipient_user_id=?)').get(userId,userId).n) : 0;
  }
  if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_shared_financial_links'").get()) {
    counts.pluggy_shared_financial_links=Number(db.prepare(`SELECT COUNT(*) AS n FROM pluggy_shared_financial_links
      WHERE owner_user_id=? OR recipient_user_id=? OR share_id IN (
        SELECT id FROM pluggy_card_ending_shares WHERE owner_user_id=? OR recipient_user_id=?
      )`).get(userId,userId,userId,userId).n);
    counts.pluggy_shared_local_transactions=Number(db.prepare(`SELECT COUNT(*) AS n FROM pluggy_shared_financial_links
      WHERE state='active' AND recipient_local_txn_id IS NOT NULL AND (owner_user_id=? OR recipient_user_id=? OR share_id IN (
        SELECT id FROM pluggy_card_ending_shares WHERE owner_user_id=? OR recipient_user_id=?
      ))`).get(userId,userId,userId,userId).n);
  }
  if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_duplicate_cases'").get()) {
    counts.pluggy_duplicate_cases=Number(db.prepare('SELECT COUNT(*) AS n FROM pluggy_duplicate_cases WHERE viewer_user_id=? OR owner_user_id=?').get(userId,userId).n);
  }
  if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='notifications'").get()) {
    counts.pluggy_notifications=Number(db.prepare(`SELECT COUNT(*) AS n FROM notifications WHERE user_id=? AND (
      type LIKE 'pluggy_%' OR related_type LIKE 'pluggy_%' OR related_type IN ('pluggy_item','pluggy_share','pluggy_duplicate_case'))`).get(userId).n);
  }
  const financial=linkedTransactions(db,userId);
  const inspected=inspectDependencies(db,userId,financial,deleteCardIds,deletePersonIds);
  const credential=db.prepare('SELECT client_id,encrypted_secret,enabled FROM pluggy_credentials WHERE user_id=?').get(userId)||null;
  const allocCount=Number(db.prepare(`SELECT COUNT(*) AS n FROM allocations WHERE user_id=? AND transaction_id IN
    (SELECT local_txn_id FROM pluggy_financial_links WHERE user_id=? AND state='active')`).get(userId,userId).n);
  return {userId,counts,activePurchases:financial.length,allocations:allocCount,
    credentialsKept:!!credential,cards:inspected.cards,deleteCardIds:inspected.deleteCardIds,
    people:inspected.people,deletePersonIds:inspected.deletePersonIds};
}
function applyReset(db,userId,{deleteCardIds=[],deletePersonIds=[]}={}){
  const plan=planReset(db,userId,{deleteCardIds,deletePersonIds});
  const localIds=linkedTransactions(db,userId).map(x=>Number(x.local_txn_id));
  const originalCred=db.prepare('SELECT * FROM pluggy_credentials WHERE user_id=?').get(userId)||null;
  return db.transaction(()=>{
    const stamp=new Date().toISOString();
    // Unlink inside the atomic transaction so the L4 bank transaction delete
    // trigger does not fire. Never touch transactions outside these IDs.
    db.prepare(`UPDATE pluggy_financial_links SET state='user_deleted',local_txn_id=NULL,
      deleted_at=?,updated_at=? WHERE user_id=? AND state='active'`).run(stamp,stamp,userId);
    const removeAlloc=db.prepare('DELETE FROM allocations WHERE user_id=? AND transaction_id=?');
    const removeTxn=db.prepare('DELETE FROM transactions WHERE user_id=? AND id=?');
    if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='local_card_share_entries'").get()){
      // Somente entradas inativas, pois dependências ativas foram bloqueadas no dry-run.
      db.prepare(`DELETE FROM local_card_share_entries WHERE state<>'active' AND share_id IN
        (SELECT id FROM local_card_shares WHERE owner_user_id=?) AND owner_txn_id IN
        (SELECT local_txn_id FROM pluggy_financial_links WHERE user_id=? AND state='user_deleted' AND deleted_at=?)`)
        .run(userId,userId,stamp);
    }
    for(const localId of localIds){
      removeAlloc.run(userId,localId);
      if(removeTxn.run(userId,localId).changes!==1)throw new Error('LOCAL_PURCHASE_DELETE_FAILED: '+localId);
    }
    const shareIds=[];
    if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_shared_financial_links'").get() &&
       db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_card_ending_shares'").get()) {
      const sharedLinks=db.prepare(`SELECT * FROM pluggy_shared_financial_links
        WHERE owner_user_id=? OR recipient_user_id=? OR share_id IN (
          SELECT id FROM pluggy_card_ending_shares WHERE owner_user_id=? OR recipient_user_id=?
        ) ORDER BY id`).all(userId,userId,userId,userId);
      for(const link of sharedLinks){
        if(link.recipient_local_txn_id){
          removeAlloc.run(link.recipient_user_id,link.recipient_local_txn_id);
          removeTxn.run(link.recipient_user_id,link.recipient_local_txn_id);
        }
      }
      db.prepare(`DELETE FROM pluggy_shared_financial_links
        WHERE owner_user_id=? OR recipient_user_id=? OR share_id IN (
          SELECT id FROM pluggy_card_ending_shares WHERE owner_user_id=? OR recipient_user_id=?
        )`).run(userId,userId,userId,userId);
    }
    if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_card_ending_shares'").get()) {
      for(const row of db.prepare('SELECT id FROM pluggy_card_ending_shares WHERE owner_user_id=? OR recipient_user_id=?').all(userId,userId))shareIds.push(Number(row.id));
      if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_ending_share_baseline'").get()) {
        db.prepare('DELETE FROM pluggy_ending_share_baseline WHERE share_id IN (SELECT id FROM pluggy_card_ending_shares WHERE owner_user_id=? OR recipient_user_id=?)').run(userId,userId);
      }
      db.prepare('DELETE FROM pluggy_card_ending_shares WHERE owner_user_id=? OR recipient_user_id=?').run(userId,userId);
    }
    if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_card_shares'").get()) {
      for(const row of db.prepare('SELECT id FROM pluggy_card_shares WHERE owner_user_id=? OR recipient_user_id=?').all(userId,userId))shareIds.push(Number(row.id));
      if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_share_baseline'").get()) {
        db.prepare('DELETE FROM pluggy_share_baseline WHERE share_id IN (SELECT id FROM pluggy_card_shares WHERE owner_user_id=? OR recipient_user_id=?)').run(userId,userId);
      }
      db.prepare('DELETE FROM pluggy_card_shares WHERE owner_user_id=? OR recipient_user_id=?').run(userId,userId);
    }
    if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_duplicate_cases'").get()) {
      db.prepare('DELETE FROM pluggy_duplicate_cases WHERE viewer_user_id=? OR owner_user_id=?').run(userId,userId);
    }
    if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='notifications'").get()) {
      if(shareIds.length){
        const marks=shareIds.map(()=>'?').join(',');
        db.prepare(`DELETE FROM notifications WHERE related_type='pluggy_share' AND related_id IN (${marks})`).run(...shareIds);
      }
      db.prepare(`DELETE FROM notifications WHERE user_id=? AND (
        type LIKE 'pluggy_%' OR related_type LIKE 'pluggy_%' OR related_type IN ('pluggy_item','pluggy_share','pluggy_duplicate_case'))`).run(userId);
    }
    for(const table of TABLES){ if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table)) db.prepare(`DELETE FROM ${q(table)} WHERE user_id=?`).run(userId); }
    for(const personId of plan.deletePersonIds){
      if(db.prepare('DELETE FROM people WHERE id=? AND user_id=?').run(personId,userId).changes!==1)
        throw new Error('PERSON_DELETE_FAILED: '+personId);
    }
    for(const cardId of plan.deleteCardIds){
      if(db.prepare('DELETE FROM cards WHERE id=? AND user_id=?').run(cardId,userId).changes!==1)
        throw new Error('CARD_DELETE_FAILED: '+cardId);
    }
    // Postcondicoes ainda dentro da transacao: qualquer registro Pluggy remanescente
    // reverte TODA a limpeza, em vez de descobrir o erro depois do COMMIT.
    for(const table of TABLES){
      if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table) &&
         db.prepare(`SELECT 1 FROM ${q(table)} WHERE user_id=? LIMIT 1`).get(userId))
        throw new Error('RESET_REMAINING_PLUGGY_ROWS: '+table);
    }
    for(const table of ['pluggy_card_ending_shares','pluggy_card_shares','pluggy_shared_financial_links']){
      if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table) &&
         db.prepare(`SELECT 1 FROM ${q(table)} WHERE owner_user_id=? OR recipient_user_id=? LIMIT 1`).get(userId,userId))
        throw new Error('RESET_REMAINING_SHARED_ROWS: '+table);
    }
    if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_duplicate_cases'").get() &&
       db.prepare('SELECT 1 FROM pluggy_duplicate_cases WHERE owner_user_id=? OR viewer_user_id=? LIMIT 1').get(userId,userId))
      throw new Error('RESET_REMAINING_DUPLICATE_CASES');
    const after=db.prepare('SELECT * FROM pluggy_credentials WHERE user_id=?').get(userId)||null;
    if(JSON.stringify(originalCred)!==JSON.stringify(after))throw new Error('CREDENTIALS_CHANGED');
    const issue=db.prepare('PRAGMA foreign_key_check').all();
    if(issue.length)throw new Error('FOREIGN_KEY_ISSUE');
    return {...plan,deletedLocalIds:localIds};
  })();
}
module.exports={TABLES,planReset,inspectDependencies,applyReset};
