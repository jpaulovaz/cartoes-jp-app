#!/usr/bin/env node
'use strict';

/**
 * E05-D LAB ONLY: exercise REAL read-only repository SQL against the MariaDB
 * scratch. --check selects only; --exercise-temp shadows three tables with
 * session-local TEMPORARY tables and synthetic data. No permanent DDL or DML.
 * App bootstrap and its SQLite engine remain untouched.
 */
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createMariaDbPersistence } = require('../src/persistence/mariadb/adapter');
const { createScratchPool, assertScratchOptions } = require('../src/persistence/mariadb/scratchPool');
const { readConfig: readE05B, verifySchema, singleLeasePool } = require('./mariadb-e05b-live-smoke');
const { createNotificationsRepository } = require('../src/repositories/notifications.repository');
const { createPeopleRepository } = require('../src/repositories/people.repository');
const { sessionIdentifier } = require('./mariadb-e05c-live-isolation');

const TEMP_NAMES = Object.freeze(['notifications', 'people', 'users']);
const CREATE_TEMP = Object.freeze([
  'CREATE TEMPORARY TABLE `notifications` (id BIGINT PRIMARY KEY, user_id BIGINT NOT NULL, href VARCHAR(255) COLLATE utf8mb4_nopad_bin) ENGINE=InnoDB',
  'CREATE TEMPORARY TABLE `people` (id BIGINT PRIMARY KEY, user_id BIGINT NOT NULL, name VARCHAR(100), phone VARCHAR(40), email VARCHAR(120), photo_url VARCHAR(255), active TINYINT, is_owner TINYINT, profile_kind VARCHAR(32), status VARCHAR(32), pix_enabled TINYINT, pix_key_type VARCHAR(32), pix_key_value VARCHAR(120), pix_city VARCHAR(80), pix_state VARCHAR(5), pix_label VARCHAR(80)) ENGINE=InnoDB',
  'CREATE TEMPORARY TABLE `users` (id BIGINT PRIMARY KEY, status VARCHAR(32), profile_photo_url VARCHAR(255), google_photo_url VARCHAR(255)) ENGINE=InnoDB'
]);

function readConfig(env = process.env, args = process.argv.slice(2)) {
  if (args.length !== 1 || !['--check', '--exercise-temp'].includes(args[0])) {
    throw new Error('E05D_USAGE: use --check or --exercise-temp, never implicit writes.');
  }
  const { config } = readE05B(env, ['--check']);
  return { config, exercise: args[0] === '--exercise-temp' };
}

function repositories(lease) {
  const persistence = createMariaDbPersistence({ pool: singleLeasePool(lease) });
  return {
    notifications: createNotificationsRepository({ persistence }),
    people: createPeopleRepository({ persistence })
  };
}

async function verifyRepositoryQueries(lease, { id = -9007199254740101n, userId = -9007199254740102n } = {}) {
  const { notifications, people } = repositories(lease);
  // Use sequential queries on the one leased physical connection.
  const values = [
    await notifications.getNotificationForUserAsync(id, userId),
    await notifications.getNotificationByHrefForUserAsync('/__acerttapay_e05d_missing__', userId),
    await people.getEditablePersonAsync(userId, id),
    await people.getSelfPixProfileAsync(userId),
    await people.getProfilePhotoSourceAsync(userId)
  ];
  for (const row of values) assert.equal(row, null, 'E05D_UNEXPECTED_ROW_FOR_MISSING_SENTINEL');
  return { repositoryMethods: 5, missingRows: 5 };
}

