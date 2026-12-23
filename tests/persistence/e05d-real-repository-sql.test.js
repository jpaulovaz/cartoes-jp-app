'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const {
  readConfig, repositories, verifyRepositoryQueries,
  exerciseTemporaryRepositories, CREATE_TEMP, TEMP_NAMES
} = require('../../scripts/mariadb-e05d-repository-parity');

const baseEnv = {
  ACERTTAPAY_E05B_HOST: '192.168.0.124',
  ACERTTAPAY_E05B_PORT: '3315',
  ACERTTAPAY_E05B_DATABASE: 'acerttapay_e04c_scratch',
  ACERTTAPAY_E05B_USER: 'lab-synthetic',
  ACERTTAPAY_E05B_PASSWORD: 'synthetic-do-not-use'
};

function localLease() {
  const db = new DatabaseSync(':memory:');
  const schema = {
    notifications: 'CREATE TABLE notifications (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, href TEXT)',
    people: 'CREATE TABLE people (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, name TEXT, phone TEXT, email TEXT, photo_url TEXT, active INTEGER, is_owner INTEGER, profile_kind TEXT, status TEXT, pix_enabled INTEGER, pix_key_type TEXT, pix_key_value TEXT, pix_city TEXT, pix_state TEXT, pix_label TEXT)',
    users: 'CREATE TABLE users (id INTEGER PRIMARY KEY, status TEXT, profile_photo_url TEXT, google_photo_url TEXT)'
  };
  const prepared = new Set();
  return {
    prepared,
    async query(sql, params = []) {
      if (/^CREATE TEMPORARY TABLE `/.test(sql)) {
        const name = sql.match(/^CREATE TEMPORARY TABLE `([a-z_]+)`/)[1];
        assert.ok(Object.hasOwn(schema, name));
        db.exec(schema[name]); prepared.add(name);
        return { affectedRows: 0 };
      }
      if (/^DROP TEMPORARY TABLE IF EXISTS `/.test(sql)) {
        const name = sql.match(/^DROP TEMPORARY TABLE IF EXISTS `([a-z_]+)`/)[1];
        db.exec(`DROP TABLE IF EXISTS "${name}"`); prepared.delete(name);
        return { affectedRows: 0 };
      }
      const stmt = db.prepare(sql);
      if (/^SELECT /i.test(sql)) {
        stmt.setReadBigInts(true);
        return stmt.all(...params);
      }
      const result = stmt.run(...params);
      return { affectedRows: result.changes, insertId: result.lastInsertRowid };
    },
    async release() {},
    close() { db.close(); }
  };
}

test('E05-D: CLI somente --check ou --exercise-temp, scratch exclusivo e sem segredo em arquivo', () => {
  assert.equal(readConfig(baseEnv, ['--check']).exercise, false);
  assert.equal(readConfig(baseEnv, ['--exercise-temp']).exercise, true);
  for (const args of [[], ['--all'], ['--check', '--exercise-temp']]) {
    assert.throws(() => readConfig(baseEnv, args), /E05D_USAGE/);
  }
  assert.throws(() => readConfig({ ...baseEnv, ACERTTAPAY_E05B_DATABASE:'acerttapay_lab' }, ['--check']), /E05B_SCRATCH_ONLY/);
  assert.throws(() => readConfig({ ...baseEnv, ACERTTAPAY_E05B_PASSWORD:'' }, ['--check']), /E05B_PASSWORD_REQUIRED/);
});

test('E05-D: importando script e repositories nao abre driver nem conexao', () => {
  const { createNotificationsRepository } = require('../../src/repositories/notifications.repository');
  const { createPeopleRepository } = require('../../src/repositories/people.repository');
  assert.equal(typeof createNotificationsRepository, 'function');
  assert.equal(typeof createPeopleRepository, 'function');
  assert.equal(typeof repositories, 'function');
});

test('E05-D: SQL verdadeiro das cinco leituras em SQLite sintetico sem gravacao', async t => {
  const conn = localLease();
  t.after(() => conn.close());
  for (const name of TEMP_NAMES) await conn.query(CREATE_TEMP[TEMP_NAMES.indexOf(name)]);
  assert.deepEqual(await verifyRepositoryQueries(conn), { repositoryMethods: 5, missingRows: 5 });
});

test('E05-D: cinco consultas reais preservam escopo, deleted, self Pix e foto em dados sinteticos', async t => {
  const primary = localLease();
  const secondary = localLease();
  t.after(() => { primary.close(); secondary.close(); });
  for (const name of TEMP_NAMES) await secondary.query(CREATE_TEMP[TEMP_NAMES.indexOf(name)]);
  const result = await exerciseTemporaryRepositories(primary, secondary);
  assert.equal(result.realRepositoryMethods, 5);
  assert.equal(result.isolation, true);
  assert.equal(result.bigInt, true);
  assert.deepEqual([...primary.prepared], [], 'temporary fixtures must be removed');
  assert.equal(secondary.prepared.size, 3, 'other physical lease has independent schema');
});

test('E05-D: DROP limitado a TEMPORARY e a nomes fixos, sem alteracao de schema real', () => {
  const body = fs.readFileSync(path.join(__dirname, '../../scripts/mariadb-e05d-repository-parity.js'), 'utf8');
  assert.deepEqual(TEMP_NAMES, ['notifications','people','users']);
  assert.equal(CREATE_TEMP.length, 3);
  for (const sql of CREATE_TEMP) assert.match(sql, /^CREATE TEMPORARY TABLE `(notifications|people|users)`/);
  assert.match(body, /DROP TEMPORARY TABLE IF EXISTS/);
  assert.doesNotMatch(body, /DROP DATABASE|TRUNCATE|ALTER TABLE|DELETE FROM|DROP TABLE IF EXISTS/);
  assert.doesNotMatch(body, /ACERTTAPAY_DB_ENGINE\s*=\s*['"]mariadb/);
});

test('E05-D: teste de camada nao redefine persistencia operacional ou rotas', () => {
  const module = require('../../src/persistence');
  assert.equal(module.resolveEngine(), 'sqlite');
  assert.throws(() => module.resolveEngine('mariadb'), /MariaDB/i);
});
