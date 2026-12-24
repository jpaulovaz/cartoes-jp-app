#!/usr/bin/env node
'use strict';

/**
 * E08-E - LAB ONLY. A real MariaDB test of the application's async
 * notification CRUD, always on a session-local temporary shadow table.
 * Never uses an operational source, permanent DML or the app runtime.
 */
const assert = require('node:assert/strict');
const { createScratchPool, assertScratchOptions } = require('../src/persistence/mariadb/scratchPool');
const { createMariaDbPersistence } = require('../src/persistence/mariadb/adapter');
const { createNotificationsRepository } = require('../src/repositories/notifications.repository');
const { readConfig: readScratch, verifySchema, singleLeasePool } = require('./mariadb-e05b-live-smoke');
const { checkScratchEmpty, single } = require('./mariadb-e08c-full-schema-live-rehearsal');
const { sessionIdentifier } = require('./mariadb-e05c-live-isolation');

const LOCK = 'acerttapay_e08e_notifications_temp';
const TEMP_NAME = 'notifications';
const CREATE_TEMP = `CREATE TEMPORARY TABLE \`notifications\` (
  id BIGINT NOT NULL PRIMARY KEY,
  user_id BIGINT NOT NULL,
  href VARCHAR(255) COLLATE utf8mb4_nopad_bin,
  type VARCHAR(32) COLLATE utf8mb4_nopad_bin,
  is_read TINYINT NOT NULL DEFAULT 0,
  read_at VARCHAR(40) COLLATE utf8mb4_nopad_bin
) ENGINE=InnoDB`;
const DROP_TEMP = 'DROP TEMPORARY TABLE IF EXISTS `notifications`';
const NOW = '2026-12-24T04:00:00.000Z';

function readConfig(env = process.env, args = process.argv.slice(2)) {
  if (args.length !== 1 || !['--check','--exercise-temp'].includes(args[0])) {
    throw new Error('E08E_USAGE: --check or --exercise-temp (scratch only)');
  }
  const { config } = readScratch(env, ['--check']);
  assertScratchOptions(config);
  return { config, exercise: args[0] === '--exercise-temp' };
}

async function exerciseTemporaryNotifications(primary, secondary) {
  // The only table that can receive a write is created and verified first.
  let created = false;
  let started = false;
  let primaryError;
  let summary;
  try {
    await primary.query(CREATE_TEMP);
    created = true;
    await primary.beginTransaction();
    started = true;
    const userA = 9007199254741201n;
    const userB = 9007199254741202n;
    const idA = 9007199254741301n;
    const idB = 9007199254741302n;
    const idA2 = 9007199254741303n;
    const insert = 'INSERT INTO `notifications` (id,user_id,href,type,is_read,read_at) VALUES (?,?,?,?,0,NULL)';
    for (const [id, owner, href] of [[idA,userA,'/__e08e__/a'],[idB,userB,'/__e08e__/a'],[idA2,userA,'/__e08e__/b']]) {
      const result = await primary.query(insert,[id,owner,href,'synthetic']);
      assert.equal(Number(result.affectedRows), 1, 'E08E_TEMP_INSERT_FAILED');
    }
    const persistence = createMariaDbPersistence({pool:singleLeasePool(primary)});
    const repo = createNotificationsRepository({
      persistence, enableAsyncNotificationWrites:true, nowIso:()=>NOW
    });
    assert.equal((await repo.getNotificationForUserAsync(idA,userA)).id,idA,'E08E_BIGINT_ID_CHANGED');
    assert.equal(await repo.getNotificationForUserAsync(idB,userA),null,'E08E_CROSS_USER_READ');
    assert.equal((await repo.getNotificationByHrefForUserAsync('/__e08e__/b',userA)).id,idA2,'E08E_HREF_SCOPE');
    assert.equal(Number((await repo.markNotificationAsReadAsync(idA,userB)).changes),0,'E08E_CROSS_USER_WRITE');
    assert.equal(Number((await repo.markNotificationAsReadAsync(idA,userA)).changes),1,'E08E_MARK_AS_READ_FAILED');
    assert.equal(Number((await repo.markNotificationAsReadAsync(idA,userA)).changes),0,'E08E_MARK_NOT_IDEMPOTENT');
    assert.equal((await repo.getNotificationForUserAsync(idA,userA)).read_at,NOW,'E08E_READ_AT_CHANGED');
    assert.equal(Number((await repo.markAllNotificationsAsReadAsync(userA)).changes),1,'E08E_BULK_READ_COUNT');
    assert.equal(Number((await repo.deleteNotificationForUserAsync(idB,userA)).changes),0,'E08E_CROSS_USER_DELETE');
    assert.equal(Number((await repo.deleteNotificationForUserAsync(idA,userA)).changes),1,'E08E_SINGLE_DELETE_FAILED');
    assert.equal(Number((await repo.clearReadNotificationsAsync(userA)).changes),1,'E08E_CLEAR_READ_COUNT');
    assert.equal((await repo.getNotificationForUserAsync(idB,userB)).is_read,0,'E08E_OTHER_USER_TOUCHED');
    assert.equal(await repo.getNotificationForUserAsync(idA,userA),null,'E08E_DELETED_ROW_VISIBLE');
    // Secondary lease must see only the permanent empty scratch table.
    const secondaryDb = createMariaDbPersistence({pool:singleLeasePool(secondary)});
    assert.equal(await secondaryDb.queryOne('SELECT id FROM notifications WHERE id=? AND user_id=?',[idB,userB]),null,
      'E08E_TEMP_LEAK_TO_OTHER_CONNECTION');
    summary = {read:2, changed:2, deleted:2, isolated:true, bigint:true, temporaryOnly:true, rollback:true, realRowsCopied:0};
  } catch(error) {primaryError = error;}
  finally {
    let rollbackError;
    if(started) {
      try {await primary.rollback();}
      catch(error) {rollbackError = error;}
    }
    if(created) {
      try {
        // The table was created under this physical lease; do not release it
        // before rolling back and dropping the session-local temporary table.
        await primary.query(DROP_TEMP);
      } catch(error) {primaryError ||= new Error('E08E_TEMP_CLEANUP_FAILED',{cause:error});}
    }
    if(rollbackError) primaryError = new Error('E08E_ROLLBACK_FAILED',{cause:rollbackError});
  }
  if(primaryError) throw primaryError;
  return summary;
}

