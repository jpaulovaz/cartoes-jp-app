'use strict';

const { compactSpaces, connectionMetadata } = require('./display');
const { active, validCnpj } = require('./openfinance-directory');

const GENERIC_TOKENS = new Set([
  'a','as','o','os','de','da','das','do','dos','e','em','para','por','com','s','sa',
  'banco','bank','cartao','card','credito','credit','conta','account','instituicao','institution',
  'pagamento','pagamentos','payment','payments','visa','mastercard','mc','gold','platinum','black',
  'infinite','multiplo','multiple','pf','pj','brasil','brazil'
]);

function fold(value) {
  return compactSpaces(value)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .replace(/[’'`´]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
function tokens(value) {
  return fold(value).split(' ').filter(token => token && !GENERIC_TOKENS.has(token) && token.length > 1);
}
function similarity(a, b) {
  const aa = tokens(a), bb = tokens(b);
  if (!aa.length || !bb.length) return 0;
  const sa = new Set(aa), sb = new Set(bb);
  let inter = 0;
  for (const token of sa) if (sb.has(token)) inter += 1;
  const union = new Set([...sa, ...sb]).size;
  const jaccard = union ? inter / union : 0;
  const smaller = Math.min(sa.size, sb.size);
  const containment = smaller ? inter / smaller : 0;
  return (jaccard * 0.65) + (containment * 0.35);
}
function distinct(values) {
  const out=[];const seen=new Set();
  for(const value of values||[]){const clean=compactSpaces(value);if(!clean)continue;const key=fold(clean);if(!key||seen.has(key))continue;seen.add(key);out.push(clean);}return out;
}
function cnpjsFromIdentity(identity) {
  const raw = Array.isArray(identity?.companiesCnpj) ? identity.companiesCnpj : [];
  return distinct(raw.map(validCnpj).filter(Boolean));
}
function ownerFromIdentity(identity, accounts) {
  const fullName = compactSpaces(identity?.fullName || '');
  if (fullName) return fullName;
  return connectionMetadata(accounts).ownerName || '';
}
function evidenceFromAccounts(accounts) {
  const rows = Array.isArray(accounts) ? accounts : [];
  const evidence = [];
  for (const account of rows) {
    if (account?.type === 'BANK' && account?.name) evidence.push({ text: account.name, weight: 1.0, kind: 'bank_name' });
    if (account?.marketingName) evidence.push({ text: account.marketingName, weight: 0.88, kind: 'marketing_name' });
    if (account?.name) evidence.push({ text: account.name, weight: account.type === 'BANK' ? 1.0 : 0.72, kind: 'account_name' });
  }
  return evidence;
}
function personKind(identity) {
  const kind = String(identity?.documentType || '').toUpperCase();
  if (kind === 'CPF') return 'personal';
  if (kind === 'CNPJ') return 'business';
  return '';
}
function candidateCompatibility(server, accounts, identity) {
  const families = new Set(server.apiFamilies || []);
  let bonus = 0;
  const kind = personKind(identity);
  if (kind === 'personal') {
    if (families.has('customers-personal')) bonus += 0.07;
    if (families.has('customers-business') && !families.has('customers-personal')) bonus -= 0.12;
  } else if (kind === 'business') {
    if (families.has('customers-business')) bonus += 0.07;
    if (families.has('customers-personal') && !families.has('customers-business')) bonus -= 0.12;
  }
  const rows = Array.isArray(accounts) ? accounts : [];
  if (rows.some(a => a?.type === 'BANK') && families.has('accounts')) bonus += 0.03;
  if (rows.some(a => a?.type === 'CREDIT') && families.has('credit-cards-accounts')) bonus += 0.04;
  return bonus;
}
function scoreCandidates(servers, accounts, identity) {
  const evidence = evidenceFromAccounts(accounts);
  return servers.map(server => {
    let best = 0; let evidenceKind = '';
    for (const ev of evidence) {
      const score = similarity(ev.text, server.friendlyName) * ev.weight;
      if (score > best) { best = score; evidenceKind = ev.kind; }
    }
    const compatibility = candidateCompatibility(server, accounts, identity);
    return { server, textScore: best, compatibility, score: Math.max(0, Math.min(1, best + compatibility)), evidenceKind };
  }).sort((a,b)=>b.score-a.score || String(a.server.friendlyName).localeCompare(String(b.server.friendlyName),'pt-BR'));
}
function chooseCandidate(servers, accounts, identity) {
  if (!servers.length) return { selected:null, confidence:0, source:'directory_no_candidate', ranked:[] };
  if (servers.length === 1) return { selected:servers[0], confidence:1, source:'directory_unique_candidate', ranked:[{server:servers[0],score:1}] };
  const ranked = scoreCandidates(servers, accounts, identity);
  const first = ranked[0], second = ranked[1];
  const margin = first.score - (second?.score || 0);
  if (first.score >= 0.72 && margin >= 0.18) return { selected:first.server, confidence:Number(first.score.toFixed(4)), source:'directory_scored_match', ranked };
  return { selected:null, confidence:Number((first?.score || 0).toFixed(4)), source:'directory_ambiguous', ranked };
}
function chooseLogo(servers, candidateChoice) {
  const urls = servers.map(server => compactSpaces(server.logoUrl));
  const distinctUrls = distinct(urls);
  if (servers.length === 1 && distinctUrls.length === 1) return { url:distinctUrls[0], source:'directory_unique_candidate' };
  if (servers.length > 1 && urls.every(Boolean) && distinctUrls.length === 1) return { url:distinctUrls[0], source:'directory_unique_logo' };
  if (candidateChoice.selected?.logoUrl) return { url:candidateChoice.selected.logoUrl, source:candidateChoice.source };
  return { url:'', source:distinctUrls.length ? 'directory_ambiguous' : 'directory_no_logo' };
}
function legalName(organisations) {
  const activeOrgs = (organisations || []).filter(org => active(org.status));
  const pool = activeOrgs.length ? activeOrgs : (organisations || []);
  const names = distinct(pool.map(org => org.registeredName || org.legalEntityName || org.organisationName));
  return names.length === 1 ? names[0] : '';
}
function activeServers(organisations) {
  const result=[];
  for(const org of organisations||[]){
    if(!active(org.status))continue;
    for(const server of org.authorisationServers||[])if(active(server.status))result.push(server);
  }
  return result;
}

async function resolveInstitution({ accounts = [], identity = null, directory = null } = {}) {
  const metadata = connectionMetadata(accounts);
  const cnpjs = cnpjsFromIdentity(identity);
  const cnpj = cnpjs.length === 1 ? cnpjs[0] : '';
  let organisations = null;
  if (cnpj && directory?.organisation) {
    try { organisations = await directory.organisation(cnpj); } catch (_) { organisations = null; }
  }
  const servers = activeServers(organisations || []);
  const choice = chooseCandidate(servers, accounts, identity || {});
  const legal = legalName(organisations || []);
  const friendly = choice.selected?.friendlyName || '';
  const logo = chooseLogo(servers, choice);

  let automaticName = '';
  let nameSource = '';
  if (metadata.institutionName) { automaticName = metadata.institutionName; nameSource = 'bank_account'; }
  else if (friendly) { automaticName = friendly; nameSource = choice.source; }
  else if (legal) { automaticName = legal; nameSource = 'directory_legal'; }

  return {
    automaticName,
    ownerName: ownerFromIdentity(identity || {}, accounts),
    cnpj,
    cnpjAmbiguous: cnpjs.length > 1,
    legalName: legal,
    friendlyName: friendly,
    logoUrl: logo.url,
    logoSource: logo.source,
    nameSource,
    matchSource: choice.source,
    matchConfidence: choice.confidence,
    candidateCount: servers.length,
    directoryAvailable: organisations !== null
  };
}

module.exports = {
  fold, tokens, similarity, cnpjsFromIdentity, evidenceFromAccounts, scoreCandidates, chooseCandidate, chooseLogo, resolveInstitution
};
