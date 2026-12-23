'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { createPersistence, requireAsyncTransactionSupport } = require('../../src/persistence');
const { createNotificationsRepository } = require('../../src/repositories/notifications.repository');
const { createNotificationsService } = require('../../src/services/notifications.service');
const { createNotificationsController } = require('../../src/controllers/notifications.controller');

function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE notifications (
    id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, href TEXT NOT NULL,
    type TEXT, is_read INTEGER NOT NULL DEFAULT 0, read_at TEXT
  )`);
  const insert = db.prepare('INSERT INTO notifications (id,user_id,href,type) VALUES (?,?,?,?)');
  insert.run(1, 1, '/people', 'friendship_update');
  insert.run(2, 2, '/month/2026/12', 'purchase');
  insert.run(3, 1, '/geral', 'info');
  const repository = createNotificationsRepository({
    persistence: createPersistence({ connection: db }),
    getNotificationForUser: (id, userId) => db.prepare(
      'SELECT * FROM notifications WHERE id=? AND user_id=? LIMIT 1'
    ).get(id, userId),
    markNotificationAsRead: (id, userId) => db.prepare(
      'UPDATE notifications SET is_read=1,read_at=? WHERE id=? AND user_id=? AND is_read=0'
    ).run('2026-12-23', id, userId),
    resolveNotificationDestination: (notification, userId) => ({
      href: notification.user_id === userId && notification.type !== 'info' ? notification.href : null
    })
  });
  return { db, repository, service: createNotificationsService({ repository }) };
}

test('E02-C: segundo SELECT real consulta ID com escopo user_id', async () => {
  const { db, repository } = fixture();
  try {
    assert.equal((await repository.getNotificationForUserAsync(1, 1)).href, '/people');
    assert.equal(await repository.getNotificationForUserAsync(1, 2), null);
    assert.equal((await repository.getNotificationForUserAsync(2, 2)).user_id, 2);
    assert.equal(await repository.getNotificationForUserAsync(999, 1), null);
    assert.equal(db.prepare('SELECT SUM(is_read) AS count FROM notifications').get().count, 0);
  } finally { db.close(); }
});

test('E02-C: abertura por ID mantém link, marcação e isolamento', async () => {
  const { db, service } = fixture();
  try {
    assert.deepEqual(await service.openNotificationAsync(1, 1), { redirectTo: '/people' });
    assert.equal(db.prepare('SELECT is_read FROM notifications WHERE id=1').get().is_read, 1);
    assert.equal(db.prepare('SELECT is_read FROM notifications WHERE id=2').get().is_read, 0);
    assert.equal((await service.openNotificationAsync(2, 2)).redirectTo, '/month/2026/12');
    assert.equal(db.prepare('SELECT is_read FROM notifications WHERE id=2').get().is_read, 1);
  } finally { db.close(); }
});

test('E02-C: acesso cruzado retorna indisponivel sem atualizar outro usuario', async () => {
  const { db, service } = fixture();
  try {
    const result = await service.openNotificationAsync(2, 1);
    assert.equal(result.redirectTo, '/geral');
    assert.equal(result.flash.type, 'error');
    assert.equal(db.prepare('SELECT is_read FROM notifications WHERE id=2').get().is_read, 0);
  } finally { db.close(); }
});

test('E02-C: ID invalido ou desconhecido não altera nada', async () => {
  const { db, service } = fixture();
  try {
    for (const id of [0, -1, 1.4, Number.NaN, Number.MAX_SAFE_INTEGER + 1, 1000]) {
      assert.equal((await service.openNotificationAsync(id, 1)).redirectTo, '/geral');
    }
    assert.equal(db.prepare('SELECT SUM(is_read) AS count FROM notifications').get().count, 0);
  } finally { db.close(); }
});

test('E02-C: notificacao apenas informativa mantem flash e lida', async () => {
  const { db, service } = fixture();
  try {
    const result = await service.openNotificationAsync(3, 1);
    assert.equal(result.redirectTo, '/geral');
    assert.equal(result.flash.type, 'info');
    assert.equal(db.prepare('SELECT is_read FROM notifications WHERE id=3').get().is_read, 1);
  } finally { db.close(); }
});

test('E02-C: falha de consulta rejeita sem gerar escrita', async () => {
  const { db, service } = fixture();
  db.close();
  await assert.rejects(service.openNotificationAsync(1, 1));
});

test('E02-C: consumidor sincrono antigo permanece valido', () => {
  const { db, service } = fixture();
  try {
    assert.equal(service.openNotification(1, 1).redirectTo, '/people');
    assert.equal(db.prepare('SELECT is_read FROM notifications WHERE id=1').get().is_read, 1);
  } finally { db.close(); }
});

test('E02-C: controlador Express 4 aguarda Promise e trata rejeicao', async () => {
  const calls = [];
  const controller = createNotificationsController({
    service: { openNotificationAsync: async () => { throw new Error('simulacao'); } },
    setFlash: () => { throw new Error('nao deve flash'); }
  });
  const req = { params: { id: '1' }, user: { id: 1 } };
  const res = { headersSent: false, redirect(path) { calls.push(path); return this; } };
  const log = console.error;
  try {
    console.error = () => {};
    await controller.openNotification(req, res);
    assert.deepEqual(calls, ['/geral']);
    res.headersSent = true;
    await controller.openNotification(req, res);
    assert.deepEqual(calls, ['/geral']);
  } finally { console.error = log; }
});

test('E02-C: guarda recusa transacoes async do adaptador SQLite', () => {
  const { db, repository } = fixture();
  try {
    const persistence = createPersistence({ connection: db });
    assert.equal(persistence.capabilities.asyncTransactions, false);
    assert.equal(persistence.withTransaction, undefined);
    assert.throws(() => requireAsyncTransactionSupport(persistence), err => {
      assert.equal(err.code, 'ACERTTAPAY_ASYNC_TRANSACTION_UNAVAILABLE');
      return true;
    });
    assert.equal(typeof repository.getNotificationForUserAsync, 'function');
  } finally { db.close(); }
});

test('E02-C: guarda recusa capacidades falsas e permite contrato completo', async () => {
  assert.throws(() => requireAsyncTransactionSupport(null), TypeError);
  for (const dummy of [
    { capabilities: { asyncTransactions: true } },
    { withTransaction() {}, capabilities: { asyncTransactions: false } },
    { withTransaction: 1, capabilities: { asyncTransactions: true } }
  ]) {
    assert.throws(() => requireAsyncTransactionSupport(dummy), { code: 'ACERTTAPAY_ASYNC_TRANSACTION_UNAVAILABLE' });
  }
  const provider = {
    capabilities: { asyncTransactions: true },
    async withTransaction(work) { return work({ marker: 'owned-connection' }); }
  };
  const withTransaction = requireAsyncTransactionSupport(provider);
  assert.equal(await withTransaction(tx => tx.marker), 'owned-connection');
});

let BetterSqlite3;
try { BetterSqlite3 = require('better-sqlite3'); } catch (_) { /* driver so no host instalado */ }
test('E02-C: leitura por ID com better-sqlite3 nativo', {
  skip: BetterSqlite3 ? false : 'better-sqlite3 nativo nao instalado neste ambiente'
}, async () => {
  const db = new BetterSqlite3(':memory:');
  try {
    db.exec('CREATE TABLE notifications (id INTEGER PRIMARY KEY, user_id INTEGER, href TEXT)');
    db.prepare('INSERT INTO notifications(id,user_id,href) VALUES(?,?,?)').run(19, 2, '/people');
    const repo = createNotificationsRepository({ persistence: createPersistence({ connection: db }) });
    assert.equal((await repo.getNotificationForUserAsync(19, 2)).href, '/people');
    assert.equal(await repo.getNotificationForUserAsync(19, 3), null);
  } finally { db.close(); }
});
