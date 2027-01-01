'use strict';

const crypto = require('node:crypto');
const { createBankAccountsRepository } = require('../repositories/bankAccounts.repository');
const { createFinanceControlService } = require('./financeControl.service');
const { createRepository: createPluggyRepository } = require('../pluggy/repository');
const { createClientForUser } = require('../pluggy/collector');
const { validateUuid, safeError } = require('../pluggy/client');

const SIX_HOURS_MS = 6 * 60 * 60 * 1000;
const PAIR_WINDOW_MS = 5 * 60 * 1000;
const BANK_HISTORY_MONTHS = 12;
const CENTS = (value) => value == null || value === '' || !Number.isFinite(Number(value)) ? null : Math.round(Number(value) * 100);
const compact = (value, max = 500) => String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, max);
const digits = (value) => String(value || '').replace(/\D/g, '');
const fold = (value) => compact(value, 1000).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const nextSync = (ms = SIX_HOURS_MS) => new Date(Date.now() + ms).toISOString();
function bankHistoryStart(now = new Date()) {
  const d = new Date(now);
  d.setUTCMonth(d.getUTCMonth() - BANK_HISTORY_MONTHS);
  d.setUTCHours(0, 0, 0, 0);
  return d.toISOString();
}

const CATEGORY_PT = new Map([
  ['same person transfer','Transferência entre suas contas'],['same person transfer - cash','Transferência entre suas contas'],
  ['transfer - pix','Transferência PIX'],['transfers','Transferências'],['transfer - check','Transferência'],['transfer - cash','Depósito/transferência'],
  ['salary','Salário'],['income','Renda'],['proceeds interests and dividends','Rendimentos'],['credit card payment','Pagamento de fatura'],
  ['services','Serviços'],['shopping','Compras'],['groceries','Mercado'],['eating out','Alimentação'],['food and drinks','Alimentação'],
  ['food delivery','Delivery'],['digital services','Serviços digitais'],['telecommunications','Telecomunicações'],['electricity','Energia elétrica'],
  ['pharmacy','Farmácia'],['education','Educação'],['airport and airlines','Viagens'],['automotive','Automotivo'],['vehicle maintenance','Manutenção veicular'],
  ['clothing','Vestuário'],['electronics','Eletrônicos'],['gas','Gás'],['parking','Estacionamento'],['public transportation','Transporte público'],
  ['tax on financial operations','Impostos financeiros'],['income taxes','Impostos'],['taxes','Impostos'],['loans and financing','Empréstimos e financiamentos']
]);
const OPERATION_PT = new Map([
  ['PIX','PIX'],['TED','TED'],['BOLETO','Boleto'],['CONVENIO_ARRECADACAO','Convênio'],['FOLHA_PAGAMENTO','Folha de pagamento'],
  ['RENDIMENTO_APLIC_FINANCEIRA','Rendimento'],['CARTAO','Cartão de débito'],['SAQUE','Saque'],['OPERACAO_CREDITO','Operação de crédito'],['OUTROS','Movimentação']
]);

