'use strict';

// Sessions live in MariaDB (not sessions.sqlite) and are keyed by SHA-256 of
// the opaque express-session sid. Schema is an additive, manual Lab migration.
const crypto = require('node:crypto');
const { assertPersistenceContract } = require('../persistence/contracts');
const { requireAsyncTransactionSupport } = require('../persistence/transactionPolicy');
const MAX_BYTES = 16 * 1024;
const MAX_TTL = 30 * 24 * 60 * 60 * 1000;
const TABLE = 'app_http_sessions';
function hashSid(sid) {
  if (typeof sid !== 'string' || !/^[A-Za-z0-9_-]{16,256}$/.test(sid))
    throw new Error('MARIADB_SESSION_ID_INVALID');
  return crypto.createHash('sha256').update(sid, 'utf8').digest('hex');
}
function toExpiry(value) {
  const n = typeof value === 'bigint' ? value : BigInt(String(value));
  if (n < 0n || n > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('MARIADB_SESSION_EXPIRY_INVALID');
  return Number(n);
}
function serialize(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('MARIADB_SESSION_DATA_INVALID');
  const data = JSON.stringify(value);
  if (typeof data !== 'string' || Buffer.byteLength(data) > MAX_BYTES) throw new Error('MARIADB_SESSION_OVERSIZED');
  return data;
}
function getExpiry(session, now) {
  const expiry = session?.cookie?.expires ? new Date(session.cookie.expires).getTime() : now + 15 * 60 * 1000;
  if (!Number.isSafeInteger(expiry) || expiry <= now || expiry > now + MAX_TTL) throw new Error('MARIADB_SESSION_EXPIRY_INVALID');
  return expiry;
}

function createMariaDbOperationalSessionsRepository({ persistence, clock = Date.now } = {}) {
  const db = assertPersistenceContract(persistence);
  if (db.engine !== 'mariadb') throw new Error('MARIADB_SESSION_ENGINE_REQUIRED');
  requireAsyncTransactionSupport(db);
  return Object.freeze({
    async read(sid) {
      const hash = hashSid(sid);
      const row = await db.queryOne(`SELECT session_json,expires_at_ms FROM ${TABLE} WHERE sid_sha256=?`, [hash]);
      if (!row) return null;
      if (toExpiry(row.expires_at_ms) <= clock()) return null;
      const payload = String(row.session_json || '');
      if (Buffer.byteLength(payload) > MAX_BYTES) throw new Error('MARIADB_SESSION_OVERSIZED');
      const parsed = JSON.parse(payload);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('MARIADB_SESSION_DATA_INVALID');
      return parsed;
    },
    async write(sid, session) {
      const hash = hashSid(sid);
      const now = clock();
      const expiry = getExpiry(session, now);
      const payload = serialize(session);
      // This is an upsert, never a DDL. The schema must already exist.
      await db.execute(`INSERT INTO ${TABLE}(sid_sha256,session_json,expires_at_ms)
        VALUES(?,?,?) ON DUPLICATE KEY UPDATE session_json=VALUES(session_json),expires_at_ms=VALUES(expires_at_ms)`,
      [hash, payload, expiry]);
    },
    async touch(sid, session) {
      const hash = hashSid(sid);
      const expiry = getExpiry(session, clock());
      await db.execute(`UPDATE ${TABLE} SET expires_at_ms=? WHERE sid_sha256=?`, [expiry,hash]);
    },
    async destroy(sid) {
      const hash = hashSid(sid);
      await db.execute(`DELETE FROM ${TABLE} WHERE sid_sha256=?`, [hash]);
    },
    async clearExpired() {
      const result = await db.execute(`DELETE FROM ${TABLE} WHERE expires_at_ms<=?`, [clock()]);
      return Number(result?.changes || 0);
    },
    async assertSchema() {
      const result = await db.queryAll(`SHOW COLUMNS FROM ${TABLE}`);
      const names = new Set(result.map(r => String(r.Field || '')));
      if (names.size !== 3 || !['sid_sha256','session_json','expires_at_ms'].every(n => names.has(n)))
        throw new Error('MARIADB_SESSION_SCHEMA_MISMATCH');
      return true;
    }
  });
}
module.exports = { createMariaDbOperationalSessionsRepository, hashSid, toExpiry, MAX_BYTES, MAX_TTL };
