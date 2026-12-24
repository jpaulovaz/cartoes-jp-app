'use strict';

// Marco 1, laboratorio: HTTP REAL sobre os services async ja existentes.
// Nao e a interface publica, nem autentica usuarios reais. Nenhum SQLite.
// O listener so pode existir no loopback e usa exclusivamente tabelas
// TEMPORARY em uma sessao MariaDB scratch preparada pelo operador CLI.
const http = require('node:http');
const crypto = require('node:crypto');
const { createCardsService } = require('../services/cards.service');
const { createFinanceControlAsyncService } = require('../services/financeControlAsync.service');
const { createPurchaseLedgerAsyncService } = require('../services/purchaseLedgerAsync.service');
const { createPurchaseSharingAsyncService } = require('../services/purchaseSharingAsync.service');
const { createMariaDbLabRepository } = require('../repositories/mariadbLab.repository');
const { createMariaDbLabController } = require('../controllers/mariadbLab.controller');
const { dispatchMariaDbLabRoute } = require('../routes/mariadbLab.routes');

const BODY_LIMIT = 16384;
const SESSION_MS = 15 * 60 * 1000;
const LOGIN_ATTEMPTS = 10;
const LOGIN_WINDOW_MS = 60 * 1000;
const ERROR_CODE = /^(?:LAB|SHARING|FINANCE|PURCHASE|CARDS)_[A-Z0-9_]{2,85}$/;
const MAX_QUEUE = 32;
const DRIVER_CODE = /^ER_[A-Z0-9_]{2,60}$/;

// The local-only M1 observer may report a fixed, reviewed source identifier
// and line for JavaScript exceptions. Raw stack traces (which can include SQL
// or private inputs) must NEVER leave this function or reach the HTTP client.
const SAFE_SITES = Object.freeze([
  ['sharing_repository', /(?:^|\/)src\/repositories\/purchaseSharingAsync\.repository\.js:(\d+):\d+/],
  ['sharing_service', /(?:^|\/)src\/services\/purchaseSharingAsync\.service\.js:(\d+):\d+/]
]);
function safeRuntimeSite(error) {
  const frames = typeof error?.stack === 'string' ? error.stack.slice(0, 6000).split('\n').slice(1, 16) : [];
  for (const frame of frames) for (const [module, pattern] of SAFE_SITES) {
    const match = pattern.exec(frame);
    if (match) {
      const line = Number(match[1]);
      if (Number.isSafeInteger(line) && line > 0 && line <= 10000) return { runtimeModule: module, runtimeLine: line };
    }
  }
  return null;
}

// Only structured error identifiers cross the local diagnostic callback.
// Do not expose SQL, err.message, parameters, account IDs or credentials.
function classifyLabError(error) {
  const result = {};
  for (let current = error, depth = 0; current && depth < 7; current = current.cause, depth++) {
    // A fixed error class helps distinguish JavaScript bugs from SQL errors
    // without exposing exception messages, SQL parameters or user records.
    if (!result.runtimeErrorKind) {
      if (current instanceof TypeError) result.runtimeErrorKind = 'type';
      else if (current instanceof RangeError) result.runtimeErrorKind = 'range';
      else if (current instanceof SyntaxError) result.runtimeErrorKind = 'syntax';
      if (result.runtimeErrorKind) Object.assign(result, safeRuntimeSite(current) || {});
    }
    if (!result.driverCode && DRIVER_CODE.test(current.code || '')) result.driverCode = current.code;
    if (!result.driverErrno && Number.isSafeInteger(current.errno) && current.errno > 0 && current.errno <= 65535)
      result.driverErrno = current.errno;
    if (!result.businessCode) {
      const code = [current.code, current.message].find(v =>
        typeof v === 'string' && ERROR_CODE.test(v));
      if (code) result.businessCode = code;
    }
  }
  return result;
}

function send(res, code, payload) {
  if (res.headersSent || res.destroyed) return;
  const data = JSON.stringify(payload, (_, val) => typeof val === 'bigint' ? String(val) : val);
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(data),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'content-security-policy': "default-src 'none'; frame-ancestors 'none'"
  });
  res.end(data);
}

async function readBody(req) {
  if (req.headers['content-type']?.split(';')[0]?.trim() !== 'application/json') {
    const e = new Error('LAB_JSON_REQUIRED'); e.status = 415; throw e;
  }
  let length = 0;
  const chunks = [];
  for await (const chunk of req) {
    length += chunk.length;
    if (length > BODY_LIMIT) {
      const e = new Error('LAB_BODY_LIMIT'); e.status = 413; throw e;
    }
    chunks.push(chunk);
  }
  let parsed;
  try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch (_) { const e = new Error('LAB_JSON_INVALID'); e.status = 400; throw e; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    const e = new Error('LAB_OBJECT_REQUIRED'); e.status = 400; throw e;
  }
  return parsed;
}

