'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// The key is generated on the host, next to its SQLite database, never in Git.
// A lost key prevents recovery of queued encrypted payloads; it never causes a resend.
function getKey(dbPath) {
  if (!dbPath || dbPath === ':memory:') {
    throw new Error('BACKGROUNDS_JOBS_KEY_PATH_REQUIRED');
  }
  const file = path.join(path.dirname(path.resolve(dbPath)), '.background-jobs.key');
  try {
    const fd = fs.openSync(file, 'wx', 0o600);
    try { fs.writeFileSync(fd, crypto.randomBytes(32)); }
    finally { fs.closeSync(fd); }
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  const stats = fs.lstatSync(file);
  if (!stats.isFile() || stats.isSymbolicLink()) throw new Error('BACKGROUNDS_JOBS_KEY_INVALID');
  if (process.platform !== 'win32' && (stats.mode & 0o077)) throw new Error('BACKGROUNDS_JOBS_KEY_PERMISSIONS');
  const key = fs.readFileSync(file);
  if (key.length !== 32) throw new Error('BACKGROUNDS_JOBS_KEY_INVALID');
  return key;
}

function createJobCipher(dbPath) {
  let key = null;
  function readKey() {
    if (!key) key = getKey(dbPath);
    return key;
  }
  function encrypt(payload, aad) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', readKey(), iv);
    cipher.setAAD(Buffer.from(String(aad)));
    const content = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
    return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), content.toString('base64')].join(':');
  }
  function decrypt(record, aad) {
    const parts = String(record || '').split(':');
    if (parts.length !== 4 || parts[0] !== 'v1') throw new Error('BACKGROUND_JOB_PAYLOAD_INVALID');
    const decipher = crypto.createDecipheriv('aes-256-gcm', readKey(), Buffer.from(parts[1], 'base64'));
    decipher.setAAD(Buffer.from(String(aad)));
    decipher.setAuthTag(Buffer.from(parts[2], 'base64'));
    return JSON.parse(Buffer.concat([
      decipher.update(Buffer.from(parts[3], 'base64')), decipher.final()
    ]).toString('utf8'));
  }
  return { encrypt, decrypt };
}
module.exports = { createJobCipher };
