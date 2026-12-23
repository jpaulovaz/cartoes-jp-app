'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createPersistence } = require('../../src/persistence');
const { createNotificationsRepository } = require('../../src/repositories/notifications.repository');
const { createNotificationsService } = require('../../src/services/notifications.service');
const { createNotificationsController } = require('../../src/controllers/notifications.controller');

function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE notifications (
    id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, href TEXT,
    type TEXT, is_read INTEGER NOT NULL DEFAULT 0, read_at TEXT
  )`);
  const insert = db.prepare('INSERT INTO notifications (id, user_id, href, type) VALUES (?,?,?,?)');
  insert.run(10, 1, '/people', 'friendship_update');
  insert.run(11, 2, '/month/2026/12', 'purchase');
  insert.run(12, 1, '/geral', 'info');
  const reads = [];
  const repository = createNotificationsRepository({
    persistence: createPersistence({ connection: db }),
    getNotificationForUser: (id, userId) => db.prepare(
      'SELECT * FROM notifications WHERE id = ? AND user_id = ? LIMIT 1'
    ).get(id, userId),
    markNotificationAsRead: (id, userId) => {
      reads.push([id, userId]);
      return db.prepare(
        'UPDATE notifications SET is_read=1, read_at=? WHERE id=? AND user_id=? AND is_read=0'
      ).run('2026-12-23', id, userId);
    },
    resolveNotificationDestination: (notification, userId) => ({
      href: notification.user_id === userId && notification.type !== 'info' ? notification.href : null
    })
  });
  return { db, reads, repository, service: createNotificationsService({ repository }) };
}

function mockResponse() {
  return {
    headersSent: false,
    writableEnded: false,
    redirects: [],
    redirect(url) {
      assert.equal(this.headersSent, false, 'response should be sent only once');
      this.redirects.push(url);
      this.headersSent = true;
      return this;
    }
  };
}

test('E03-A: POST marca a notificacao do usuario por consulta async sem sair da tela', async () => {
  const { db, service, reads } = fixture();
  const flashes = [];
  const controller = createNotificationsController({
    service,
    setFlash: (_req, type, message) => flashes.push({ type, message }),
    redirectBackOr: () => '/month/2026/12'
  });
  try {
    const res = mockResponse();
    await controller.readNotification({ params: { id: '10' }, user: { id: 1 } }, res);
    assert.deepEqual(res.redirects, ['/month/2026/12']);
    assert.deepEqual(flashes, []);
    assert.equal(db.prepare('SELECT is_read FROM notifications WHERE id=10').get().is_read, 1);
    assert.equal(db.prepare('SELECT is_read FROM notifications WHERE id=11').get().is_read, 0);
    assert.deepEqual(reads, [[10, 1]]);
  } finally { db.close(); }
});

test('E03-A: selecao por ID continua respeitando user_id sem marcar avisos de terceiros', async () => {
  const { db, service, reads } = fixture();
  try {
    const result = await service.readNotificationAsync(11, 1);
    assert.equal(result.redirectTo, '/geral');
    assert.equal(result.flash.type, 'error');
    assert.match(result.flash.message, /encontrado/);
    assert.equal(db.prepare('SELECT is_read FROM notifications WHERE id=11').get().is_read, 0);
    assert.deepEqual(reads, []);
  } finally { db.close(); }
});

test('E03-A: ID invalido nao consulta o banco e nao grava dados', async () => {
  const { db, service, reads } = fixture();
  try {
    for (const id of [null, 0, -1, 1.2, NaN, Number.MAX_SAFE_INTEGER + 1]) {
      const result = await service.readNotificationAsync(id, 1);
      assert.equal(result.redirectTo, '/geral');
      assert.equal(result.flash.type, 'error');
    }
    assert.equal(db.prepare('SELECT SUM(is_read) AS total FROM notifications').get().total, 0);
    assert.deepEqual(reads, []);
  } finally { db.close(); }
});

test('E03-A: aviso inexistente nao recebe marcacao de lido', async () => {
  const { db, service, reads } = fixture();
  try {
    const result = await service.readNotificationAsync(9999, 1);
    assert.equal(result.redirectTo, '/geral');
    assert.equal(result.flash.type, 'error');
    assert.deepEqual(reads, []);
  } finally { db.close(); }
});

test('E03-A: informativo marcado como lido sem fazer navegacao de acao', async () => {
  const { db, service } = fixture();
  try {
    const result = await service.readNotificationAsync(12, 1);
    assert.equal(result.hasAction, false);
    assert.equal(result.redirectTo, '/geral');
    assert.equal(result.flash, undefined);
    assert.equal(db.prepare('SELECT is_read FROM notifications WHERE id=12').get().is_read, 1);
  } finally { db.close(); }
});

test('E03-A: abertura GET preserva flash de informativo e destino valido', async () => {
  const { db, service } = fixture();
  try {
    assert.deepEqual(await service.openNotificationAsync(10, 1), { redirectTo: '/people' });
    const result = await service.openNotificationAsync(12, 1);
    assert.equal(result.redirectTo, '/geral');
    assert.equal(result.flash.type, 'info');
    assert.equal(db.prepare('SELECT is_read FROM notifications WHERE id=12').get().is_read, 1);
  } finally { db.close(); }
});

test('E03-A: consulta rejeitada nao marca nenhum registro', async () => {
  const { db, service, reads } = fixture();
  db.close();
  await assert.rejects(service.readNotificationAsync(10, 1));
  assert.deepEqual(reads, []);
});

test('E03-A: controller aguarda Promise antes de redirecionar POST', async () => {
  let release;
  let started = false;
  const wait = new Promise(resolve => { release = resolve; });
  const controller = createNotificationsController({
    service: {
      async readNotificationAsync() { started = true; await wait; return { redirectTo: '/people' }; },
      readNotification() { throw new Error('sync path must not run'); }
    },
    redirectBackOr: () => '/month/2026/12',
    setFlash: () => {}
  });
  const res = mockResponse();
  const task = controller.readNotification({ params: { id: '10' }, user: { id: 1 } }, res);
  assert.equal(started, true);
  assert.deepEqual(res.redirects, []);
  release();
  await task;
  assert.deepEqual(res.redirects, ['/month/2026/12']);
});

test('E03-A: POST com retorno de erro ainda preserva flash e a pagina atual', async () => {
  const { db, service } = fixture();
  const flashes = [];
  const controller = createNotificationsController({
    service,
    setFlash: (_req, type, message) => flashes.push([type, message]),
    redirectBackOr: () => '/geral'
  });
  try {
    const res = mockResponse();
    await controller.readNotification({ params: { id: '11' }, user: { id: 1 } }, res);
    assert.deepEqual(res.redirects, ['/geral']);
    assert.equal(flashes.length, 1);
    assert.equal(flashes[0][0], 'error');
    assert.equal(db.prepare('SELECT is_read FROM notifications WHERE id=11').get().is_read, 0);
  } finally { db.close(); }
});

test('E03-A: rejeicao no POST e absorvida em Express 4 com fail closed', async () => {
  const controller = createNotificationsController({
    service: { async readNotificationAsync() { throw new Error('simulated SQL rejection'); } },
    redirectBackOr: () => '/month/2026/12',
    setFlash: () => { throw new Error('flash should not run'); }
  });
  const res = mockResponse();
  const prior = console.error;
  let errors = 0;
  try {
    console.error = () => { errors++; };
    await controller.readNotification({ params: { id: '10' }, user: { id: 1 } }, res);
  } finally { console.error = prior; }
  assert.equal(errors, 1);
  assert.deepEqual(res.redirects, ['/geral']);
});

test('E03-A: se os headers ja sairam, rejeicao nao causa segundo redirect', async () => {
  const controller = createNotificationsController({
    service: { async readNotificationAsync() { throw new Error('simulated SQL rejection'); } },
    redirectBackOr: () => '/geral',
    setFlash: () => { throw new Error('flash should not run'); }
  });
  const res = mockResponse();
  res.headersSent = true;
  const original = console.error;
  try {
    console.error = () => {};
    await controller.readNotification({ params: { id: '10' }, user: { id: 1 } }, res);
  } finally { console.error = original; }
  assert.deepEqual(res.redirects, []);
});

test('E03-A: resposta concluida durante a espera tambem nao redireciona', async () => {
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  const controller = createNotificationsController({
    service: { async openNotificationAsync() { await wait; return { redirectTo: '/people' }; } },
    setFlash: () => { throw new Error('flash should not run'); }
  });
  const res = mockResponse();
  const task = controller.openNotification({ params: { id: '10' }, user: { id: 1 } }, res);
  res.writableEnded = true;
  release();
  await task;
  assert.deepEqual(res.redirects, []);
});

test('E03-A: consumers antigos conservam metodo sincrono e async funciona sem adaptador', async () => {
  const { db, repository, service } = fixture();
  try {
    const oldRepository = createNotificationsRepository({
      getNotificationForUser: repository.getNotificationForUser,
      markNotificationAsRead: repository.markNotificationAsRead,
      resolveNotificationDestination: repository.resolveNotificationDestination
    });
    const oldService = createNotificationsService({ repository: oldRepository });
    assert.equal(typeof oldService.readNotification, 'function');
    assert.equal(typeof oldService.readNotificationAsync, 'function');
    const result = await oldService.readNotificationAsync(10, 1);
    assert.equal(result.hasAction, true);
    assert.equal(result.redirectTo, '/people');
    assert.equal(db.prepare('SELECT is_read FROM notifications WHERE id=10').get().is_read, 1);
    assert.deepEqual(oldService.openNotification(11, 1).flash.type, 'error');
    assert.equal(service.readNotification(10, 1).redirectTo, '/people');
  } finally { db.close(); }
});

test('E03-A: rotas preservam autenticacao e POST exclusivo de leitura', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../src/routes/notifications.routes.js'), 'utf8');
  assert.match(source, /router\.post\('\/notifications\/:id\/read', deps\.ensureAuthenticated, controller\.readNotification\)/);
  assert.doesNotMatch(source, /router\.get\('\/notifications\/:id\/read'/);
});

let BetterSqlite3;
try { BetterSqlite3 = require('better-sqlite3'); } catch (_) { /* driver nativo no Odroid */ }

test('E03-A: POST usa SELECT async com better-sqlite3 nativo', {
  skip: BetterSqlite3 ? false : 'better-sqlite3 nativo indisponivel neste ambiente'
}, async () => {
  const db = new BetterSqlite3(':memory:');
  try {
    db.exec('CREATE TABLE notifications(id INTEGER PRIMARY KEY,user_id INTEGER,href TEXT,is_read INTEGER DEFAULT 0)');
    db.prepare('INSERT INTO notifications(id,user_id,href) VALUES (?,?,?)').run(5, 1, '/people');
    const repository = createNotificationsRepository({
      persistence: createPersistence({ connection: db }),
      getNotificationForUser: (id, userId) => db.prepare('SELECT * FROM notifications WHERE id=? AND user_id=?').get(id, userId),
      markNotificationAsRead: (id, userId) => db.prepare('UPDATE notifications SET is_read=1 WHERE id=? AND user_id=?').run(id, userId),
      resolveNotificationDestination: (row) => ({ href: row.href })
    });
    const service = createNotificationsService({ repository });
    assert.equal((await service.readNotificationAsync(5, 1)).hasAction, true);
    assert.equal(db.prepare('SELECT is_read FROM notifications WHERE id=5').get().is_read, 1);
  } finally { db.close(); }
});
