'use strict';

// E06-B: backups of application data must never transport installation credentials.
// Keep the allowlist narrow; future new files require an explicit security review.
const BACKUP_DATA_FILES = Object.freeze([
  'data/app.db',
  'sessions.sqlite',
  'sessions.sqlite-shm',
  'sessions.sqlite-wal'
]);
const RESTORABLE_SESSION_FILES = Object.freeze([
  'sessions.sqlite',
  'sessions.sqlite-shm',
  'sessions.sqlite-wal'
]);
const allowed = new Set(BACKUP_DATA_FILES);

function assertAllowedBackupFiles(manifestFiles) {
  if (!Array.isArray(manifestFiles)) throw new Error('BACKUP_MANIFEST_FILES_INVALID');
  const seen = new Set();
  for (const file of manifestFiles) {
    const name = typeof file === 'string' ? file : file?.logicalPath;
    if (typeof name !== 'string' || !allowed.has(name) || seen.has(name)) {
      throw new Error('BACKUP_CONTAINS_UNAPPROVED_FILE');
    }
    seen.add(name);
  }
  if (!seen.has('data/app.db')) throw new Error('BACKUP_DATABASE_MISSING');
  return true;
}

module.exports = { BACKUP_DATA_FILES, RESTORABLE_SESSION_FILES, assertAllowedBackupFiles };