function createMariaDbLabGateway({ persistence, credentials, services = {}, clock = () => Date.now(), onInternalFailure } = {}) {
  if (onInternalFailure !== undefined && typeof onInternalFailure !== 'function')
    throw new Error('LAB_DIAGNOSTIC_CALLBACK_INVALID');
  if (persistence?.engine !== 'mariadb' ||
      persistence?.capabilities?.asyncTransactions !== true ||
      typeof persistence.withTransaction !== 'function') {
    throw new Error('LAB_MARIADB_TRANSACTION_REQUIRED');
  }
  if (!Array.isArray(credentials) || credentials.length !== 2 ||
      credentials.some(c => !Number.isSafeInteger(c.userId) || c.userId <= 0 ||
        typeof c.email !== 'string' || !c.email.endsWith('.invalid') ||
        typeof c.password !== 'string' || c.password.length < 16) ||
      new Set(credentials.map(c => c.userId)).size !== 2 ||
      new Set(credentials.map(c => c.email)).size !== 2) {
    throw new Error('LAB_SYNTHETIC_CREDENTIALS_REQUIRED');
  }
  const cards = services.cards || createCardsService({ persistence,
    normalizeDayNumber: v => { const n = Number(v); return Number.isInteger(n) && n >= 1 && n <= 31 ? n : null; },
    normalizeCardBrand: v => ['visa', 'mastercard', 'elo', 'amex', 'hipercard'].includes(String(v)) ? String(v) : null
  });
  const finance = services.finance || createFinanceControlAsyncService({ persistence });
  const purchases = services.purchases || createPurchaseLedgerAsyncService({ persistence });
  const shares = services.shares || createPurchaseSharingAsyncService({ persistence });
  const repo = services.repository || createMariaDbLabRepository({ persistence });
  const controller = createMariaDbLabController({ cards, finance, purchases, shares, repository: repo });
  const secrets = credentials.map(c => ({ userId: c.userId, email: c.email,
    digest: crypto.scryptSync(c.password, c.email, 32) }));
  const sessions = new Map();
  let authAttempts = 0, authWindow = clock();

  function login(email, password) {
    const now = clock();
    if (now - authWindow >= LOGIN_WINDOW_MS) { authWindow = now; authAttempts = 0; }
    authAttempts++;
    if (authAttempts > LOGIN_ATTEMPTS) return null;
    const identity = secrets.find(c => c.email === email);
    // Execute same expensive derivation regardless of whether identity exists.
    const digest = crypto.scryptSync(String(password || ''), identity?.email || 'unknown@lab.invalid', 32);
    if (!identity || !crypto.timingSafeEqual(identity.digest, digest)) return null;
    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, { userId: identity.userId, until: now + SESSION_MS });
    return { token, expires_in_seconds: SESSION_MS / 1000 };
  }
  function session(req) {
    const raw = req.headers.authorization;
    const match = typeof raw === 'string' && /^Bearer ([0-9a-f]{64})$/.exec(raw);
    if (!match) return null;
    const sess = sessions.get(match[1]);
    if (!sess) return null;
    if (clock() >= sess.until) { sessions.delete(match[1]); return null; }
    return { ...sess, token: match[1] };
  }

  // The TEMPORARY schema is pinned to ONE MariaDB session. Requests are strictly
  // serialized to prevent unrelated HTTP requests from interleaving SQL within
  // another request's transaction on that connection.
  let tail = Promise.resolve(), queued = 0;
  async function route(req, res) {
    const url = new URL(req.url, 'http://127.0.0.1');
    const path = url.pathname;
    if (!['GET', 'POST'].includes(req.method)) return send(res, 405, { error: 'LAB_METHOD_BLOCKED' });
    if (req.method === 'GET' && path === '/lab/health') {
      const output = await dispatchMariaDbLabRoute({ method: 'GET', path, actor: null, controller });
      return send(res, output.status, output.payload);
    }
    if (req.method === 'POST' && path === '/lab/login') {
      const data = await readBody(req);
      const result = login(data.email, data.password);
      return result ? send(res, 200, result) : send(res, 401, { error: 'LAB_CREDENTIALS_REJECTED' });
    }
    const actor = session(req);
    if (!actor) return send(res, 401, { error: 'LAB_AUTH_REQUIRED' });
    const uid = actor.userId;
    if (req.method === 'POST' && path === '/lab/logout') {
      sessions.delete(actor.token);
      return send(res, 200, { ok: true });
    }
    const output = await dispatchMariaDbLabRoute({
      method: req.method, path, actor: uid, body: () => readBody(req), controller
    });
    return send(res, output.status, output.payload);
  }
  const server = http.createServer((req, res) => {
    if (queued >= MAX_QUEUE) return send(res, 503, { error: 'LAB_BUSY' });
    queued++;
    const task = tail.then(async () => {
      try { await route(req, res); }
      catch (error) {
        const message = typeof error?.message === 'string' ? error.message : '';
        const safe = ERROR_CODE.test(error?.code || '') ? error.code :
          ERROR_CODE.test(message) ? message : 'LAB_OPERATION_REJECTED';
        // No SQL details, body, credentials, stack or user identifiers in HTTP.
        const status = error?.status || (safe === 'LAB_OPERATION_REJECTED' ? 500 : 422);
        // A callback is used exclusively by the CLI in memory; the HTTP
        // response remains as minimal as before, without driver details.
        if (onInternalFailure) {
          try { onInternalFailure({ status, ...classifyLabError(error) }); }
          catch (_) { /* An observer cannot change the result of a request. */ }
        }
        send(res, status, { error: safe });
      }
    }).finally(() => { queued--; });
    tail = task.catch(() => {});
  });
  async function listen(port = 0) {
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('LAB_PORT_INVALID');
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', () => { server.removeListener('error', reject); resolve(); });
    });
    const address = server.address();
    if (address.address !== '127.0.0.1') { await close(); throw new Error('LAB_NON_LOOPBACK_REFUSED'); }
    return address.port;
  }
  async function close() {
    sessions.clear();
    if (server.listening) await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
    await tail;
  }
  return Object.freeze({ server, listen, close });
}

module.exports = { createMariaDbLabGateway, BODY_LIMIT, SESSION_MS };
