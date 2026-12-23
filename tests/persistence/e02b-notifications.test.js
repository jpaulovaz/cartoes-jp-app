'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { createPersistence } = require('../../src/persistence');
const { createNotificationsRepository } = require('../../src/repositories/notifications.repository');
const { createNotificationsService } = require('../../src/services/notifications.service');
const { createNotificationsController } = require('../../src/controllers/notifications.controller');

function createFixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE notifications (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL,
    href TEXT,
    type TEXT,
    is_read INTEGER NOT NULL DEFAULT 0,
    read_at TEXT
  )`);
  db.prepare('INSERT INTO notifications(id, user_id, href, type) VALUES (1, 1, ?, ?)')
    .run('/people', 'friendship_update');
  db.prepare('INSERT INTO notifications(id, user_id, href, type) VALUES (2, 2, ?, ?)')
    .run('/people', 'friendship_update');
  db.prepare('INSERT INTO notifications(id, user_id, href, type) VALUES (3, 1, ?, ?)')
    .run('/people', 'friendship_update');
  const persistence = createPersistence({ connection: db });
  const repository = createNotificationsRepository({
    persistence,
    getNotificationByHrefForUser: (href, userId) => db.prepare(
      'SELECT * FROM notifications WHERE href=? AND user_id=? ORDER BY id DESC LIMIT 1'
    ).get(href, userId),
    getNotificationForUser: (id, userId) => db.prepare(
      'SELECT * FROM notifications WHERE id=? AND user_id=? LIMIT 1'
    ).get(id, userId),
    markNotificationAsRead: (id, userId) => db.prepare(
      'UPDATE notifications SET is_read=1, read_at=? WHERE id=? AND user_id=?'
    ).run('2026-12-23', id, userId),
    resolveNotificationDestination: (notification, userId) => ({
      href: Number(notification.user_id) === Number(userId) ? notification.href : null
    })
  });
  return { db, repository, service: createNotificationsService({ repository }) };
}

test('E02-B: repository REAL consulta notificacoes com escopo de usuario e ordena mais recente', async () => {
  const { db, repository } = createFixture();
  try {
    const a = await repository.getNotificationByHrefForUserAsync('/people', 1);
    assert.equal(a.id, 3);
    assert.equal(a.user_id, 1);
    const b = await repository.getNotificationByHrefForUserAsync('/people', 2);
    assert.equal(b.id, 2);
    assert.equal(b.user_id, 2);
    assert.equal(await repository.getNotificationByHrefForUserAsync('/people', 3), null);
    assert.equal(await repository.getNotificationByHrefForUserAsync('/settings', 1), null);
    assert.equal(db.prepare('SELECT SUM(is_read) AS n FROM notifications').get().n, 0);
  } finally { db.close(); }
});

test('E02-B: leitura assíncrona no endpoint legado mantém marcação de lido e destino', async () => {
  const { db, service } = createFixture();
  try {
    assert.equal((await service.openLegacyNotificationAsync(1, '/people')).redirectTo, '/people');
    assert.equal(db.prepare('SELECT is_read FROM notifications WHERE id=3').get().is_read, 1);
    assert.equal(db.prepare('SELECT is_read FROM notifications WHERE id=2').get().is_read, 0);
    assert.equal((await service.openLegacyNotificationAsync(2, '/people')).redirectTo, '/people');
    assert.equal(db.prepare('SELECT is_read FROM notifications WHERE id=2').get().is_read, 1);
  } finally { db.close(); }
});

test('E02-B: destino desconhecido permanece restrito a links internos permitidos', async () => {
  const { db, service } = createFixture();
  try {
    assert.equal((await service.openLegacyNotificationAsync(1, '/geral')).redirectTo, '/geral');
    for (const input of ['//externo.com', '/\\admin', '/admin', 'http://externo.com', '/people\nX-Foo: hack', '/month/invalid', '/people'.repeat(75)]) {
      assert.equal((await service.openLegacyNotificationAsync(1, input)).redirectTo, '/geral');
    }
    assert.equal(db.prepare('SELECT SUM(is_read) AS n FROM notifications').get().n, 0);
  } finally { db.close(); }
});

test('E02-B: consulta inexistente não altera o estado das notificações', async () => {
  const { db, service } = createFixture();
  try {
    assert.equal((await service.openLegacyNotificationAsync(7, '/people')).redirectTo, '/people');
    assert.equal(db.prepare('SELECT SUM(is_read) AS n FROM notifications').get().n, 0);
  } finally { db.close(); }
});

test('E02-B: erros do adaptador são propagados pela service sem gravar dados', async () => {
  const { db, service } = createFixture();
  db.close();
  await assert.rejects(service.openLegacyNotificationAsync(1, '/people'));
});

test('E02-B: controller trata rejeição async em Express 4 e bloqueia destino', async () => {
  const controller = createNotificationsController({
    service: { async openLegacyNotificationAsync() { throw new Error('Falha de teste'); } },
    setFlash() { throw new Error('nao deve gerar flash'); },
    redirectBackOr() { return '/geral'; }
  });
  const res = { headersSent: false, redirect(destination) { this.destination = destination; return this; } };
  const original = console.error;
  const errors = [];
  try {
    console.error = (...args) => errors.push(args);
    await controller.openLegacyNotification({ user: { id: 1 }, query: { target: '/people' } }, res);
    assert.equal(res.destination, '/geral');
    assert.equal(errors.length, 1);
  } finally { console.error = original; }
});

test('E02-B: consumidor sincrono anterior permanece disponível', () => {
  const { db, service } = createFixture();
  try {
    assert.equal(service.openLegacyNotification(1, '/people').redirectTo, '/people');
    assert.equal(db.prepare('SELECT is_read FROM notifications WHERE id=3').get().is_read, 1);
  } finally { db.close(); }
});

test('E02-B: repository pode ser instanciado sem adaptador e expõe API antiga', () => {
  const repo = createNotificationsRepository({ getNotificationByHrefForUser: () => null });
  assert.equal(repo.getNotificationByHrefForUser('/people', 1), null);
  assert.equal(repo.getNotificationByHrefForUserAsync, undefined);
});

let BetterSqlite3;
try { BetterSqlite3 = require('better-sqlite3'); } catch (_) { /* native driver only on installed host */ }

test('E02-B: consulta real por better-sqlite3 quando driver instalado', {
  skip: BetterSqlite3 ? false : 'better-sqlite3 nativo nao instalado neste ambiente'
}, async () => {
  const db = new BetterSqlite3(':memory:');
  try {
    db.exec('CREATE TABLE notifications (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, href TEXT)');
    db.prepare('INSERT INTO notifications(id,user_id,href) VALUES (?,?,?)').run(8, 2, '/people');
    const repo = createNotificationsRepository({ persistence: createPersistence({ connection: db }) });
    assert.equal((await repo.getNotificationByHrefForUserAsync('/people', 2)).id, 8);
    assert.equal(await repo.getNotificationByHrefForUserAsync('/people', 1), null);
  } finally { db.close(); }
});
