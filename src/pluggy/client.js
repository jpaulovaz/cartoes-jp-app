'use strict';
// Fixed host, server-to-server only. Never accept a URL from a form or a remote next cursor.
const API_ORIGIN = 'https://api.pluggy.ai';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_PAGES = 150;
const MAX_TRANSACTIONS = 50000;
class PluggyApiError extends Error {
  constructor(code, status = 0) {
    super(code);
    this.name = 'PluggyApiError';
    this.safeCode = code;
    this.status = status;
  }
}
function validateUuid(value) {
  const v = String(value || '').trim().toLowerCase();
  if (!UUID.test(v)) throw new PluggyApiError('INVALID_ITEM_ID', 400);
  return v;
}
function safeError(error) {
  if (error instanceof PluggyApiError) return error.safeCode;
  if (error?.message === 'CREDENTIALS_NOT_CONFIGURED') return 'CREDENTIALS_NOT_CONFIGURED';
  if (error?.name === 'AbortError' || error?.name === 'TimeoutError') return 'TIMEOUT';
  return 'NETWORK_OR_PARSE_ERROR';
}
function makeClient(clientId, clientSecret, { fetchImpl = global.fetch } = {}) {
  if (typeof fetchImpl !== 'function') throw new Error('Node.js com fetch requerido.');
  let apiKey = null;
  async function request(path, { method = 'GET', payload, authorized = true } = {}) {
    if (!path.startsWith('/') || path.startsWith('//')) throw new PluggyApiError('INVALID_API_PATH', 400);
    const response = await fetchImpl(`${API_ORIGIN}${path}`, {
      method,
      headers: {
        'Accept': 'application/json',
        ...(payload ? { 'Content-Type': 'application/json' } : {}),
        ...(authorized ? { 'X-API-KEY': apiKey || '' } : {})
      },
      ...(payload ? { body: JSON.stringify(payload) } : {}),
      signal: AbortSignal.timeout(20000),
      redirect: 'error'
    });
    if (!response.ok) throw new PluggyApiError(`HTTP_${response.status}`, response.status);
    let data;
    try { data = await response.json(); } catch (_) { throw new PluggyApiError('INVALID_JSON_RESPONSE'); }
    if (!data || typeof data !== 'object') throw new PluggyApiError('INVALID_API_RESPONSE');
    return data;
  }
  async function fetchAccounts(itemId, { creditOnly = false } = {}) {
    const output = [];
    let page = 1;
    while (page <= MAX_PAGES) {
      const filter = creditOnly ? '&type=CREDIT' : '';
      const suffix = `?itemId=${validateUuid(itemId)}${filter}&page=${page}&pageSize=500`;
      const data = await request('/accounts' + suffix);
      if (!Array.isArray(data.results)) throw new PluggyApiError('INVALID_ACCOUNTS_RESPONSE');
      output.push(...data.results);
      if (output.length > 10000) throw new PluggyApiError('TOO_MANY_ACCOUNTS');
      const totalPages = Number(data.totalPages || 1);
      if (!Number.isInteger(totalPages) || totalPages < 1 || totalPages > MAX_PAGES) throw new PluggyApiError('INVALID_ACCOUNTS_PAGINATION');
      if (page >= totalPages) return { results: output, pages: page };
      page += 1;
    }
    throw new PluggyApiError('ACCOUNTS_PAGE_LIMIT');
  }
  return {
    async auth() {
      const result = await request('/auth', {
        method: 'POST', payload: { clientId, clientSecret }, authorized: false
      });
      if (!result.apiKey || typeof result.apiKey !== 'string') throw new PluggyApiError('INVALID_AUTH_RESPONSE');
      apiKey = result.apiKey;
      return true;
    },
    item(itemId) { return request(`/items/${validateUuid(itemId)}`); },
    async connectToken(payload = {}) {
      const data = await request('/connect_token', { method: 'POST', payload });
      if (!data.accessToken || typeof data.accessToken !== 'string') throw new PluggyApiError('INVALID_CONNECT_TOKEN_RESPONSE');
      return { accessToken: data.accessToken };
    },
    async connectors({ name = '', sandbox = false } = {}) {
      const params = new URLSearchParams();
      if (String(name || '').trim()) params.set('name', String(name).trim().slice(0, 120));
      params.set('sandbox', sandbox ? 'true' : 'false');
      const data = await request(`/connectors?${params.toString()}`);
      if (!Array.isArray(data.results)) throw new PluggyApiError('INVALID_CONNECTORS_RESPONSE');
      return data;
    },
    identity(itemId) { return request(`/identity?itemId=${validateUuid(itemId)}`); },
    accounts(itemId) { return fetchAccounts(itemId, { creditOnly: true }); },
    allAccounts(itemId) { return fetchAccounts(itemId, { creditOnly: false }); },
    async bills(accountId) {
      const output = [];
      for (let page = 1; page <= MAX_PAGES; page += 1) {
        const data = await request(`/bills?accountId=${validateUuid(accountId)}&page=${page}&pageSize=500`);
        if (!Array.isArray(data.results)) throw new PluggyApiError('INVALID_BILLS_RESPONSE');
        output.push(...data.results);
        const totalPages = Number(data.totalPages || 1);
        if (!Number.isInteger(totalPages) || totalPages < 1 || totalPages > MAX_PAGES) throw new PluggyApiError('INVALID_BILLS_PAGINATION');
        if (page >= totalPages) return { results: output, pages: page };
      }
      throw new PluggyApiError('BILLS_PAGE_LIMIT');
    },
    async categories() {
      const output = [];
      for (let page = 1; page <= MAX_PAGES; page += 1) {
        const data = await request(`/categories?page=${page}`);
        if (!Array.isArray(data.results)) throw new PluggyApiError('INVALID_CATEGORIES_RESPONSE');
        output.push(...data.results);
        const totalPages = Number(data.totalPages || 1);
        if (!Number.isInteger(totalPages) || totalPages < 1 || totalPages > MAX_PAGES) throw new PluggyApiError('INVALID_CATEGORIES_PAGINATION');
        if (page >= totalPages) return { results: output, pages: page };
      }
      throw new PluggyApiError('CATEGORIES_PAGE_LIMIT');
    },
    async transactions(accountId) {
      const output = [];
      const seen = new Set();
      let next = `?accountId=${validateUuid(accountId)}`;
      for (let page = 1; page <= MAX_PAGES; page += 1) {
        if (seen.has(next)) throw new PluggyApiError('REPEATED_TXN_CURSOR');
        seen.add(next);
        const data = await request('/v2/transactions' + next);
        if (!Array.isArray(data.results) || !Object.prototype.hasOwnProperty.call(data, 'next')) {
          throw new PluggyApiError('INVALID_TRANSACTIONS_RESPONSE');
        }
        output.push(...data.results);
        if (output.length > MAX_TRANSACTIONS) throw new PluggyApiError('TOO_MANY_TRANSACTIONS');
        if (data.next === null) return { results: output, pages: page };
        if (typeof data.next !== 'string' || !data.next.startsWith('?') || data.next.length > 4000) {
          throw new PluggyApiError('INVALID_TXN_CURSOR');
        }
        const params = new URLSearchParams(data.next.slice(1));
        // Only cursor-based query parameters from Pluggy. No new host/path or parameters controlled by user.
        if (!params.has('after') || !params.has('accountId') || params.get('accountId') !== validateUuid(accountId)) {
          throw new PluggyApiError('INVALID_TXN_CURSOR');
        }
        next = data.next;
      }
      throw new PluggyApiError('TRANSACTIONS_PAGE_LIMIT');
    }
  };
}
module.exports = { makeClient, PluggyApiError, safeError, validateUuid };
