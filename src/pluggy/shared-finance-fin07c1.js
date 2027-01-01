'use strict';
const performanceMonitor = require('../observability/performance');

const nowIso=()=>new Date().toISOString();
function err(code){const e=new Error(code);e.code=code;return e;}
function validName(value){const name=String(value||'').replace(/\s+/g,' ').trim();if(name.length<2||name.length>80)throw err('SHARED_CARD_NAME_INVALID');return name;}
function monthKey(year,month){return `${String(year).padStart(4,'0')}-${String(month).padStart(2,'0')}`;}
function safeJson(value){try{return JSON.stringify(value??{});}catch(_){return '{}';}}

function createSharedFinanceService(db,{duplicateService=null,notifySharedTransactionEvent=null,resolvePurchaseCategoryId=null}={}){
  const cardColumns=new Set(db.prepare("PRAGMA table_info(cards)").all().map(row=>row.name));
  const transactionColumns=new Set(db.prepare("PRAGMA table_info(transactions)").all().map(row=>row.name));
  const financialLinkColumns=new Set(db.prepare("PRAGMA table_info(pluggy_financial_links)").all().map(row=>row.name));
  const pluggyTransactionColumns=new Set(db.prepare("PRAGMA table_info(pluggy_transactions)").all().map(row=>row.name));
  const financialKindExpr=financialLinkColumns.has('kind')?'pfl.kind':'NULL';
  const remoteCategoryNameExpr=pluggyTransactionColumns.has('category_name')?'pt.category_name':'NULL';
  const remoteCategoryIdExpr=pluggyTransactionColumns.has('category_id')?'pt.category_id':'NULL';
  const ownerBrandExpr=cardColumns.has('brand')?'oc.brand':'NULL';
  const recipientBrandExpr=cardColumns.has('brand')?'brand':'NULL';
  const shareById=db.prepare(`SELECT s.*,oc.close_day AS owner_close_day,oc.due_day AS owner_due_day,${ownerBrandExpr} AS owner_brand,
      ou.name AS owner_name
    FROM pluggy_card_ending_shares s
    LEFT JOIN cards oc ON oc.user_id=s.owner_user_id AND oc.id=s.local_card_id
    LEFT JOIN users ou ON ou.id=s.owner_user_id
    WHERE s.id=?`);
  const recipientCardsStmt=db.prepare(`SELECT id,name,close_day,due_day,${recipientBrandExpr} AS brand FROM cards
    WHERE user_id=? AND COALESCE(active,1)=1 ORDER BY name COLLATE NOCASE,id`);
  const recipientCardStmt=db.prepare(`SELECT id,name,close_day,due_day,${recipientBrandExpr} AS brand FROM cards
    WHERE user_id=? AND id=? AND COALESCE(active,1)=1`);
  const cardNameStmt=db.prepare(`SELECT id FROM cards WHERE user_id=? AND lower(name)=lower(?) LIMIT 1`);
  const insertCardColumns=['user_id','name','due_day','close_day'];
  if(cardColumns.has('holiday_scope'))insertCardColumns.push('holiday_scope');
  if(cardColumns.has('brand'))insertCardColumns.push('brand');
  const insertCard=db.prepare(`INSERT INTO cards(${insertCardColumns.join(',')}) VALUES(${insertCardColumns.map(()=>'?').join(',')})`);
  const setShareCard=db.prepare(`UPDATE pluggy_card_ending_shares SET recipient_card_id=?,updated_at=?
    WHERE id=? AND recipient_user_id=? AND status IN ('pending','accepted')`);
  const selfPerson=db.prepare(`SELECT id FROM people WHERE user_id=? AND COALESCE(profile_kind,CASE WHEN COALESCE(is_owner,0)=1 THEN 'self' ELSE 'contact' END)='self'
    AND COALESCE(status,'active')<>'deleted' ORDER BY id LIMIT 1`);

  const sourceRowsStmt=db.prepare(`SELECT t.id AS owner_local_txn_id,t.txn_date,t.description,t.amount_cents AS owner_amount_cents,
      t.card_number,t.due_month,t.due_year,t.raw_json,a.share_cents,pfl.bank_status,${financialKindExpr} AS financial_kind,
      pfl.transaction_id AS remote_transaction_id,pt.card_last4,${remoteCategoryNameExpr} AS category_name,${remoteCategoryIdExpr} AS category_id,u.name AS owner_name
    FROM pluggy_financial_links pfl
    JOIN pluggy_transactions pt ON pt.user_id=pfl.user_id AND pt.item_id=pfl.item_id AND pt.account_id=pfl.account_id AND pt.transaction_id=pfl.transaction_id
    JOIN transactions t ON t.user_id=pfl.user_id AND t.id=pfl.local_txn_id
    JOIN allocations a ON a.user_id=t.user_id AND a.transaction_id=t.id AND a.person_id=?
    JOIN users u ON u.id=t.user_id
    WHERE pfl.user_id=? AND pfl.item_id=? AND pfl.account_id=? AND pfl.state='active'
      AND pt.card_last4=?
    ORDER BY t.due_year,t.due_month,t.txn_date,t.id`);
  const baselineStmt=db.prepare('SELECT 1 FROM pluggy_ending_share_baseline WHERE share_id=? AND transaction_id=?');
  const linkByKey=db.prepare(`SELECT * FROM pluggy_shared_financial_links
    WHERE recipient_user_id=? AND share_id=? AND transaction_id=?`);
  const activeLinksByShare=db.prepare(`SELECT l.*,${financialKindExpr} AS financial_kind
    FROM pluggy_shared_financial_links l
    LEFT JOIN pluggy_financial_links pfl ON pfl.user_id=l.owner_user_id AND pfl.item_id=l.item_id AND pfl.account_id=l.account_id
      AND pfl.transaction_id=l.transaction_id
    WHERE l.share_id=? AND l.state='active' ORDER BY l.id`);
  const linkByLocal=db.prepare(`SELECT l.*,s.card_label,u.name AS owner_name
    FROM pluggy_shared_financial_links l
    JOIN pluggy_card_ending_shares s ON s.id=l.share_id
    LEFT JOIN users u ON u.id=l.owner_user_id
    WHERE l.recipient_user_id=? AND l.recipient_local_txn_id=? AND l.state='active'`);
  const recipientTxnStmt=db.prepare(`SELECT t.id,t.txn_date,t.description,t.amount_cents,t.card_number,t.due_month,t.due_year,c.name AS card_name
    FROM transactions t LEFT JOIN cards c ON c.id=t.card_id AND c.user_id=t.user_id
    WHERE t.user_id=? AND t.id=?`);
  const hasPurchaseCategory=transactionColumns.has('purchase_category_id');
  const insertTxnColumns=['user_id','card_id','txn_date','description','amount_cents','card_number','raw_json','due_month','due_year'];
  if(hasPurchaseCategory)insertTxnColumns.push('purchase_category_id');
  insertTxnColumns.push('created_at');
  const insertTxn=db.prepare(`INSERT INTO transactions (${insertTxnColumns.join(',')}) VALUES(${insertTxnColumns.map(()=>'?').join(',')})`);
  const updateTxn=db.prepare(`UPDATE transactions SET card_id=?,txn_date=?,description=?,amount_cents=?,card_number=?,raw_json=?,due_month=?,due_year=?
    WHERE user_id=? AND id=?`);
  const insertLink=db.prepare(`INSERT INTO pluggy_shared_financial_links
    (share_id,recipient_user_id,owner_user_id,item_id,account_id,transaction_id,owner_local_txn_id,recipient_local_txn_id,recipient_card_id,bank_status,source_amount_cents,state,created_at,updated_at,removed_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,'active',?,?,NULL)`);
  const reviveLink=db.prepare(`UPDATE pluggy_shared_financial_links SET owner_local_txn_id=?,recipient_local_txn_id=?,recipient_card_id=?,bank_status=?,source_amount_cents=?,state='active',updated_at=?,removed_at=NULL
    WHERE id=?`);
  const updateLink=db.prepare(`UPDATE pluggy_shared_financial_links SET owner_local_txn_id=?,recipient_card_id=?,bank_status=?,source_amount_cents=?,updated_at=?
    WHERE id=? AND state='active'`);
  const markRemoved=db.prepare(`UPDATE pluggy_shared_financial_links SET recipient_local_txn_id=NULL,state='removed',updated_at=?,removed_at=? WHERE id=? AND state='active'`);
  const deleteAlloc=db.prepare('DELETE FROM allocations WHERE user_id=? AND transaction_id=?');
  const deleteTxn=db.prepare('DELETE FROM transactions WHERE user_id=? AND id=?');
  const listAlloc=db.prepare('SELECT id,person_id,share_cents FROM allocations WHERE user_id=? AND transaction_id=? ORDER BY id');
  const updateAlloc=db.prepare('UPDATE allocations SET share_cents=? WHERE id=? AND user_id=? AND transaction_id=?');
  const addAlloc=db.prepare('INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(?,?,?,?,?)');

  function recipientCards(userId){return recipientCardsStmt.all(Number(userId));}
  function getByLocalId(userId,localId){return linkByLocal.get(Number(userId),Number(localId));}

  function resolveRecipientCard(share,input={}){
    const enriched=shareById.get(Number(share?.id||0))||share;
    share=enriched;
    const mode=String(input.recipient_card_mode||'existing').trim().toLowerCase();
    if(mode==='new'){
      const name=validName(input.new_card_name||share.card_label||'Cartão compartilhado');
      if(cardNameStmt.get(share.recipient_user_id,name))throw err('SHARED_CARD_ALREADY_EXISTS');
      const values=[share.recipient_user_id,name,share.owner_due_day||null,share.owner_close_day||null];
      if(cardColumns.has('holiday_scope'))values.push('BR');
      if(cardColumns.has('brand'))values.push(share.owner_brand||null);
      const info=insertCard.run(...values);
      return Number(info.lastInsertRowid);
    }
    const cardId=Number(input.recipient_card_id||0);
    if(!cardId||!recipientCardStmt.get(share.recipient_user_id,cardId))throw err('SHARED_CARD_REQUIRED');
    return cardId;
  }

  function configureRecipientCard(recipientUserId,shareId,input={}){
    const share=shareById.get(Number(shareId||0));
    if(!share||Number(share.recipient_user_id)!==Number(recipientUserId))throw err('L52_SHARE_NOT_FOUND');
    const cardId=db.transaction(()=>{
      const resolved=resolveRecipientCard(share,input);
      if(setShareCard.run(resolved,nowIso(),share.id,recipientUserId).changes!==1)throw err('L52_SHARE_NOT_FOUND');
      return resolved;
    })();
    if(share.status==='accepted')syncShare(share.id,{notifyDuplicates:true});
    return shareById.get(share.id);
  }

  function inScope(share,row){
    const target=monthKey(row.due_year,row.due_month);
    if(share.scope==='new'&&baselineStmt.get(share.id,row.remote_transaction_id))return false;
    if(share.scope!=='all'&&share.scope!=='new'&&share.start_month&&target<share.start_month)return false;
    return true;
  }

  function sourceRows(share){
    return sourceRowsStmt.all(share.owner_person_id,share.owner_user_id,share.item_id,share.account_id,share.card_last4)
      .filter(row=>inScope(share,row));
  }
  function shareAuthorized(share){
    const low=Math.min(Number(share.owner_user_id||0),Number(share.recipient_user_id||0));
    const high=Math.max(Number(share.owner_user_id||0),Number(share.recipient_user_id||0));
    if(!db.prepare("SELECT 1 FROM friendships WHERE user_low_id=? AND user_high_id=? AND status='active'").get(low,high))return false;
    if(!db.prepare('SELECT 1 FROM person_app_links WHERE owner_user_id=? AND person_id=? AND linked_user_id=?').get(share.owner_user_id,share.owner_person_id,share.recipient_user_id))return false;
    return !!db.prepare(`SELECT 1 FROM pluggy_card_endings WHERE user_id=? AND item_id=? AND account_id=? AND last4=?
      AND classification='card' AND person_id=?`).get(share.owner_user_id,share.item_id,share.account_id,share.card_last4,share.owner_person_id);
  }

  function buildRaw(share,row){
    return safeJson({
      pluggyShared:true,
      source:'pluggy_share',
      shareId:Number(share.id),
      ownerUserId:Number(share.owner_user_id),
      ownerName:row.owner_name||share.owner_name||null,
      ownerLocalTxnId:Number(row.owner_local_txn_id),
      itemId:share.item_id,
      accountId:share.account_id,
      transactionId:row.remote_transaction_id,
      sourceCardLast4:row.card_last4||share.card_last4||null,
      bankStatus:row.bank_status||null,
      pluggyCategory:row.category_name||null,
      pluggyCategoryId:row.category_id||null,
      sourceAmountCents:Number(row.share_cents||0)
    });
  }

  function rescaleAllocations(userId,txnId,oldAmount,newAmount){
    const rows=listAlloc.all(userId,txnId);
    if(!rows.length){
      const self=Number(selfPerson.get(userId)?.id||0);
      if(self)addAlloc.run(userId,txnId,self,Number(newAmount||0),nowIso());
      return;
    }
    if(rows.length===1){updateAlloc.run(Number(newAmount||0),rows[0].id,userId,txnId);return;}
    const target=Math.abs(Number(newAmount||0));
    const sign=Number(newAmount||0)<0?-1:1;
    const weights=rows.map(row=>Math.abs(Number(row.share_cents||0)));
    const totalWeight=weights.reduce((a,b)=>a+b,0)||rows.length;
    let used=0;
    rows.forEach((row,index)=>{
      let next;
      if(index===rows.length-1)next=target-used;
      else{next=Math.floor(target*(weights[index]||1)/totalWeight);used+=next;}
      updateAlloc.run(next*sign,row.id,userId,txnId);
    });
  }

  function removeLink(link,stamp=nowIso()){
    if(!link||link.state!=='active')return false;
    const txn=link.recipient_local_txn_id?recipientTxnStmt.get(link.recipient_user_id,link.recipient_local_txn_id):null;
    if(link.recipient_local_txn_id){
      deleteAlloc.run(link.recipient_user_id,link.recipient_local_txn_id);
      deleteTxn.run(link.recipient_user_id,link.recipient_local_txn_id);
    }
    markRemoved.run(stamp,stamp,link.id);
    return {kind:'removed',transactionId:link.transaction_id,localId:Number(link.recipient_local_txn_id||0)||null,
      description:txn?.description||'Transação',kindCode:link.financial_kind||null,amountCents:Number(txn?.amount_cents??link.source_amount_cents??0),
      dueMonth:txn?.due_month||null,dueYear:txn?.due_year||null,cardName:txn?.card_name||null};
  }

  function removeShare(shareId){
    const links=activeLinksByShare.all(Number(shareId||0));
    if(!links.length)return 0;
    return db.transaction(()=>{let n=0;for(const link of links)if(removeLink(link))n++;return n;})();
  }

  function materialize(share,row){
    const existing=linkByKey.get(share.recipient_user_id,share.id,row.remote_transaction_id);
    const stamp=nowIso();
    const amount=Number(row.share_cents||0);
    if(existing?.state==='active'&&existing.recipient_local_txn_id){
      const before=recipientTxnStmt.get(share.recipient_user_id,existing.recipient_local_txn_id);
      const old=Number(existing.source_amount_cents||0);
      const info=buildRaw(share,row);
      updateTxn.run(share.recipient_card_id,row.txn_date,row.description,amount,row.card_last4||share.card_last4||null,info,row.due_month,row.due_year,
        share.recipient_user_id,existing.recipient_local_txn_id);
      if(old!==amount)rescaleAllocations(share.recipient_user_id,existing.recipient_local_txn_id,old,amount);
      updateLink.run(row.owner_local_txn_id,share.recipient_card_id,row.bank_status||null,amount,stamp,existing.id);
      const changed=!before||String(before.txn_date||'')!==String(row.txn_date||'')||String(before.description||'')!==String(row.description||'')||
        Number(before.amount_cents||0)!==amount||String(before.card_number||'')!==String(row.card_last4||share.card_last4||'')||
        Number(before.due_month||0)!==Number(row.due_month||0)||Number(before.due_year||0)!==Number(row.due_year||0);
      return {localId:Number(existing.recipient_local_txn_id),created:false,changed,event:changed?{
        kind:'updated',transactionId:row.remote_transaction_id,localId:Number(existing.recipient_local_txn_id),description:row.description||'Transação',kindCode:row.financial_kind||null,
        amountCents:amount,beforeAmountCents:Number(before?.amount_cents??old),afterAmountCents:amount,
        beforeDate:before?.txn_date||null,afterDate:row.txn_date||null,beforeDescription:before?.description||null,afterDescription:row.description||null,
        beforeMonth:before?.due_month||null,beforeYear:before?.due_year||null,dueMonth:row.due_month||null,dueYear:row.due_year||null
      }:null};
    }
    const purchaseCategoryId = (row.category_name||row.category_id) && typeof resolvePurchaseCategoryId === 'function'
      ? (Number(resolvePurchaseCategoryId(share.recipient_user_id,row.category_name,row.category_id,row)||0)||null)
      : null;
    const insertValues=[share.recipient_user_id,share.recipient_card_id,row.txn_date,row.description,amount,row.card_last4||share.card_last4||null,
      buildRaw(share,row),row.due_month,row.due_year];
    if(hasPurchaseCategory)insertValues.push(purchaseCategoryId);
    insertValues.push(stamp);
    const txn=insertTxn.run(...insertValues);
    const localId=Number(txn.lastInsertRowid);
    const self=Number(selfPerson.get(share.recipient_user_id)?.id||0);
    if(self)addAlloc.run(share.recipient_user_id,localId,self,amount,stamp);
    const reactivated=!!existing;
    if(existing){
      reviveLink.run(row.owner_local_txn_id,localId,share.recipient_card_id,row.bank_status||null,amount,stamp,existing.id);
    }else{
      insertLink.run(share.id,share.recipient_user_id,share.owner_user_id,share.item_id,share.account_id,row.remote_transaction_id,row.owner_local_txn_id,
        localId,share.recipient_card_id,row.bank_status||null,amount,stamp,stamp);
    }
    return {localId,created:true,reactivated,event:{kind:reactivated?'reassigned':'assigned',transactionId:row.remote_transaction_id,localId,
      description:row.description||'Transação',kindCode:row.financial_kind||null,amountCents:amount,dueMonth:row.due_month||null,dueYear:row.due_year||null}};
  }

  function emitSharedEvents(share,events,source){
    if(!events.length||typeof notifySharedTransactionEvent!=='function')return;
    try{notifySharedTransactionEvent({share,events,source:source||'sync'});}catch(error){
      console.error('Falha ao registrar notificacao de transacao compartilhada:',error?.message||error);
    }
  }

  function syncShare(shareId,{notifyDuplicates=false,source='sync'}={}){
    const share=shareById.get(Number(shareId||0));
    if(!share||share.status!=='accepted'||!share.recipient_card_id){
      if(share)removeShare(share.id);
      return {created:0,updated:0,removed:0,duplicates:0,cardRequired:!!share&&share.status==='accepted'&&!share.recipient_card_id};
    }
    if(!shareAuthorized(share)){
      const removed=removeShare(share.id);
      return {created:0,updated:0,removed,duplicates:0,cardRequired:false,authorizationLost:true};
    }
    if(!recipientCardStmt.get(share.recipient_user_id,share.recipient_card_id)){
      removeShare(share.id);return {created:0,updated:0,removed:0,duplicates:0,cardRequired:true};
    }
    const rows=sourceRows(share);
    const keep=new Set();
    const events=[];
    const out={created:0,updated:0,removed:0,duplicates:0,cardRequired:false};
    for(const row of rows){
      keep.add(String(row.remote_transaction_id));
      const existing=linkByKey.get(share.recipient_user_id,share.id,row.remote_transaction_id);
      if(duplicateService){
        const dup=duplicateService.sharedCheck(share.recipient_user_id,share,row,{notify:notifyDuplicates});
        if(dup.blocked){
          if(existing?.state==='active'&&existing.recipient_local_txn_id&&removeLink(existing))out.removed++;
          out.duplicates++;
          continue;
        }
      }
      const made=materialize(share,row);
      if(made.created)out.created++;else out.updated++;
      if(made.event&&(made.event.kind!=='updated'||source==='bank_sync'))events.push(made.event);
    }
    for(const link of activeLinksByShare.all(share.id)){
      if(!keep.has(String(link.transaction_id))){
        const removed=removeLink(link);
        if(removed){out.removed++;events.push(removed);}
      }
    }
    emitSharedEvents(share,events,source);
    return {...out,events:events.length};
  }

  function syncRecipientProjectionsForOwner(ownerUserId,itemId=null,{notifyDuplicates=true,source='sync'}={}){
    return performanceMonitor.measureSync('pluggy.cardSharing',()=>{
    const sql=`SELECT id FROM pluggy_card_ending_shares WHERE owner_user_id=? AND status='accepted' ${itemId?'AND item_id=?':''} ORDER BY id`;
    const shares=itemId?db.prepare(sql).all(ownerUserId,itemId):db.prepare(sql).all(ownerUserId);
    const total={shares:shares.length,created:0,updated:0,removed:0,duplicates:0,events:0};
    for(const row of shares){
      const one=syncShare(row.id,{notifyDuplicates,source});
      for(const k of ['created','updated','removed','duplicates','events'])total[k]+=Number(one[k]||0);
    }
    return total;
    });
  }

  return {recipientCards,getByLocalId,resolveRecipientCard,configureRecipientCard,syncShare,syncRecipientProjectionsForOwner,removeShare};
}

module.exports={createSharedFinanceService};
