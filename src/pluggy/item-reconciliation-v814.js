'use strict';

/** Read-only, conservative reconciliation of a freshly-created Pluggy Item. */
const crypto=require('node:crypto');
const {connectionMetadata}=require('./display');
const {cents}=require('./repository');
const hash=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const norm=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
const id=value=>String(value||'').toLowerCase();
const last4=value=>String(value||'').replace(/\D/g,'').slice(-4);
const day=value=>String(value||'').slice(0,10);
const MAX_ROWS=50000;
const err=code=>Object.assign(new Error(code),{code});
function tableExists(db,name){return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);}
function cols(db,name){return new Set(db.prepare('PRAGMA table_info("'+name.replaceAll('"','""')+'")').all().map(r=>r.name));}
function ownedRows(db,table,userId,itemId){
  if(!tableExists(db,table))return [];
  const columns=cols(db,table),owner=columns.has('user_id')?'user_id':columns.has('owner_user_id')?'owner_user_id':null;
  if(!owner||!columns.has('item_id'))return [];
  return db.prepare(`SELECT * FROM "${table}" WHERE ${owner}=? AND item_id=?`).all(userId,itemId);
}
const txKey=(row,kind)=>{
  const date=day(row.transaction_date||row.date);
  const amount=Number.isInteger(row.amount_cents)?row.amount_cents:cents(row.amount);
  const desc=norm(row.description);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isInteger(amount)||!desc)return null;
  return hash([date,amount,desc,norm(row.type)]);
};
function mapTx(oldRows,newRows,kind,localAccountId,remoteAccountId){
  if(oldRows.length>MAX_ROWS||newRows.length>MAX_ROWS)throw err('TOO_MANY_RECORDS');
  const byOld=new Map(),byNew=new Map(),oldById=new Map(oldRows.map(row=>[id(row.transaction_id),row])),mapped=[],held=[],matchedOld=new Set(),matchedNew=new Set();
  const put=(map,key,row)=>{if(!key)return;if(!map.has(key))map.set(key,[]);map.get(key).push(row);};
  oldRows.forEach(row=>put(byOld,txKey(row,kind),row));
  newRows.forEach(row=>put(byNew,txKey(row,kind),row));
  // IDs can survive across Items. Still require matching financial attributes.
  for(const remote of newRows){
    const old=oldById.get(id(remote.id));
    if(!old||!txKey(old,kind)||txKey(old,kind)!==txKey(remote,kind))continue;
    matchedOld.add(id(old.transaction_id));matchedNew.add(id(remote.id));
    mapped.push({remoteAccountId,remoteTransactionId:id(remote.id),localAccountId,
      localTransactionId:id(old.transaction_id),kind});
  }
  for(const [key,olds] of byOld){
    const remainsOld=olds.filter(row=>!matchedOld.has(id(row.transaction_id)));
    const remainsNew=(byNew.get(key)||[]).filter(row=>!matchedNew.has(id(row.id)));
    if(remainsOld.length!==1||remainsNew.length!==1)continue;
    const old=remainsOld[0],remote=remainsNew[0];
    // If installment metadata is present on both sides, it must agree.
    const metadata=remote.creditCardMetadata||{};
    if(kind==='credit'&&old.installment_number!=null&&metadata.installmentNumber!=null&&
      Number(old.installment_number)!==Number(metadata.installmentNumber))continue;
    if(kind==='credit'&&old.total_installments!=null&&metadata.totalInstallments!=null&&
      Number(old.total_installments)!==Number(metadata.totalInstallments))continue;
    matchedOld.add(id(old.transaction_id));matchedNew.add(id(remote.id));
    mapped.push({remoteAccountId,remoteTransactionId:id(remote.id),localAccountId,
      localTransactionId:id(old.transaction_id),kind});
  }
  for(const remote of newRows){if(!matchedNew.has(id(remote.id))){
    const key=txKey(remote,kind);const olds=(key&&byOld.get(key))||[];
    held.push({remoteAccountId,remoteTransactionId:id(remote.id),kind,
      reason:olds.length?'AMBIGUOUS_HISTORY':'UNMATCHED_AT_REPLACEMENT',
      transactionDate:day(remote.date),amountCents:cents(remote.amount),
      description:String(remote.description||'').slice(0,250),status:String(remote.status||'').slice(0,32)});
  }}
  return {mapped,held,oldCount:oldRows.length,newCount:newRows.length,
    legacy:oldRows.map(r=>({localAccountId,localRecordId:id(r.transaction_id),kind})),
    historicalUnmapped:oldRows.length-matchedOld.size};
}
function mapBills(oldBills,newBills,localAccountId,remoteAccountId){
  const oldIndex=new Map(),newIndex=new Map();
  const key=(row,isRemote)=>{
    const due=day(isRemote?row.dueDate:row.due_date);
    const amount=isRemote?cents(row.totalAmount):row.total_cents;
    return due&&Number.isInteger(amount)?`${due}|${amount}`:null;
  };
  for(const row of oldBills){const k=key(row,false);if(!k)continue;if(!oldIndex.has(k))oldIndex.set(k,[]);oldIndex.get(k).push(row);}
  for(const row of newBills){const k=key(row,true);if(!k)continue;if(!newIndex.has(k))newIndex.set(k,[]);newIndex.get(k).push(row);}
  const mapped=[],matchedOld=new Set();
  for(const remote of newBills){
    const direct=oldBills.find(x=>id(x.bill_id)===id(remote.id));
    const k=key(remote,true);
    const candidates=direct&&key(direct,false)===k?[direct]:k&&oldIndex.get(k)?.length===1&&newIndex.get(k)?.length===1?oldIndex.get(k):[];
    if(candidates.length!==1)continue;
    const old=candidates[0];
    if(matchedOld.has(id(old.bill_id)))continue;
    matchedOld.add(id(old.bill_id));
    mapped.push({remoteAccountId,remoteBillId:id(remote.id),localAccountId,localBillId:id(old.bill_id)});
  }
  return {mapped,legacy:oldBills.map(r=>({localAccountId,localRecordId:id(r.bill_id),kind:'bill'})),
    unmatchedOld:oldBills.length-matchedOld.size};
}
function accountKind(row){return String(row?.type||'').toUpperCase()==='CREDIT'&&String(row?.subtype||'').toUpperCase()==='CREDIT_CARD'?'credit':String(row?.type||'').toUpperCase()==='BANK'?'bank':null;}
function oldKindInfo(row,kind){return {kind,subtype:kind==='credit'?'CREDIT_CARD':String(row.subtype||'').toUpperCase(),
  last4:last4(kind==='credit'?row.last4:row.number_last4),name:norm(row.name)};}
