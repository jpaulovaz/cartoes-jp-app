'use strict';

// E08-D: a deliberately narrow, pre-database maintenance gate.
// This module must never require the application runtime, persistence or sessions.
const fs = require('node:fs');
const path = require('node:path');

const MODE_ENV = 'ACERTTAPAY_MAINTENANCE_MODE';
const FILE_ENV = 'ACERTTAPAY_MAINTENANCE_CONTROL_FILE';
const ACTIVE_MODE = 'prebootstrap';
const MAX_CONTROL_BYTES = 1024;
const APP_ROOT = path.resolve(__dirname, '..', '..');
let startupDecision = null;

function refuse(code) {
  const error = new Error(code);
  error.code = code;
  throw error;
}

function isInProject(location) {
  const relative = path.relative(APP_ROOT, location);
  return relative === '' || (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative));
}

function checkDirectoryChain(directory) {
  const uid = typeof process.getuid === 'function' ? process.getuid() : null;
  let cursor = directory;
  for (;;) {
    let info;
    try { info = fs.lstatSync(cursor); }
    catch { refuse('E08D_CONTROL_DIRECTORY_UNSAFE'); }
    if (!info.isDirectory() || info.isSymbolicLink()) refuse('E08D_CONTROL_DIRECTORY_UNSAFE');
    if (uid !== null && info.uid !== uid && info.uid !== 0) refuse('E08D_CONTROL_DIRECTORY_UNSAFE');
    const groupOrOtherWritable = (info.mode & 0o022) !== 0;
    const rootOwnedSticky = info.uid === 0 && (info.mode & 0o1000) !== 0;
    if (groupOrOtherWritable && !rootOwnedSticky) refuse('E08D_CONTROL_DIRECTORY_UNSAFE');
    const parent = path.dirname(cursor);
    if (parent === cursor) break;
    cursor = parent;
  }
}

function readSecureControlFile(fileName) {
  if (!path.isAbsolute(fileName) || isInProject(fileName)) refuse('E08D_CONTROL_PATH_INVALID');
  checkDirectoryChain(path.dirname(fileName));

  let fd;
  try {
    // O_NOFOLLOW prevents the final component from being replaced by a symlink.
    const flags = fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | (fs.constants.O_NONBLOCK || 0);
    fd = fs.openSync(fileName, flags);
    const info = fs.fstatSync(fd);
    const uid = typeof process.getuid === 'function' ? process.getuid() : null;
    if (!info.isFile() || info.nlink !== 1 || (uid !== null && info.uid !== uid) ||
        (info.mode & 0o777) !== 0o600 || info.size < 1 || info.size > MAX_CONTROL_BYTES) {
      refuse('E08D_CONTROL_FILE_UNSAFE');
    }
    const data = fs.readFileSync(fd, { encoding: 'utf8' });
    let control;
    try { control = JSON.parse(data); }
    catch { refuse('E08D_CONTROL_PAYLOAD_INVALID'); }
    const keys = control && typeof control === 'object' && !Array.isArray(control)
      ? Object.keys(control).sort() : [];
    if (keys.join(',') !== 'enabled,mode,version' || control.enabled !== true ||
        control.mode !== ACTIVE_MODE || control.version !== 1) {
      refuse('E08D_CONTROL_PAYLOAD_INVALID');
    }
  } catch (error) {
    if (error?.code && error.code.startsWith('E08D_')) throw error;
    refuse('E08D_CONTROL_FILE_UNSAFE');
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function getMaintenanceStartup() {
  if (startupDecision) return startupDecision;
  const mode = process.env[MODE_ENV] || '';
  const fileName = process.env[FILE_ENV] || '';

  if (mode === '' || mode === 'off') {
    if (fileName) refuse('E08D_MAINTENANCE_INVALID_CONFIG');
    startupDecision = Object.freeze({ enabled: false });
    return startupDecision;
  }
  if (mode !== ACTIVE_MODE || !fileName) refuse('E08D_MAINTENANCE_INVALID_CONFIG');
  readSecureControlFile(fileName);
  startupDecision = Object.freeze({ enabled: true });
  return startupDecision;
}

function assertDatabaseBootstrapAllowed() {
  if (getMaintenanceStartup().enabled) refuse('E08D_DATABASE_BOOTSTRAP_DISABLED');
}

module.exports = { getMaintenanceStartup, assertDatabaseBootstrapAllowed };