async function exerciseTemporaryRepositories(primary, secondary) {
  const created = [];
  try {
    for (let i = 0; i < CREATE_TEMP.length; i++) {
      // Creation MUST succeed before any insert: otherwise stop without writing
      // to the permanent table with the same name.
      await primary.query(CREATE_TEMP[i]);
      created.push(TEMP_NAMES[i]);
    }
    const uidA = 9007199254741201n;
    const uidB = 9007199254741202n;
    const personA = 9007199254741301n;
    const personB = 9007199254741302n;
    const personDeleted = 9007199254741303n;
    const selfA = 9007199254741399n;
    const first = 9007199254741401n;
    const second = 9007199254741402n;
    const third = 9007199254741403n;
    const href = '/__acerttapay_e05d_test__/' + crypto.randomUUID();
    const insertNotification = 'INSERT INTO `notifications` (id,user_id,href) VALUES (?,?,?)';
    await primary.query(insertNotification, [first, uidA, href]);
    await primary.query(insertNotification, [second, uidB, href]);
    await primary.query(insertNotification, [third, uidA, href]);
    const insertPerson = 'INSERT INTO `people` (id,user_id,name,active,is_owner,profile_kind,status,pix_enabled,pix_key_value) VALUES (?,?,?,1,?,?,?,1,?)';
    await primary.query(insertPerson, [personA, uidA, 'Contato A', 0, 'contact', 'active', null]);
    await primary.query(insertPerson, [personB, uidB, 'Contato B', 0, 'contact', 'active', null]);
    await primary.query(insertPerson, [personDeleted, uidA, 'Excluido', 0, 'contact', 'deleted', null]);
    await primary.query(insertPerson, [selfA, uidA, 'Perfil A', 1, 'self', 'active', 'chave-sintetica']);
    await primary.query('INSERT INTO `users` (id,status,profile_photo_url,google_photo_url) VALUES (?,?,?,?)', [uidA, 'active', '/synthetic.png', null]);
    await primary.query('INSERT INTO `users` (id,status,profile_photo_url,google_photo_url) VALUES (?,?,?,?)', [uidB, 'deleted', null, null]);

    const { notifications, people } = repositories(primary);
    const byId = await notifications.getNotificationForUserAsync(first, uidA);
    assert.equal(byId.id, first, 'E05D_BIGINT_ID_CHANGED');
    assert.equal(await notifications.getNotificationForUserAsync(first, uidB), null, 'E05D_CROSS_USER_NOTIFICATION');
    assert.equal((await notifications.getNotificationByHrefForUserAsync(href, uidA)).id, third, 'E05D_ORDER_BY_ID');
    assert.equal((await notifications.getNotificationByHrefForUserAsync(href, uidB)).id, second, 'E05D_HREF_SCOPE');
    assert.equal((await people.getEditablePersonAsync(uidA, personA)).id, personA, 'E05D_CONTACT_OWNERSHIP');
    assert.equal(await people.getEditablePersonAsync(uidB, personA), null, 'E05D_CROSS_USER_CONTACT');
    assert.equal(await people.getEditablePersonAsync(uidA, personDeleted), null, 'E05D_DELETED_CONTACT');
    assert.equal((await people.getSelfPixProfileAsync(uidA)).id, selfA, 'E05D_SELF_PIX');
    assert.equal(await people.getSelfPixProfileAsync(uidB), null, 'E05D_CROSS_USER_PIX');
    assert.equal((await people.getProfilePhotoSourceAsync(uidA)).id, uidA, 'E05D_OWN_PROFILE_PHOTO');
    assert.equal(await people.getProfilePhotoSourceAsync(uidB), null, 'E05D_DELETED_USER_PHOTO');
    // Physical second session cannot see temporary shadow rows. It reads the
    // permanent scratch tables, which never receive synthetic rows.
    const { notifications: secondaryNotifications, people: secondaryPeople } = repositories(secondary);
    assert.equal(await secondaryNotifications.getNotificationForUserAsync(first, uidA), null, 'E05D_TEMP_VISIBILITY_LEAK');
    assert.equal(await secondaryPeople.getEditablePersonAsync(uidA, personA), null, 'E05D_TEMP_PEOPLE_LEAK');
    return { realRepositoryMethods: 5, isolation: true, bigInt: true, tempOnly: true };
  } finally {
    let cleanupError = null;
    for (const name of created.reverse()) {
      try {
        await primary.query(`DROP TEMPORARY TABLE IF EXISTS \`${name}\``);
      } catch (error) {
        cleanupError = cleanupError || error;
      }
    }
    if (cleanupError) throw new Error('E05D_TEMP_CLEANUP_FAILED', { cause: cleanupError });
  }
}

async function run(options, { driver, output = console.log } = {}) {
  assertScratchOptions(options.config);
  if (!driver || typeof driver.createPool !== 'function') throw new Error('E05D_DRIVER_REQUIRED');
  const pool = createScratchPool(options.config, { driver });
  let primary, secondary;
  try {
    primary = await pool.getConnection();
    secondary = await pool.getConnection();
    const [idA, idB] = await Promise.all([sessionIdentifier(primary), sessionIdentifier(secondary)]);
    assert.notEqual(idA, idB, 'E05D_CONNECTIONS_NOT_DISTINCT');
    await verifySchema(primary);
    await verifySchema(secondary);
    const result = await verifyRepositoryQueries(primary);
    output('E05D_READONLY_REPOSITORIES_PASS ' + JSON.stringify({ ...result, tls: true, scratchOnly: true }));
    if (options.exercise) {
      const exercise = await exerciseTemporaryRepositories(primary, secondary);
      output('E05D_TEMP_REPOSITORY_PARITY_PASS ' + JSON.stringify(exercise) + ' TEMP_ONLY_CLEANUP_COMPLETE');
    }
  } finally {
    try {
      if (secondary) await secondary.release();
    } finally {
      try {
        if (primary) await primary.release();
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
      if (error?.code === 'MODULE_NOT_FOUND') throw new Error('E05D_MARIADB_DRIVER_MISSING: use the E05-B temporary driver in LAB.');
      throw error;
    }
    await run(options, { driver });
  })().catch(error => {
    let msg = String(error?.message || error?.code || 'E05D_FAILED');
    const secret = process.env.ACERTTAPAY_E05B_PASSWORD;
    if (secret) msg = msg.split(secret).join('[REDACTED]');
    console.error('E05D_FAIL', msg);
    process.exitCode = 1;
  });
}

module.exports = { readConfig, repositories, verifyRepositoryQueries, exerciseTemporaryRepositories, run, CREATE_TEMP, TEMP_NAMES };
