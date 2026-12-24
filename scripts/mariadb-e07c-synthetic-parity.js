#!/usr/bin/env node
'use strict';

/**
 * E07-C LAB ONLY. No SQLite paths, no user data and no permanent MariaDB writes.
 * --check: TLS and 93-table scratch schema, SELECT only.
 * --exercise-temp: synthetic :memory: SQLite, 6 MariaDB TEMPORARY tables,
 * protected transaction, row/type digest parity, rollback and cleanup.
 * This is not a full AcerttaPay loader, cutover or permission to migrate.
 */
const assert = require('node:assert/strict');
const { createMariaDbPersistence, ERROR_TAINTED } = require('../src/persistence/mariadb/adapter');
const { createScratchPool, assertScratchOptions, SCRATCH } = require('../src/persistence/mariadb/scratchPool');
const { readConfig: readE05B, verifySchema, singleLeasePool } = require('./mariadb-e05b-live-smoke');
const { TABLES, TEMP_DDL, syntheticSource, loadSynthetic, reconcile, readTemporary } = require('../src/persistence/mariadb/e07cSynthetic');

function readConfig(env = process.env, args = process.argv.slice(2)) {
  if (args.length !== 1 || !['--check','--exercise-temp'].includes(args[0])) {
    throw new Error('E07C_USAGE: choose --check or --exercise-temp; no implicit writes.');
  }
  const { config } = readE05B(env,['--check']);
  return { config, exercise: args[0] === '--exercise-temp' };
}

async function assertNoPermanentSyntheticTables(lease) {
  const names = TABLES.map(t => t.name);
  const rows = await lease.query(
    `SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_NAME IN (${names.map(()=>'?').join(',')})`,
    [SCRATCH,...names]
  );
  if (!Array.isArray(rows) || rows.length !== 1 || Number(rows[0].n) !== 0) {
    throw new Error('E07C_PERMANENT_SYNTHETIC_TABLE_COLLISION');
  }
}

async function exerciseTemporaryCopy(lease) {
  // The synthetic source NEVER opens a path on disk; Node's :memory: SQLite
  // is created after the target scratch schema and TLS have been checked.
  const source = syntheticSource();
  const created=[];
  try {
    for (let i=0;i<TEMP_DDL.length;i++) {
      await lease.query(TEMP_DDL[i]);
      created.push(TABLES[i].name);
    }
    // Only start writes once every TEMPORARY table has been created.
    const persistence = createMariaDbPersistence({pool:singleLeasePool(lease)});
    const copied = await persistence.withTransaction(tx => loadSynthetic(tx,source,2));
    const report = reconcile(source, await readTemporary(persistence));
    assert.equal(copied, report.rows, 'E07C_INSERT_COUNT_MISMATCH');

    // Deliberately modify a TEMPORARY table, abort and check all typed values.
    await assert.rejects(
      persistence.withTransaction(async tx => {
        await tx.execute('UPDATE `e07c_transactions` SET `amount_cents`=? WHERE `id`=?',
          [777777n,source.e07c_transactions[0].id]);
        throw new Error('E07C_INTENTIONAL_ROLLBACK');
      }), /E07C_INTENTIONAL_ROLLBACK/
    );
    reconcile(source, await readTemporary(persistence));

    // SQL failure caught by the consumer must still taint the transaction.
    const duplicate = source.e07c_users[0];
    await assert.rejects(
      persistence.withTransaction(async tx => {
        try {
          await tx.execute('INSERT INTO `e07c_users` (`id`,`email`,`status`) VALUES (?,?,?)',
            [duplicate.id,duplicate.email,duplicate.status]);
        } catch (_) { /* Deliberately swallowed; adapter must force rollback. */ }
      }), error => error && error.code === ERROR_TAINTED
    );
    reconcile(source, await readTemporary(persistence));

    return {tables:report.tables, rows:report.rows, exactRows:true,
      bigint:true, cents:true, utf8:true, blobs:true, foreignKeysCheckedInFixture:true,
      rollback:true, swallowedErrorRollback:true, tempOnly:true};
  } finally {
    let firstError;
    for (const name of created.reverse()) {
      try { await lease.query(`DROP TEMPORARY TABLE IF EXISTS \`${name}\``); }
      catch (error) { if (!firstError) firstError = error; }
    }
    if (firstError) throw new Error('E07C_TEMP_CLEANUP_FAILED', {cause:firstError});
  }
}

async function run(options,{driver,output=console.log}={}) {
  assertScratchOptions(options.config);
  if (!driver || typeof driver.createPool!=='function') throw new Error('E07C_DRIVER_REQUIRED');
  const pool = createScratchPool(options.config,{driver});
  let lease;
  try {
    lease = await pool.getConnection();
    const schema = await verifySchema(lease);
    await assertNoPermanentSyntheticTables(lease);
    output('E07C_READONLY_PASS ' + JSON.stringify({tls:schema.tls,scratchOnly:true,
      schemaTables:schema.tables,permanentSyntheticTables:0}));
    if (options.exercise) {
      const result = await exerciseTemporaryCopy(lease);
      await assertNoPermanentSyntheticTables(lease);
      output('E07C_SYNTHETIC_PARITY_PASS ' + JSON.stringify(result) + ' TEMP_ONLY_CLEANUP_COMPLETE');
    }
  } finally {
    try { if (lease) await lease.release(); }
    finally { await pool.end(); }
  }
}

if (require.main === module) {
  (async () => {
    const options=readConfig();
    let driver;
    try { driver=require('mariadb'); }
    catch (error) {
      if (error?.code==='MODULE_NOT_FOUND') throw new Error('E07C_MARIADB_DRIVER_MISSING');
      throw error;
    }
    await run(options,{driver});
  })().catch(error=>{
    let msg=String(error?.message||error?.code||'E07C_FAILED');
    const pwd=process.env.ACERTTAPAY_E05B_PASSWORD;
    if (pwd) msg=msg.split(pwd).join('[REDACTED]');
    console.error('E07C_FAIL',msg);
    process.exitCode=1;
  });
}

module.exports={readConfig,assertNoPermanentSyntheticTables,exerciseTemporaryCopy,run};
