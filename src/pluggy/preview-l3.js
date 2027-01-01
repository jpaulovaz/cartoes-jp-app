'use strict';
const crypto=require('node:crypto');
const {originalDate,formatBankDate}=require('./dates-l4a');
const {createCompetenceResolver}=require('./competence-l79');
const {MONTH,policyReferenceMonth,plusMonths,sourceDigest,err}=require('./policy-l3');
const STATES=new Set(['all','ready','review','ignored','outside','blocked','selected']);
const FINANCIAL_LABELS={purchase:'Compra',refund:'Estorno/crédito',cashback:'Cashback',fee:'Tarifa',financing:'Encargo financeiro',payment:'Pagamento de fatura',credit_review:'Crédito a revisar',unusual:'Transação a revisar'};
function plain(s){return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();}
function classify(row){
  const op=plain(row.operation_type),desc=plain(row.description),credit=row.type==='CREDIT'||row.amount_cents<0;
  // A operação bancária é a evidência mais forte. Alguns conectores enviam
  // PAGAMENTO_FATURA como DEBIT positivo; isso nunca deve virar compra local.
  if(/(?:PAG(?:AMENTO|TO)|QUITACAO).*FATURA|FATURA.*(?:PAGA|QUITADA)/.test(op))return 'payment';
  if(credit){
    if(/(?:PAG(?:AMENTO|TO)|QUITACAO)\s+(?:DE\s+|DA\s+)?FATURA|FATURA\s+(?:PAGA|QUITADA)|^PAGTO DEBITO AUTOMATICO(?:\s|$)/.test(desc)) return 'payment';
    if(/ESTORNO|DEVOLUCAO|REEMBOLSO|REFUND/.test(op+' '+desc))return 'refund';
    if(/CASHBACK/.test(op+' '+desc))return 'cashback';
    return 'credit_review';
  }
  if(/TARIFA|ANUIDADE|IOF|ENCARGO/.test(op))return 'fee';
  if(/OPERAC.*CREDITO|FINANCIAMENTO|ROTATIVO/.test(op))return 'financing';
  if(row.type==='DEBIT'&&row.amount_cents>0)return 'purchase';
  return 'unusual';
}
function chooseCompetence(row){
  // Compatibilidade para chamadores puros: a resolução autoritativa é feita
  // por createCompetenceResolver(db). Aqui só usamos competência já resolvida
  // ou a fatura POSTED conhecida; forecast_month não é mais autoridade.
  if(MONTH.test(row?.resolved_competence_month||''))return {month:row.resolved_competence_month,conflict:false,ambiguous:false,source:row.competence_source||'resolved'};
  const bill=MONTH.test(String(row?.bill_due_date||'').slice(0,7))?String(row.bill_due_date).slice(0,7):null;
  if(String(row?.status||'').toUpperCase()==='POSTED'&&row?.bill_id&&bill)return {month:bill,conflict:false,ambiguous:false,source:'posted_bill_due_date'};
  return {month:null,conflict:true,ambiguous:true,source:'db_resolution_required'};
}
function monthAnchor(row,policy,now){
  return policyReferenceMonth(policy,now);
}
function characterize(row,policy,now=new Date(),competenceInfo=null){
  const kind=classify(row),info=competenceInfo||chooseCompetence(row), month=info.month;
  const anchor=monthAnchor(row,policy,now);
  const original=originalDate(row);
  const reasons=[];
  let scopeEligible=true;
  if(policy.scope==='new')scopeEligible=!row.in_baseline;
  else if(policy.scope==='custom')scopeEligible=!!month&&month>=policy.initial_month;
  else if(policy.scope==='current'||policy.scope==='next'){
    if(!anchor){scopeEligible=false;reasons.push('Informe uma fatura de referência válida');}
    else scopeEligible=!!month&&month>=(policy.scope==='next'?plusMonths(anchor,1):anchor);
    // A "next" policy started in December must not automatically resurrect
    // purchases originating before December, even if an old installment
    // projects into January. Keep separately approved manual decisions intact.
    if(policy.scope==='next'&&policy.activated_at&&anchor&&original&&original.slice(0,7)<anchor){
      scopeEligible=false;
      reasons.push('Compra anterior ao início autorizado da política');
    }
  }
  if(!month)reasons.push(info.reason==='pending_before_latest_close'?'Transação pendente histórica sem ciclo confiável':'Mês da fatura bancária não conciliado com segurança');
  if(info.forecastMismatch&&month)reasons.push(`Mês da fatura conciliado em ${month}; origem informou ${info.forecastMonth}`);
  if(!originalDate(row))reasons.push('Data original da transação ausente; atualize a coleta antes de importar');
  if(info.ambiguous||info.conflict)reasons.push('Mês da fatura exige revisão antes da importação');
  if(!row.card_id||!row.local_card_name)reasons.push('Conta sem cartão ativo vinculado');
  if(row.status!=='PENDING'&&row.status!=='POSTED')reasons.push('Situação bancária não reconhecida');
  if(row.status==='POSTED'&&row.bill_id&&!row.bill_due_date)reasons.push('Fatura da origem não localizada');
  if(kind==='purchase'&&row.classification!=='card')reasons.push('Final não marcado como Cartão de compra');
  if(kind==='credit_review')reasons.push('Crédito sem classificação bancária inequívoca');
  if(kind==='unusual')reasons.push('Tipo ou sinal da transação incomum');
  if(kind==='financing')reasons.push('Encargo financeiro: conferir no extrato');
  if(row.classification==='ignored'&&kind==='purchase')reasons.push('Final marcado como ignorado');
  if(row.classification==='administrative'&&kind==='purchase')reasons.push('Final administrativo (não é cartão de compra)');
  if(row.match_existing)reasons.push('Existe lançamento local semelhante; não é duplicidade confirmada');
  let autoReady=scopeEligible&&!!month&&!!originalDate(row)&&!info.ambiguous&&!info.conflict&&!!row.card_id&&!!row.local_card_name &&
    ['POSTED','PENDING'].includes(row.status)&&
    ((kind==='purchase'&&row.classification==='card')||
      (['refund','cashback','fee'].includes(kind)&&row.classification!=='ignored'))&&
    !(row.status==='POSTED'&&row.bill_id&&!row.bill_due_date);
  const needsNativeReview=!!row.reconnection_review_required;
  // Even manual inclusion must have a linked card and a bank competence.
  if(needsNativeReview)autoReady=false;
  const canInclude=!!month&&!!originalDate(row)&&!!row.card_id&&!!row.local_card_name&&kind!=='payment' &&
    ['POSTED','PENDING'].includes(row.status)&&
    !(kind==='purchase'&&row.classification!=='card') &&
    row.classification!=='ignored'&&!row.reconnection_ignored&&!info.ambiguous&&!info.conflict &&
    !(row.status==='POSTED'&&row.bill_id&&!row.bill_due_date);
  if(needsNativeReview)reasons.push('Confira este lançamento do histórico antes de importar');
  const fingerprint=sourceDigest(row);
  const stale=!!row.decision && row.decision_digest!==fingerprint;
  const explicit=row.decision||null;
  let state='review';
  if(row.reconnection_ignored||kind==='payment'||(kind==='purchase'&&['ignored','administrative'].includes(row.classification)))state='ignored';
  else if(explicit==='ignore')state='ignored';
  else if(!canInclude)state='blocked';
  else if(explicit==='include'&&!stale)state='selected';
  // Reconnected historical records appear in the *existing* Importacao review
  // even when the automatic policy normally starts at the next competence.
  // Scope is not widened: this only exposes the explicit, per-row choice.
  else if(needsNativeReview)state='review';
  else if(!scopeEligible&&explicit!=='include')state='outside';
  else if(explicit==='later'||(explicit==='include'&&stale))state='review';
  else if(autoReady&&policy.mode==='auto')state='ready';
  else state='review';
  return {...row,kind,kindLabel:FINANCIAL_LABELS[kind],month,anchor,scopeEligible,reasons,
    competenceSource:info.source||null,competenceConfidence:info.confidence||null,competenceAmbiguous:!!info.ambiguous,
    forecastMonth:info.forecastMonth||null,forecastMismatch:!!info.forecastMismatch,
    original_date:originalDate(row),bank_date:formatBankDate(row.transaction_date),
    fingerprint,stale,canInclude,autoReady,state,potential:state==='selected'||state==='ready',
    provisional:row.status==='PENDING'};
}
function createPreviewService(db){
  const competenceResolver=createCompetenceResolver(db);
  const hasTable=name=>!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
  const hasReconnection=hasTable('pluggy_item_replacement_holds')&&hasTable('pluggy_item_account_aliases')&&hasTable('pluggy_item_replacement_legacy');
  const reconnectionItem=hasReconnection?db.prepare('SELECT remote_item_id,remote_item_changed_at FROM pluggy_items WHERE user_id=? AND item_id=?'):null;
  const reconnectionHold=hasReconnection?db.prepare(`SELECT h.review_decision,h.reviewed_at FROM pluggy_item_replacement_holds h
    JOIN pluggy_item_account_aliases a ON a.user_id=h.user_id AND a.local_item_id=h.local_item_id
      AND a.remote_account_id=h.remote_account_id
    WHERE h.user_id=? AND h.local_item_id=? AND a.local_account_id=?
      AND h.remote_transaction_id=? ORDER BY h.change_history_id DESC LIMIT 1`):null;
  const reconnectionLegacy=hasReconnection?db.prepare(`SELECT 1 FROM pluggy_item_replacement_legacy
    WHERE user_id=? AND local_item_id=? AND kind='credit' AND local_account_id=? AND local_record_id=?`):null;
  function addReconnectionHints(row){
    if(!reconnectionItem)return row;
    const item=reconnectionItem.get(row.user_id,row.item_id);
    if(!item?.remote_item_id||item.remote_item_id===row.item_id)return row;
    const hold=reconnectionHold.get(row.user_id,row.item_id,row.account_id,row.transaction_id);
    // Pluggy's date can describe a future installment; the original purchase
    // date is the stronger evidence for pre-cutover history.
    const date=originalDate(row),changed=String(item.remote_item_changed_at||'').slice(0,10);
    const old=!!reconnectionLegacy.get(row.user_id,row.item_id,row.account_id,row.transaction_id);
    const independent=hold?.reviewed_at&&hold.review_decision==='independent';
    // Unknown pre-cutover IDs are shown in the ordinary Importacao view but
    // never automatically imported, even with a broad auto/all policy.
    return {...row,reconnection_ignored:!!(hold?.reviewed_at&&hold.review_decision==='ignored'),
      reconnection_review_required:!independent&&(
        !!(hold&&!hold.reviewed_at)||(!old&&!!changed&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date<=changed)))};
  }
  const characterizeResolved=(row,policy,now=new Date())=>{
    const hinted=addReconnectionHints(row);
    return characterize(hinted,policy,now,competenceResolver.resolve(hinted));
  };
  const statement=db.prepare(`SELECT t.*,a.name AS bank_account_name,
    l.card_id,c.name AS local_card_name,c.close_day,c.due_day,c.active AS card_active,
    e.classification,e.person_id,p.name AS person_name,
    b.due_date AS bill_due_date,b.closing_date AS bill_closing_date,
    d.decision,d.source_digest AS decision_digest,
    CASE WHEN base.transaction_id IS NULL THEN 0 ELSE 1 END AS in_baseline
    FROM pluggy_transactions t
    LEFT JOIN pluggy_accounts a ON a.user_id=t.user_id AND a.item_id=t.item_id AND a.account_id=t.account_id
    LEFT JOIN pluggy_account_links l ON l.user_id=t.user_id AND l.item_id=t.item_id AND l.account_id=t.account_id
    LEFT JOIN cards c ON c.user_id=t.user_id AND c.id=l.card_id AND COALESCE(c.active,1)=1
    LEFT JOIN pluggy_card_endings e ON e.user_id=t.user_id AND e.item_id=t.item_id AND e.account_id=t.account_id AND e.last4=t.card_last4
    LEFT JOIN people p ON p.user_id=t.user_id AND p.id=e.person_id
    LEFT JOIN pluggy_bills b ON b.user_id=t.user_id AND b.item_id=t.item_id AND b.account_id=t.account_id AND b.bill_id=t.bill_id
    LEFT JOIN pluggy_review_decisions d ON d.user_id=t.user_id AND d.item_id=t.item_id AND d.account_id=t.account_id AND d.transaction_id=t.transaction_id
    LEFT JOIN pluggy_import_baseline base ON base.user_id=t.user_id AND base.item_id=t.item_id AND base.account_id=t.account_id AND base.transaction_id=t.transaction_id
    WHERE t.user_id=? AND t.item_id=?
    ORDER BY COALESCE(t.forecast_month,'9999-99') DESC,t.transaction_date DESC,t.account_id,t.transaction_id`);
  const hasL4 = !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_financial_links'").get();
  const similar=db.prepare(`SELECT t.id FROM transactions t WHERE t.user_id=? AND t.card_id=? AND t.due_year=? AND t.due_month=?
    AND t.amount_cents=? AND upper(trim(t.description))=upper(trim(?))
    ${hasL4 ? "AND NOT EXISTS(SELECT 1 FROM pluggy_financial_links pl WHERE pl.user_id=t.user_id AND pl.local_txn_id=t.id AND pl.state='active')" : ''} LIMIT 1`);
  // Detect a possible invoice-level compensating credit. This is a hint only;
  // never collapse installments, change invoice months or auto-approve it.
  const installmentTotals=db.prepare(`SELECT account_id,bill_id,trim(description) AS description,
    SUM(amount_cents) AS total_cents,COUNT(*) AS installment_rows
    FROM pluggy_transactions WHERE user_id=? AND item_id=? AND bill_id IS NOT NULL
      AND installment_number IS NOT NULL AND type='DEBIT' AND amount_cents>0
    GROUP BY account_id,bill_id,trim(description)`);
  function preview(userId,itemId,policy,filters={},now=new Date()){
    if(!policy)throw err('L3_POLICY_REQUIRED');
    const view=STATES.has(filters.state)?filters.state:'all';
    const page=Math.max(1,Math.min(10000,parseInt(filters.page,10)||1));
    const monthFilter=MONTH.test(filters.month||'')?filters.month:'';
    const search=String(filters.q||'').trim().slice(0,80).toLocaleLowerCase('pt-BR');
    const hash=crypto.createHash('sha256');
    hash.update(JSON.stringify([userId,itemId,policy.scope,policy.mode,policy.initial_month,policy.reference_month,policy.baseline_at]));
    const item=db.prepare('SELECT last_success_at FROM pluggy_items WHERE user_id=? AND item_id=?').get(userId,itemId);
    hash.update(JSON.stringify([item?.last_success_at||null]));
    const count={total:0,ready:0,review:0,ignored:0,outside:0,blocked:0,selected:0,pending:0,posted:0,
      payments:0,refunds:0,fees:0,possibleDuplicates:0,possibleOffsets:0,netCents:0,netCount:0,changed:0};
    const offsets=new Map(installmentTotals.all(userId,itemId).map(r=>[JSON.stringify([r.account_id,r.bill_id,r.description]),r]));
    const byAccount=new Map(); const rows=[];let matching=0;
    for(const raw of statement.iterate(userId,itemId)){
      // A match is a warning only, never grounds for deduplication.
      const competence=competenceResolver.resolve(raw).month;
      const [year,month]=competence?competence.split('-').map(Number):[null,null];
      const existing=raw.card_id&&year&&month ? similar.get(userId,raw.card_id,year,month,raw.amount_cents,raw.description) : null;
      const row=characterizeResolved({...raw,match_existing:!!existing},policy,now);
      const offset=raw.bill_id&&raw.amount_cents<0 ? offsets.get(JSON.stringify([raw.account_id,raw.bill_id,String(raw.description||'').trim()])) : null;
      row.possibleOffset=!!(offset&&offset.installment_rows>=2&&offset.total_cents===-raw.amount_cents);
      if(row.possibleOffset){
        row.reasons.push('Possível crédito que compensa parcelas da mesma compra nesta fatura; verificar antes de selecionar');
        count.possibleOffsets++;
      }
      count.total++;count[row.state]++;
      if(row.provisional)count.pending++; else if(raw.status==='POSTED')count.posted++;
      if(row.kind==='payment')count.payments++;
      if(['refund','cashback','credit_review'].includes(row.kind))count.refunds++;
      if(['fee','financing'].includes(row.kind))count.fees++;
      if(row.match_existing)count.possibleDuplicates++;
      if(row.stale)count.changed++;
      if(row.potential){count.netCount++;count.netCents+=raw.amount_cents;}
      const key=raw.account_id;
      const item=byAccount.get(key)||{accountId:key,name:raw.bank_account_name||key,last4:raw.card_last4,
        localCard:raw.local_card_name||null,anchor:row.anchor,total:0,ready:0,review:0,blocked:0,netCents:0};
      item.total++;if(row.state==='ready'||row.state==='selected')item.ready++;
      if(row.state==='review')item.review++;if(row.state==='blocked')item.blocked++;
      if(row.potential)item.netCents+=raw.amount_cents;
      byAccount.set(key,item);
      hash.update(JSON.stringify([row.account_id,row.transaction_id,row.fingerprint,row.state,row.classification,
        row.card_id,row.person_id,row.decision,row.stale,row.month,row.anchor,row.possibleOffset]));
      if((view==='all'||view===row.state)&&(!monthFilter||row.month===monthFilter)&&
        (!search||`${row.description} ${row.bank_account_name} ${row.card_last4} ${row.month||''}`.toLocaleLowerCase('pt-BR').includes(search))){
        matching++;
        if(matching>(page-1)*50&&rows.length<50)rows.push(row);
      }
    }
    const digest=hash.digest('hex');
    return {digest,count,accounts:[...byAccount.values()],rows,matching,page,pages:Math.ceil(matching/50),
      filters:{state:view,month:monthFilter,q:search},
      approvedCurrent:!!policy.approved_at&&policy.approved_snapshot_at===item?.last_success_at&&policy.approved_digest===digest,
      hasSnapshot:!!item?.last_success_at};
  }
  function canChooseInclude(userId,itemId,policy,accountId,transactionId){
    // Examine only this transaction using the same business rules as the preview.
    for(const candidate of statement.iterate(userId,itemId)){
      if(candidate.account_id===accountId&&candidate.transaction_id===transactionId){
        return characterizeResolved(candidate,policy).canInclude;
      }
    }
    throw err('L3_TXN_NOT_FOUND');
  }
  return {preview,canChooseInclude,characterize:characterizeResolved,resolveCompetence:competenceResolver.resolve};
}
module.exports={createPreviewService,classify,chooseCompetence,characterize};
