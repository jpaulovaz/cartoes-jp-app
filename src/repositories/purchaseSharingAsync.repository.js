'use strict';

// E08-I - Compartilhamento transacional MariaDB (somente laboratorio, nao ligado ao runtime).
// Os dois usuarios compartilham UMA transacao e UMA conexao. SQL fica no repository.
const { assertPersistenceContract } = require('../persistence/contracts');
const { requireAsyncTransactionSupport } = require('../persistence/transactionPolicy');

function id(value) {
  if (!/^[1-9][0-9]*$/.test(String(value)) || !Number.isSafeInteger(Number(value)))
    throw new Error('SHARING_INVALID_ID');
  return Number(value);
}
function exactCents(value) {
  if (typeof value === 'number' && !Number.isSafeInteger(value)) throw new Error('SHARING_UNSAFE_CENTS');
  const s = String(value);
  if (!/^-?(0|[1-9][0-9]*)$/.test(s) || !Number.isSafeInteger(Number(s))) throw new Error('SHARING_UNSAFE_CENTS');
  return Number(s);
}
function createPurchaseSharingAsyncRepository({ persistence } = {}) {
  const db = assertPersistenceContract(persistence);
  if (db.engine !== 'mariadb') throw new Error('SHARING_MARIADB_ONLY');
  requireAsyncTransactionSupport(db);

  const scope = tx => {
    const one = (q, p=[]) => tx.queryOne(q,p);
    const all = (q, p=[]) => tx.queryAll(q,p);
    const exec = (q, p=[]) => tx.execute(q,p);
    const put = async(q,p) => {
      const out = await exec(q,p);
      if (Number(out.changes)!==1 || out.lastInsertRowid==null) throw new Error('SHARING_INSERT_FAILED');
      return id(out.lastInsertRowid);
    };
    return Object.freeze({
      user: uid => one("SELECT id,name FROM users WHERE id=? AND COALESCE(status,'active')<>'deleted'",[uid]),
      source: (owner,txn) => one(`SELECT t.id,t.user_id,t.card_id,t.txn_date,t.description,
          CAST(t.amount_cents AS CHAR) AS amount_cents,t.due_month,t.due_year,t.import_id,
          t.recurring_rule_id,t.parent_txn_id,t.purchase_category_id,t.created_at,c.name AS card_name,
          c.last4 AS owner_card_last4,c.due_day AS owner_card_due_day,
          c.holiday_scope AS owner_card_holiday_scope,COALESCE(c.active,1) AS card_active
        FROM transactions t JOIN cards c ON c.id=t.card_id AND c.user_id=t.user_id
        WHERE t.user_id=? AND t.id=?`,[owner,txn]),
      allocation: (owner,txn,recipient) => one(`SELECT a.person_id,CAST(a.share_cents AS CHAR) AS share_cents,
          p.active AS person_active,p.status AS person_status,pal.linked_user_id
        FROM allocations a JOIN people p ON p.id=a.person_id AND p.user_id=a.user_id
        JOIN person_app_links pal ON pal.owner_user_id=a.user_id AND pal.person_id=a.person_id
        WHERE a.user_id=? AND a.transaction_id=? AND pal.linked_user_id=?`,[owner,txn,recipient]),
      effectiveFrom: () => one("SELECT `value` FROM app_settings WHERE `key`=?", ["purchase_sharing_effective_from"]),
      activeFriend: (u,v) => {
        // Columns from E04-C are BIGINT, even for small user IDs.
        // Math.min/Math.max reject BigInt; only safe, positive identifiers
        // are converted before ordering. Never narrow money/cent values.
        const a=id(u), b=id(v);
        return one(`SELECT id FROM friendships WHERE user_low_id=? AND user_high_id=? AND status='active'`,
          [Math.min(a,b),Math.max(a,b)]);
      },
      isClosed: (user,month,year) => one('SELECT 1 AS locked FROM closed_months WHERE user_id=? AND month=? AND year=?',[user,month,year]),
      localCardShare: (owner,card) => one('SELECT id FROM local_card_shares WHERE owner_user_id=? AND local_card_id=?',[owner,card]),
      importedFinancialLink: (owner,txn) => one(`SELECT local_txn_id FROM pluggy_financial_links WHERE user_id=? AND local_txn_id=? LIMIT 1`,[owner,txn]),
      financialGuard: (owner,txn) => one(`SELECT local_txn_id FROM pluggy_financial_write_guards WHERE user_id=? AND local_txn_id=? LIMIT 1`,[owner,txn]),
      receivedFromAnother: (owner,txn) => one(`SELECT id FROM purchase_share_projections WHERE recipient_user_id=? AND recipient_txn_id=? LIMIT 1`,[owner,txn]),
      existingProjection: (owner,txn,recipient) => one(`SELECT * FROM purchase_share_projections WHERE owner_user_id=? AND owner_txn_id=? AND recipient_user_id=?`,[owner,txn,recipient]),
      byProjectionId: projectionId => one('SELECT * FROM purchase_share_projections WHERE id=?',[projectionId]),
      hasAnyFutureBlock: (owner,recipient) => one(`SELECT id FROM purchase_share_future_blocks
        WHERE owner_user_id=? AND recipient_user_id=? AND state IN ('contested','rejected','resend_pending','resend_rejected','accepted') LIMIT 1`,[owner,recipient]),
      sameSourceProjection: (owner,txn) => all('SELECT id,recipient_user_id FROM purchase_share_projections WHERE owner_user_id=? AND owner_txn_id=?',[owner,txn]),
      hasChild: (owner,txn) => one('SELECT id FROM transactions WHERE user_id=? AND parent_txn_id=? LIMIT 1',[owner,txn]),
      family: (owner,root) => all(`SELECT t.id,t.user_id,t.card_id,t.parent_txn_id,t.recurring_rule_id,
          t.import_id,t.txn_date,t.description,CAST(t.amount_cents AS CHAR) AS amount_str,
          t.due_month,t.due_year
        FROM transactions t WHERE t.user_id=? AND (t.id=? OR t.parent_txn_id=?)
        ORDER BY t.due_year,t.due_month,t.id`,[owner,root,root]),
      hasGrandchild: (owner,root) => one(`SELECT t.id FROM transactions t
        JOIN transactions child ON child.id=t.parent_txn_id AND child.user_id=t.user_id
        WHERE t.user_id=? AND child.parent_txn_id=? LIMIT 1`,[owner,root]),
      allocationTotal: (owner,txn) => one(`SELECT CAST(COALESCE(SUM(share_cents),0) AS CHAR) AS total,
          COUNT(*) AS n FROM allocations WHERE user_id=? AND transaction_id=?`,[owner,txn]),
      selfPerson: user => one(`SELECT id FROM people WHERE user_id=? AND COALESCE(status,'active')<>'deleted'
        AND COALESCE(active,1)=1 AND (profile_kind='self' OR is_owner=1) ORDER BY id LIMIT 1`,[user]),
      mappedCard: (recipient,owner,ownerCard) => one(`SELECT c.id FROM purchase_share_card_mappings m
        JOIN cards c ON c.id=m.recipient_card_id AND c.user_id=m.recipient_user_id AND COALESCE(c.active,1)=1
        LEFT JOIN purchase_share_synthetic_cards s ON s.card_id=c.id
        WHERE m.recipient_user_id=? AND m.owner_user_id=? AND m.owner_card_id=? AND m.active=1
          AND s.card_id IS NULL`,[recipient,owner,ownerCard]),
      synthetic: (recipient,owner) => one(`SELECT s.card_id,s.last4 FROM purchase_share_synthetic_cards s
        JOIN cards c ON c.id=s.card_id AND c.user_id=s.recipient_user_id
        WHERE s.recipient_user_id=? AND s.owner_user_id=? AND s.active=1 AND COALESCE(c.active,1)=1`,[recipient,owner]),
      cardLast4: (recipient,last4) => one('SELECT id FROM cards WHERE user_id=? AND last4=?',[recipient,last4]),
      newSyntheticCard: (recipient,owner,last4,stamp) => put(`INSERT INTO cards
        (user_id,name,due_day,close_day,holiday_scope,brand,last4,active,created_at)
        VALUES(?, ?,NULL,NULL,'BR','acerttapay',?,1,?)`,[recipient,`__acerttapay_share_${owner}`,last4,stamp]),
      newSyntheticLink: (recipient,owner,card,last4,stamp) => put(`INSERT INTO purchase_share_synthetic_cards
        (recipient_user_id,owner_user_id,card_id,last4,active,created_at,updated_at) VALUES(?,?,?,?,1,?,?)`,[recipient,owner,card,last4,stamp,stamp]),
      sourceCategory: (owner,txn) => one(`SELECT pc.name FROM transactions t JOIN purchase_categories pc
        ON pc.id=t.purchase_category_id AND pc.user_id=t.user_id WHERE t.user_id=? AND t.id=?`,[owner,txn]),
      recipientCategory: (recipient,normalized) => one(`SELECT id,active FROM purchase_categories WHERE user_id=? AND normalized_name=?`,[recipient,normalized]),
      activateCategory: (recipient,cat,ts) => exec('UPDATE purchase_categories SET active=1,updated_at=? WHERE user_id=? AND id=?',[ts,recipient,cat]),
      nextCategoryOrder: recipient => one('SELECT COALESCE(MAX(sort_order),0) AS n FROM purchase_categories WHERE user_id=?',[recipient]),
      createCategory: (recipient,name,normalized,sortOrder,stamp) => put(`INSERT INTO purchase_categories
        (user_id,name,normalized_name,kind,active,sort_order,created_at,updated_at)
        VALUES(?,?,?,'custom',1,?,?,?)`,[recipient,name,normalized,sortOrder,stamp,stamp]),
      candidates: (recipient,source,amount) => all(`SELECT t.id,t.card_id,t.import_id,t.txn_date,t.description,
          CAST(t.amount_cents AS CHAR) AS amount_cents,t.due_month,t.due_year
        FROM transactions t JOIN cards c ON c.id=t.card_id AND c.user_id=t.user_id
        LEFT JOIN imports i ON i.id=t.import_id AND i.user_id=t.user_id
        WHERE t.user_id=? AND t.txn_date=? AND t.amount_cents=?
          AND COALESCE(t.due_month,i.month)=? AND COALESCE(t.due_year,i.year)=?
          AND NOT EXISTS(SELECT 1 FROM purchase_share_projections p WHERE p.recipient_user_id=t.user_id AND p.recipient_txn_id=t.id)
          AND NOT EXISTS(SELECT 1 FROM pluggy_financial_links l WHERE l.user_id=t.user_id AND l.local_txn_id=t.id AND l.state='active')
        ORDER BY CASE WHEN t.import_id IS NULL THEN 0 ELSE 1 END,t.id`,[recipient,source.txn_date,amount,source.due_month,source.due_year]),
      newProjection: p => put(`INSERT INTO purchase_share_projections
        (owner_user_id,owner_txn_id,recipient_user_id,owner_person_id,owner_card_id,
         shared_amount_cents,state,duplicate_candidates_json,recipient_created,category_local_override,
         effective_at,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,0,0,?,?,?)`,[p.owner,p.txn,p.recipient,p.personId,p.card,p.amount,p.state,p.candidates||null,p.stamp,p.stamp,p.stamp]),
      updateProjection: async (projectionId,p) => {
        const out=await exec(`UPDATE purchase_share_projections
          SET state=?,recipient_txn_id=?,recipient_card_id=?,synthetic_card_id=?,
            duplicate_decision=?,manual_snapshot_json=?,pending_json=?,recipient_created=?,
            recipient_snapshot_json=?,updated_at=?
          WHERE id=?`,[p.state,p.recipientTxnId??null,p.recipientCardId??null,p.syntheticCardId??null,
          p.duplicateDecision??null,p.manualSnapshot??null,p.pending??null,p.recipientCreated?1:0,
          p.recipientSnapshot??null,p.stamp,projectionId]);
        if(Number(out.changes)!==1)throw Error('SHARING_PROJECTION_WRITE_FAILED');
      },
      event: (p,type,actor,stamp,before=null,after=null) => put(`INSERT INTO purchase_share_events
        (projection_id,owner_user_id,owner_txn_id,recipient_user_id,event_type,before_json,after_json,actor_user_id,created_at)
        VALUES(?,?,?,?,?,?,?,?,?)`,[p.id,p.owner_user_id,p.owner_txn_id,p.recipient_user_id,type,before,after,actor,stamp]),
      notify: (recipient,type,title,body,href,projectionId,stamp) => put(`INSERT INTO notifications
        (user_id,type,title,body,href,is_read,related_type,related_id,created_at)
        VALUES(?,?,?,?,?,0,'purchase_share',?,?)`,[recipient,type,title,body,href,projectionId,stamp]),
      insertRecipientTxn: (recipient,card,source,amount,category,raw,stamp) => put(`INSERT INTO transactions
        (user_id,card_id,txn_date,description,amount_cents,card_number,raw_json,due_month,due_year,purchase_category_id,created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?)`,[recipient,card,source.txn_date,source.description,amount,
        source.owner_card_last4??null,raw,source.due_month,source.due_year,category,stamp]),
      insertSelfAllocation: (recipient,txn,person,amount,stamp) => put(`INSERT INTO allocations
        (user_id,transaction_id,person_id,share_cents,created_at)
        SELECT ?,t.id,p.id,?,? FROM transactions t JOIN people p ON p.id=? AND p.user_id=t.user_id
        WHERE t.user_id=? AND t.id=? AND COALESCE(p.active,1)=1 AND COALESCE(p.status,'active')<>'deleted'`,[recipient,amount,stamp,person,recipient,txn]),
      recipientTxn: (recipient,txn) => one(`SELECT t.*,CAST(t.amount_cents AS CHAR) AS amount_str FROM transactions t WHERE t.user_id=? AND t.id=?`,[recipient,txn]),
      recipientAllocations: (recipient,txn) => all('SELECT person_id,CAST(share_cents AS CHAR) AS share_cents FROM allocations WHERE user_id=? AND transaction_id=? ORDER BY person_id',[recipient,txn]),
      financialManualGuard: (recipient,txn) => one(`SELECT local_txn_id FROM pluggy_financial_links WHERE user_id=? AND local_txn_id=? LIMIT 1`,[recipient,txn]),
      localRecipientShare: txn => one('SELECT id FROM local_card_share_entries WHERE owner_txn_id=? OR recipient_txn_id=? LIMIT 1',[txn,txn]),
      ownedShare: (recipient,txn) => one('SELECT id FROM purchase_share_projections WHERE owner_user_id=? AND owner_txn_id=? LIMIT 1',[recipient,txn]),
      editRecipientTxn: (recipient,txn,card,source,amount,raw,category) => exec(`UPDATE transactions SET card_id=?,txn_date=?,description=?,
        amount_cents=?,card_number=?,raw_json=?,due_month=?,due_year=?,purchase_category_id=?
        WHERE user_id=? AND id=?`,[card,source.txn_date,source.description,amount,source.owner_card_last4??null,raw,
        source.due_month,source.due_year,category,recipient,txn]),
      deleteRecipientAllocations: (recipient,txn) => exec('DELETE FROM allocations WHERE user_id=? AND transaction_id=?',[recipient,txn]),
      removeRecipientTxn: (recipient,txn) => exec('DELETE FROM transactions WHERE user_id=? AND id=?',[recipient,txn]),
      restoreRecipientTxn: (recipient,txn,s) => exec(`UPDATE transactions SET card_id=?,txn_date=?,description=?,amount_cents=?,
        card_number=?,raw_json=?,due_month=?,due_year=?,purchase_category_id=? WHERE user_id=? AND id=?`,
        [s.card_id,s.txn_date,s.description,s.amount_cents,s.card_number??null,s.raw_json??null,s.due_month,s.due_year,
          s.purchase_category_id??null,recipient,txn]),
      statement: (recipient,card,month,year) => one('SELECT id,paid_cents,override_due_date,computed_due_date FROM card_statements WHERE user_id=? AND card_id=? AND month=? AND year=?',[recipient,card,month,year]),
      activeSyntheticSources: (recipient,card,month,year) => all(`SELECT t.due_month,t.due_year,c.due_day,c.holiday_scope
        FROM purchase_share_projections p JOIN transactions t ON t.id=p.owner_txn_id AND t.user_id=p.owner_user_id
        JOIN cards c ON c.id=t.card_id AND c.user_id=t.user_id
        WHERE p.recipient_user_id=? AND p.synthetic_card_id=? AND p.state='active'
          AND t.due_month=? AND t.due_year=?`,[recipient,card,month,year]),
      selfOwnerAllocation: (owner,txn,person) => one('SELECT id,CAST(share_cents AS CHAR) AS share_cents FROM allocations WHERE user_id=? AND transaction_id=? AND person_id=?',[owner,txn,person]),
      moveOwnerAllocation: (owner,txn,person,amount) => exec('UPDATE allocations SET share_cents=? WHERE user_id=? AND transaction_id=? AND person_id=?',[amount,owner,txn,person]),
      createOwnerAllocation: (owner,txn,person,amount,stamp) => put(`INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at)
        SELECT ?,t.id,p.id,?,? FROM transactions t JOIN people p ON p.id=? AND p.user_id=t.user_id
        WHERE t.user_id=? AND t.id=?`,[owner,amount,stamp,person,owner,txn]),
      saveStatement: async (recipient,card,month,year,due,stamp) => {
        const current=await one('SELECT id FROM card_statements WHERE user_id=? AND card_id=? AND month=? AND year=?',[recipient,card,month,year]);
        if(current) return exec('UPDATE card_statements SET computed_due_date=?,updated_at=? WHERE user_id=? AND card_id=? AND month=? AND year=?',
          [due,stamp,recipient,card,month,year]);
        return put(`INSERT INTO card_statements
          (user_id,card_id,month,year,computed_due_date,override_due_date,paid_cents,created_at,updated_at)
          VALUES(?,?,?,?,?,NULL,0,?,?)`,[recipient,card,month,year,due,stamp,stamp]);
      },
      deleteEmptyStatement: (recipient,card,month,year) => exec(`DELETE FROM card_statements
        WHERE user_id=? AND card_id=? AND month=? AND year=? AND paid_cents=0 AND override_due_date IS NULL`,[recipient,card,month,year])
    });
  };
  return Object.freeze({
    // Somente descoberta sem lock para identificar contraparte; a leitura é
    // repetida DENTRO da transação/lock antes de qualquer mutação.
    lookup: projectionId => db.queryOne('SELECT * FROM purchase_share_projections WHERE id=?',[id(projectionId)]),
    async paired(ownerId,recipientId,fn) {
      const owner=id(ownerId),recipient=id(recipientId);
      if(owner===recipient)throw Error('SHARING_SELF_RECIPIENT');
      return db.withTransaction(async tx=>{
        const r=scope(tx);
        // Lock deterministicamente para evitar deadlocks em compartilhamento cruzado.
        const users=await tx.queryAll(`SELECT id FROM users WHERE id IN (?,?) AND COALESCE(status,'active')<>'deleted' ORDER BY id FOR UPDATE`,[owner,recipient]);
        if(users.length!==2 || users.some((u,i)=>Number(u.id)!==[Math.min(owner,recipient),Math.max(owner,recipient)][i]))
          throw Error('SHARING_USERS_NOT_FOUND');
        return fn(r,owner,recipient);
      });
    }
  });
}
module.exports={createPurchaseSharingAsyncRepository,id,exactCents};
