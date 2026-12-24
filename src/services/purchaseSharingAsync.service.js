'use strict';

// E08-I: novo caminho MariaDB isolado, nao importado por server.runtime.js.
// So novas compras locais simples, em escopo INDIVIDUAL, podem passar pelo fluxo.
// Nenhum estado financeiro e confirmado fora da transacao compartilhada entre contas.
const crypto = require('node:crypto');
const { createPurchaseSharingAsyncRepository, id, exactCents } = require('../repositories/purchaseSharingAsync.repository');

function fail(code) { const e=new Error(code);e.code=code;throw e; }
function safeJson(value) { return JSON.stringify(value); }
function normalizeCategory(value) {
  const name=String(value || '').replace(/\s+/g,' ').trim().slice(0,60);
  return {name, key:name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()};
}
function month(source) {
  const m=Number(source?.due_month),y=Number(source?.due_year);
  if(!Number.isSafeInteger(m)||m<1||m>12||!Number.isSafeInteger(y)||y<2000||y>2100)fail('SHARING_COMPETENCE_INVALID');
  return {m,y};
}
function periodEqual(a,b) {return Number(a.due_month)===Number(b.due_month)&&Number(a.due_year)===Number(b.due_year);}
function validStamp(stamp) {return typeof stamp==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:/.test(stamp);}
function createPurchaseSharingAsyncService({persistence,repository,now=()=>new Date().toISOString(),dueDate}={}) {
  const repo=repository || createPurchaseSharingAsyncRepository({persistence});
  const calculateDue=dueDate || (args=>require('../dueDate').computeDueDate(args));
  const stamp=()=>{const ts=now();if(!validStamp(ts))fail('SHARING_TIMESTAMP_INVALID');return ts;};
  const resultOf=async(r,p)=>r.byProjectionId(p.id);
  const ownerRecipient=(owner,recipient,work)=>repo.paired(id(owner),id(recipient),work);

  async function validatedSource(r,owner,recipient,txnId,{requireShare=true}={}) {
    const source=await r.source(owner,id(txnId));
    if(!source || Number(source.card_active)!==1)fail('SHARING_SOURCE_UNAVAILABLE');
    // Nao fingir suportar recorrencia, parte de familia, integracao bancaria ou cartão compartilhado.
    if(source.import_id!=null || source.recurring_rule_id!=null || source.parent_txn_id!=null ||
       await r.importedFinancialLink(owner,txnId) || await r.financialGuard(owner,txnId) ||
       await r.localCardShare(owner,source.card_id) || await r.receivedFromAnother(owner,txnId))fail('SHARING_SOURCE_COMPLEX_UNSUPPORTED');
    if(await r.hasChild?.(owner,txnId))fail('SHARING_SOURCE_FAMILY_UNSUPPORTED');
    const effective=await r.effectiveFrom();
    if(requireShare && effective?.value && String(source.created_at||'')<String(effective.value))
      fail('SHARING_HISTORICAL_SEND_REQUIRES_EXPLICIT_AUTH');
    const period=month(source);
    if(await r.isClosed(owner,period.m,period.y))fail('SHARING_OWNER_MONTH_CLOSED');
    const allocation=await r.allocation(owner,txnId,recipient);
    if(requireShare && (!allocation || Number(allocation.person_active)!==1 || allocation.person_status==='deleted' ||
      exactCents(allocation.share_cents)===0))fail('SHARING_ALLOCATION_UNAVAILABLE');
    if(requireShare && !await r.activeFriend(owner,recipient))fail('SHARING_FRIENDSHIP_REQUIRED');
    if(requireShare && await r.hasAnyFutureBlock(owner,recipient))fail('SHARING_FUTURE_DECISION_UNSUPPORTED');
    return {source,allocation,period,amount:allocation?exactCents(allocation.share_cents):0};
  }
  async function notification(r,p,type,title,body,actor) {
    const period=await r.source(p.owner_user_id,p.owner_txn_id);
    const href=period?`/month/${period.due_year}/${period.due_month}`:'/geral';
    await r.notify(p.recipient_user_id,type,title,body,href,p.id,stamp());
    await r.event(p,type,actor,stamp());
  }
  async function sourceCategory(r,owner,recipient,txnId,ts) {
    const category=await r.sourceCategory(owner,txnId);
    if(!category?.name)return null;
    const {name,key}=normalizeCategory(category.name);
    if(!name||!key)return null;
    const found=await r.recipientCategory(recipient,key);
    if(found) {if(Number(found.active)===0)await r.activateCategory(recipient,id(found.id),ts);return id(found.id);}
    const next=await r.nextCategoryOrder(recipient);
    return r.createCategory(recipient,name,key,Number(next?.n||0)+1,ts);
  }
  async function recipientCard(r,owner,recipient,source,ts) {
    const mapping=await r.mappedCard(recipient,owner,source.card_id);
    if(mapping)return {cardId:id(mapping.id),syntheticId:null};
    let synthetic=await r.synthetic(recipient,owner);
    if(synthetic)return {cardId:id(synthetic.card_id),syntheticId:id(synthetic.card_id)};
    let last4;
    for(let i=0;i<40;i++) {
      const trial=String(crypto.randomInt(0,10000)).padStart(4,'0');
      if(!await r.cardLast4(recipient,trial)) {last4=trial;break;}
    }
    if(!last4)fail('SHARING_VIRTUAL_CARD_LAST4_EXHAUSTED');
    const cardId=await r.newSyntheticCard(recipient,owner,last4,ts);
    await r.newSyntheticLink(recipient,owner,cardId,last4,ts);
    return {cardId,syntheticId:cardId};
  }
  async function refreshStatement(r,recipient,card,m,y,ts) {
    if(!card)return;
    const current=await r.statement(recipient,card,m,y);
    const sources=await r.activeSyntheticSources(recipient,card,m,y);
    if(!sources.length) {
      if(current && (exactCents(current.paid_cents)!==0 || current.override_due_date))fail('SHARING_SYNTHETIC_STATEMENT_PROTECTED');
      if(current)await r.deleteEmptyStatement(recipient,card,m,y);
      return;
    }
    const dates=sources.map(s=>calculateDue({year:y,month:m,dueDay:Number(s.due_day||0),holidayScope:s.holiday_scope||'BR'})).filter(Boolean);
    if(dates.length)await r.saveStatement(recipient,card,m,y,dates.sort()[0],ts);
  }
  async function materialize(r,p,source,{existingTxnId=null,manualSnapshot=null,decision=null}={}) {
    const owner=id(p.owner_user_id),recipient=id(p.recipient_user_id),ts=stamp(),amount=exactCents(p.shared_amount_cents);
    const {m,y}=month(source);
    if(await r.isClosed(recipient,m,y))fail('SHARING_RECIPIENT_MONTH_CLOSED');
    const target=await recipientCard(r,owner,recipient,source,ts);
    const category=await sourceCategory(r,owner,recipient,source.id,ts);
    // NAO copiar raw_json do titular: pode conter metadados bancarios privados.
    const raw=safeJson({acerttaPayShared:true,sharingVersion:'8.0.0',shareProjectionId:id(p.id),
      ownerUserId:owner,ownerTxnId:id(source.id),ownerCardId:id(source.card_id),sourceAmountCents:amount});
    let txnId;
    if(existingTxnId) {
      txnId=id(existingTxnId);
      const result=await r.editRecipientTxn(recipient,txnId,target.cardId,source,amount,raw,category);
      if(Number(result.changes)!==1)fail('SHARING_REPLACE_NOT_CONFIRMED');
      const del=await r.deleteRecipientAllocations(recipient,txnId);
      if(!del || Number(del.changes)<0)fail('SHARING_ALLOCATION_DELETE_FAILED');
    } else {
      txnId=await r.insertRecipientTxn(recipient,target.cardId,source,amount,category,raw,ts);
    }
    const self=await r.selfPerson(recipient);
    if(!self)fail('SHARING_RECIPIENT_PROFILE_REQUIRED');
    await r.insertSelfAllocation(recipient,txnId,id(self.id),amount,ts);
    const state={state:'active',recipientTxnId:txnId,recipientCardId:target.cardId,syntheticCardId:target.syntheticId,
      manualSnapshot:manualSnapshot?safeJson(manualSnapshot):null,duplicateDecision:decision,
      recipientCreated:!existingTxnId,stamp:ts};
    await r.updateProjection(p.id,state);
    const latest=await resultOf(r,p);
    await r.event(latest,existingTxnId?'duplicate_replaced_manual':'materialized',recipient,ts,null,
      safeJson({recipientTxnId:txnId,amountCents:amount}));
    if(target.syntheticId)await refreshStatement(r,recipient,target.syntheticId,m,y,ts);
    await r.notify(recipient,'purchase_share_received','Compra recebida',
      `${source.description} · compartilhamento recebido`, `/month/${y}/${m}`,p.id,ts);
    return {status:'active',projectionId:id(p.id),recipientTxnId:txnId};
  }

  async function syncOne(ownerUserId,txnId,recipientUserId) {
    return ownerRecipient(ownerUserId,recipientUserId,async(r,owner,recipient)=>{
      const {source,allocation,period,amount}=await validatedSource(r,owner,recipient,id(txnId));
      const existing=await r.existingProjection(owner,source.id,recipient);
      if(existing) {
        if(['active','duplicate_pending','duplicate_kept_existing','projection_pending_closed_month'].includes(existing.state)
            && id(existing.owner_person_id)===id(allocation.person_id)
            && exactCents(existing.shared_amount_cents)===amount && id(existing.owner_card_id)===id(source.card_id))
          {
            if(existing.state==='active') {
              const receipt=await r.recipientTxn(recipient,existing.recipient_txn_id);
              if(!receipt || !periodEqual(receipt,source) || receipt.txn_date!==source.txn_date ||
                receipt.description!==source.description || exactCents(receipt.amount_str)!==amount)
                fail('SHARING_EXISTING_CHANGE_UNSUPPORTED');
            }
            return {status:existing.state,projectionId:id(existing.id),unchanged:true};
          }
        fail('SHARING_EXISTING_CHANGE_UNSUPPORTED');
      }
      if(await r.hasAnyFutureBlock(owner,recipient))fail('SHARING_FUTURE_DECISION_UNSUPPORTED');
      const ts=stamp(),closed=!!await r.isClosed(recipient,period.m,period.y);
      const duplicates=closed?[]:await r.candidates(recipient,source,amount);
      const state=closed?'projection_pending_closed_month':duplicates.length?'duplicate_pending':'eligible';
      const projectionId=await r.newProjection({owner,recipient,txn:source.id,personId:allocation.person_id,
        card:source.card_id,amount,state,candidates:duplicates.length?safeJson(duplicates.map(d=>({
          id:id(d.id),safeReplace:d.import_id==null,cardId:id(d.card_id),
          amountCents:exactCents(d.amount_cents)}))):null,stamp:ts});
      const p=await r.byProjectionId(projectionId);
      await r.event(p,'created_eligible',owner,ts);
      if(closed) {
        await r.updateProjection(p.id,{state,stamp:ts,pending:safeJson({kind:'create',toMonth:period.m,toYear:period.y})});
        await notification(r,p,'purchase_share_closed_month','Compra aguardando reabertura',
          `Há uma compra compartilhada aguardando a competência ${period.m}/${period.y}.`,owner);
        return {status:state,projectionId};
      }
      if(duplicates.length) {
        await notification(r,p,'purchase_share_duplicate','Compra recebida precisa de revisão',
          'Revise a possível duplicidade antes de incluir a compra recebida.',owner);
        return {status:state,projectionId,candidateCount:duplicates.length};
      }
      return materialize(r,p,source);
    });
  }

  async function decideDuplicate(recipientUserId,projectionId,decision,candidateTxnId) {
    const recipient=id(recipientUserId),pid=id(projectionId);
    const choice=String(decision);
    if(!['keep_existing','show_both','replace_manual'].includes(choice))fail('SHARING_DUPLICATE_DECISION_INVALID');
    // O primeiro SELECT apenas descobre a contraparte; a validacao ocorre dentro do lock.
    const info=await repo.lookup?.(pid);
    if(!info)fail('SHARING_PROJECTION_NOT_FOUND');
    return ownerRecipient(info.owner_user_id,recipient,async(r,owner,rec)=>{
      const p=await r.byProjectionId(pid);
      if(!p||id(p.recipient_user_id)!==rec||id(p.owner_user_id)!==owner||p.state!=='duplicate_pending')fail('SHARING_DUPLICATE_NOT_AVAILABLE');
      const {source,allocation,amount,period}=await validatedSource(r,owner,rec,p.owner_txn_id);
      if(id(allocation.person_id)!==id(p.owner_person_id)||amount!==exactCents(p.shared_amount_cents))fail('SHARING_SOURCE_CHANGED');
      if(await r.isClosed(rec,period.m,period.y))fail('SHARING_RECIPIENT_MONTH_CLOSED');
      const ts=stamp();
      if(choice==='keep_existing') {
        await r.updateProjection(p.id,{state:'duplicate_kept_existing',duplicateDecision:'keep_existing',stamp:ts});
        await r.event(p,'duplicate_keep_existing',rec,ts);
        return {status:'duplicate_kept_existing',projectionId:pid};
      }
      if(choice==='show_both')return materialize(r,p,source,{decision:'show_both'});
      const candidates=JSON.parse(p.duplicate_candidates_json||'[]');
      const candidateId=id(candidateTxnId);
      if(!candidates.some(c=>id(c.id)===candidateId&&c.safeReplace))fail('SHARING_DUPLICATE_REPLACE_INVALID');
      const old=await r.recipientTxn(rec,candidateId);
      if(!old||old.import_id!=null||!periodEqual(old,source)||old.txn_date!==source.txn_date||
        exactCents(old.amount_str)!==amount||await r.financialManualGuard(rec,candidateId)||
        await r.localRecipientShare(candidateId) || await r.ownedShare(rec,candidateId) ||
        old.recurring_rule_id!=null || old.parent_txn_id!=null)
        fail('SHARING_DUPLICATE_REPLACE_INVALID');
      const allocations=await r.recipientAllocations(rec,candidateId),self=await r.selfPerson(rec);
      if(!self||allocations.some(a=>id(a.person_id)!==id(self.id)))fail('SHARING_DUPLICATE_LOCAL_ALLOCATIONS_UNSUPPORTED');
      const manual={transaction:{card_id:id(old.card_id),txn_date:old.txn_date,description:old.description,
        amount_cents:exactCents(old.amount_str),card_number:old.card_number??null,raw_json:old.raw_json??null,
        due_month:Number(old.due_month),due_year:Number(old.due_year),purchase_category_id:old.purchase_category_id??null},
        allocations:allocations.map(a=>({person_id:id(a.person_id),share_cents:exactCents(a.share_cents)}))};
      return materialize(r,p,source,{existingTxnId:candidateId,manualSnapshot:manual,decision:'replace_manual'});
    });
  }

  async function removeReceived(r,p,{next='removed',actor,requireWithdraw=false}={}) {
    const recipient=id(p.recipient_user_id),owner=id(p.owner_user_id),ts=stamp();
    if(!['active','duplicate_pending','duplicate_kept_existing','projection_pending_closed_month'].includes(p.state))
      fail('SHARING_REMOVAL_STATE_UNSUPPORTED');
    if(requireWithdraw){
      const a=await r.allocation(owner,p.owner_txn_id,recipient);
      if(a && exactCents(a.share_cents)!==0)fail('SHARING_ALLOCATION_STILL_PRESENT');
    }
    const receipt=p.recipient_txn_id?await r.recipientTxn(recipient,p.recipient_txn_id):null;
    if(p.recipient_txn_id && !receipt)fail('SHARING_RECIPIENT_TXN_NOT_FOUND');
    const period=receipt?month(receipt):null;
    if(period && await r.isClosed(recipient,period.m,period.y)) {
      if(next!=='removed')fail('SHARING_RECIPIENT_MONTH_CLOSED');
      await r.updateProjection(p.id,{state:'source_removed_pending',stamp:ts,
        recipientTxnId:p.recipient_txn_id,recipientCardId:p.recipient_card_id,
        syntheticCardId:p.synthetic_card_id,manualSnapshot:p.manual_snapshot_json,
        pending:safeJson({kind:'remove',nextState:'removed'})});
      await notification(r,p,'purchase_share_closed_month','Remoção aguardando reabertura',
        'Existe uma compra recebida em competência fechada.',actor);
      return {status:'source_removed_pending',projectionId:id(p.id)};
    }
    const snapshot=receipt?{
      transaction:{card_id:receipt.card_id,txn_date:receipt.txn_date,description:receipt.description,
        amount_cents:exactCents(receipt.amount_str),due_month:receipt.due_month,due_year:receipt.due_year},
      allocations:await r.recipientAllocations(recipient,p.recipient_txn_id)
    }:null;
    if(receipt) {
      await r.deleteRecipientAllocations(recipient,p.recipient_txn_id);
      if(p.manual_snapshot_json) {
        const manual=JSON.parse(p.manual_snapshot_json);
        const restored=await r.restoreRecipientTxn(recipient,p.recipient_txn_id,manual.transaction);
        if(Number(restored.changes)!==1)fail('SHARING_RESTORE_FAILED');
        for(const a of manual.allocations||[])await r.insertSelfAllocation(recipient,p.recipient_txn_id,id(a.person_id),exactCents(a.share_cents),ts);
      } else {
        const deleted=await r.removeRecipientTxn(recipient,p.recipient_txn_id);
        if(Number(deleted.changes)!==1)fail('SHARING_RECIPIENT_DELETE_FAILED');
      }
    }
    await r.updateProjection(p.id,{state:next,recipientTxnId:null,recipientCardId:null,
      syntheticCardId:p.synthetic_card_id,manualSnapshot:p.manual_snapshot_json,
      recipientSnapshot:next==='contested'&&snapshot?safeJson(snapshot):p.recipient_snapshot_json,
      stamp:ts});
    const updated=await r.byProjectionId(p.id);
    await r.event(updated,next,actor,ts,snapshot?safeJson(snapshot):null);
    if(p.synthetic_card_id&&period)await refreshStatement(r,recipient,id(p.synthetic_card_id),period.m,period.y,ts);
    await r.notify(recipient,next==='contested'?'purchase_share_contest':'purchase_share_removed',
      next==='contested'?'Compra contestada':'Compra retirada',
      next==='contested'?'Sua contestação foi registrada.':'Um compartilhamento foi retirado.',
      receipt?`/month/${period.y}/${period.m}`:'/geral',p.id,ts);
    return {status:next,projectionId:id(p.id)};
  }

  async function withdraw(ownerUserId,projectionId) {
    const owner=id(ownerUserId),pid=id(projectionId),p=await repo.lookup?.(pid);
    if(!p||id(p.owner_user_id)!==owner)fail('SHARING_PROJECTION_NOT_FOUND');
    return ownerRecipient(owner,p.recipient_user_id,async r=>{
      const locked=await r.byProjectionId(pid);
      if(!locked||id(locked.owner_user_id)!==owner)fail('SHARING_PROJECTION_NOT_FOUND');
      return removeReceived(r,locked,{next:'removed',actor:owner,requireWithdraw:true});
    });
  }

  async function contest(recipientUserId,projectionId) {
    const recipient=id(recipientUserId),pid=id(projectionId),p=await repo.lookup?.(pid);
    if(!p||id(p.recipient_user_id)!==recipient)fail('SHARING_PROJECTION_NOT_FOUND');
    return ownerRecipient(p.owner_user_id,recipient,async r=>{
      const locked=await r.byProjectionId(pid);
      if(!locked||id(locked.recipient_user_id)!==recipient||locked.state!=='active')fail('SHARING_CONTEST_NOT_AVAILABLE');
      const source=await r.source(locked.owner_user_id,locked.owner_txn_id);
      if(!source||source.recurring_rule_id!=null||source.parent_txn_id!=null||await r.hasChild?.(source.user_id,source.id))
        fail('SHARING_CONTEST_FAMILY_UNSUPPORTED');
      if(!await r.activeFriend(locked.owner_user_id,recipient))fail('SHARING_FRIENDSHIP_REQUIRED');
      const out=await removeReceived(r,locked,{next:'contested',actor:recipient});
      await r.notify(id(locked.owner_user_id),'purchase_share_contested','Compra contestada',
        'Uma pessoa contestou uma compra compartilhada.',`/geral`,pid,stamp());
      return out;
    });
  }

  async function respondContest(ownerUserId,projectionId,decision) {
    const owner=id(ownerUserId),pid=id(projectionId),p=await repo.lookup?.(pid);
    if(!p||id(p.owner_user_id)!==owner)fail('SHARING_PROJECTION_NOT_FOUND');
    if(!['accept','reject'].includes(decision))fail('SHARING_CONTEST_DECISION_INVALID');
    return ownerRecipient(owner,p.recipient_user_id,async(r,u,recipient)=>{
      const locked=await r.byProjectionId(pid);
      if(!locked||id(locked.owner_user_id)!==u||locked.state!=='contested')fail('SHARING_CONTEST_NOT_AVAILABLE');
      const source=await r.source(u,locked.owner_txn_id);if(!source)fail('SHARING_SOURCE_UNAVAILABLE');
      const {m,y}=month(source);
      if(await r.isClosed(u,m,y))fail('SHARING_OWNER_MONTH_CLOSED');
      const ts=stamp(),next=decision==='accept'?'contest_accepted':'contest_rejected';
      if(decision==='accept') {
        const original=await r.allocation(u,source.id,recipient);
        if(!original||id(original.person_id)!==id(locked.owner_person_id)||
          exactCents(original.share_cents)!==exactCents(locked.shared_amount_cents))fail('SHARING_ALLOCATION_CHANGED');
        const self=await r.selfPerson(u);if(!self)fail('SHARING_OWNER_PROFILE_REQUIRED');
        const previous=await r.selfOwnerAllocation(u,source.id,self.id);
        const amount=exactCents(original.share_cents);
        const total=BigInt(amount)+BigInt(previous?exactCents(previous.share_cents):0);
        if(total>BigInt(Number.MAX_SAFE_INTEGER)||total<BigInt(Number.MIN_SAFE_INTEGER))fail('SHARING_UNSAFE_CENTS');
        if(previous) await r.moveOwnerAllocation(u,source.id,self.id,Number(total));
        else await r.createOwnerAllocation(u,source.id,self.id,Number(total),ts);
        await r.moveOwnerAllocation(u,source.id,original.person_id,0);
      }
      await r.updateProjection(pid,{state:next,stamp:ts,syntheticCardId:locked.synthetic_card_id,
        manualSnapshot:locked.manual_snapshot_json});
      const updated=await r.byProjectionId(pid);
      await r.event(updated,next,u,ts);
      await r.notify(recipient,'purchase_share_contest_answer',
        'Resposta à contestação',decision==='accept'?'Contestação aceita.':'Contestação recusada.',
        '/geral',pid,ts);
      return {status:next,projectionId:pid};
    });
  }

  return Object.freeze({syncOne,decideDuplicate,withdraw,contest,respondContest});
}
module.exports={createPurchaseSharingAsyncService,normalizeCategory,month};