async function run(options,{driver,output=console.log}={}) {
  assertScratchOptions(options.config);
  if (!driver || typeof driver.createPool !== 'function') throw new Error('E08E_DRIVER_REQUIRED');
  const pool=createScratchPool(options.config,{driver});
  let primary, secondary, locked=false, error;
  try {
    primary=await pool.getConnection();
    await verifySchema(primary);
    await checkScratchEmpty(primary);
    output('E08E_READONLY_PASS '+JSON.stringify({tls:true,scratchOnly:true,permanentTablesEmpty:93}));
    if(!options.exercise) return;
    secondary=await pool.getConnection();
    assert.notEqual(await sessionIdentifier(primary),await sessionIdentifier(secondary),'E08E_SAME_PHYSICAL_CONNECTION');
    await verifySchema(secondary);
    await checkScratchEmpty(secondary);
    const lock=await single(primary,'SELECT GET_LOCK(?,0) AS acquired',[LOCK]);
    if(Number(lock.acquired)!==1) throw new Error('E08E_SCRATCH_LOCKED');
    locked=true;
    await checkScratchEmpty(primary);
    const result=await exerciseTemporaryNotifications(primary,secondary);
    await checkScratchEmpty(primary);
    output('E08E_NOTIFICATION_ASYNC_PARITY_PASS '+JSON.stringify(result)+' TEMP_ONLY_CLEANUP_COMPLETE');
  }catch(err){error=err;throw err;}
  finally {
    let closeError;
    if(locked && primary) {
      try {
        const result=await single(primary,'SELECT RELEASE_LOCK(?) AS released',[LOCK]);
        if(Number(result.released)!==1) throw new Error('E08E_LOCK_RELEASE_FAILED');
      }catch(err){closeError=err;}
    }
    if(secondary) {try {await secondary.release();}catch(err){closeError ||= err;}}
    if(primary) {
      try {
        if ((error || closeError) && typeof primary.destroy==='function') await primary.destroy();
        else await primary.release();
      } catch(err) {closeError ||= err;}
    }
    try{await pool.end();}catch(err){closeError ||= err;}
    if(closeError) throw new Error('E08E_SESSION_CLEANUP_FAILED',{cause:closeError});
  }
}

if(require.main===module) {
  (async()=>{
    const options=readConfig();
    const driver=require('mariadb');
    await run(options,{driver});
  })().catch(err=>{
    // Deliberately suppress arbitrary DB error strings and all user data.
    const safe=String(err?.code||err?.message||'');
    const match=safe.match(/E08E_[A-Z_0-9]+/);
    console.error('E08E_FAIL',match?.[0]||'E08E_UNEXPECTED_FAILURE');
    process.exitCode=1;
  });
}
module.exports={readConfig,exerciseTemporaryNotifications,run,CREATE_TEMP,DROP_TEMP,LOCK,TEMP_NAME};