function remoteLast4(row){return last4(row?.number||row?.bankData?.transferNumber);}
function matchAccounts(known,remoteAccounts){
  const used=new Set(),pairs=[];
  for(const item of known){
    const old=oldKindInfo(item.row,item.kind);
    const candidates=remoteAccounts.filter(a=>{
      const k=accountKind(a);if(k!==item.kind||used.has(id(a.id)))return false;
      if(item.kind==='bank'&&old.subtype&&String(a.subtype||'').toUpperCase()!==old.subtype)return false;
      if(id(a.id)===id(item.row.account_id))return true;
      // Never assume a credit card based on bank or name alone.
      return old.last4.length===4&&remoteLast4(a).length===4&&old.last4===remoteLast4(a);
    });
    if(candidates.length!==1)return {pairs:[],error:candidates.length?'ACCOUNT_AMBIGUOUS':'ACCOUNT_MISSING'};
    const candidate=candidates[0];
    if(id(candidate.id)===id(item.row.account_id)&&old.last4&&remoteLast4(candidate)&&old.last4!==remoteLast4(candidate))return {pairs:[],error:'ACCOUNT_MISMATCH'};
    pairs.push({kind:item.kind,localAccountId:id(item.row.account_id),remoteAccountId:id(candidate.id),
      local:item.row,remote:candidate});used.add(id(candidate.id));
  }
  return {pairs,error:null};
}
function referenceIntegrity(db,userId,itemId,pairs){
  const valid=new Set(pairs.map(p=>p.localAccountId));
  const names=['pluggy_account_links','pluggy_card_endings','pluggy_installment_groups','pluggy_installment_members',
    'pluggy_financial_links','pluggy_card_ending_shares','pluggy_card_shares','pluggy_shared_financial_links',
    'purchase_share_pluggy_rules','pluggy_transactions','pluggy_bills','pluggy_bank_transactions'];
  const broken=[];
  for(const name of names){for(const row of ownedRows(db,name,userId,itemId)){
    if(row.account_id&&!valid.has(id(row.account_id)))broken.push(name);
  }}
  return [...new Set(broken)];
}
async function buildReconciliation(db,userId,itemId,remoteAccounts,api,{connectorName,ownerName,remoteOwnerName}={}){
  const oldCredit=ownedRows(db,'pluggy_accounts',userId,itemId),oldBank=ownedRows(db,'pluggy_bank_accounts',userId,itemId);
  const known=[...oldCredit.map(row=>({row,kind:'credit'})),...oldBank.map(row=>({row,kind:'bank'}))];
  if(!known.length)return {ok:false,error:'NO_IDENTITY_EVIDENCE'};
  // We need three independent factors: same connector, same owner, and per-account identity.
  if(!norm(connectorName)||!norm(ownerName)||!norm(remoteOwnerName)||norm(ownerName)!==norm(remoteOwnerName))
    return {ok:false,error:'NO_IDENTITY_EVIDENCE'};
  const matched=matchAccounts(known,remoteAccounts);
  if(matched.error)return {ok:false,error:matched.error};
  const broken=referenceIntegrity(db,userId,itemId,matched.pairs);
  if(broken.length)return {ok:false,error:'BROKEN_LOCAL_REFERENCE',broken};
  const plan={ok:true,accountAliases:[],transactionAliases:[],billAliases:[],holds:[],legacy:[],
    creditMatched:0,bankMatched:0,unmatchedOld:0,unmatchedBills:0,
    remoteEvidence:[],accountsVerified:0,billsVerified:0,transactionsVerified:0};
  for(const p of matched.pairs){
    plan.accountAliases.push({remoteAccountId:p.remoteAccountId,localAccountId:p.localAccountId,kind:p.kind});
    const olds=ownedRows(db,p.kind==='credit'?'pluggy_transactions':'pluggy_bank_transactions',userId,itemId)
      .filter(r=>id(r.account_id)===p.localAccountId);
    const trans=await api.transactions(p.remoteAccountId);
    if(!Array.isArray(trans?.results))throw err('INVALID_TRANSACTIONS_RESPONSE');
    const tx=mapTx(olds,trans.results,p.kind,p.localAccountId,p.remoteAccountId);
    plan.transactionAliases.push(...tx.mapped);plan.holds.push(...tx.held);plan.legacy.push(...tx.legacy);
    plan.unmatchedOld+=tx.historicalUnmapped;
    plan.transactionsVerified+=tx.mapped.length;
    if(p.kind==='credit')plan.creditMatched+=tx.mapped.length;else plan.bankMatched+=tx.mapped.length;
    let billList=[];
    if(p.kind==='credit'){
      const bills=await api.bills(p.remoteAccountId);
      if(!Array.isArray(bills?.results))throw err('INVALID_BILLS_RESPONSE');
      billList=bills.results;
      const oldBills=ownedRows(db,'pluggy_bills',userId,itemId).filter(r=>id(r.account_id)===p.localAccountId);
      const bm=mapBills(oldBills,billList,p.localAccountId,p.remoteAccountId);
      plan.billAliases.push(...bm.mapped);plan.legacy.push(...bm.legacy);
      plan.unmatchedBills+=bm.unmatchedOld;plan.billsVerified+=bm.mapped.length;
    }
    plan.remoteEvidence.push([p.remoteAccountId,p.localAccountId,p.kind,
      hash(trans.results.map(r=>[id(r.id),r.date,r.amount,r.description,r.status,r.type,
        r.creditCardMetadata?.billId,r.creditCardMetadata?.installmentNumber,r.creditCardMetadata?.totalInstallments]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))),
      hash(billList.map(b=>[id(b.id),b.dueDate,b.billClosingDate,b.totalAmount]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))))]);
    plan.accountsVerified++;
  }
  plan.remoteEvidence.sort((a,b)=>a[0].localeCompare(b[0]));
  // Include ALL remote account IDs, even newly-created/unmatched accounts.
  const accountEvidence=remoteAccounts.map(a=>[id(a.id),a.type,a.subtype,remoteLast4(a),norm(a.owner)]).sort((a,b)=>a[0].localeCompare(b[0]));
  plan.sha256=hash({remoteAccounts:accountEvidence,accountMaps:plan.accountAliases,remote:plan.remoteEvidence,
    transactions:plan.transactionAliases,bills:plan.billAliases,holds:plan.holds});
  return plan;
}
module.exports={buildReconciliation,txKey,matchAccounts,mapTx,mapBills,hash,norm};
