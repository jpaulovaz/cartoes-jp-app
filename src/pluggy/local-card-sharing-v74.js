'use strict';

// Compartilhamento financeiro pelo cartão LOCAL. O final do cartão e a origem
// (manual/PDF/Pluggy) são metadados, nunca critérios de autorização.
const now=()=>new Date().toISOString();
const fail=code=>Object.assign(new Error(code),{code});
const json=v=>{try{return JSON.parse(v||'{}')||{};}catch(_){return {};}};
const stringify=v=>JSON.stringify(v??{});
function createLocalCardSharingService(db,{notify=null,resolvePurchaseCategoryId=null}={}){
  const cardColumns=new Set(db.prepare('PRAGMA table_info(cards)').all().map(r=>r.name));
  const txnColumns=new Set(db.prepare('PRAGMA table_info(transactions)').all().map(r=>r.name));
  const hasCategory=txnColumns.has('purchase_category_id');
  const cards=db.prepare(`SELECT id,name,close_day,due_day${cardColumns.has('brand')?',brand':''} FROM cards WHERE user_id=? AND COALESCE(active,1)=1 ORDER BY name`);
  const card=db.prepare(`SELECT * FROM cards WHERE user_id=? AND id=? AND COALESCE(active,1)=1`);
  const candidate=db.prepare(`SELECT p.id AS person_id,p.name AS person_name,pal.linked_user_id AS recipient_user_id,u.name AS recipient_name
    FROM people p JOIN person_app_links pal ON pal.owner_user_id=p.user_id AND pal.person_id=p.id
    JOIN users u ON u.id=pal.linked_user_id AND COALESCE(u.status,'active')='active'
    JOIN friendships f ON f.status='active' AND f.user_low_id=MIN(p.user_id,pal.linked_user_id)
      AND f.user_high_id=MAX(p.user_id,pal.linked_user_id)
    WHERE p.user_id=? AND COALESCE(p.active,1)=1 AND COALESCE(p.status,'active')<>'deleted' ORDER BY p.name`);
  const byId=db.prepare(`SELECT s.*,oc.name AS card_label,oc.close_day AS owner_close_day,oc.due_day AS owner_due_day,
    ${cardColumns.has('brand')?'oc.brand':'NULL'} AS owner_brand,rc.name AS recipient_card_name,u.name AS owner_name,ur.name AS recipient_name
    FROM local_card_shares s JOIN cards oc ON oc.user_id=s.owner_user_id AND oc.id=s.local_card_id
    JOIN users u ON u.id=s.owner_user_id JOIN users ur ON ur.id=s.recipient_user_id
    LEFT JOIN cards rc ON rc.user_id=s.recipient_user_id AND rc.id=s.recipient_card_id WHERE s.id=?`);
  const byKey=db.prepare('SELECT * FROM local_card_shares WHERE owner_user_id=? AND local_card_id=? AND recipient_user_id=?');
  const incoming=db.prepare(`SELECT s.*,c.name AS card_label,u.name AS owner_name,rc.name AS recipient_card_name
    FROM local_card_shares s JOIN cards c ON c.id=s.local_card_id AND c.user_id=s.owner_user_id
    JOIN users u ON u.id=s.owner_user_id LEFT JOIN cards rc ON rc.id=s.recipient_card_id AND rc.user_id=s.recipient_user_id
    WHERE s.recipient_user_id=? AND s.status IN ('pending','accepted') ORDER BY s.updated_at DESC`);
  const outgoing=db.prepare(`SELECT s.*,c.name AS card_label,u.name AS recipient_name
    FROM local_card_shares s JOIN cards c ON c.id=s.local_card_id AND c.user_id=s.owner_user_id
    JOIN users u ON u.id=s.recipient_user_id WHERE s.owner_user_id=? AND s.status IN ('pending','accepted') ORDER BY s.updated_at DESC`);
  const sourceRows=db.prepare(`SELECT t.id AS owner_txn_id,t.user_id,t.card_id,t.txn_date,t.description,t.amount_cents,t.card_number,t.raw_json,
      COALESCE(t.due_month,i.month) AS due_month,COALESCE(t.due_year,i.year) AS due_year,
      t.parent_txn_id,t.purchase_category_id,pc.name AS category_name,
      COALESCE(SUM(a.share_cents),0) AS share_cents
    FROM transactions t JOIN allocations a ON a.user_id=t.user_id AND a.transaction_id=t.id AND a.person_id=?
    LEFT JOIN imports i ON i.user_id=t.user_id AND i.id=t.import_id
    LEFT JOIN purchase_categories pc ON pc.id=t.purchase_category_id AND pc.user_id=t.user_id
    WHERE t.user_id=? AND t.card_id=? GROUP BY t.id HAVING SUM(a.share_cents)>0 ORDER BY t.id`);
  const sourceById=db.prepare(`SELECT t.*,COALESCE(t.due_month,i.month) AS month,COALESCE(t.due_year,i.year) AS year,
    pc.name AS category_name FROM transactions t LEFT JOIN imports i ON i.id=t.import_id AND i.user_id=t.user_id
    LEFT JOIN purchase_categories pc ON pc.id=t.purchase_category_id AND pc.user_id=t.user_id
    WHERE t.user_id=? AND t.id=?`);
  const parent=db.prepare('SELECT txn_date,raw_json FROM transactions WHERE user_id=? AND id=?');
  const bankGroup=db.prepare(`SELECT pim.group_id FROM pluggy_financial_links pfl
    JOIN pluggy_installment_members pim ON pim.user_id=pfl.user_id AND pim.item_id=pfl.item_id
      AND pim.account_id=pfl.account_id AND pim.transaction_id=pfl.transaction_id
    WHERE pfl.user_id=? AND pfl.local_txn_id=? AND pfl.state='active' LIMIT 1`);
  const entryByKey=db.prepare('SELECT * FROM local_card_share_entries WHERE share_id=? AND owner_txn_id=?');
  const entryById=db.prepare('SELECT * FROM local_card_share_entries WHERE id=? AND share_id=?');
  const entries=db.prepare('SELECT * FROM local_card_share_entries WHERE share_id=? ORDER BY id');
  const pending=db.prepare(`SELECT e.*,t.txn_date,t.description,t.card_number,t.due_month,t.due_year
    FROM local_card_share_entries e LEFT JOIN transactions t ON t.id=e.owner_txn_id AND t.user_id=?
    WHERE e.share_id=? AND e.state IN ('history_pending','duplicate_pending') ORDER BY t.txn_date,e.id`);
  const insertEntry=db.prepare(`INSERT INTO local_card_share_entries(share_id,owner_txn_id,recipient_txn_id,state,decision,recipient_created,source_amount_cents,source_snapshot_json,created_at,updated_at,decided_at)
    VALUES(?,?,NULL,?,NULL,0,?,?,?, ?,NULL)`);
  const updateEntry=db.prepare(`UPDATE local_card_share_entries SET state=?,recipient_txn_id=?,decision=?,recipient_created=?,source_amount_cents=?,source_snapshot_json=?,updated_at=?,decided_at=? WHERE id=?`);
  const setPending=db.prepare(`UPDATE local_card_share_entries SET source_amount_cents=?,source_snapshot_json=?,updated_at=? WHERE id=?`);
  const recipientTxn=db.prepare('SELECT * FROM transactions WHERE user_id=? AND id=?');
  const isClosed=db.prepare('SELECT 1 FROM closed_months WHERE user_id=? AND month=? AND year=?');
  const candidates=db.prepare(`SELECT t.id,t.description,t.txn_date,t.amount_cents,t.card_id,t.due_month,t.due_year,t.import_id,t.parent_txn_id,t.recurring_rule_id,t.purchase_category_id,t.raw_json,
    CASE WHEN EXISTS(SELECT 1 FROM pluggy_financial_links l WHERE l.user_id=t.user_id AND l.local_txn_id=t.id AND l.state='active') THEN 'PLUGGY'
      WHEN EXISTS(SELECT 1 FROM pluggy_shared_financial_links l WHERE l.recipient_user_id=t.user_id AND l.recipient_local_txn_id=t.id AND l.state='active')
        OR EXISTS(SELECT 1 FROM local_card_share_entries e WHERE e.recipient_txn_id=t.id AND e.state='active') THEN 'SHARED'
      WHEN t.import_id IS NOT NULL THEN 'PDF/CSV' ELSE 'MANUAL' END AS origin
    FROM transactions t LEFT JOIN imports i ON i.id=t.import_id AND i.user_id=t.user_id
    WHERE t.user_id=? AND t.card_id=? AND t.txn_date=? AND t.amount_cents=?
      AND COALESCE(t.due_month,i.month)=? AND COALESCE(t.due_year,i.year)=?
    ORDER BY t.id`);
  const selfPerson=db.prepare(`SELECT id FROM people WHERE user_id=? AND COALESCE(profile_kind,CASE WHEN COALESCE(is_owner,0)=1 THEN 'self' ELSE 'contact' END)='self'
    AND COALESCE(status,'active')<>'deleted' ORDER BY id LIMIT 1`);
  const listAlloc=db.prepare('SELECT id,share_cents FROM allocations WHERE user_id=? AND transaction_id=? ORDER BY id');
  const addAlloc=db.prepare('INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(?,?,?,?,?)');
  const updateAlloc=db.prepare('UPDATE allocations SET share_cents=? WHERE id=?');
  const deleteAlloc=db.prepare('DELETE FROM allocations WHERE user_id=? AND transaction_id=?');
  const deleteTxn=db.prepare('DELETE FROM transactions WHERE user_id=? AND id=?');
  const cols=['user_id','card_id','txn_date','description','amount_cents','card_number','raw_json','due_month','due_year'];
  if(hasCategory)cols.push('purchase_category_id');cols.push('created_at');
  const insertTxn=db.prepare(`INSERT INTO transactions(${cols.join(',')}) VALUES(${cols.map(()=>'?').join(',')})`);
  const updateTxn=db.prepare('UPDATE transactions SET txn_date=?,description=?,amount_cents=?,card_number=?,due_month=?,due_year=?,raw_json=? WHERE user_id=? AND id=?');
  const setCategory=hasCategory?db.prepare('UPDATE transactions SET purchase_category_id=? WHERE user_id=? AND id=? AND purchase_category_id IS NULL'):null;
  const existingCardName=db.prepare('SELECT 1 FROM cards WHERE user_id=? AND lower(name)=lower(?)');
  const insertCardCols=['user_id','name','close_day','due_day'];
  if(cardColumns.has('holiday_scope'))insertCardCols.push('holiday_scope');
  if(cardColumns.has('brand'))insertCardCols.push('brand');
  const insertCard=db.prepare(`INSERT INTO cards(${insertCardCols.join(',')}) VALUES(${insertCardCols.map(()=>'?').join(',')})`);
  const legacyAccepted=db.prepare(`SELECT 1 FROM pluggy_card_ending_shares s
    WHERE s.owner_user_id=? AND s.local_card_id=? AND s.owner_person_id=? AND s.status IN ('pending','accepted') LIMIT 1`);
  const currentUserLinked=db.prepare('SELECT 1 FROM person_app_links WHERE owner_user_id=? AND person_id=? AND linked_user_id=?');
  const friendship=db.prepare("SELECT 1 FROM friendships WHERE user_low_id=MIN(?,?) AND user_high_id=MAX(?,?) AND status='active'");
  function activeLink(s){return !!currentUserLinked.get(s.owner_user_id,s.owner_person_id,s.recipient_user_id)&&
    !!friendship.get(s.owner_user_id,s.recipient_user_id,s.owner_user_id,s.recipient_user_id);}
  function emit(payload){if(typeof notify==='function')try{notify(payload);}catch(e){console.error('Notificacao de compartilhamento local:',e.message);}}
  function originalDate(row,ownerUserId){
    let source=row;const visited=new Set();
    while(source?.parent_txn_id&&!visited.has(source.parent_txn_id)){
      visited.add(source.parent_txn_id);const p=parent.get(ownerUserId,source.parent_txn_id);if(!p)break;
      source={...p,parent_txn_id:null};
    }
    const meta=json(source?.raw_json);
    return String(meta.originalPurchaseDate||meta.original_purchase_date||source?.txn_date||row.txn_date||'').slice(0,10);
  }
  function groupKey(share,row){
    const bank=bankGroup.get(share.owner_user_id,row.owner_txn_id);
    return bank?`bank:${bank.group_id}`:`local:${Number(row.parent_txn_id||row.owner_txn_id)}`;
  }
  function snapshot(share,row){return {sourceTxnId:Number(row.owner_txn_id),groupKey:groupKey(share,row),date:String(row.txn_date||'').slice(0,10),
    originalDate:originalDate(row,share.owner_user_id),description:row.description,amountCents:Number(row.share_cents),
    cardNumber:row.card_number||null,dueMonth:Number(row.due_month),dueYear:Number(row.due_year),
    categoryName:row.category_name||json(row.raw_json).pluggyCategory||null};}
  function validSnapshot(s){return /^\d{4}-\d{2}-\d{2}$/.test(s.date)&&s.dueMonth>=1&&s.dueMonth<=12&&s.dueYear>=2000&&Number.isInteger(s.amountCents)&&s.amountCents>0;}
  function closed(userId,s){return !!isClosed.get(userId,s.dueMonth,s.dueYear);}
  function matchCandidates(share,s){return candidates.all(share.recipient_user_id,share.recipient_card_id,s.date,s.amountCents,s.dueMonth,s.dueYear);}
  function categoryId(share,s){return s.categoryName&&typeof resolvePurchaseCategoryId==='function'
    ? Number(resolvePurchaseCategoryId(share.recipient_user_id,s.categoryName,null,s)||0)||null:null;}
  function raw(share,s){return stringify({localCardShared:true,source:'local_card_share',shareId:share.id,
    ownerUserId:share.owner_user_id,ownerLocalTxnId:s.sourceTxnId,originalPurchaseDate:s.originalDate,sourceAmountCents:s.amountCents});}
  function rescale(userId,txnId,amount){
    const rows=listAlloc.all(userId,txnId);
    if(!rows.length){const self=selfPerson.get(userId);if(self)addAlloc.run(userId,txnId,self.id,amount,now());return;}
    if(rows.length===1){updateAlloc.run(amount,rows[0].id);return;}
    const total=rows.reduce((n,r)=>n+Math.abs(Number(r.share_cents)),0);
    let used=0;rows.forEach((r,i)=>{const next=i===rows.length-1?amount-used:Math.floor(amount*(total?Math.abs(Number(r.share_cents))/total:1/rows.length));used+=next;updateAlloc.run(next,r.id);});
  }
  function applyProjection(share,entry,s,decision='show_both',targetId=null){
    if(!validSnapshot(s)||closed(share.recipient_user_id,s))throw fail('LOCAL_SHARE_MONTH_CLOSED');
    const stamp=now();let localId,created=0;
    if(decision==='overwrite_existing'){
      const match=matchCandidates(share,s).find(r=>Number(r.id)===Number(targetId));
      if(!match||match.origin!=='MANUAL'||match.import_id||match.parent_txn_id||match.recurring_rule_id||json(match.raw_json).localCardShared)throw fail('LOCAL_SHARE_OVERWRITE_UNSAFE');
      if(closed(share.recipient_user_id,s))throw fail('LOCAL_SHARE_MONTH_CLOSED');
      localId=Number(match.id);
      // Preserva categoria, rateios e identidade local do destinatário.
      updateTxn.run(s.date,s.description,s.amountCents,s.cardNumber,s.dueMonth,s.dueYear,stringify({...json(match.raw_json),...json(raw(share,s))}),share.recipient_user_id,localId);
      rescale(share.recipient_user_id,localId,s.amountCents);
    }else{
      const values=[share.recipient_user_id,share.recipient_card_id,s.date,s.description,s.amountCents,s.cardNumber,raw(share,s),s.dueMonth,s.dueYear];
      if(hasCategory)values.push(categoryId(share,s));values.push(stamp);
      localId=Number(insertTxn.run(...values).lastInsertRowid);created=1;
      const self=selfPerson.get(share.recipient_user_id);if(self)addAlloc.run(share.recipient_user_id,localId,self.id,s.amountCents,stamp);
    }
    updateEntry.run('active',localId,decision,created,s.amountCents,stringify(s),stamp,stamp,entry.id);
    return {localId,created};
  }
  function removeProjection(share,entry,{emitEvent=true}={}){
    if(entry.state!=='active')return false;
    const current=recipientTxn.get(share.recipient_user_id,entry.recipient_txn_id);
    if(current&&closed(share.recipient_user_id,{dueMonth:current.due_month,dueYear:current.due_year}))return false;
    if(entry.recipient_created&&current){deleteAlloc.run(share.recipient_user_id,current.id);deleteTxn.run(share.recipient_user_id,current.id);}
    else if(current){
      const meta=json(current.raw_json);
      for(const key of ['localCardShared','source','shareId','ownerUserId','ownerLocalTxnId','sourceAmountCents'])delete meta[key];
      db.prepare('UPDATE transactions SET raw_json=? WHERE user_id=? AND id=?').run(stringify(meta),share.recipient_user_id,current.id);
    }
    updateEntry.run('removed',null,entry.decision,entry.recipient_created,entry.source_amount_cents,entry.source_snapshot_json,now(),entry.decided_at,entry.id);
    if(emitEvent)emit({kind:'removed',share,entry,localId:entry.recipient_txn_id});
    return true;
  }
  function syncOne(share){
    if(share.status!=='accepted'||!share.recipient_card_id)return {created:0,updated:0,review:0,removed:0,blocked:0};
    if(!activeLink(share)){
      // A perda do vínculo de amizade encerra a autorização; nunca expor novos dados.
      try{stop(share.owner_user_id,share.id,'revoke');}catch(error){
        if(error.code!=='LOCAL_SHARE_MONTH_CLOSED')throw error;
        db.prepare("UPDATE local_card_shares SET status='revoked',updated_at=? WHERE id=?").run(now(),share.id);
        emit({kind:'revoked',share});
      }
      return {created:0,updated:0,review:0,removed:0,blocked:0};
    }
    const sources=sourceRows.all(share.owner_person_id,share.owner_user_id,share.local_card_id);
    const seen=new Set();const result={created:0,updated:0,review:0,removed:0,blocked:0};
    const priorEntries=entries.all(share.id);
    const decidedGroups=new Map();
    for(const e of priorEntries){
      const key=json(e.source_snapshot_json).groupKey;
      if(key&&['active','kept'].includes(e.state)&&['show_both','keep_existing'].includes(e.decision))
        decidedGroups.set(key,e.decision);
    }
    for(const row of sources){
      const s=snapshot(share,row);if(!validSnapshot(s))continue;
      seen.add(row.owner_txn_id);
      let e=entryByKey.get(share.id,row.owner_txn_id);
      if(!e||e.state==='removed'){
        if(e&&e.state==='removed'){
          updateEntry.run(s.originalDate<=String(share.accepted_at).slice(0,10)?'history_pending':'duplicate_pending',null,null,0,s.amountCents,stringify(s),now(),null,e.id);
          e=entryByKey.get(share.id,row.owner_txn_id);
        }else{
          const historical=s.originalDate<=String(share.accepted_at).slice(0,10);
          const groupPrior=historical?decidedGroups.get(s.groupKey):null;
          const duplicates=historical?[]:matchCandidates(share,s);
          const state=groupPrior==='keep_existing'?'kept':
            groupPrior==='show_both'?'active':historical?'history_pending':duplicates.length?'duplicate_pending':'active';
          const id=Number(insertEntry.run(share.id,row.owner_txn_id,state,s.amountCents,stringify(s),now(),now()).lastInsertRowid);
          e=entryById.get(id,share.id);
          if(state==='kept'){
            updateEntry.run('kept',null,'keep_existing',0,s.amountCents,stringify(s),now(),now(),e.id);
            continue;
          }
          if(state!=='active'){result.review++;emit({kind:'review',share,entry:e});continue;}
          if(closed(share.recipient_user_id,s)){updateEntry.run('duplicate_pending',null,null,0,s.amountCents,stringify(s),now(),null,e.id);result.blocked++;continue;}
          applyProjection(share,e,s);result.created++;emit({kind:'assigned',share,entry:e});continue;
        }
      }
      if(e.state==='history_pending'||e.state==='duplicate_pending'){setPending.run(s.amountCents,stringify(s),now(),e.id);continue;}
      if(e.state==='kept')continue;
      if(e.state==='active'){
        const old=json(e.source_snapshot_json);
        if(stringify(old)===stringify(s))continue;
        const t=recipientTxn.get(share.recipient_user_id,e.recipient_txn_id);
        if(!t){updateEntry.run('duplicate_pending',null,null,0,s.amountCents,stringify(s),now(),null,e.id);result.review++;continue;}
        if(closed(share.recipient_user_id,{dueMonth:t.due_month,dueYear:t.due_year})||closed(share.recipient_user_id,s)){
          result.blocked++;continue;
        }
        // Não substituir o rateio escolhido no destino: reajustar proporcionalmente.
        updateTxn.run(s.date,s.description,s.amountCents,s.cardNumber,s.dueMonth,s.dueYear,raw(share,s),share.recipient_user_id,t.id);
        if(hasCategory&&t.purchase_category_id==null)setCategory.run(categoryId(share,s),share.recipient_user_id,t.id);
        rescale(share.recipient_user_id,t.id,s.amountCents);
        setPending.run(s.amountCents,stringify(s),now(),e.id);
        result.updated++;emit({kind:'updated',share,entry:e,localId:t.id,beforeAmountCents:Number(t.amount_cents),amountCents:s.amountCents});
      }
    }
    for(const e of entries.all(share.id)){
      if(seen.has(e.owner_txn_id)||e.state==='removed')continue;
      if(e.state==='active'){if(removeProjection(share,e))result.removed++;else result.blocked++;}
      else updateEntry.run('removed',null,e.decision,e.recipient_created,e.source_amount_cents,e.source_snapshot_json,now(),e.decided_at,e.id);
    }
    return result;
  }
  function syncForOwner(ownerUserId){
    const shares=db.prepare("SELECT id FROM local_card_shares WHERE owner_user_id=? AND status='accepted'").all(Number(ownerUserId));
    const result={shares:shares.length,created:0,updated:0,review:0,removed:0,blocked:0};
    for(const s of shares){const one=syncOne(byId.get(s.id));for(const key of ['created','updated','review','removed','blocked'])result[key]+=one[key];}
    return result;
  }
  function invite(ownerUserId,localCardId,personId){
    const c=card.get(ownerUserId,localCardId);if(!c)throw fail('LOCAL_SHARE_CARD_NOT_FOUND');
    const person=candidate.all(ownerUserId).find(p=>Number(p.person_id)===Number(personId));
    if(!person)throw fail('LOCAL_SHARE_FRIEND_REQUIRED');
    if(legacyAccepted.get(ownerUserId,localCardId,personId))throw fail('LOCAL_SHARE_LEGACY_ACTIVE');
    const existing=byKey.get(ownerUserId,localCardId,person.recipient_user_id);const stamp=now();
    if(existing&&['pending','accepted'].includes(existing.status))return byId.get(existing.id);
    let id;
    if(existing){
      db.prepare("DELETE FROM local_card_share_entries WHERE share_id=? AND state<>'active'").run(existing.id);
      db.prepare("UPDATE local_card_shares SET owner_person_id=?,status='pending',recipient_card_id=NULL,accepted_at=NULL,updated_at=? WHERE id=?").run(personId,stamp,existing.id);
      id=existing.id;
    }else id=Number(db.prepare(`INSERT INTO local_card_shares(owner_user_id,recipient_user_id,owner_person_id,local_card_id,status,created_at,updated_at)
      VALUES(?,?,?,?,'pending',?,?)`).run(ownerUserId,person.recipient_user_id,personId,localCardId,stamp,stamp).lastInsertRowid);
    const share=byId.get(id);emit({kind:'invite',share});return share;
  }
  function respond(recipientUserId,shareId,input={}){
    const share=byId.get(Number(shareId));if(!share||Number(share.recipient_user_id)!==Number(recipientUserId)||share.status!=='pending')throw fail('LOCAL_SHARE_NOT_PENDING');
    if(!activeLink(share))throw fail('LOCAL_SHARE_FRIEND_REQUIRED');
    const action=String(input.action||'accept');const stamp=now();
    if(action==='reject'){
      db.prepare("UPDATE local_card_shares SET status='rejected',updated_at=? WHERE id=?").run(stamp,share.id);
      emit({kind:'rejected',share});return byId.get(share.id);
    }
    if(action!=='accept')throw fail('LOCAL_SHARE_ACTION_INVALID');
    let recipientCardId=Number(input.recipient_card_id||0);
    db.transaction(()=>{
      if(String(input.recipient_card_mode||'existing')==='new'){
        const name=String(input.new_card_name||share.card_label||'').trim();
        if(name.length<2||name.length>80||existingCardName.get(recipientUserId,name))throw fail('LOCAL_SHARE_CARD_NAME_INVALID');
        const vals=[recipientUserId,name,share.owner_close_day||null,share.owner_due_day||null];
        if(cardColumns.has('holiday_scope'))vals.push('BR');if(cardColumns.has('brand'))vals.push(share.owner_brand||null);
        recipientCardId=Number(insertCard.run(...vals).lastInsertRowid);
      }else if(!recipientCardId||!card.get(recipientUserId,recipientCardId))throw fail('LOCAL_SHARE_RECIPIENT_CARD_REQUIRED');
      db.prepare("UPDATE local_card_shares SET status='accepted',recipient_card_id=?,accepted_at=?,updated_at=? WHERE id=? AND status='pending'")
        .run(recipientCardId,stamp,stamp,share.id);
    })();
    const accepted=byId.get(share.id);emit({kind:'accepted',share:accepted});syncOne(accepted);return accepted;
  }
  function decide(recipientUserId,entryId,decision,targetId=null){
    const row=db.prepare(`SELECT e.*,s.recipient_user_id,s.status AS share_status,s.id AS share_id
      FROM local_card_share_entries e JOIN local_card_shares s ON s.id=e.share_id WHERE e.id=?`).get(Number(entryId));
    if(!row||Number(row.recipient_user_id)!==Number(recipientUserId)||row.share_status!=='accepted'||!['history_pending','duplicate_pending'].includes(row.state))throw fail('LOCAL_SHARE_ENTRY_NOT_PENDING');
    const share=byId.get(row.share_id);if(!activeLink(share))throw fail('LOCAL_SHARE_FRIEND_REQUIRED');
    const src=sourceRows.all(share.owner_person_id,share.owner_user_id,share.local_card_id).find(r=>Number(r.owner_txn_id)===Number(row.owner_txn_id));
    if(!src)throw fail('LOCAL_SHARE_SOURCE_NOT_ELIGIBLE');
    const s=snapshot(share,src);
    if(!['keep_existing','show_both','overwrite_existing'].includes(decision))throw fail('LOCAL_SHARE_DECISION_INVALID');
    const related=(decision==='overwrite_existing'?[row]:pending.all(share.owner_user_id,share.id)
      .filter(e=>json(e.source_snapshot_json).groupKey===s.groupKey));
    const planned=related.map(e=>{
      const current=sourceRows.all(share.owner_person_id,share.owner_user_id,share.local_card_id)
        .find(r=>Number(r.owner_txn_id)===Number(e.owner_txn_id));
      if(!current)throw fail('LOCAL_SHARE_SOURCE_NOT_ELIGIBLE');
      const snapshotValue=snapshot(share,current);
      if(decision!=='keep_existing'&&closed(share.recipient_user_id,snapshotValue))throw fail('LOCAL_SHARE_MONTH_CLOSED');
      return {entry:e,snapshotValue};
    });
    const toNotify=[];
    const result=db.transaction(()=>{
      let count=0,last=null;
      for(const p of planned){
        if(decision==='keep_existing'){
          updateEntry.run('kept',null,decision,0,p.snapshotValue.amountCents,stringify(p.snapshotValue),now(),now(),p.entry.id);
          last={kept:true};
        }else{
          last=applyProjection(share,p.entry,p.snapshotValue,decision,targetId);
          toNotify.push({kind:'assigned',share,entry:p.entry,localId:last.localId});
        }
        count++;
      }
      return {...last,count};
    })();
    toNotify.forEach(emit);
    return result;
  }
  function decideBulk(userId,ids,decision){
    if(!['keep_existing','show_both'].includes(decision))throw fail('LOCAL_SHARE_DECISION_INVALID');
    const selected=[...new Set((Array.isArray(ids)?ids:[ids]).map(Number).filter(x=>Number.isSafeInteger(x)&&x>0))];
    if(!selected.length||selected.length>100)throw fail('LOCAL_SHARE_DECISION_INVALID');
    // Prevalidação evita importar compras de outro destinatário ou já resolvidas.
    const stmt=db.prepare(`SELECT e.id FROM local_card_share_entries e JOIN local_card_shares s ON s.id=e.share_id
      WHERE e.id=? AND s.recipient_user_id=? AND s.status='accepted' AND e.state IN ('history_pending','duplicate_pending')`);
    if(selected.some(id=>!stmt.get(id,userId)))throw fail('LOCAL_SHARE_ENTRY_NOT_PENDING');
    let count=0;
    for(const id of selected){
      const state=db.prepare('SELECT state FROM local_card_share_entries WHERE id=?').get(id)?.state;
      if(!['history_pending','duplicate_pending'].includes(state))continue;
      const result=decide(userId,id,decision);count+=Number(result.count||1);
    }
    return {count};
  }
  function stop(userId,shareId,kind){
    const share=byId.get(Number(shareId));if(!share||Number(share[kind==='leave'?'recipient_user_id':'owner_user_id'])!==Number(userId)||!['pending','accepted'].includes(share.status))throw fail('LOCAL_SHARE_NOT_FOUND');
    const active=entries.all(share.id).filter(e=>e.state==='active');
    for(const e of active){const t=recipientTxn.get(share.recipient_user_id,e.recipient_txn_id);if(t&&closed(share.recipient_user_id,{dueMonth:t.due_month,dueYear:t.due_year}))throw fail('LOCAL_SHARE_MONTH_CLOSED');}
    const removed=[];
    db.transaction(()=>{
      for(const e of active)if(removeProjection(share,e,{emitEvent:false}))removed.push(e);
      db.prepare("UPDATE local_card_shares SET status='revoked',updated_at=? WHERE id=?").run(now(),share.id);
    })();
    removed.forEach(entry=>emit({kind:'removed',share,entry,localId:entry.recipient_txn_id}));
    emit({kind,share});return byId.get(share.id);
  }
  function listPending(recipientUserId){
    const rows=incoming.all(recipientUserId).filter(s=>s.status==='accepted');
    return rows.flatMap(s=>pending.all(s.owner_user_id,s.id).map(e=>({...e,share:s,snapshot:json(e.source_snapshot_json),candidates:matchCandidates(s,json(e.source_snapshot_json))})));
  }
  return {cards:userId=>cards.all(userId),candidates:userId=>candidate.all(userId),listIncoming:userId=>incoming.all(userId),
    listOutgoing:userId=>outgoing.all(userId),listPending,invite,respond,decide,decideBulk,stop,syncForOwner,syncShare:id=>syncOne(byId.get(Number(id))),
    getByLocalId:(userId,localId)=>db.prepare(`SELECT e.* FROM local_card_share_entries e JOIN local_card_shares s ON s.id=e.share_id
      WHERE s.recipient_user_id=? AND e.recipient_txn_id=? AND e.state='active'`).get(userId,localId)};
}
module.exports={createLocalCardSharingService};
