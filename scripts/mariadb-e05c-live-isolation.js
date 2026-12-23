#!/usr/bin/env node
'use strict';

/**
 * E05-C LAB ONLY: compare two physical MariaDB sessions in the fixed disposable
 * acerttapay_e04c_scratch database. --check is read-only. --exercise-isolation
 * creates same-named TEMPORARY tables independently on both connections and
 * drops them before release. No permanent DDL, financial tables or migrations.
 */
const assert = require('node:assert/strict');
const { createMariaDbPersistence } = require('../src/persistence/mariadb/adapter');
const { createScratchPool, assertScratchOptions } = require('../src/persistence/mariadb/scratchPool');
const { readConfig: e05bConfig, verifySchema, singleLeasePool } = require('./mariadb-e05b-live-smoke');

const TABLE = 'acerttapay_e05c_session_probe';
const CREATE_TEMP = `CREATE TEMPORARY TABLE \`${TABLE}\` (id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY, owner_id BIGINT NOT NULL, amount_cents BIGINT NOT NULL, note VARCHAR(64) COLLATE utf8mb4_nopad_bin) ENGINE=InnoDB`;
const DROP_TEMP = `DROP TEMPORARY TABLE IF EXISTS \`${TABLE}\``;

function readConfig(env = process.env, args = process.argv.slice(2)) {
  if (args.length !== 1 || !['--check', '--exercise-isolation'].includes(args[0])) {
    throw new Error('E05C_USAGE: choose --check (read only) or --exercise-isolation (temporary tables only).');
  }
  const {config} = e05bConfig(env, ['--check']);
  return {config, exercise: args[0] === '--exercise-isolation'};
}

async function sessionIdentifier(conn) {
  const rows = await conn.query('SELECT CONNECTION_ID() AS id');
  if (!Array.isArray(rows) || rows.length !== 1 || rows[0]?.id == null) {
    throw new Error('E05C_CONNECTION_ID_UNAVAILABLE');
  }
  return String(rows[0].id);
}

async function checkTwoConnections(a, b) {
  const [first, second] = await Promise.all([sessionIdentifier(a), sessionIdentifier(b)]);
  assert.notEqual(first, second, 'E05C_PHYSICAL_CONNECTIONS_NOT_DISTINCT');
  await verifySchema(a);
  await verifySchema(b);
  return {twoPhysicalConnections:true, tls:true, scratchOnly:true};
}

async function exerciseIsolation(a, b) {
  let createdA = false;
  let createdB = false;
  try {
    await a.query(CREATE_TEMP);
    createdA = true;
    await b.query(CREATE_TEMP);
    createdB = true;
    const dbA = createMariaDbPersistence({pool: singleLeasePool(a)});
    const dbB = createMariaDbPersistence({pool: singleLeasePool(b)});
    const amount = 9007199254740993n;
    const insert = `INSERT INTO \`${TABLE}\` (owner_id, amount_cents, note) VALUES (?, ?, ?)`;
    const rows = `SELECT owner_id, amount_cents, note FROM \`${TABLE}\` WHERE owner_id=?`;

    await dbA.execute(insert, [1001n, amount, 'A']);
    const aRows = await dbA.queryAll(rows, [1001n]);
    const bRows = await dbB.queryAll(rows, [1001n]);
    assert.equal(aRows.length, 1);
    assert.equal(aRows[0].amount_cents, amount, 'E05C_BIGINT_NARROWED');
    assert.equal(bRows.length, 0, 'E05C_TEMPORARY_SESSION_LEAK');

    await assert.rejects(dbA.withTransaction(async tx => {
      await tx.execute(insert, [1002n, -999n, 'rollback-A']);
      throw new Error('E05C_EXPECTED_ROLLBACK');
    }), /E05C_EXPECTED_ROLLBACK/);
    assert.equal((await dbA.queryAll(rows, [1002n])).length, 0, 'E05C_ROLLBACK_FAILED');

    await dbB.withTransaction(async tx => {
      await tx.execute(insert, [2001n, 37n, 'committed-B']);
      assert.equal((await tx.queryAll(rows, [2001n])).length, 1);
    });
    assert.equal((await dbB.queryAll(rows, [2001n])).length, 1);
    assert.equal((await dbA.queryAll(rows, [2001n])).length, 0, 'E05C_SESSION_CROSS_WRITE');
    const named = await dbA.queryOne(`SELECT amount_cents FROM \`${TABLE}\` WHERE owner_id=:owner`, {owner:1001n});
    assert.equal(named.amount_cents, amount);

    return {temporaryTables:true,sessionIsolation:true,bigInt:true,rollback:true,commit:true,namedParameters:true};
  } finally {
    const cleanup = [];
    if (createdA) cleanup.push(a.query(DROP_TEMP));
    if (createdB) cleanup.push(b.query(DROP_TEMP));
    const results = await Promise.allSettled(cleanup);
    const failed = results.find(r => r.status === 'rejected');
    if (failed) throw new Error('E05C_TEMP_CLEANUP_FAILED', {cause:failed.reason});
  }
}

async function run({config, exercise}, {driver, output=console.log}={}) {
  assertScratchOptions(config);
  if (!driver || typeof driver.createPool !== 'function') throw new Error('E05C_DRIVER_REQUIRED');
  const pool = createScratchPool(config, {driver});
  let a, b;
  try {
    a = await pool.getConnection();
    b = await pool.getConnection();
    const checked = await checkTwoConnections(a, b);
    output('E05C_READONLY_TWO_CONNECTIONS_PASS ' + JSON.stringify(checked));
    if (exercise) {
      const result = await exerciseIsolation(a, b);
      output('E05C_TEMP_ISOLATION_PASS ' + JSON.stringify(result) + ' TEMP_ONLY_CLEANUP_COMPLETE');
    }
  } finally {
    try {
      if (b) await b.release();
    } finally {
      try {
        if (a) await a.release();
      } finally {
        await pool.end();
      }
    }
  }
}

if (require.main === module) {
  (async () => {
    const options = readConfig();
    let driver;
    try { driver = require('mariadb'); }
    catch (error) {
      if (error?.code === 'MODULE_NOT_FOUND') {
        throw new Error('E05C_MARIADB_DRIVER_MISSING: use the E05-B isolated driver in LAB.');
      }
      throw error;
    }
    await run(options, {driver});
  })().catch(error => {
    let msg = String(error?.message || error?.code || 'E05C_FAILED');
    const secret = process.env.ACERTTAPAY_E05B_PASSWORD;
    if (secret) msg = msg.split(secret).join('[REDACTED]');
    console.error('E05C_FAIL', msg);
    process.exitCode = 1;
  });
}

module.exports = {readConfig, sessionIdentifier, checkTwoConnections, exerciseIsolation, run, TABLE, CREATE_TEMP, DROP_TEMP};
