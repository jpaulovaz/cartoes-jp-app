'use strict';

const net = require('node:net');
const { createMariaDbConfigRepository } = require('../repositories/mariadbConfig.repository');
const { inspectMariaDbCandidate } = require('../repositories/mariadbCompatibility.repository');

const UNSAFE_DATABASES = new Set(['mysql', 'information_schema', 'performance_schema', 'sys']);

function validateConfig(input, previous = null) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('E06_INVALID_FORM');
  function text(field, max) {
    const value = String(input[field] ?? previous?.[field] ?? '').trim();
    if (!value || value.length > max) throw new Error(`E06_INVALID_${field.toUpperCase()}`);
    return value;
  }
  const host = text('host', 253);
  if (!/^(?!-)[a-z\d][a-z\d.-]*$/i.test(host) || /\.{2}|\.$|^localhost$/i.test(host) ||
      /^127\.|^0\.|^169\.254\.|^255\.|^224\.|^240\./.test(host) ||
      net.isIP(host) === 6) throw new Error('E06_INVALID_HOST');
  const port = Number(input.port ?? previous?.port ?? 3306);
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535) throw new Error('E06_INVALID_PORT');
  const database = text('database', 64);
  if (!/^[a-zA-Z0-9_]+$/.test(database) || UNSAFE_DATABASES.has(database.toLowerCase())) throw new Error('E06_INVALID_DATABASE');
  const user = text('user', 128);
  if (!/^[^\x00-\x1f\x7f]+$/.test(user)) throw new Error('E06_INVALID_USER');
  const password = String(input.password || previous?.password || '');
  if (!password || password.length > 1024) throw new Error('E06_PASSWORD_REQUIRED');
  const sslCa = String(input.sslCa || previous?.sslCa || '').trim();
  if (sslCa.length > 16000 || (sslCa && (!sslCa.startsWith('-----BEGIN CERTIFICATE-----') || !sslCa.includes('-----END CERTIFICATE-----')))) {
    throw new Error('E06_INVALID_CA');
  }
  return { host, port, database, user, password, sslCa };
}

function publicView(config, storageReady, failure = false) {
  return Object.freeze({
    enabled: storageReady, configured: !!config, storageError: failure,
    engine: 'SQLite', engineActive: 'sqlite', mariaDbActive: false, migrationAvailable: false,
    host: config?.host || '', port: config?.port || 3306,
    database: config?.database || '', user: config?.user || '',
    passwordConfigured: !!config?.password, caConfigured: !!config?.sslCa,
    // Password and PEM are NEVER returned to HTML, JSON or cache.
  });
}

function createMariaDbConfigService({ repository, env = process.env, appRoot, driver, now = () => new Date() } = {}) {
  const repo = repository || createMariaDbConfigRepository({ env, appRoot });
  function state() {
    const enabled = repo.ready();
    if (!enabled) return publicView(null, false);
    try { return publicView(repo.read(), true); }
    catch { return publicView(null, true, true); }
  }
  function loadPrevious() {
    if (!repo.ready()) throw new Error('E06_STORAGE_NOT_READY');
    return repo.read();
  }
  function save(body, actorUserId) {
    const previous = loadPrevious();
    const config = validateConfig(body, previous);
    repo.write({ ...config, savedAt: now().toISOString(), updatedBy: Number(actorUserId) });
    return { configured: true };
  }
  // E06-B: reads only the saved installation configuration. It cannot execute DDL.
  async function inspectCompatibility() {
    const config = validateConfig({}, loadPrevious());
    const mariadb = driver || require('mariadb');
    let pool;
    let connection;
    try {
      pool = mariadb.createPool({ host: config.host, port: config.port, user: config.user,
        password: config.password, database: config.database, connectionLimit: 1,
        connectTimeout: 6000, socketTimeout: 12000, multipleStatements: false,
        bigIntAsNumber: false, insertIdAsNumber: false, decimalAsNumber: false,
        ssl: { rejectUnauthorized: true, ...(config.sslCa ? { ca: config.sslCa } : {}) } });
      connection = await pool.getConnection();
      const rows = await connection.query('SELECT DATABASE() AS selected_database, VERSION() AS server_version');
      const tlsRows = await connection.query("SHOW SESSION STATUS LIKE 'Ssl_cipher'");
      if (String(rows?.[0]?.selected_database || '') !== config.database ||
          !/mariadb/i.test(String(rows?.[0]?.server_version || '')) || !tlsRows?.[0]?.Value) {
        throw new Error('E06B_TLS_OR_DATABASE_VERIFICATION_FAILED');
      }
      return await inspectMariaDbCandidate(connection, config.database);
    } finally {
      try { if (connection) await connection.release(); } finally { if (pool) await pool.end(); }
    }
  }

  async function test(body) {
    const config = validateConfig(body, loadPrevious());
    const mariadb = driver || require('mariadb');
    let pool;
    let connection;
    try {
      pool = mariadb.createPool({ host: config.host, port: config.port, user: config.user,
        password: config.password, database: config.database, connectionLimit: 1,
        connectTimeout: 6000, socketTimeout: 12000, multipleStatements: false,
        bigIntAsNumber: false, insertIdAsNumber: false, decimalAsNumber: false,
        ssl: { rejectUnauthorized: true, ...(config.sslCa ? { ca: config.sslCa } : {}) } });
      connection = await pool.getConnection();
      const rows = await connection.query('SELECT DATABASE() AS selected_database, VERSION() AS server_version');
      const tlsRows = await connection.query("SHOW SESSION STATUS LIKE 'Ssl_cipher'");
      if (String(rows[0]?.selected_database || '') !== config.database ||
          !/mariadb/i.test(String(rows[0]?.server_version || '')) || !tlsRows[0]?.Value) {
        throw new Error('E06_TLS_OR_DATABASE_VERIFICATION_FAILED');
      }
      return { ok: true, tls: true, mariaDbVersion: String(rows[0].server_version).slice(0, 64) };
    } finally {
      try { if (connection) await connection.release(); } finally { if (pool) await pool.end(); }
    }
  }
  return Object.freeze({ state, save, test, inspectCompatibility });
}

module.exports = { createMariaDbConfigService, validateConfig };
