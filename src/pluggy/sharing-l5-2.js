'use strict';
const {currentStatementMonth,plusMonths,MONTH}=require('./policy-l3');
const {createSharedFinanceService}=require('./shared-finance-fin07c1');
const SCOPES=new Set(['current','all','next','new','custom']);
const nowIso=()=>new Date().toISOString();
function err(code){const e=new Error(code);e.code=code;return e;}
function pair(a,b){a=Number(a||0);b=Number(b||0);return a<b?[a,b]:[b,a];}
function validLast4(v){return /^\d{4}$/.test(String(v||''));}

function createShareService(db,{notifyShareEvent=null,notifySharedTransactionEvent=null,duplicateService=null,sharedFinanceService=null,resolvePurchaseCategoryId=null}={}){
  const sharedFinance=sharedFinanceService||createSharedFinanceService(db,{duplicateService,notifySharedTransactionEvent,resolvePurchaseCategoryId});
  const accountStmt=db.prepare(`SELECT a.*,l.card_id,c.name AS card_name,c.close_day,c.due_day,c.active AS card_active
    FROM pluggy_accounts a
    LEFT JOIN pluggy_account_links l ON l.user_id=a.user_id AND l.item_id=a.item_id AND l.account_id=a.account_id
    LEFT JOIN cards c ON c.user_id=a.user_id AND c.id=l.card_id
    WHERE a.user_id=? AND a.item_id=? AND a.account_id=?`);
  const candidateStmt=db.prepare(`SELECT p.id AS person_id,p.name AS person_name,pal.linked_user_id AS recipient_user_id,
      u.name AS recipient_name,u.email AS recipient_email
    FROM people p
    JOIN person_app_links pal ON pal.owner_user_id=p.user_id AND pal.person_id=p.id
    JOIN users u ON u.id=pal.linked_user_id AND COALESCE(u.status,'active')='active'
    JOIN friendships f ON f.status='active' AND (
      (f.user_low_id=p.user_id AND f.user_high_id=pal.linked_user_id) OR
      (f.user_high_id=p.user_id AND f.user_low_id=pal.linked_user_id)
    )
    WHERE p.user_id=? AND p.id=? AND COALESCE(p.active,1)=1 AND COALESCE(p.status,'active')<>'deleted' LIMIT 1`);
  const candidatesStmt=db.prepare(`SELECT DISTINCT p.id AS person_id,p.name AS person_name,pal.linked_user_id AS recipient_user_id,
      u.name AS recipient_name,u.email AS recipient_email
    FROM people p
    JOIN person_app_links pal ON pal.owner_user_id=p.user_id AND pal.person_id=p.id
    JOIN users u ON u.id=pal.linked_user_id AND COALESCE(u.status,'active')='active'
    JOIN friendships f ON f.status='active' AND (
      (f.user_low_id=p.user_id AND f.user_high_id=pal.linked_user_id) OR
      (f.user_high_id=p.user_id AND f.user_low_id=pal.linked_user_id)
    )
    WHERE p.user_id=? AND COALESCE(p.active,1)=1 AND COALESCE(p.status,'active')<>'deleted'
    ORDER BY p.name COLLATE NOCASE`);
  const endingStmt=db.prepare(`SELECT e.*,p.name AS person_name FROM pluggy_card_endings e
    LEFT JOIN people p ON p.user_id=e.user_id AND p.id=e.person_id
    WHERE e.user_id=? AND e.item_id=? AND e.account_id=? AND e.last4=?`);
  const shareById=db.prepare('SELECT * FROM pluggy_card_ending_shares WHERE id=?');
  const existingShare=db.prepare(`SELECT * FROM pluggy_card_ending_shares
    WHERE owner_user_id=? AND item_id=? AND account_id=? AND card_last4=? AND recipient_user_id=?`);
  const insertShare=db.prepare(`INSERT INTO pluggy_card_ending_shares
    (owner_user_id,recipient_user_id,owner_person_id,item_id,account_id,card_last4,local_card_id,card_label,status,scope,start_month,baseline_at,created_at,updated_at,responded_at,revoked_at)
    VALUES(?,?,?,?,?,?,?,?,'pending',NULL,NULL,NULL,?,?,NULL,NULL)`);
  const resetShare=db.prepare(`UPDATE pluggy_card_ending_shares SET owner_person_id=?,local_card_id=?,card_label=?,status='pending',scope=NULL,start_month=NULL,
    baseline_at=NULL,updated_at=?,responded_at=NULL,revoked_at=NULL WHERE id=? AND owner_user_id=?`);
  const acceptShare=db.prepare(`UPDATE pluggy_card_ending_shares SET status='accepted',scope=?,start_month=?,baseline_at=?,recipient_card_id=?,updated_at=?,responded_at=?,revoked_at=NULL
    WHERE id=? AND recipient_user_id=? AND status='pending'`);
  const rejectShare=db.prepare(`UPDATE pluggy_card_ending_shares SET status='rejected',updated_at=?,responded_at=? WHERE id=? AND recipient_user_id=? AND status='pending'`);
  const revokeShare=db.prepare(`UPDATE pluggy_card_ending_shares SET status='revoked',updated_at=?,revoked_at=? WHERE id=? AND owner_user_id=? AND status IN ('pending','accepted')`);
  const leaveShare=db.prepare(`UPDATE pluggy_card_ending_shares SET status='revoked',updated_at=?,revoked_at=? WHERE id=? AND recipient_user_id=? AND status='accepted'`);
  const revokeEndingOthers=db.prepare(`UPDATE pluggy_card_ending_shares SET status='revoked',updated_at=?,revoked_at=?
    WHERE owner_user_id=? AND item_id=? AND account_id=? AND card_last4=? AND status IN ('pending','accepted')
      AND (? IS NULL OR owner_person_id<>?)`);
  const clearBaseline=db.prepare('DELETE FROM pluggy_ending_share_baseline WHERE share_id=?');
  const seedBaseline=db.prepare(`INSERT OR IGNORE INTO pluggy_ending_share_baseline(share_id,transaction_id,recorded_at)
    SELECT ?,transaction_id,? FROM pluggy_transactions WHERE user_id=? AND item_id=? AND account_id=? AND card_last4=?`);
  const ownerAccountShares=db.prepare(`SELECT s.*,u.name AS recipient_name,u.email AS recipient_email,p.name AS person_name
    FROM pluggy_card_ending_shares s JOIN users u ON u.id=s.recipient_user_id JOIN people p ON p.id=s.owner_person_id AND p.user_id=s.owner_user_id
    WHERE s.owner_user_id=? AND s.item_id=? AND s.account_id=? ORDER BY s.card_last4,s.id DESC`);
  const incomingShares=db.prepare(`SELECT s.*,u.name AS owner_name,u.email AS owner_email,p.name AS person_name,rc.name AS recipient_card_name
    FROM pluggy_card_ending_shares s JOIN users u ON u.id=s.owner_user_id JOIN people p ON p.id=s.owner_person_id AND p.user_id=s.owner_user_id
    LEFT JOIN cards rc ON rc.id=s.recipient_card_id AND rc.user_id=s.recipient_user_id
    WHERE s.recipient_user_id=? ORDER BY CASE s.status WHEN 'pending' THEN 0 WHEN 'accepted' THEN 1 ELSE 2 END,s.updated_at DESC`);
  const outgoingShares=db.prepare(`SELECT s.*,u.name AS recipient_name,u.email AS recipient_email,p.name AS person_name
    FROM pluggy_card_ending_shares s
    JOIN users u ON u.id=s.recipient_user_id
    JOIN people p ON p.id=s.owner_person_id AND p.user_id=s.owner_user_id
    WHERE s.owner_user_id=? ORDER BY CASE s.status WHEN 'pending' THEN 0 WHEN 'accepted' THEN 1 ELSE 2 END,s.updated_at DESC`);
  const selfPerson=db.prepare(`SELECT id FROM people WHERE user_id=? AND COALESCE(profile_kind,CASE WHEN COALESCE(is_owner,0)=1 THEN 'self' ELSE 'contact' END)='self'
    AND COALESCE(status,'active')<>'deleted' ORDER BY id LIMIT 1`);

  function activeFriendship(ownerUserId,recipientUserId){
    const [low,high]=pair(ownerUserId,recipientUserId);
    return !!db.prepare("SELECT 1 FROM friendships WHERE user_low_id=? AND user_high_id=? AND status='active'").get(low,high);
  }
  function activePersonLink(share){
    return !!db.prepare(`SELECT 1 FROM person_app_links WHERE owner_user_id=? AND person_id=? AND linked_user_id=?`)
      .get(share.owner_user_id,share.owner_person_id,share.recipient_user_id);
  }
  function activeEndingBinding(share){
    if(!validLast4(share.card_last4))return false;
    return !!db.prepare(`SELECT 1 FROM pluggy_card_endings
      WHERE user_id=? AND item_id=? AND account_id=? AND last4=? AND classification='card' AND person_id=?`)
      .get(share.owner_user_id,share.item_id,share.account_id,share.card_last4,share.owner_person_id);
  }
  function account(ownerUserId,itemId,accountId){
    const row=accountStmt.get(ownerUserId,itemId,accountId);
    if(!row)throw err('L52_ACCOUNT_NOT_FOUND');
    if(!row.card_id||!row.card_active)throw err('L52_CARD_LINK_REQUIRED');
    return row;
  }
  function candidates(ownerUserId){return candidatesStmt.all(ownerUserId);}
  function notify(payload){if(typeof notifyShareEvent==='function')notifyShareEvent(payload);}
  function revokeByEnding(ownerUserId,itemId,accountId,last4,keepPersonId=null){
    if(!validLast4(last4))throw err('L52_ENDING_REQUIRED');
    const stamp=nowIso();
    const active=db.prepare(`SELECT * FROM pluggy_card_ending_shares WHERE owner_user_id=? AND item_id=? AND account_id=? AND card_last4=?
      AND status IN ('pending','accepted') AND (? IS NULL OR owner_person_id<>?)`).all(ownerUserId,itemId,accountId,last4,keepPersonId,keepPersonId);
    revokeEndingOthers.run(stamp,stamp,ownerUserId,itemId,accountId,last4,keepPersonId,keepPersonId);
    for(const share of active){
      if(duplicateService?.resolveByShare)duplicateService.resolveByShare(share.id);
      sharedFinance.removeShare(share.id);
      notify({kind:'revoked',share:{...share,status:'revoked',revoked_at:stamp}});
    }
    return active.length;
  }
  function invite(ownerUserId,itemId,accountId,last4,personId){
    const a=account(ownerUserId,itemId,accountId);
    const end=endingStmt.get(ownerUserId,itemId,accountId,last4);
    if(!end||end.classification!=='card'||Number(end.person_id)!==Number(personId||0))throw err('L52_ENDING_PERSON_REQUIRED');
    const candidate=candidateStmt.get(ownerUserId,Number(personId||0));
    if(!candidate||!activeFriendship(ownerUserId,candidate.recipient_user_id))throw err('L52_ACTIVE_FRIEND_REQUIRED');
    const stamp=nowIso();
    revokeByEnding(ownerUserId,itemId,accountId,last4,Number(personId));
    let share=existingShare.get(ownerUserId,itemId,accountId,last4,candidate.recipient_user_id);
    if(share&&share.status==='accepted')return {...share,unchanged:true};
    let shouldNotify=false;
    db.transaction(()=>{
      const cardLabel=`${a.card_name||a.name||'Cartão'} • final ${last4}`;
      if(share){
        if(share.status==='pending'&&Number(share.owner_person_id)===Number(personId))return;
        resetShare.run(candidate.person_id,a.card_id,cardLabel,stamp,share.id,ownerUserId);
        clearBaseline.run(share.id);shouldNotify=true;
      }else{
        const info=insertShare.run(ownerUserId,candidate.recipient_user_id,candidate.person_id,itemId,accountId,last4,a.card_id,cardLabel,stamp,stamp);
        share=shareById.get(Number(info.lastInsertRowid));shouldNotify=true;
      }
    })();
    share=shareById.get(share.id);
    if(shouldNotify)notify({kind:'invite',share,recipientName:candidate.recipient_name,personName:candidate.person_name});
    return {...share,unchanged:!shouldNotify};
  }
  function syncEndingShare(ownerUserId,itemId,accountId,last4){
    const end=endingStmt.get(ownerUserId,itemId,accountId,last4);
    if(!end||end.classification!=='card'||!end.person_id){
      revokeByEnding(ownerUserId,itemId,accountId,last4,null);
      return {last4,action:'revoked',share:null};
    }
    revokeByEnding(ownerUserId,itemId,accountId,last4,Number(end.person_id));
    const candidate=candidateStmt.get(ownerUserId,Number(end.person_id));
    if(!candidate||!activeFriendship(ownerUserId,candidate.recipient_user_id))return {last4,action:'local-only',share:null};
    const share=invite(ownerUserId,itemId,accountId,last4,end.person_id);
    return {last4,action:share.unchanged?'kept':'invited',share};
  }
  function computeScope(share,input={}){
    const scope=String(input.scope||'').trim();
    if(!SCOPES.has(scope))throw err('L52_SCOPE_INVALID');
    if(scope==='all'||scope==='new')return {scope,startMonth:null};
    if(scope==='custom'){
      const month=String(input.initial_month||'').trim();
      if(!MONTH.test(month))throw err('L52_MONTH_INVALID');
      return {scope,startMonth:month};
    }
    const manual=String(input.reference_month||'').trim();
    let anchor=MONTH.test(manual)?manual:null;
    if(!anchor){
      const card=db.prepare('SELECT close_day FROM cards WHERE id=? AND user_id=?').get(share.local_card_id,share.owner_user_id);
      anchor=currentStatementMonth(card?.close_day);
    }
    if(!anchor)throw err('L52_REFERENCE_REQUIRED');
    return {scope,startMonth:scope==='next'?plusMonths(anchor,1):anchor};
  }
  function respond(recipientUserId,shareId,input={}){
    const share=shareById.get(Number(shareId||0));
    if(!share||Number(share.recipient_user_id)!==Number(recipientUserId))throw err('L52_SHARE_NOT_FOUND');
    if(share.status!=='pending')throw err('L52_SHARE_NOT_PENDING');
    if(!activeFriendship(share.owner_user_id,recipientUserId)||!activePersonLink(share)||!activeEndingBinding(share))throw err('L52_ACTIVE_FRIEND_REQUIRED');
    const action=String(input.action||'accept').trim().toLowerCase();
    const stamp=nowIso();
    if(action==='reject'){
      if(rejectShare.run(stamp,stamp,share.id,recipientUserId).changes!==1)throw err('L52_SHARE_NOT_PENDING');
      const next=shareById.get(share.id);notify({kind:'rejected',share:next});return next;
    }
    if(action!=='accept')throw err('L52_ACTION_INVALID');
    const policy=computeScope(share,input);
    const recipientCardId=db.transaction(()=>{
      const cardId=sharedFinance.resolveRecipientCard(share,input);
      clearBaseline.run(share.id);
      let baselineAt=null;
      if(policy.scope==='new'){
        baselineAt=stamp;seedBaseline.run(share.id,stamp,share.owner_user_id,share.item_id,share.account_id,share.card_last4);
      }
      if(acceptShare.run(policy.scope,policy.startMonth,baselineAt,cardId,stamp,stamp,share.id,recipientUserId).changes!==1)throw err('L52_SHARE_NOT_PENDING');
      return cardId;
    })();
    const next=shareById.get(share.id);notify({kind:'accepted',share:next});
    sharedFinance.syncShare(next.id,{notifyDuplicates:true});
    return {...next,recipient_card_id:recipientCardId};
  }
  function revoke(ownerUserId,shareId){
    const share=shareById.get(Number(shareId||0));
    if(!share||Number(share.owner_user_id)!==Number(ownerUserId))throw err('L52_SHARE_NOT_FOUND');
    const stamp=nowIso();
    if(revokeShare.run(stamp,stamp,share.id,ownerUserId).changes!==1)throw err('L52_SHARE_NOT_ACTIVE');
    if(duplicateService?.resolveByShare)duplicateService.resolveByShare(share.id);
    sharedFinance.removeShare(share.id);
    const next=shareById.get(share.id);notify({kind:'revoked',share:next});return next;
  }
  function leave(recipientUserId,shareId){
    const share=shareById.get(Number(shareId||0));
    if(!share||Number(share.recipient_user_id)!==Number(recipientUserId))throw err('L52_SHARE_NOT_FOUND');
    const stamp=nowIso();
    if(leaveShare.run(stamp,stamp,share.id,recipientUserId).changes!==1)throw err('L52_SHARE_NOT_ACTIVE');
    if(duplicateService?.resolveByShare)duplicateService.resolveByShare(share.id);
    sharedFinance.removeShare(share.id);
    const next=shareById.get(share.id);notify({kind:'left',share:next});return next;
  }
  function revokeItem(ownerUserId,itemId){
    const active=db.prepare(`SELECT id FROM pluggy_card_ending_shares WHERE owner_user_id=? AND item_id=? AND status IN ('pending','accepted') ORDER BY id`).all(ownerUserId,itemId);
    for(const row of active)revoke(ownerUserId,row.id);
    return active.length;
  }
  function listOwnerAccount(ownerUserId,itemId,accountId){return ownerAccountShares.all(ownerUserId,itemId,accountId);}
  function listIncoming(recipientUserId){
    return incomingShares.all(recipientUserId).map(row=>({...row,
      friendshipActive:activeFriendship(row.owner_user_id,recipientUserId),
      personLinkActive:activePersonLink(row),endingBindingActive:activeEndingBinding(row)}));
  }
  function listOutgoing(ownerUserId){return outgoingShares.all(ownerUserId);}
  function listSharedRowsForRecipient(){
    // FIN-07C1: transações aceitas são materializadas como transações locais do destinatário.
    // Esta API permanece apenas por compatibilidade com o ledger antigo para não duplicar linhas.
    return [];
  }
  function recipientCards(recipientUserId){return sharedFinance.recipientCards(recipientUserId);}
  function configureRecipientCard(recipientUserId,shareId,input){return sharedFinance.configureRecipientCard(recipientUserId,shareId,input);}
  function syncShare(shareId,options){return sharedFinance.syncShare(shareId,options);}
  function syncRecipientProjectionsForOwner(ownerUserId,itemId,options){return sharedFinance.syncRecipientProjectionsForOwner(ownerUserId,itemId,options);}
  function getSharedByLocalId(userId,localId){return sharedFinance.getByLocalId(userId,localId);}

  return {candidates,invite,syncEndingShare,revokeByEnding,respond,revoke,leave,revokeItem,listOwnerAccount,listIncoming,listOutgoing,listSharedRowsForRecipient,recipientCards,configureRecipientCard,syncShare,syncRecipientProjectionsForOwner,getSharedByLocalId,activeFriendship,activePersonLink,activeEndingBinding,computeScope};
}
module.exports={createShareService,SCOPES};
