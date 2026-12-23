'use strict';

// E06-A LAB: an installation-scoped encrypted file, intentionally independent
// from the SQLite data, app_settings, sessions, backups and public assets.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

const AAD = Buffer.from('AcerttaPay/MariaDB/installation-config/v1', 'utf8');
const FILE_MODE = 0o600;

function secretKeyFromEnvironment(env) {
  const raw = String(env.ACERTTAPAY_MARIADB_SETTINGS_KEY || '').trim();
  if (!/^[A-Za-z0-9+/]{43}=$/.test(raw)) throw new Error('E06_ENCRYPTION_KEY_NOT_CONFIGURED');
  const key = Buffer.from(raw, 'base64');
  if (key.length !== 32 || key.toString('base64') !== raw) throw new Error('E06_ENCRYPTION_KEY_INVALID');
  return key;
}

function assertStorageLocation(file, { appRoot, allowTemporaryForTests = false } = {}) {
  if (!file || !path.isAbsolute(file)) throw new Error('E06_PRIVATE_FILE_ABSOLUTE_REQUIRED');
  const absolute = path.resolve(file);
  if (path.extname(absolute) !== '.json') throw new Error('E06_PRIVATE_FILE_JSON_REQUIRED');
  const project = path.resolve(appRoot || process.cwd());
  if (absolute === project || absolute.startsWith(project + path.sep)) throw new Error('E06_PRIVATE_FILE_INSIDE_APP');
  if (!allowTemporaryForTests && [os.tmpdir(), '/var/tmp', '/dev/shm'].some(dir => absolute === dir || absolute.startsWith(dir + path.sep))) {
    throw new Error('E06_PRIVATE_FILE_TEMPORARY');
  }
  const parent = path.dirname(absolute);
  const stat = fs.lstatSync(parent);
  if (!stat.isDirectory() || stat.isSymbolicLink() || (stat.mode & 0o077) !== 0 ||
      (process.getuid && stat.uid !== process.getuid())) {
    throw new Error('E06_PRIVATE_DIRECTORY_PERMISSIONS');
  }
  const existing = (() => {
    try { return fs.lstatSync(absolute); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  })();
  if (existing && (!existing.isFile() || existing.isSymbolicLink() || (existing.mode & 0o077) !== 0 ||
      (process.getuid && existing.uid !== process.getuid()))) {
    throw new Error('E06_PRIVATE_FILE_PERMISSIONS');
  }
  return absolute;
}

function createMariaDbConfigRepository({ env = process.env, appRoot, allowTemporaryForTests = false } = {}) {
  const options = { appRoot, allowTemporaryForTests };
  function getPath() { return assertStorageLocation(env.ACERTTAPAY_MARIADB_SETTINGS_FILE, options); }
  function getKey() { return secretKeyFromEnvironment(env); }
  function ready() {
    try { getPath(); getKey(); return true; } catch { return false; }
  }
  function read() {
    const file = getPath();
    const key = getKey();
    let encoded;
    try { encoded = fs.readFileSync(file, 'utf8'); }
    catch (error) { if (error.code === 'ENOENT') return null; throw error; }
    const payload = JSON.parse(encoded);
    if (payload.version !== 1 || payload.algorithm !== 'aes-256-gcm' ||
        typeof payload.iv !== 'string' || typeof payload.tag !== 'string' || typeof payload.ciphertext !== 'string') {
      throw new Error('E06_ENCRYPTED_CONFIG_UNSUPPORTED');
    }
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(payload.iv, 'base64'));
    decipher.setAAD(AAD);
    decipher.setAuthTag(Buffer.from(payload.tag, 'base64'));
    const plaintext = Buffer.concat([decipher.update(Buffer.from(payload.ciphertext, 'base64')), decipher.final()]);
    return JSON.parse(plaintext.toString('utf8'));
  }
  function write(config) {
    const file = getPath();
    const key = getKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(AAD);
    const encrypted = Buffer.concat([cipher.update(Buffer.from(JSON.stringify(config), 'utf8')), cipher.final()]);
    const payload = JSON.stringify({ version: 1, algorithm: 'aes-256-gcm',
      iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext: encrypted.toString('base64') });
    const tmp = path.join(path.dirname(file), `.mariadb-config-${crypto.randomBytes(12).toString('hex')}.tmp`);
    let fd;
    try {
      fd = fs.openSync(tmp, 'wx', FILE_MODE);
      fs.writeFileSync(fd, payload, 'utf8');
      fs.fsyncSync(fd);
      fs.closeSync(fd);
      fd = null;
      fs.renameSync(tmp, file);
      const dirfd = fs.openSync(path.dirname(file), 'r');
      try { fs.fsyncSync(dirfd); } finally { fs.closeSync(dirfd); }
    } finally {
      if (fd !== undefined && fd !== null) fs.closeSync(fd);
      try { fs.unlinkSync(tmp); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
  }
  return Object.freeze({ ready, read, write });
}

module.exports = { createMariaDbConfigRepository, assertStorageLocation, secretKeyFromEnvironment };
