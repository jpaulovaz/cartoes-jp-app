'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createPersistence } = require('../../src/persistence');

let NativeDatabase;
try { NativeDatabase = require('better-sqlite3'); } catch (_) { /* optional native test */ }

test('E02-A: adaptador compativel com better-sqlite3 real', {
  skip: NativeDatabase ? false : 'better-sqlite3 nativo nao instalado neste ambiente'
}, async () => {
  const db = new NativeDatabase(':memory:');
  try {
    db.exec('CREATE TABLE sample (id INTEGER PRIMARY KEY, user_id INTEGER, amount_cents INTEGER, memo TEXT)');
    const persistence = createPersistence({ connection: db });
    const result = await persistence.execute('INSERT INTO sample VALUES (?, ?, ?, ?)', [7, 4, 9901, null]);
    assert.equal(result.changes, 1);
    assert.equal(Number(result.lastInsertRowid), 7);
    assert.equal((await persistence.queryOne('SELECT * FROM sample WHERE id = ?', [7])).memo, null);
    assert.equal((await persistence.queryAll('SELECT amount_cents FROM sample WHERE user_id = ?', [4]))[0].amount_cents, 9901);
  } finally {
    db.close();
  }
});
