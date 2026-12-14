'use strict';

const nowIso = () => new Date().toISOString();

function tableExists(db, name) {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
}
function safeJson(value) {
  try { return JSON.stringify(value ?? null); } catch (_) { return 'null'; }
}
function safeParse(value, fallback = null) {
  try { return JSON.parse(String(value ?? '')); } catch (_) { return fallback; }
}
function dateOnly(value) {
  const raw = String(value || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null;
}
function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
function normalizeDescription(value) {
  return normalizeText(String(value || '')
    .replace(/\(\s*\d{1,2}\s*\/\s*\d{1,2}\s*\)/g, ' ')
    .replace(/\b(?:parc(?:ela)?|parcela)\s*\d{1,2}\s*(?:de|\/)\s*\d{1,2}\b/gi, ' ')
    .replace(/\b\d{1,2}\s*\/\s*\d{1,2}\b/g, ' '));
}
function parseDescriptionInstallment(value) {
  const raw = String(value || '');
  const patterns = [
    /(?:\(|\b)(\d{1,2})\s*\/\s*(\d{1,2})(?:\)|\b)/,
    /\b(?:parc(?:ela)?|parcela)\s*(\d{1,2})\s*(?:de|\/)\s*(\d{1,2})\b/i
  ];
  for (const re of patterns) {
    const match = raw.match(re);
    if (!match) continue;
    const position = Number(match[1]);
    const total = Number(match[2]);
    if (Number.isInteger(position) && Number.isInteger(total) && position > 0 && total > 1 && position <= total) {
      return { position, total };
    }
  }
  return null;
}
function monthKeyFromRow(row) {
  const forecast = String(row?.forecast_month || row?.competence_month || '').slice(0, 7);
  if (/^\d{4}-\d{2}$/.test(forecast)) return forecast;
  const date = dateOnly(row?.transaction_date || row?.bank_date || row?.date);
  return date ? date.slice(0, 7) : null;
}
function monthIndex(value) {
  const raw = String(value || '');
  if (!/^\d{4}-\d{2}$/.test(raw)) return null;
  const [year, month] = raw.split('-').map(Number);
  if (!year || month < 1 || month > 12) return null;
  return year * 12 + (month - 1);
}
function monthDiff(from, to) {
  const a = monthIndex(from), b = monthIndex(to);
  return a === null || b === null ? null : b - a;
}
function tokenSimilarity(a, b) {
  const left = new Set(normalizeText(a).split(' ').filter(Boolean));
  const right = new Set(normalizeText(b).split(' ').filter(Boolean));
  if (!left.size || !right.size) return 0;
  let intersect = 0;
  for (const token of left) if (right.has(token)) intersect += 1;
  const union = new Set([...left, ...right]).size;
  return union ? intersect / union : 0;
}
function normalizeCnpj(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length === 14 ? digits : '';
}
function buildEqualShareMap(totalCents, personIds) {
  const ids = Array.from(new Set((personIds || []).map(Number).filter(Boolean)));
  const out = {};
  if (!ids.length) return out;
  const total = Number(totalCents || 0);
  const sign = total < 0 ? -1 : 1;
  const abs = Math.abs(total);
  const base = Math.floor(abs / ids.length);
  let remainder = abs - base * ids.length;
  ids.forEach((id) => {
    const extra = remainder > 0 ? 1 : 0;
    if (remainder > 0) remainder -= 1;
    out[id] = sign * (base + extra);
  });
  return out;
}
function buildWeightedShareMap(totalCents, weightedPeople) {
  const people = (weightedPeople || [])
    .map((row) => ({ personId: Number(row.personId || 0), weight: Math.abs(Number(row.weight || 0)) }))
    .filter((row) => row.personId > 0 && row.weight > 0)
    .sort((a, b) => a.personId - b.personId);
  const out = {};
  if (!people.length) return out;
  const total = Number(totalCents || 0);
  const sign = total < 0 ? -1 : 1;
  const target = Math.abs(total);
  const weightTotal = people.reduce((sum, row) => sum + row.weight, 0);
  const working = people.map((row) => {
    const exact = target * row.weight / weightTotal;
    const base = Math.floor(exact);
    return { ...row, base, frac: exact - base };
  });
  let remainder = target - working.reduce((sum, row) => sum + row.base, 0);
  working.sort((a, b) => (b.frac - a.frac) || (a.personId - b.personId));
  for (let i = 0; i < working.length && remainder > 0; i += 1, remainder -= 1) working[i].base += 1;
  working.sort((a, b) => a.personId - b.personId).forEach((row) => { out[row.personId] = sign * row.base; });
  return out;
}

function signalFromRow(row) {
  const parsed = parseDescriptionInstallment(row?.description);
  const reportedNumber = Number.isInteger(Number(row?.installment_number)) && Number(row.installment_number) > 0
    ? Number(row.installment_number)
    : null;
  const reportedTotal = Number.isInteger(Number(row?.total_installments)) && Number(row.total_installments) > 1
    ? Number(row.total_installments)
    : null;
  const total = reportedTotal || parsed?.total || null;
  const number = reportedNumber || ((parsed && (!reportedTotal || parsed.total === total)) ? parsed.position : null);
  const numberSource = reportedNumber ? 'reported' : (number ? 'description' : '');
  return {
    transactionId: String(row?.transaction_id || ''),
    accountId: String(row?.account_id || ''),
    total,
    number,
    numberSource,
    purchaseDate: dateOnly(row?.purchase_date),
    merchantCnpj: normalizeCnpj(row?.merchant_cnpj),
    merchantName: normalizeText(row?.merchant_business_name || row?.merchant_name),
    descriptionNorm: normalizeDescription(row?.description),
    amountCents: Number(row?.amount_cents || 0),
    competenceMonth: monthKeyFromRow(row),
    bankDate: dateOnly(row?.transaction_date)
  };
}
function signalFromGroup(group) {
  return {
    accountId: String(group?.account_id || ''),
    total: Number(group?.total_installments || 0) || null,
    number: null,
    purchaseDate: dateOnly(group?.purchase_date),
    merchantCnpj: normalizeCnpj(group?.merchant_cnpj),
    merchantName: normalizeText(group?.merchant_name),
    descriptionNorm: normalizeDescription(group?.description_norm),
    amountCents: Number(group?.anchor_amount_cents || 0),
    competenceMonth: String(group?.anchor_competence_month || '') || null
  };
}
function pairScore(left, right) {
  if (!left || !right || !left.total || !right.total) return -1;
  if (left.accountId !== right.accountId || left.total !== right.total) return -1;
  if (left.number && right.number && left.number === right.number) return -1;
  if (left.purchaseDate && right.purchaseDate && left.purchaseDate !== right.purchaseDate) return -1;
  if (left.merchantCnpj && right.merchantCnpj && left.merchantCnpj !== right.merchantCnpj) return -1;

  let score = 0;
  if (left.purchaseDate && right.purchaseDate && left.purchaseDate === right.purchaseDate) score += 0.38;
  if (left.merchantCnpj && right.merchantCnpj && left.merchantCnpj === right.merchantCnpj) score += 0.32;

  const merchantSim = tokenSimilarity(left.merchantName, right.merchantName);
  if (merchantSim >= 0.99) score += 0.12;
  else if (merchantSim >= 0.60) score += 0.08;
  else if (merchantSim >= 0.35) score += 0.04;

  const descSim = tokenSimilarity(left.descriptionNorm, right.descriptionNorm);
  if (descSim >= 0.99) score += 0.13;
  else if (descSim >= 0.60) score += 0.09;
  else if (descSim >= 0.40) score += 0.05;

  const absLeft = Math.abs(Number(left.amountCents || 0));
  const absRight = Math.abs(Number(right.amountCents || 0));
  if (absLeft && absRight) {
    const diff = Math.abs(absLeft - absRight);
    const rel = diff / Math.max(absLeft, absRight);
    if (diff <= 2) score += 0.04;
    else if (rel <= 0.02) score += 0.03;
    else if (rel <= 0.10) score += 0.01;
  }

  if (left.number && right.number && left.competenceMonth && right.competenceMonth) {
    const installmentDelta = right.number - left.number;
    const calendarDelta = monthDiff(left.competenceMonth, right.competenceMonth);
    if (calendarDelta !== null) {
      if (installmentDelta === calendarDelta) score += 0.08;
      else if (Math.abs(installmentDelta - calendarDelta) > 1) score -= 0.10;
    }
  }
  return Math.max(0, Math.min(1, score));
}
function soloConfidence(signal) {
  if (!signal?.total || signal.total <= 1) return 0;
  const hasIdentity = !!(signal.merchantCnpj || signal.merchantName || signal.descriptionNorm);
  if (!hasIdentity) return 0;
  if (signal.purchaseDate && signal.merchantCnpj) return 0.95;
  if (signal.purchaseDate && signal.number && (signal.merchantName || signal.descriptionNorm)) return 0.88;
  if (signal.purchaseDate && signal.merchantName && signal.descriptionNorm) return 0.84;
  if (signal.merchantCnpj && signal.number && signal.descriptionNorm) return 0.83;
  return 0;
}

function createInstallmentGroupService(db) {
  const ready = tableExists(db, 'pluggy_installment_groups') && tableExists(db, 'pluggy_installment_members') && tableExists(db, 'pluggy_installment_rules');
  if (!ready) {
    const empty = () => null;
    return {
      enabled: false,
      reconcileItem: () => ({ groupsCreated: 0, membersLinked: 0, ambiguous: 0 }),
      groupForRemote: empty,
      groupForLocalTxn: empty,
      hasFutureForLocalTxn: () => false,
      localScopeRows: () => [],
      saveAllocationRule: () => null,
      applyRuleToLocalTxn: () => false,
      getRemoteDisplayMeta: empty,
      buildWeightedShareMap,
      buildEqualShareMap
    };
  }

  const listCandidates = db.prepare(`SELECT * FROM pluggy_transactions WHERE user_id=? AND item_id=? ORDER BY account_id,COALESCE(forecast_month,''),transaction_date,transaction_id`);
  const listGroups = db.prepare(`SELECT * FROM pluggy_installment_groups WHERE user_id=? AND item_id=? ORDER BY id`);
  const findMember = db.prepare(`SELECT m.*,g.confidence AS group_confidence,g.match_source AS group_match_source
    FROM pluggy_installment_members m JOIN pluggy_installment_groups g ON g.id=m.group_id
    WHERE m.user_id=? AND m.item_id=? AND m.account_id=? AND m.transaction_id=?`);
  const listMembers = db.prepare(`SELECT * FROM pluggy_installment_members WHERE group_id=? ORDER BY COALESCE(competence_month,''),transaction_id`);
  const insertGroup = db.prepare(`INSERT INTO pluggy_installment_groups
    (user_id,item_id,account_id,total_installments,purchase_date,merchant_cnpj,merchant_name,description_norm,anchor_amount_cents,anchor_competence_month,confidence,match_source,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const touchGroup = db.prepare(`UPDATE pluggy_installment_groups SET
    purchase_date=CASE WHEN COALESCE(purchase_date,'')='' AND ?<>'' THEN ? ELSE purchase_date END,
    merchant_cnpj=CASE WHEN COALESCE(merchant_cnpj,'')='' AND ?<>'' THEN ? ELSE merchant_cnpj END,
    merchant_name=CASE WHEN COALESCE(merchant_name,'')='' AND ?<>'' THEN ? ELSE merchant_name END,
    description_norm=CASE WHEN COALESCE(description_norm,'')='' AND ?<>'' THEN ? ELSE description_norm END,
    anchor_competence_month=CASE WHEN COALESCE(anchor_competence_month,'')='' AND ?<>'' THEN ? ELSE anchor_competence_month END,
    confidence=MAX(confidence,?),updated_at=? WHERE id=?`);
  const insertMember = db.prepare(`INSERT INTO pluggy_installment_members
    (group_id,user_id,item_id,account_id,transaction_id,installment_number,total_installments,number_source,competence_month,purchase_date,bank_date,amount_cents,confidence,match_source,first_seen_at,last_seen_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(user_id,item_id,account_id,transaction_id) DO UPDATE SET
      group_id=excluded.group_id,
      installment_number=COALESCE(excluded.installment_number,pluggy_installment_members.installment_number),
      total_installments=excluded.total_installments,
      number_source=CASE WHEN excluded.number_source<>'' THEN excluded.number_source ELSE pluggy_installment_members.number_source END,
      competence_month=COALESCE(excluded.competence_month,pluggy_installment_members.competence_month),
      purchase_date=COALESCE(excluded.purchase_date,pluggy_installment_members.purchase_date),
      bank_date=COALESCE(excluded.bank_date,pluggy_installment_members.bank_date),
      amount_cents=excluded.amount_cents,
      confidence=MAX(pluggy_installment_members.confidence,excluded.confidence),
      match_source=excluded.match_source,last_seen_at=excluded.last_seen_at`);
  const updateNumber = db.prepare(`UPDATE pluggy_installment_members SET installment_number=?,number_source=?,last_seen_at=? WHERE group_id=? AND transaction_id=?`);
  const getRule = db.prepare('SELECT * FROM pluggy_installment_rules WHERE group_id=? AND user_id=?');
  const upsertRule = db.prepare(`INSERT INTO pluggy_installment_rules
    (group_id,user_id,from_installment,from_competence_month,split_mode,people_json,source_local_txn_id,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)
    ON CONFLICT(group_id) DO UPDATE SET user_id=excluded.user_id,from_installment=excluded.from_installment,
      from_competence_month=excluded.from_competence_month,split_mode=excluded.split_mode,people_json=excluded.people_json,
      source_local_txn_id=excluded.source_local_txn_id,updated_at=excluded.updated_at`);
  const deleteRule = db.prepare('DELETE FROM pluggy_installment_rules WHERE group_id=? AND user_id=?');
  const delAlloc = db.prepare('DELETE FROM allocations WHERE user_id=? AND transaction_id=?');
  const insAlloc = db.prepare('INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(?,?,?,?,?)');
  const linkForLocal = db.prepare(`SELECT pfl.user_id,pfl.item_id,pfl.account_id,pfl.transaction_id,t.due_month,t.due_year,t.amount_cents
    FROM pluggy_financial_links pfl JOIN transactions t ON t.id=pfl.local_txn_id AND t.user_id=pfl.user_id
    WHERE pfl.user_id=? AND pfl.local_txn_id=? AND pfl.state='active'`);
  const groupForLink = db.prepare(`SELECT m.*,g.total_installments AS group_total_installments,g.confidence AS group_confidence,g.match_source AS group_match_source
    FROM pluggy_installment_members m JOIN pluggy_installment_groups g ON g.id=m.group_id
    WHERE m.user_id=? AND m.item_id=? AND m.account_id=? AND m.transaction_id=?`);
  const localRowsForGroup = db.prepare(`SELECT t.id,t.import_id,t.description,t.amount_cents,t.card_id,t.recurring_rule_id,t.parent_txn_id,t.purchase_category_id,
      t.due_month AS month,t.due_year AS year,m.installment_number,m.number_source,m.competence_month
    FROM pluggy_installment_members m
    JOIN pluggy_financial_links pfl ON pfl.user_id=m.user_id AND pfl.item_id=m.item_id AND pfl.account_id=m.account_id AND pfl.transaction_id=m.transaction_id AND pfl.state='active'
    JOIN transactions t ON t.user_id=pfl.user_id AND t.id=pfl.local_txn_id
    WHERE m.group_id=? AND m.user_id=?
    ORDER BY t.due_year,t.due_month,t.id`);

  function attachMember(groupId, userId, itemId, row, signal, confidence, source) {
    const stamp = nowIso();
    insertMember.run(groupId,userId,itemId,signal.accountId,signal.transactionId,signal.number,signal.total,signal.numberSource,
      signal.competenceMonth,signal.purchaseDate,signal.bankDate,signal.amountCents,confidence,source,stamp,stamp);
    touchGroup.run(signal.purchaseDate||'',signal.purchaseDate||'',signal.merchantCnpj||'',signal.merchantCnpj||'',signal.merchantName||'',signal.merchantName||'',
      signal.descriptionNorm||'',signal.descriptionNorm||'',signal.competenceMonth||'',signal.competenceMonth||'',confidence,stamp,groupId);
  }
  function createGroup(userId,itemId,row,signal,confidence,source) {
    const stamp=nowIso();
    const info=insertGroup.run(userId,itemId,signal.accountId,signal.total,signal.purchaseDate,signal.merchantCnpj,signal.merchantName,
      signal.descriptionNorm,signal.amountCents,signal.competenceMonth,confidence,source,stamp,stamp);
    const groupId=Number(info.lastInsertRowid);
    attachMember(groupId,userId,itemId,row,signal,confidence,source);
    return groupId;
  }
  function inferMissingNumbers(groupId) {
    const members=listMembers.all(groupId);
    const occupied=new Set(members.map(m=>Number(m.installment_number||0)).filter(Boolean));
    const anchors=members.filter(m=>Number(m.installment_number||0)>0 && m.competence_month);
    if(!anchors.length)return;
    for(const member of members){
      if(Number(member.installment_number||0)>0||!member.competence_month)continue;
      let candidate=null;
      for(const anchor of anchors){
        const delta=monthDiff(anchor.competence_month,member.competence_month);
        if(delta===null)continue;
        const inferred=Number(anchor.installment_number)+delta;
        if(inferred<1||inferred>Number(member.total_installments||0)||occupied.has(inferred))continue;
        if(candidate!==null&&candidate!==inferred){candidate=null;break;}
        candidate=inferred;
      }
      if(candidate!==null){
        updateNumber.run(candidate,'inferred',nowIso(),groupId,member.transaction_id);
        occupied.add(candidate);
      }
    }
  }
  function reconcileItem(userId,itemId) {
    const rows=listCandidates.all(userId,itemId);
    const candidates=rows.map(row=>({row,signal:signalFromRow(row)})).filter(x=>Number(x.signal.total||0)>1);
    if(!candidates.length)return {groupsCreated:0,membersLinked:0,ambiguous:0};
    const groups=listGroups.all(userId,itemId);
    const groupSignals=new Map(groups.map(group=>[Number(group.id),signalFromGroup(group)]));
    let groupsCreated=0,membersLinked=0,ambiguous=0;
    const unassigned=[];

    for(const entry of candidates){
      const existing=findMember.get(userId,itemId,entry.signal.accountId,entry.signal.transactionId);
      if(existing){
        attachMember(Number(existing.group_id),userId,itemId,entry.row,entry.signal,Number(existing.confidence||existing.group_confidence||0.8),existing.match_source||'existing');
        continue;
      }
      const ranked=groups
        .map(group=>({group,score:pairScore(entry.signal,groupSignals.get(Number(group.id))) }))
        .filter(x=>x.score>=0)
        .sort((a,b)=>b.score-a.score);
      const best=ranked[0]||null, second=ranked[1]||null;
      if(best&&best.score>=0.72&&(!second||best.score-second.score>=0.10)){
        attachMember(Number(best.group.id),userId,itemId,entry.row,entry.signal,best.score,'group_match');
        membersLinked++;
      }else{
        if(best&&best.score>=0.72)ambiguous++;
        unassigned.push(entry);
      }
    }

    const still=[];
    for(const entry of unassigned){
      // Re-check against groups created earlier in this same reconciliation pass.
      // This prevents a batch containing 01/N, 02/N, 03/N from creating one
      // metadata-anchor group per installment when all of them carry strong metadata.
      const ranked=groups
        .map(group=>({group,score:pairScore(entry.signal,groupSignals.get(Number(group.id))) }))
        .filter(x=>x.score>=0)
        .sort((a,b)=>b.score-a.score);
      const best=ranked[0]||null,second=ranked[1]||null;
      if(best&&best.score>=0.72&&(!second||best.score-second.score>=0.10)){
        attachMember(Number(best.group.id),userId,itemId,entry.row,entry.signal,best.score,'group_match');
        membersLinked++;
        continue;
      }
      if(best&&best.score>=0.72){
        ambiguous++;
        still.push(entry);
        continue;
      }
      const confidence=soloConfidence(entry.signal);
      if(confidence>=0.82){
        const id=createGroup(userId,itemId,entry.row,entry.signal,confidence,'metadata_anchor');
        const group=db.prepare('SELECT * FROM pluggy_installment_groups WHERE id=?').get(id);
        groups.push(group);groupSignals.set(id,signalFromGroup(group));groupsCreated++;membersLinked++;
      }else still.push(entry);
    }

    const consumed=new Set();
    for(let i=0;i<still.length;i++){
      if(consumed.has(i))continue;
      const ranked=[];
      for(let j=i+1;j<still.length;j++){
        if(consumed.has(j))continue;
        const score=pairScore(still[i].signal,still[j].signal);
        if(score>=0)ranked.push({j,score});
      }
      ranked.sort((a,b)=>b.score-a.score);
      const best=ranked[0],second=ranked[1];
      if(best&&best.score>=0.80&&(!second||best.score-second.score>=0.10)){
        const groupId=createGroup(userId,itemId,still[i].row,still[i].signal,best.score,'pair_match');
        attachMember(groupId,userId,itemId,still[best.j].row,still[best.j].signal,best.score,'pair_match');
        consumed.add(i);consumed.add(best.j);groupsCreated++;membersLinked+=2;
      }
    }

    const touched=db.prepare('SELECT DISTINCT group_id FROM pluggy_installment_members WHERE user_id=? AND item_id=?').all(userId,itemId);
    touched.forEach(row=>inferMissingNumbers(Number(row.group_id)));
    return {groupsCreated,membersLinked,ambiguous};
  }
  function groupForRemote(userId,itemId,accountId,transactionId){
    return findMember.get(userId,itemId,String(accountId||''),String(transactionId||''))||null;
  }
  function groupForLocalTxn(userId,localTxnId){
    const link=linkForLocal.get(userId,Number(localTxnId||0));
    if(!link)return null;
    const member=groupForLink.get(userId,link.item_id,link.account_id,link.transaction_id);
    return member?{...member,link}:null;
  }
  function hasFutureForLocalTxn(userId,localTxnId){
    const current=groupForLocalTxn(userId,localTxnId);
    if(!current)return false;
    const total=Number(current.group_total_installments||current.total_installments||0);
    const number=Number(current.installment_number||0);
    if(number&&total>number)return true;
    const currentMonth=`${String(current.link?.due_year||'').padStart(4,'0')}-${String(current.link?.due_month||'').padStart(2,'0')}`;
    const rows=localRowsForGroup.all(Number(current.group_id),userId);
    if(rows.some(row=>row.id!==Number(localTxnId)&&`${String(row.year||'').padStart(4,'0')}-${String(row.month||'').padStart(2,'0')}`>=currentMonth))return true;
    return total>1;
  }
  function localScopeRows(userId,localTxnId){
    const current=groupForLocalTxn(userId,localTxnId);
    if(!current)return [];
    const year=Number(current.link?.due_year||0),month=Number(current.link?.due_month||0);
    const rows=localRowsForGroup.all(Number(current.group_id),userId);
    return rows.filter(row=>Number(row.year||0)>year||(Number(row.year||0)===year&&Number(row.month||0)>=month));
  }
  function saveAllocationRule(userId,localTxnId,{personIds=[],splitMode='equal',shareMap={}}={}){
    const current=groupForLocalTxn(userId,localTxnId);
    if(!current)return null;
    const ids=Array.from(new Set((personIds||[]).map(Number).filter(Boolean))).sort((a,b)=>a-b);
    if(!ids.length){deleteRule.run(Number(current.group_id),userId);return {cleared:true,groupId:Number(current.group_id)};}
    const mode=splitMode==='exact'?'ratio':'equal';
    const people=ids.map(personId=>({personId,weight:mode==='ratio'?Math.max(0,Math.abs(Number(shareMap[personId]??shareMap[String(personId)]??0))):1})).filter(row=>mode==='equal'||row.weight>0);
    if(!people.length){deleteRule.run(Number(current.group_id),userId);return {cleared:true,groupId:Number(current.group_id)};}
    const stamp=nowIso();
    const fromMonth=`${String(current.link?.due_year||'').padStart(4,'0')}-${String(current.link?.due_month||'').padStart(2,'0')}`;
    upsertRule.run(Number(current.group_id),userId,Number(current.installment_number||0)||null,/^\d{4}-\d{2}$/.test(fromMonth)?fromMonth:null,
      mode,safeJson(people),Number(localTxnId||0)||null,stamp,stamp);
    return {cleared:false,groupId:Number(current.group_id),splitMode:mode,people};
  }
  function ruleApplies(rule,member,competenceMonth){
    const fromNumber=Number(rule?.from_installment||0),currentNumber=Number(member?.installment_number||0);
    if(fromNumber&&currentNumber&&currentNumber<fromNumber)return false;
    const fromMonth=String(rule?.from_competence_month||''),month=String(competenceMonth||'');
    if(/^\d{4}-\d{2}$/.test(fromMonth)&&/^\d{4}-\d{2}$/.test(month)&&month<fromMonth)return false;
    return true;
  }
  function applyRuleToLocalTxn(userId,itemId,accountId,transactionId,localTxnId,amountCents,competenceMonth=null){
    const member=groupForRemote(userId,itemId,accountId,transactionId);
    if(!member)return false;
    const rule=getRule.get(Number(member.group_id),userId);
    if(!rule||!ruleApplies(rule,member,competenceMonth||member.competence_month))return false;
    const people=safeParse(rule.people_json,[])||[];
    const personIds=people.map(row=>Number(row.personId||0)).filter(Boolean);
    if(!personIds.length)return false;
    const shares=rule.split_mode==='ratio'?buildWeightedShareMap(amountCents,people):buildEqualShareMap(amountCents,personIds);
    db.transaction(()=>{
      delAlloc.run(userId,localTxnId);
      personIds.forEach(personId=>insAlloc.run(userId,localTxnId,personId,Number(shares[personId]||0),nowIso()));
    })();
    return true;
  }
  function getRemoteDisplayMeta(userId,itemId,accountId,transactionId){
    const member=groupForRemote(userId,itemId,accountId,transactionId);
    if(!member)return null;
    return {
      groupId:Number(member.group_id),
      installmentNumber:Number(member.installment_number||0)||null,
      totalInstallments:Number(member.total_installments||0)||null,
      numberSource:String(member.number_source||''),
      confidence:Number(member.confidence||member.group_confidence||0)
    };
  }
  return {enabled:true,reconcileItem,groupForRemote,groupForLocalTxn,hasFutureForLocalTxn,localScopeRows,saveAllocationRule,applyRuleToLocalTxn,getRemoteDisplayMeta,buildWeightedShareMap,buildEqualShareMap};
}

module.exports={createInstallmentGroupService,normalizeDescription,parseDescriptionInstallment,pairScore,buildWeightedShareMap,buildEqualShareMap};
