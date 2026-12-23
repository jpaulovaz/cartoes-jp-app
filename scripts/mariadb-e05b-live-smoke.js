#!/usr/bin/env node
'use strict';

/**
 * E05-B (LAB): run only against acerttapay_e04c_scratch.
 * Default --check: read-only TLS/schema/connector probe.
 * --exercise-tx: requires --check and adds only a session TEMPORARY table,
 *                 with rollbacks, and drops it on completion.
 * No effect on the active AcerttaPay database engine, PM2, SQLite or migrations.
 */
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { createMariaDbPersistence } = require('../src/persistence/mariadb/adapter');
const { createScratchPool, assertScratchOptions, SCRATCH } = require('../src/persistence/mariadb/scratchPool');

function readConfig(env = process.env, args = process.argv.slice(2)) {
  const supported = new Set(['--check', '--exercise-tx']);
  if (args.length !== 1 || !supported.has(args[0])) {
    throw new Error('E05B_USAGE: choose exactly --check (read-only) or --exercise-tx (TEMPORARY table).');
  }
  const caFile = env.ACERTTAPAY_E05B_CA_FILE;
  let sslCa;
  if (caFile) sslCa = fs.readFileSync(caFile);
  const config = {
    host: env.ACERTTAPAY_E05B_HOST,
    port: Number(env.ACERTTAPAY_E05B_PORT),
    database: env.ACERTTAPAY_E05B_DATABASE,
    user: env.ACERTTAPAY_E05B_USER,
    password: env.ACERTTAPAY_E05B_PASSWORD,
    sslCa
  };
  assertScratchOptions(config);
  return { config, exercise: args[0] === '--exercise-tx' };
}

async function verifySchema(conn) {
  const one = async (sql, binds) => {
    const rows = await conn.query(sql, binds || []);
    if (!Array.isArray(rows) || rows.length !== 1) throw new Error('E05B_UNEXPECTED_SQL_RESULT');
    return rows[0];
  };
  const schema = await one('SELECT DATABASE() AS name');
  assert.equal(schema.name, SCRATCH, 'E05B_SCHEMA_MISMATCH');
  const cipher = await one("SHOW SESSION STATUS LIKE 'Ssl_cipher'");
  assert.ok(typeof cipher.Value === 'string' && cipher.Value.length > 0, 'E05B_TLS_NOT_ACTIVE');
  const [t, trig, cols, fks, checks, coll] = await Promise.all([
    one("SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_TYPE='BASE TABLE'", [SCRATCH]),
    one('SELECT COUNT(*) AS n FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=?', [SCRATCH]),
    one('SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=?', [SCRATCH]),
    one("SELECT COUNT(*) AS n FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA=? AND CONSTRAINT_TYPE='FOREIGN KEY'", [SCRATCH]),
    one("SELECT COUNT(*) AS n FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA=? AND CONSTRAINT_TYPE='CHECK'", [SCRATCH]),
    one("SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND DATA_TYPE IN ('char','varchar','text','mediumtext','longtext','tinytext') AND COLLATION_NAME <> 'utf8mb4_nopad_bin'", [SCRATCH])
  ]);
  for (const [label, got, expected] of [
    ['tables',t.n,93],['columns',cols.n,1018],['fks',fks.n,85],
    ['checks',checks.n,38],['triggers',trig.n,3],['collation_exceptions',coll.n,0]
  ]) {
    assert.equal(Number(got), expected, `E05B_SCHEMA_${label.toUpperCase()}_MISMATCH`);
  }
  return { tls: true, tables:93, columns:1018, fks:85, checks:38, triggers:3 };
}

// Use one real connector lease and a single session's temporary table.
// A proxy supplies no-op releases to the adapter; the physical lease is
// released once, only after the TEMPORARY table is dropped.
function singleLeasePool(lease) {
  const leased = {
    query: (...args) => lease.query(...args),
    beginTransaction: (...args) => lease.beginTransaction(...args),
    commit: (...args) => lease.commit(...args),
    rollback: (...args) => lease.rollback(...args),
    release: async () => undefined
  };
  return { getConnection: async () => leased };
}

