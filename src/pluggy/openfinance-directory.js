'use strict';

const crypto = require('node:crypto');
const net = require('node:net');

const DIRECTORY_URL = 'https://data.directory.openbankingbrasil.org.br/participants';
const DIRECTORY_TTL_MS = 24 * 60 * 60 * 1000;
const LOGO_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_DIRECTORY_ORGS = 5000;
const MAX_LOGO_BYTES = 1024 * 1024;

function digits(value) { return String(value || '').replace(/\D/g, ''); }
function validCnpj(value) { return digits(value).length === 14 ? digits(value) : ''; }
function active(value) { return !value || String(value).toLowerCase() === 'active'; }
function unique(values) { return [...new Set((values || []).filter(Boolean))]; }

function normalizeOrganisation(org) {
  const servers = Array.isArray(org?.AuthorisationServers) ? org.AuthorisationServers : [];
  return {
    organisationId: String(org?.OrganisationId || ''),
    status: String(org?.Status || ''),
    registrationNumber: validCnpj(org?.RegistrationNumber),
    registeredName: String(org?.RegisteredName || ''),
    legalEntityName: String(org?.LegalEntityName || ''),
    organisationName: String(org?.OrganisationName || ''),
    parentOrganisationReference: org?.ParentOrganisationReference || null,
    authorisationServers: servers.map(server => ({
      id: String(server?.AuthorisationServerId || ''),
      status: String(server?.Status || ''),
      friendlyName: String(server?.CustomerFriendlyName || ''),
      logoUrl: String(server?.CustomerFriendlyLogoUri || ''),
      openid: String(server?.OpenIDDiscoveryDocument || ''),
      apiFamilies: unique((Array.isArray(server?.ApiResources) ? server.ApiResources : [])
        .map(resource => String(resource?.ApiFamilyType || resource?.ApiFamilyTipe || '').trim()))
    }))
  };
}

function isPrivateIp(hostname) {
  const kind = net.isIP(hostname);
  if (kind === 4) {
    const parts = hostname.split('.').map(Number);
    return parts[0] === 10 || parts[0] === 127 || parts[0] === 0 ||
      (parts[0] === 169 && parts[1] === 254) ||
      (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
      (parts[0] === 192 && parts[1] === 168);
  }
  if (kind === 6) {
    const h = hostname.toLowerCase();
    return h === '::1' || h === '::' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80:');
  }
  return false;
}

function safeHttpsUrl(value) {
  let url;
  try { url = new URL(String(value || '')); } catch (_) { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.href.length > 2000) return null;
  const host = url.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || isPrivateIp(host)) return null;
  return url;
}

function sniffLogo(contentType, buffer) {
  const type = String(contentType || '').split(';')[0].trim().toLowerCase();
  const body = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
  if (!body.length || body.length > MAX_LOGO_BYTES) return null;
  if (type === 'image/svg+xml') {
    const head = body.subarray(0, Math.min(body.length, 4096)).toString('utf8').toLowerCase();
    return head.includes('<svg') ? 'image/svg+xml' : null;
  }
  if (type === 'image/png' && body.length >= 8 && body.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'image/png';
  if ((type === 'image/jpeg' || type === 'image/jpg') && body[0] === 0xff && body[1] === 0xd8) return 'image/jpeg';
  if (type === 'image/webp' && body.subarray(0,4).toString('ascii') === 'RIFF' && body.subarray(8,12).toString('ascii') === 'WEBP') return 'image/webp';
  if (type === 'image/gif' && /^GIF8[79]a$/.test(body.subarray(0,6).toString('ascii'))) return 'image/gif';
  return null;
}

function createOpenFinanceDirectory(repo, { fetchImpl = global.fetch, now = () => new Date() } = {}) {
  async function refreshDirectory() {
    if (typeof fetchImpl !== 'function') return false;
    let response;
    try {
      response = await fetchImpl(DIRECTORY_URL, {
        headers: { accept: 'application/json', 'user-agent': 'AcerttaPay/5.6 OpenFinance Directory' },
        signal: AbortSignal.timeout(20000), redirect: 'error'
      });
    } catch (_) { return false; }
    if (!response?.ok) return false;
    let all;
    try { all = await response.json(); } catch (_) { return false; }
    if (!Array.isArray(all) || all.length > MAX_DIRECTORY_ORGS) return false;

    const groups = new Map();
    for (const raw of all) {
      const org = normalizeOrganisation(raw);
      if (!org.registrationNumber) continue;
      if (!groups.has(org.registrationNumber)) groups.set(org.registrationNumber, []);
      groups.get(org.registrationNumber).push(org);
    }
    const fetchedAt = now().toISOString();
    const expiresAt = new Date(now().getTime() + DIRECTORY_TTL_MS).toISOString();
    repo.replaceOpenFinanceDirectory([...groups.entries()].map(([registrationNumber, organisations]) => ({ registrationNumber, organisations })), fetchedAt, expiresAt);
    return true;
  }

  async function organisation(cnpj) {
    const key = validCnpj(cnpj);
    if (!key) return null;
    const state = repo.openFinanceDirectoryState(key);
    const nowMs = now().getTime();
    if (state.meta?.expires_at && Date.parse(state.meta.expires_at) > nowMs) return Array.isArray(state.organisations) ? state.organisations : [];
    const refreshed = await refreshDirectory();
    if (refreshed) { const fresh=repo.openFinanceDirectoryState(key).organisations; return Array.isArray(fresh) ? fresh : []; }
    return state.organisations || null;
  }

  async function ensureLogo(sourceUrl) {
    const safe = safeHttpsUrl(sourceUrl);
    if (!safe) return false;
    const cached = repo.getInstitutionLogoCache(safe.href);
    if (cached?.expires_at && Date.parse(cached.expires_at) > now().getTime()) return true;
    if (typeof fetchImpl !== 'function') return !!cached;
    let response;
    try {
      response = await fetchImpl(safe.href, {
        headers: { accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8', 'user-agent': 'AcerttaPay/5.6 Logo Cache' },
        signal: AbortSignal.timeout(15000), redirect: 'error'
      });
    } catch (_) { return !!cached; }
    if (!response?.ok) return !!cached;
    const length = Number(response.headers?.get?.('content-length') || 0);
    if (length > MAX_LOGO_BYTES) return !!cached;
    let body;
    try { body = Buffer.from(await response.arrayBuffer()); } catch (_) { return !!cached; }
    const contentType = sniffLogo(response.headers?.get?.('content-type'), body);
    if (!contentType) return !!cached;
    const fetchedAt = now().toISOString();
    const expiresAt = new Date(now().getTime() + LOGO_TTL_MS).toISOString();
    repo.saveInstitutionLogoCache(safe.href, contentType, body, crypto.createHash('sha256').update(body).digest('hex'), fetchedAt, expiresAt);
    return true;
  }

  return { organisation, ensureLogo, refreshDirectory };
}

module.exports = {
  DIRECTORY_URL, createOpenFinanceDirectory, normalizeOrganisation, safeHttpsUrl, sniffLogo, validCnpj, active
};