function last4(value) { const d=digits(value); return d ? d.slice(-4) : ''; }
function titleCaseLoose(value) {
  const s=compact(value,180); if(!s)return '';
  return s.split(' ').map((word)=> word.length<=3 && /^[A-ZÀ-Ü0-9/.&-]+$/.test(word) ? word : (word.charAt(0).toLocaleUpperCase('pt-BR')+word.slice(1).toLocaleLowerCase('pt-BR'))).join(' ');
}
function requestedAccountIds(value) {
  const raw = Array.isArray(value) ? value : (value == null || value === '' ? [] : [value]);
  return [...new Set(raw.flatMap((entry) => String(entry || '').split(',')).map((entry) => entry.trim().toLowerCase()).filter((entry) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(entry)))];
}
function extractDocument(side) { return digits(side?.documentNumber?.value || side?.documentNumber || ''); }
function counterparty(tx) {
  const type=String(tx?.type||'').toUpperCase();
  const data=tx?.paymentData||{};
  const side=type==='DEBIT'?data.receiver:data.payer;
  const name=compact(side?.name,180);
  if(name)return titleCaseLoose(name);
  let description=compact(tx?.description || tx?.descriptionRaw,250);
  const patterns=[
    /^(?:pix enviado|pix recebido|transfer[eê]ncia pix recebida)\s*-?\s*/i,
    /^(?:pagamento de pix qr code|pagamento com c[oó]digo qr pix(?: cancelado)?)\s*-?\s*/i,
    /^(?:compra d[eé]bito)\s*/i,
    /^(?:pagamento de fatura|pagamento efetuado\s*-\s*pagamento fatura\s*-?)\s*/i,
    /^(?:sal[aá]rio)\s*/i
  ];
  for(const re of patterns){const cleaned=description.replace(re,'').trim();if(cleaned&&cleaned!==description)return titleCaseLoose(cleaned);}
  return titleCaseLoose(description) || 'Movimentação bancária';
}
function creditCardPaymentSignal(tx){
  const cat=fold(tx?.category); const desc=fold(`${tx?.description||''} ${tx?.descriptionRaw||''}`);
  if(cat==='credit card payment')return 'pluggy_category';
  if(/pagamento(?: efetuado)?(?: -)? pagamento fatura|pagamento de fatura|fatura paga/.test(desc))return 'description';
  return null;
}
function directSelfTransferSignal(tx, ownDocument){
  const cat=fold(tx?.category);
  if(cat==='same person transfer'||cat==='same person transfer - cash')return 'pluggy_category';
  const own=digits(ownDocument); if(own.length<11)return null;
  const data=tx?.paymentData||{}; const type=String(tx?.type||'').toUpperCase();
  const otherDoc=type==='DEBIT'?extractDocument(data.receiver):extractDocument(data.payer);
  return otherDoc && otherDoc===own ? 'payment_data' : null;
}
function sourceFingerprint(tx){
  const canonical=[tx?.id,tx?.date,tx?.amount,tx?.type,tx?.status,tx?.category,tx?.operationType,tx?.description,tx?.descriptionRaw].map(v=>String(v??'')).join('|');
  return crypto.createHash('sha256').update(canonical).digest('hex');
}
function categoryLabel(value){const key=fold(value); return CATEGORY_PT.get(key)||compact(value,120)||'Outros';}
function operationLabel(value){return OPERATION_PT.get(String(value||'').toUpperCase())||compact(value,80)||'Movimentação';}
function currentBankMonth(now=new Date()){
  const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit'}).formatToParts(now);
  const year=parts.find((part)=>part.type==='year')?.value;
  const month=parts.find((part)=>part.type==='month')?.value;
  return `${year}-${month}`;
}
function normalizeMonth(value){
  const match=String(value||'').match(/^(20\d{2})-(0[1-9]|1[0-2])$/); if(match)return match[0];
  return currentBankMonth();
}
function shiftMonth(month,delta){const [y,m]=normalizeMonth(month).split('-').map(Number);const d=new Date(Date.UTC(y,m-1+delta,1));return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}`;}
function formatDateKey(iso){return String(iso||'').slice(0,10);}
function isSelfSummaryPerson(person){
  const kind=String(person?.profile_kind||'').trim().toLowerCase();
  return kind==='self' || Number(person?.is_owner||0)===1 || Number(person?.is_self||0)===1;
}
function pendingControlsFromSummary(financeView={}) {
  const summary=financeView?.summary||{};
  const fixed=Number(summary.fixed?.pending??0);
  const variables=Number(summary.variables?.pending??0);
  if(!Number.isSafeInteger(fixed)||fixed<0||!Number.isSafeInteger(variables)||variables<0||!Number.isSafeInteger(fixed+variables)) {
    throw new Error('INVALID_FINANCE_CONTROL_PENDING_CENTS');
  }
  return fixed+variables;
}
function cardPositionFromSummary(viewModel={},totalBalanceCents=0,financePendingCents=0){
  const cards=Array.isArray(viewModel?.cardsPanel)?viewModel.cardsPanel:[];
  const people=Array.isArray(viewModel?.people)?viewModel.people:[];
  const personPanel=Array.isArray(viewModel?.personPanel)?viewModel.personPanel:[];
  const selfIds=new Set(people.filter(isSelfSummaryPerson).map(person=>Number(person?.id||0)).filter(Boolean));
  let cardsTotalCents=0;
  let cardsPaidCents=0;
  let cardsOpenCents=0;
  for(const card of cards){
    const total=Math.max(0,Number(card?.total_cents||0));
    const paid=Math.max(0,Number(card?.paid_cents||0));
    cardsTotalCents+=total;
    cardsPaidCents+=Math.min(total,paid);
    cardsOpenCents+=Math.max(0,total-paid);
  }
  let expectedReceivableCents=0;
  for(const person of personPanel){
    if(selfIds.has(Number(person?.person_id||0)))continue;
    const total=Math.max(0,Number(person?.total_cents||0));
    const paid=Math.max(0,Number(person?.paid_cents||0));
    expectedReceivableCents+=Math.max(0,total-paid);
  }
  const balance=Number(totalBalanceCents||0);
  const pending=Number(financePendingCents||0);
  if(!Number.isSafeInteger(pending)||pending<0)throw new Error('INVALID_FINANCE_CONTROL_PENDING_CENTS');
  const positionAfterCardsCents=balance-cardsOpenCents+expectedReceivableCents;
  return {
    cardsTotalCents,
    cardsPaidCents,
    cardsOpenCents,
    expectedReceivableCents,
    positionAfterCardsCents,
    fixedVariablePendingCents:pending,
    positionAfterCommitmentsCents:positionAfterCardsCents-pending
  };
}

function createBankAccountsService(deps = {}) {
  const { db, fetchImpl, env, buildMonthlyReviewViewModel } = deps;
  if (!db) throw new Error('DB_REQUIRED');
  const repository = deps.repository || createBankAccountsRepository({ db });
  const pluggyRepository = deps.pluggyRepository || createPluggyRepository(db);
  const financeControl = deps.financeControlService || createFinanceControlService({db});

  function itemInstitutionName(userId,itemId){
    const item=pluggyRepository.getItem(userId,itemId)||{};
    return compact(item.institution_custom_name||item.institution_friendly_name||item.institution_name||item.label||item.connector_name,160);
  }
  function mapAccount(userId,itemId,account){
    const bd=account?.bankData||{};
    return {
      accountId: validateUuid(account?.id), institutionName:itemInstitutionName(userId,itemId), subtype:compact(account?.subtype,80), name:compact(account?.name,160),marketingName:compact(account?.marketingName,160),numberLast4:last4(account?.number||bd?.transferNumber),currencyCode:compact(account?.currencyCode,12)||'BRL',
      balanceCents:CENTS(account?.balance),closingBalanceCents:CENTS(bd?.closingBalance),automaticallyInvestedBalanceCents:CENTS(bd?.automaticallyInvestedBalance),overdraftContractedLimitCents:CENTS(bd?.overdraftContractedLimit),overdraftUsedLimitCents:CENTS(bd?.overdraftUsedLimit),unarrangedOverdraftAmountCents:CENTS(bd?.unarrangedOverdraftAmount)
    };
  }
  function discoverAccounts(userId,itemId,accounts,{error=null}={}){
    const safeItem=validateUuid(itemId);
    if(error){
      const current=repository.listForItem(userId,safeItem);
      repository.setItemState(userId,safeItem,{status:'error',count:current.filter(row=>Number(row.remote_present)===1).length,error});
      return {count:current.length,accounts:current,available:current.some(row=>Number(row.remote_present)===1),error};
    }
    const rows=Array.isArray(accounts)?accounts:[];
    const bank=rows.filter(a=>String(a?.type||'').toUpperCase()==='BANK' && a?.id);
    repository.markItemAccountsMissing(userId,safeItem);
    const discovered=[];
    for(const account of bank){try{discovered.push(repository.upsertAccount(userId,safeItem,mapAccount(userId,safeItem,account)));}catch(_){} }
    repository.setItemState(userId,safeItem,{status:'checked',count:discovered.length,error:null});
    return {count:discovered.length,accounts:discovered,available:discovered.length>0};
  }
  function mapTransaction(tx, account){
    const ownDocument=digits(account?.taxNumber);
    const selfSource=directSelfTransferSignal(tx,ownDocument);
    const cardPaymentSource=creditCardPaymentSignal(tx);
    const amountCents=CENTS(tx?.amount)||0;
    const date=compact(tx?.date||tx?.createdAt,80);
    const status=compact(tx?.status,40).toUpperCase();
    return {
      transactionId:validateUuid(tx?.id),transactionDate:date,amountCents,type:compact(tx?.type,30).toUpperCase(),status,
      operationType:compact(tx?.operationType,100).toUpperCase(),operationTypeAdditionalInfo:compact(tx?.operationTypeAdditionalInfo,250)||null,
      categoryName:compact(tx?.category,160)||null,categoryId:compact(tx?.categoryId,120)||null,description:compact(tx?.description,500),descriptionRaw:compact(tx?.descriptionRaw,700),currencyCode:compact(tx?.currencyCode,12)||'BRL',
      paymentMethod:compact(tx?.paymentData?.paymentMethod,100)||null,paymentReason:compact(tx?.paymentData?.reason,300)||null,counterpartyName:counterparty(tx),sourceFingerprint:sourceFingerprint(tx),
      isSelfTransfer:!!selfSource,selfTransferSource:selfSource,isCreditCardPayment:!!cardPaymentSource,creditCardPaymentSource:cardPaymentSource,isFuturePending:status==='PENDING'&&Date.parse(date)>Date.now(),remoteCreatedAt:compact(tx?.createdAt,80)||null,remoteUpdatedAt:compact(tx?.updatedAt,80)||null
    };
  }
  async function syncOne(userId,itemId,account,api){
    const remoteAccountId=validateUuid(account.id);
    const bridge=pluggyRepository.getRemoteBridge?.(userId,itemId);
    const accountId=bridge?bridge.localAccount(remoteAccountId):remoteAccountId;
    const next=nextSync();
    try{
      const data=await api.transactions(remoteAccountId);
      if(!Array.isArray(data.results))throw new Error('INVALID_BANK_TRANSACTIONS_RESPONSE');
      const windowStartIso=bankHistoryStart();
      const newHolds=[];
      const mapped=data.results.filter(tx=>{
        const reason=bridge?.holdReason?.(remoteAccountId,tx);
        if(reason&&reason!=='PREEXISTING_HOLD')newHolds.push({remoteAccountId,
          remoteTransactionId:String(tx.id).toLowerCase(),kind:'bank',reason,
          transactionDate:String(tx.date||'').slice(0,10),amountCents:CENTS(tx.amount),
          description:compact(tx.description,250),status:compact(tx.status,32)});
        return !reason;
      }).map(tx=>({...mapTransaction(tx,account),transactionId:bridge?bridge.localTransaction(remoteAccountId,tx.id):validateUuid(tx.id)}))
        .filter(row=>row.transactionDate && row.transactionDate>=windowStartIso);
      repository.replaceTransactions(userId,itemId,accountId,mapped,windowStartIso,newHolds);
      repository.syncSuccess(userId,itemId,accountId,next);
      return {accountId,transactions:mapped.length,pages:Number(data.pages||0),ok:true};
    }catch(error){repository.syncFailure(userId,itemId,accountId,safeError(error),new Date(Date.now()+30*60*1000).toISOString());return {accountId,transactions:0,pages:0,ok:false,error:safeError(error)};}
  }
  function reconcileOwnAccountPairs(userId){
    const from=new Date(Date.now()-370*24*60*60*1000).toISOString(); const to=new Date(Date.now()+2*24*60*60*1000).toISOString();
    const rows=repository.transactionRowsForPairing(userId,from,to); const credits=new Map();
    for(const row of rows){if(row.type!=='CREDIT')continue;const k=Math.abs(Number(row.amount_cents||0));if(!credits.has(k))credits.set(k,[]);credits.get(k).push(row);}
    const used=new Set(); const matches=[];
    for(const debit of rows){if(debit.type!=='DEBIT')continue;const list=credits.get(Math.abs(Number(debit.amount_cents||0)))||[];let best=null,bestDiff=Infinity;
      const t=Date.parse(debit.transaction_date);if(!Number.isFinite(t))continue;
      for(const credit of list){const key=`${credit.item_id}|${credit.account_id}|${credit.transaction_id}`;if(used.has(key)||credit.account_id===debit.account_id)continue;
        // Exact amount/time is only corroboration. Require at least one side to
        // already carry a direct same-owner signal to avoid false positives.
        if(!Number(debit.is_self_transfer) && !Number(credit.is_self_transfer))continue;
        const ct=Date.parse(credit.transaction_date);const diff=Math.abs(ct-t);if(diff<=PAIR_WINDOW_MS&&diff<bestDiff){best=credit;bestDiff=diff;}}
      if(best){used.add(`${best.item_id}|${best.account_id}|${best.transaction_id}`);matches.push(debit,best);}
    }
    return matches.length?repository.markSelfTransfer(userId,matches,'account_pair'):0;
  }
  async function processSnapshot({userId,itemId,api,accounts,triggerKind='manual'}={}){
    const bridge=pluggyRepository.getRemoteBridge?.(userId,itemId);
    const localAccounts=(accounts||[]).map(a=>({...a,id:bridge?bridge.localAccount(a.id):a.id}));
    const discovery=discoverAccounts(userId,itemId,localAccounts);
    const remoteById=new Map((accounts||[]).filter(a=>String(a?.type||'').toUpperCase()==='BANK')
      .map(a=>[bridge?bridge.localAccount(a.id):String(a.id).toLowerCase(),a]));
    const active=repository.listForItem(userId,itemId).filter(row=>Number(row.enabled)===1&&Number(row.remote_present)===1);
    const results=[];
    for(const local of active){const remote=remoteById.get(String(local.account_id).toLowerCase());if(remote)results.push(await syncOne(userId,itemId,remote,api));}
    if(results.some(r=>r.ok))reconcileOwnAccountPairs(userId);
    return {triggerKind,discovered:discovery.count,active:active.length,synced:results.filter(r=>r.ok).length,transactions:results.reduce((n,r)=>n+r.transactions,0),errors:results.filter(r=>!r.ok)};
  }
  async function activateAccounts({userId,itemId,accountIds=[]}={}){
    const safeItem=validateUuid(itemId); const selected=[...new Set((Array.isArray(accountIds)?accountIds:[accountIds]).filter(Boolean).map(validateUuid))];
    if(!selected.length)throw new Error('BANK_ACCOUNT_SELECTION_REQUIRED');
    const api=await createClientForUser(pluggyRepository,userId,{...(fetchImpl?{fetchImpl}:{}),...(env?{env}: {})});
    const activeItem=pluggyRepository.getItem(userId,safeItem);
    if(!activeItem)throw new Error('BANK_ITEM_NOT_FOUND');
    const data=await api.allAccounts(activeItem.remote_item_id||safeItem);
    const bridge=pluggyRepository.getRemoteBridge?.(userId,safeItem);
    discoverAccounts(userId,safeItem,data.results.map(a=>({...a,id:bridge?bridge.localAccount(a.id):a.id})));
    const remote=new Map(data.results.filter(a=>String(a?.type||'').toUpperCase()==='BANK')
      .map(a=>[bridge?bridge.localAccount(a.id):String(a.id).toLowerCase(),a]));
    for(const id of selected){if(!remote.has(id))throw new Error('BANK_ACCOUNT_NOT_FOUND');}
    for(const id of selected)repository.setEnabled(userId,safeItem,id,true,new Date().toISOString());
    const synced=[];for(const id of selected)synced.push(await syncOne(userId,safeItem,remote.get(id),api));
    reconcileOwnAccountPairs(userId);
    return {activated:selected.length,transactions:synced.reduce((n,r)=>n+r.transactions,0),errors:synced.filter(r=>!r.ok)};
  }
  function deactivateAccount({userId,itemId,accountId}={}){const row=repository.setEnabled(userId,validateUuid(itemId),validateUuid(accountId),false);if(!row)throw new Error('BANK_ACCOUNT_NOT_FOUND');return row;}
  function handleItemRemoved(userId,itemId){repository.disableItem(userId,validateUuid(itemId));repository.setItemState(userId,itemId,{status:'removed',count:0});}
  function hasActiveAccounts(userId){return repository.hasActive(userId);}
  function getItemView(userId,itemId){return {state:repository.getItemState(userId,itemId),accounts:repository.listForItem(userId,itemId)};}
  function accountsToday(userId){const summary=repository.activePresentSummary(userId);return {...summary,enabled:repository.hasActive(userId),accounts:repository.listActive(userId).filter(a=>Number(a.remote_present)===1)};}
  function pageView(userId,query={}){
    const month=normalizeMonth(query.month);
    const activeRaw=repository.listActive(userId);
    const allAccounts=activeRaw.map((row)=>({...row,
      display_institution:titleCaseLoose(row.display_institution || row.institution_name || row.name || 'Instituição'),
      logoPath:`/pluggy/items/${row.item_id}/logo`
    }));
    const validIds=new Set(allAccounts.map((row)=>String(row.account_id)));
    const requested=requestedAccountIds(query.accounts ?? query.account);
    const requestedValid=requested.filter((id)=>validIds.has(id));
    const isAllAccountsSelected=requestedValid.length===0 || requestedValid.length===allAccounts.length;
    const selectedAccountIds=isAllAccountsSelected ? allAccounts.map((row)=>String(row.account_id)) : requestedValid;
    const selectedSet=new Set(selectedAccountIds);
    const accounts=allAccounts.filter((row)=>selectedSet.has(String(row.account_id)));
    const summary=repository.activePresentSummary(userId,selectedAccountIds);
    const metrics=repository.monthMetrics(userId,month,selectedAccountIds);
    const [year,mon]=month.split('-').map(Number);
    const monthlyReview=typeof buildMonthlyReviewViewModel==='function'
      ? buildMonthlyReviewViewModel(userId,mon,year,{includeAnalytics:false})
      : {cardsPanel:[],personPanel:[],people:[]};
    const financeMonth=financeControl.monthView(userId,year,mon);
    const cardPosition=cardPositionFromSummary(monthlyReview,summary.totalBalanceCents,pendingControlsFromSummary(financeMonth));
    const direction=['credit','debit'].includes(String(query.direction))?String(query.direction):'';
    const q=compact(query.q,100);
    const category=compact(query.category,160);
    const decorate=(row)=>({...row,
      display_institution:titleCaseLoose(row.display_institution || row.institution_name || row.account_name || 'Instituição'),
      title:row.counterparty_name||row.description||'Movimentação bancária',
      categoryLabel:categoryLabel(row.category_name),
      operationLabel:operationLabel(row.operation_type),
      dateKey:formatDateKey(row.transaction_date),
      logoPath:`/pluggy/items/${row.item_id}/logo`
    });
    const txRows=repository.listTransactions(userId,{month,accountIds:selectedAccountIds,direction,q,category,limit:1200});
    const transactions=txRows.map(decorate);
    const grouped=[];let key='';for(const row of transactions){if(row.dateKey!==key){key=row.dateKey;grouped.push({dateKey:key,rows:[]});}grouped[grouped.length-1].rows.push(row);}
    const recentTransactions=repository.listTransactions(userId,{month,accountIds:selectedAccountIds,limit:5}).map(decorate);
    const topExpenses=repository.topDebits(userId,month,5,selectedAccountIds).map(decorate);
    const rawDaily=repository.dailyFlow(userId,month,selectedAccountIds);
    const dayMap=new Map(rawDaily.map((row)=>[Number(row.day),row]));
    const daysInMonth=new Date(Date.UTC(year,mon,0)).getUTCDate();
    const dailyFlow=Array.from({length:daysInMonth},(_,idx)=>{
      const day=idx+1; const row=dayMap.get(day)||{};
      return {day,creditsCents:Number(row.credits_cents||0),debitsCents:Number(row.debits_cents||0)};
    });
    const dailyFlowMax=Math.max(1,...dailyFlow.flatMap((row)=>[row.creditsCents,row.debitsCents]));
    const positiveBalanceBase=accounts.reduce((sum,row)=>sum+Math.max(0,Number(row.balance_cents||0)),0);
    const accountDistribution=accounts.map((row)=>({...row,distributionPct:positiveBalanceBase>0?(Math.max(0,Number(row.balance_cents||0))/positiveBalanceBase)*100:0}));
    const now=new Date();
    const currentMonth=currentBankMonth(now);
    const futurePending=month===currentMonth
      ? repository.futurePending(userId,8,selectedAccountIds,now.toISOString(),new Date(now.getTime()+(30*24*60*60*1000)).toISOString()).map(decorate)
      : [];
    return {
      month,previousMonth:shiftMonth(month,-1),nextMonth:shiftMonth(month,1),accounts,allAccounts,selectedAccountIds,isAllAccountsSelected,accountDistribution,summary,
      metrics:{...metrics,rawNet:metrics.raw_credits-metrics.raw_debits,analyticNet:metrics.analytic_credits-metrics.analytic_debits},
      ...cardPosition,
      cardToEntriesPct:metrics.analytic_credits>0?(cardPosition.cardsTotalCents/metrics.analytic_credits)*100:null,
      categories:repository.categories(userId,month,4,selectedAccountIds).map(row=>({...row,categoryLabel:categoryLabel(row.category_name)})),
      categoryOptions:repository.distinctCategories(userId,selectedAccountIds),futurePending,
      transactions,grouped,recentTransactions,topExpenses,dailyFlow,dailyFlowMax,
      filters:{accounts:selectedAccountIds,direction,q,category}
    };
  }

  return {repository,discoverAccounts,processSnapshot,activateAccounts,deactivateAccount,handleItemRemoved,hasActiveAccounts,getItemView,accountsToday,pageView,reconcileOwnAccountPairs,categoryLabel,operationLabel};
}

module.exports = { createBankAccountsService, categoryLabel, operationLabel, normalizeMonth, currentBankMonth, bankHistoryStart, directSelfTransferSignal, creditCardPaymentSignal, counterparty, cardPositionFromSummary, pendingControlsFromSummary, titleCaseLoose, requestedAccountIds };
