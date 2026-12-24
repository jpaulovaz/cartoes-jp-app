'use strict';

/**
 * E05-B: ONLY an opt-in pool for disposable scratch E04-C.
 * Not imported by bootstrap. Does not create connections on import.
 * All TLS hostname verification remains enabled (never rejectUnauthorized:false).
 */
const SCRATCH = 'acerttapay_e04c_scratch';

function assertScratchOptions(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    throw new TypeError('E05B_OPTIONS_REQUIRED');
  }
  const { host, port, user, password, database, sslCa } = config;
  if (database !== SCRATCH) throw new Error('E05B_SCRATCH_ONLY');
  if (typeof host !== 'string' || !host.trim() || /[\s\/?#@]/.test(host)) {
    throw new Error('E05B_INVALID_HOST');
  }
  if (!Number.isInteger(Number(port)) || Number(port) < 1 || Number(port) > 65535) {
    throw new Error('E05B_INVALID_PORT');
  }
  if (typeof user !== 'string' || !user.trim()) throw new Error('E05B_USER_REQUIRED');
  if (typeof password !== 'string' || !password.length) throw new Error('E05B_PASSWORD_REQUIRED');
  if (sslCa !== undefined && (!sslCa || !(typeof sslCa === 'string' || Buffer.isBuffer(sslCa)))) {
    throw new Error('E05B_INVALID_CA');
  }
}

function createScratchPool(config, { driver, interactivePreview = false, largeTransfer = false } = {}) {
  assertScratchOptions(config);
  if (!driver || typeof driver.createPool !== 'function') {
    throw new TypeError('E05B_DRIVER_REQUIRED');
  }
  // Only the opt-in interactive EJS scratch preview may hold one physical
  // lease during a human's browser interaction. The ordinary 20s socket idle
  // timeout is retained for every other diagnostic or rehearsal.
  if (typeof interactivePreview !== 'boolean') {
    throw new TypeError('E05B_INTERACTIVE_PREVIEW_FLAG_INVALID');
  }
  if (typeof largeTransfer !== 'boolean' || (interactivePreview && largeTransfer)) {
    throw new TypeError('E05B_LARGE_TRANSFER_FLAG_INVALID');
  }
  const options = {
    host: config.host,
    port: Number(config.port),
    user: config.user,
    password: config.password,
    database: SCRATCH,
    connectionLimit: 2,
    connectTimeout: 7000,
    // Long, explicitly authorized TEMPORARY transfer may spend more than 20s
    // transforming SQLite batches locally or rolling back a large transaction.
    // Socket inactivity must not destroy its pinned TEMPORARY-table session.
    // Bound individual SQL commands instead; no auto-retries or COMMIT.
    socketTimeout: (interactivePreview || largeTransfer) ? 0 : 20000,
    ...(interactivePreview ? { queryTimeout: 20000 } :
      largeTransfer ? { queryTimeout: 180000 } : {}),
    multipleStatements: false,
    bigIntAsNumber: false,
    insertIdAsNumber: false,
    decimalAsNumber: false,
    rowsAsArray: false,
    // The official connector normalizes TLS options in place. A frozen
    // object throws before opening a connection (E05-B real-driver finding).
    // Keep strict certificate validation enabled; only allow normalization.
    ssl: { rejectUnauthorized: true,
      ...(config.sslCa ? { ca: config.sslCa } : {}) }
  };
  return driver.createPool(options);
}

module.exports = { SCRATCH, assertScratchOptions, createScratchPool };
