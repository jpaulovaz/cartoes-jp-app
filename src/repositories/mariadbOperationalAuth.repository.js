'use strict';

// Dedicated MariaDB identity boundary for an explicitly enabled Lab runtime.
// Never creates accounts, reads SQLite or auto-authorizes a Google identity.
const { assertPersistenceContract } = require('../persistence/contracts');
const { requireAsyncTransactionSupport } = require('../persistence/transactionPolicy');

const MAX_ID = BigInt(Number.MAX_SAFE_INTEGER);
function positiveId(value) {
  const text = typeof value === 'bigint' ? value.toString() : String(value ?? '').trim();
  if (!/^[1-9]\d*$/.test(text) || BigInt(text) > MAX_ID) throw new Error('MARIADB_AUTH_ID_INVALID');
  return Number(text);
}
function normalizeEmail(value) {
  const text = String(value || '').trim().toLowerCase();
  if (text.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return null;
  return text;
}
function publicUser(row) {
  if (!row || String(row.status || 'active') !== 'active') return null;
  return Object.freeze({
    id: positiveId(row.id),
    email: String(row.email || ''),
    name: String(row.name || row.email || ''),
    role: String(row.role || 'user'),
    can_import: Number(row.can_import ?? 1) === 0 ? 0 : 1,
    status: String(row.status || 'active'),
    google_photo_url: String(row.google_photo_url || ''),
    profile_photo_url: String(row.profile_photo_url || ''),
    profile_photo_mode: String(row.profile_photo_mode || 'default')
  });
}
function verifiedGoogleProfile(profile) {
  const googleId = String(profile?.id || profile?._json?.sub || '').trim();
  const candidate = (profile?.emails || [])[0];
  const email = normalizeEmail(candidate?.value || profile?._json?.email);
  const verified = candidate?.verified === true || profile?._json?.verified_email === true ||
    profile?._json?.email_verified === true;
  if (!googleId || googleId.length > 191 || !/^[0-9]+$/.test(googleId) || !email || !verified) return null;
  return { googleId, email };
}

function createMariaDbOperationalAuthRepository({ persistence, now = () => new Date().toISOString() } = {}) {
  const db = assertPersistenceContract(persistence);
  if (db.engine !== 'mariadb') throw new Error('MARIADB_AUTH_ENGINE_REQUIRED');
  requireAsyncTransactionSupport(db);
  const cols = `id,email,name,role,can_import,status,google_id,google_photo_url,profile_photo_url,profile_photo_mode`;
  return Object.freeze({
    async findActiveUser(id) {
      const safe = positiveId(id);
      return publicUser(await db.queryOne(`SELECT ${cols} FROM users WHERE id=? AND COALESCE(status,'active')='active'`, [safe]));
    },
    async authenticateGoogle(profile) {
      const identity = verifiedGoogleProfile(profile);
      if (!identity) return null;
      return db.withTransaction(async tx => {
        // Registration is deliberately not supported: only pre-authorized
        // users in the migrated MariaDB database may bind a Google account.
        const emailUser = await tx.queryOne(`SELECT ${cols} FROM users
          WHERE LOWER(TRIM(email))=? AND COALESCE(status,'active')='active' FOR UPDATE`, [identity.email]);
        const googleUser = await tx.queryOne(`SELECT ${cols} FROM users
          WHERE google_id=? AND COALESCE(status,'active')='active' FOR UPDATE`, [identity.googleId]);
        if (emailUser && googleUser && positiveId(emailUser.id) !== positiveId(googleUser.id)) return null;
        const found = googleUser || emailUser;
        if (!found || normalizeEmail(found.email) !== identity.email ||
            (found.google_id && String(found.google_id) !== identity.googleId)) return null;
        const id = positiveId(found.id);
        const timestamp = now();
        if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:/.test(timestamp)) throw new Error('MARIADB_AUTH_TIMESTAMP_INVALID');
        const updated = await tx.execute(`UPDATE users SET google_id=?,last_login=?,last_seen_at=?
          WHERE id=? AND COALESCE(status,'active')='active'
          AND (google_id IS NULL OR google_id=?)`, [identity.googleId,timestamp,timestamp,id,identity.googleId]);
        if (Number(updated.changes) !== 1) throw new Error('MARIADB_AUTH_UPDATE_UNCONFIRMED');
        // The stored user record, not OAuth profile fields, controls roles.
        return publicUser({ ...found, google_id: identity.googleId });
      });
    }
  });
}

module.exports = { createMariaDbOperationalAuthRepository, positiveId, verifiedGoogleProfile, normalizeEmail, publicUser };