async function exerciseTemporaryTransactions(lease) {
  const table = 'acerttapay_e05b_temporary_probe';
  // This table is private to the physical connection and cannot survive a disconnect.
  await lease.query(`CREATE TEMPORARY TABLE \`${table}\` (id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY, owner_id BIGINT NOT NULL, amount_cents BIGINT NOT NULL, note VARCHAR(64) COLLATE utf8mb4_nopad_bin) ENGINE=InnoDB`);
  try {
    const db = createMariaDbPersistence({pool:singleLeasePool(lease)});
    assert.equal((await db.queryOne('SELECT 1 AS ok')).ok, 1);
    const amount = 9007199254740993n;
    const added = await db.execute(`INSERT INTO \`${table}\` (owner_id, amount_cents, note) VALUES (?, ?, ?)`, [1n, amount, 'proof']);
    assert.equal(Number(added.changes), 1);
    assert.equal(typeof added.lastInsertRowid, 'bigint');
    let values = await db.queryAll(`SELECT owner_id, amount_cents, note FROM \`${table}\` WHERE owner_id=?`, [1n]);
    assert.equal(values.length, 1);
    assert.equal(values[0].amount_cents, amount);
    assert.equal(values[0].owner_id, 1n);
    const named = await db.queryOne(`SELECT amount_cents FROM \`${table}\` WHERE owner_id=:owner`, {owner:1n});
    assert.equal(named.amount_cents, amount, 'E05B_NAMED_BINDING_BROKEN');
    await assert.rejects(db.withTransaction(async tx => {
      await tx.execute(`INSERT INTO \`${table}\` (owner_id,amount_cents) VALUES (?,?)`, [2n, -15n]);
      throw new Error('E05B_EXPECTED_ROLLBACK');
    }), /E05B_EXPECTED_ROLLBACK/);
    values = await db.queryAll(`SELECT id FROM \`${table}\` WHERE owner_id=?`, [2n]);
    assert.equal(values.length, 0, 'E05B_ROLLBACK_BROKEN');
    await db.withTransaction(async tx => {
      await tx.execute(`INSERT INTO \`${table}\` (owner_id,amount_cents) VALUES (?,?)`, [3n, 99n]);
      assert.equal((await tx.queryOne(`SELECT COUNT(*) AS n FROM \`${table}\` WHERE owner_id=?`, [3n])).n, 1n);
    });
    values = await db.queryAll(`SELECT amount_cents FROM \`${table}\` WHERE owner_id=?`, [3n]);
    assert.equal(values.length, 1);
    assert.equal(values[0].amount_cents, 99n);
    await assert.rejects(db.queryAll('DELETE FROM users'), /does not accept SQL verb DELETE/i);
    return {read: true, bigInt: true, insertId: true, rollback:true, commit:true};
  } finally {
    await lease.query(`DROP TEMPORARY TABLE IF EXISTS \`${table}\``);
  }
}

async function run(options, { driver, output = console.log } = {}) {
  const { config, exercise } = options;
  assertScratchOptions(config);
  if (!driver || typeof driver.createPool !== 'function') throw new Error('E05B_DRIVER_NOT_AVAILABLE');
  const pool = createScratchPool(config, {driver});
  let lease;
  try {
    lease = await pool.getConnection();
    const schema = await verifySchema(lease);
    output(`E05B_READONLY_PASS ${JSON.stringify(schema)}`);
    if (exercise) {
      const tx = await exerciseTemporaryTransactions(lease);
      output(`E05B_TEMPORARY_TX_PASS ${JSON.stringify(tx)} TEMP_ONLY_CLEANUP_COMPLETE`);
    }
  } finally {
    if (lease) await lease.release();
    await pool.end();
  }
}

if (require.main === module) {
  (async () => {
    const config = readConfig();
    let driver;
    try { driver = require('mariadb'); }
    catch (err) {
      if (err && err.code === 'MODULE_NOT_FOUND') {
        throw new Error('E05B_MARIADB_DRIVER_MISSING: install mariadb@3.5.6 in LAB only (see E05B documentation).');
      }
      throw err;
    }
    await run(config, {driver});
  })().catch(error => {
    // Avoid printing connector option objects or credentials in logs.
    let msg = String(error?.message || error?.code || 'E05B_FAILED');
    const secret = process.env.ACERTTAPAY_E05B_PASSWORD;
    if (secret) msg = msg.split(secret).join('[REDACTED]');
    console.error('E05B_FAIL', msg);
    process.exitCode = 1;
  });
}

module.exports = { readConfig, verifySchema, exerciseTemporaryTransactions, singleLeasePool, run };
