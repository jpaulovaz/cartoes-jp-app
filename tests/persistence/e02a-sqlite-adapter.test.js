'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { createPersistence, resolveEngine, assertPersistenceContract } = require('../../src/persistence');
const { UNSUPPORTED_ENGINE_CODE } = require('../../src/persistence/engine');

function createFixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    description TEXT,
    amount_cents INTEGER NOT NULL
  )`);
  return { db, persistence: createPersistence({ engine: 'sqlite', connection: db }) };
}

function createReadOnlyNotesRepository(persistence) {
  assertPersistenceContract(persistence);
  return {
    findById: (userId, id) => persistence.queryOne(
      'SELECT id, description, amount_cents FROM notes WHERE user_id = ? AND id = ?',
      [userId, id]
    ),
    listByUser: (userId) => persistence.queryAll(
      'SELECT id, description, amount_cents FROM notes WHERE user_id = ? ORDER BY id',
      [userId]
    )
  };
}

test('E02-A: motor padrao SQLite e MariaDB indisponivel falha explicitamente', () => {
  assert.equal(resolveEngine(), 'sqlite');
  assert.equal(resolveEngine('sqlite'), 'sqlite');
  assert.equal(resolveEngine(' SQLITE '), 'sqlite');
  assert.equal(resolveEngine(''), 'sqlite');
  for (const engine of ['mariadb', 'mysql', 'postgres']) {
    assert.throws(
      () => resolveEngine(engine),
      (error) => error.code === UNSUPPORTED_ENGINE_CODE && /nao disponivel/.test(error.message)
    );
  }
});

test('E02-A: interface nao cria conexao e rejeita injetavel invalido', () => {
  assert.throws(() => createPersistence(), /conexao/);
  assert.throws(() => createPersistence({ connection: {} }), /conexao/);
  assert.throws(() => createPersistence({ engine: 'mariadb', connection: {} }), (error) => error.code === UNSUPPORTED_ENGINE_CODE);
  assert.throws(() => assertPersistenceContract({ engine: 'sqlite', queryOne: () => {} }), /queryAll/);
});

test('E02-A: consultas/parametros/NULL e inteiros de centavos sem conversao', async () => {
  const { db, persistence } = createFixture();
  try {
    assert.equal(persistence.engine, 'sqlite');
    assert.equal(persistence.capabilities.nonBlockingIO, false);
    assert.equal(persistence.capabilities.asyncTransactions, false);
    assert.equal('withTransaction' in persistence, false);

    const one = await persistence.execute(
      'INSERT INTO notes (user_id, description, amount_cents) VALUES (?, ?, ?)',
      [1, null, 987654321012]
    );
    assert.equal(Number(one.changes), 1);
    assert.equal(Number(one.lastInsertRowid), 1);
    const two = await persistence.execute(
      'INSERT INTO notes (user_id, description, amount_cents) VALUES (?, ?, ?)',
      [2, 'outra pessoa', 345]
    );
    assert.equal(Number(two.lastInsertRowid), 2);
    await persistence.execute(
      'INSERT INTO notes (user_id, description, amount_cents) VALUES (?, ?, ?)',
      [1, '', 0]
    );

    const row = await persistence.queryOne('SELECT * FROM notes WHERE id = ?', [1]);
    assert.equal(row.description, null);
    assert.equal(row.amount_cents, 987654321012);
    assert.equal(row.user_id, 1);
    assert.equal(await persistence.queryOne('SELECT * FROM notes WHERE id = ?', [999]), null);
    assert.deepEqual(await persistence.queryAll('SELECT id FROM notes WHERE user_id = ?', [999]), []);
    assert.equal((await persistence.queryAll('SELECT id FROM notes WHERE user_id = ?', [1])).length, 2);

    const named = await persistence.queryOne(
      'SELECT user_id, amount_cents FROM notes WHERE id = :noteId',
      { noteId: 2 }
    );
    assert.equal(named.user_id, 2);
    assert.equal(named.amount_cents, 345);

    const update = await persistence.execute('UPDATE notes SET description = ? WHERE id = ?', ['editado', 1]);
    assert.equal(Number(update.changes), 1);
    const deleted = await persistence.execute('DELETE FROM notes WHERE id = ?', [2]);
    assert.equal(Number(deleted.changes), 1);
  } finally {
    db.close();
  }
});

test('E02-A: repository de exemplo somente leitura isola usuarios', async () => {
  const { db, persistence } = createFixture();
  try {
    await persistence.execute('INSERT INTO notes(user_id, description, amount_cents) VALUES (?, ?, ?)', [1, 'a', 101]);
    await persistence.execute('INSERT INTO notes(user_id, description, amount_cents) VALUES (?, ?, ?)', [2, 'b', 202]);
    const repo = createReadOnlyNotesRepository(persistence);
    assert.equal((await repo.listByUser(1)).length, 1);
    assert.equal((await repo.listByUser(1))[0].amount_cents, 101);
    assert.equal(await repo.findById(1, 2), null);
    assert.equal((await repo.findById(2, 2)).amount_cents, 202);
    assert.equal((await repo.listByUser(2)).length, 1);
  } finally {
    db.close();
  }
});

test('E02-A: falhas de SQL e parametros propagam rejeicao, sem mudanca parcial', async () => {
  const { db, persistence } = createFixture();
  try {
    await assert.rejects(persistence.queryOne('', []), /SQL/);
    await assert.rejects(persistence.queryAll('SELECT * FROM tabela_inexistente'), /tabela_inexistente/);
    await assert.rejects(persistence.execute('INSERT INTO notes (user_id, amount_cents) VALUES (?, ?)', [1]), /parameter|binding|bind|not null/i);
    await assert.rejects(persistence.queryOne('SELECT 1', null), /Parametros SQL/);
    assert.equal((await persistence.queryAll('SELECT * FROM notes')).length, 0);
  } finally {
    db.close();
  }
});
