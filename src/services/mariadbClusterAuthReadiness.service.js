'use strict';

// Fail-closed readiness contract for two nodes behind ONE public URL.
// This is an in-memory comparison only: it never logs or persists OAuth,
// session signing or SQL secrets. It does not enable a second instance.
const crypto = require('node:crypto');

function fail(code) { const error = new Error(code); error.code = code; throw error; }
function secretEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const left = Buffer.from(a, 'utf8'), right = Buffer.from(b, 'utf8');
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}
function validate(node) {
  if (!node || node.engine !== 'mariadb' || node.sessionStore !== 'mariadb')
    fail('M5F_SHARED_MARIADB_REQUIRED');
  if (!/^[A-Za-z0-9_]{1,64}$/.test(node.database || ''))
    fail('M5F_DATABASE_IDENTITY_REQUIRED');
  if (typeof node.databaseHost !== 'string' ||
      !/^[A-Za-z0-9][A-Za-z0-9.:-]{0,253}$/.test(node.databaseHost) ||
      !Number.isInteger(node.databasePort) || node.databasePort < 1 || node.databasePort > 65535 ||
      node.databaseTlsVerified !== true)
    fail('M5F_DATABASE_TLS_REQUIRED');
  if (typeof node.publicOrigin !== 'string') fail('M5F_ORIGIN_REQUIRED');
  let uri;
  try { uri = new URL(node.publicOrigin); } catch { fail('M5F_ORIGIN_INVALID'); }
  if (uri.protocol !== 'https:' || uri.origin !== node.publicOrigin ||
      uri.pathname !== '/' || uri.username || uri.password || uri.search || uri.hash)
    fail('M5F_ORIGIN_INVALID');
  if (node.oauth?.callbackURL !== uri.origin + '/auth/google/callback')
    fail('M5F_CALLBACK_MUST_USE_PUBLIC_ORIGIN');
  if (typeof node.oauth?.clientID !== 'string' || !node.oauth.clientID.trim() ||
      typeof node.oauth?.clientSecret !== 'string' || !node.oauth.clientSecret ||
      typeof node.sessionSecret !== 'string' || node.sessionSecret.length < 40 ||
      node.sessionSecret === 'cartoes_jp_secret_chave_super_segura_123')
    fail('M5F_AUTH_SECRETS_REQUIRED');
  if (node.cookieName !== 'ap.mariadb.lab' || node.cookieSecure !== true ||
      node.cookieHttpOnly !== true || node.cookieSameSite !== 'lax')
    fail('M5F_COOKIE_POLICY_REQUIRED');
  if (typeof node.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(node.version))
    fail('M5F_RUNTIME_VERSION_REQUIRED');
  return node;
}
function assertMariaDbAuthClusterParity(first, second) {
  const a = validate(first), b = validate(second);
  if (a.version !== b.version) fail('M5F_VERSION_DIFFERENT');
  if (a.database !== b.database || a.databaseHost !== b.databaseHost ||
      a.databasePort !== b.databasePort) fail('M5F_DATABASE_DIFFERENT');
  if (a.publicOrigin !== b.publicOrigin) fail('M5F_PUBLIC_ORIGIN_DIFFERENT');
  if (a.oauth.callbackURL !== b.oauth.callbackURL || a.oauth.clientID !== b.oauth.clientID)
    fail('M5F_GOOGLE_OAUTH_DIFFERENT');
  if (!secretEqual(a.oauth.clientSecret, b.oauth.clientSecret))
    fail('M5F_GOOGLE_OAUTH_SECRET_DIFFERENT');
  if (!secretEqual(a.sessionSecret, b.sessionSecret))
    fail('M5F_SESSION_SECRET_DIFFERENT');
  // Each node may have a different proxy IP or hostname. They MUST still be
  // reachable by one canonical public origin behind the load balancer.
  return Object.freeze({ aligned:true, sameDatabaseTarget:true, sharedSessionStoreConfigured:true,
    sameOAuthClient:true, sameSessionSigningKey:true, canonicalHttpsCallback:true,
    liveTwoNodeDatabaseProofPending:true,
    cookiePolicy:'Secure; HttpOnly; SameSite=Lax' });
}
module.exports = { assertMariaDbAuthClusterParity };
