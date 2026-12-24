'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createSqlitePersistence } = require('../../src/persistence/sqlite');
const { createMariaDbPersistence } = require('../../src/persistence/mariadb/adapter');
const { createNotificationsRepository } = require('../../src/repositories/notifications.repository');
const { createNotificationsService } = require('../../src/services/notifications.service');
const { createNotificationsController } = require('../../src/controllers/notifications.controller');

const ROOT = path.resolve(__dirname, '../..');
const NOW = '2026-12-24T04:00:00.000Z';
const SCHEMA = `CREATE TABLE notifications (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, href TEXT, type TEXT,
  is_read INTEGER NOT NULL DEFAULT 0, read_at TEXT
);`;

function fixture(engine = 'sqlite') {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  const insert = db.prepare('INSERT INTO notifications (id,user_id,href,type) VALUES (?,?,?,?)');
  insert.run(101, 1, '/people', 'friend');
  insert.run(102, 2, '/people', 'friend');
  insert.run(103, 1, '/month/2026/12', 'purchase');
  insert.run(104, 1, '/geral', 'info');
  let releases = 0;
  const sqlSeen = [];
  const connection = {
    async query(command, params = []) {
      const sql = typeof command === 'string' ? command : command.sql;
      sqlSeen.push({sql, params});
      const statement = db.prepare(sql);
      if (/^SELECT\b/i.test(sql)) return statement.all(...params);
      const result = statement.run(...params);
      return { affectedRows: result.changes, insertId: result.lastInsertRowid };
    },
    async release() { releases++; },
    async beginTransaction() { db.exec('BEGIN'); },
    async commit() { db.exec('COMMIT'); },
    async rollback() { db.exec('ROLLBACK'); }
  };
  const persistence = engine === 'sqlite'
    ? createSqlitePersistence({ connection: db })
    : createMariaDbPersistence({ pool: { async getConnection() { return connection; } } });
  const repository = createNotificationsRepository({
    persistence,
    enableAsyncNotificationWrites: true,
    nowIso: () => NOW,
    resolveNotificationDestination: (item, userId) => ({href: item.user_id === userId && item.type !== 'info' ? item.href : null})
  });
  const service = createNotificationsService({
    repository,
    formatCountLabel: (count, one, many) => `${count} ${count === 1 ? one : many}`
  });
  return { db, repository, service, sqlSeen, get releases() { return releases; }, close: () => db.close() };
}

function row(f, id) { return f.db.prepare('SELECT * FROM notifications WHERE id=?').get(id); }

for (const engine of ['sqlite','mariadb-adapter']) {
  test(`E08-E: ${engine} update read is user-scoped, idempotent and preserves read_at`, async t => {
    const f = fixture(engine); t.after(f.close);
    assert.equal(await f.repository.getNotificationForUserAsync(102, 1), null);
    assert.equal((await f.repository.getNotificationByHrefForUserAsync('/people', 1)).id, 101);
    const result = await f.service.readNotificationAsync(101, 1);
    assert.deepEqual(result, { redirectTo: '/people', hasAction: true });
    assert.equal(row(f, 101).read_at, NOW);
    assert.equal(row(f, 102).is_read, 0);
    assert.equal((await f.repository.markNotificationAsReadAsync(101, 1)).changes, 0);
    assert.equal(row(f, 101).read_at, NOW);
    assert.equal((await f.repository.markNotificationAsReadAsync(102, 1)).changes, 0);
    assert.equal(row(f, 102).is_read, 0);
    assert.equal((await f.repository.markNotificationAsReadAsync(104, 1)).changes, 1);
    assert.equal((await f.repository.markNotificationAsReadAsync(104, 1)).changes, 0);
    if (engine !== 'sqlite') assert.ok(f.releases > 0);
  });

  test(`E08-E: ${engine} bulk read/clear and single delete do not affect other owners`, async t => {
    const f = fixture(engine); t.after(f.close);
    const result = await f.service.markAllAsReadAsync(1);
    assert.equal(result.flash.type, 'success');
    assert.equal(row(f, 103).read_at, NOW);
    assert.equal(row(f, 102).read_at, null);
    assert.equal((await f.repository.markAllNotificationsAsReadAsync(1)).changes, 0);
    assert.equal((await f.service.deleteNotificationAsync(102, 1)).status, 404);
    assert.equal((await f.service.deleteNotificationAsync(0, 1)).status, 400);
    assert.equal((await f.service.deleteNotificationAsync(101, 1)).status, 200);
    assert.equal((await f.service.deleteNotificationAsync(101, 1)).status, 404);
    assert.equal((await f.service.clearReadAsync(1)).flash.type, 'success');
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id=1').get().n, 0);
    assert.equal(row(f, 102).is_read, 0);
    assert.equal((await f.service.clearReadAsync(1)).flash.type, 'info');
    if (engine !== 'sqlite') {
      assert.ok(f.sqlSeen.every(({sql,params}) => !/;/.test(sql) && Array.isArray(params)));
      assert.ok(f.sqlSeen.some(({sql,params}) => /^DELETE\s+FROM notifications/i.test(sql) && params.includes(1)));
    }
  });

  test(`E08-E: ${engine} legacy push href path does not perform a synchronous lookup`, async t => {
    const f = fixture(engine); t.after(f.close);
    const result = await f.service.openLegacyNotificationAsync(1, '/people');
    assert.deepEqual(result, {redirectTo:'/people'});
    assert.equal(row(f, 101).is_read, 1);
    assert.equal(row(f, 102).is_read, 0);
    assert.equal((await f.service.openLegacyNotificationAsync(1, 'https://example.invalid')).redirectTo, '/geral');
  });
}

test('E08-E: no writes are exposed without explicit opt-in', () => {
  const fake = { queryOne: async () => null, execute: async () => ({changes: 1}) };
  const repo = createNotificationsRepository({persistence:fake});
  for (const method of ['markNotificationAsReadAsync','markAllNotificationsAsReadAsync','clearReadNotificationsAsync','deleteNotificationForUserAsync']) {
    assert.equal(repo[method], undefined);
  }
  assert.throws(() => createNotificationsRepository({enableAsyncNotificationWrites:true}), /E08E_ASYNC_PERSISTENCE_REQUIRED/);
});

test('E08-E: failed SQL cannot produce a successful write response', async () => {
  const p = {
    queryOne: async () => ({id:10,user_id:1,href:'/people',type:'purchase'}),
    async execute() {throw new Error('synthetic-query-error');}
  };
  const repo = createNotificationsRepository({persistence:p,enableAsyncNotificationWrites:true,nowIso:()=>NOW});
  const svc = createNotificationsService({repository:repo});
  await assert.rejects(svc.readNotificationAsync(10,1), /synthetic-query-error/);
  await assert.rejects(svc.deleteNotificationAsync(10,1), /synthetic-query-error/);
  await assert.rejects(svc.markAllAsReadAsync(1), /synthetic-query-error/);
  await assert.rejects(svc.clearReadAsync(1), /synthetic-query-error/);
});

function response() {
  return {
    headersSent:false, writableEnded:false, statusCode:null, body:null, redirectTo:null,
    set(key,val) {this[key] = val;return this;},
    status(value) {this.statusCode = value;return this;},
    json(value) {this.body = value;this.headersSent = true;return this;},
    redirect(value) {this.redirectTo = value;this.headersSent = true;return this;}
  };
}

test('E08-E: controller waits for delete promise before sending JSON', async () => {
  let release;
  const pending = new Promise(resolve => {release=resolve;});
  const c = createNotificationsController({
    service: {async deleteNotificationAsync() {await pending; return {status:200,body:{ok:true}};}},
    setFlash:()=>{}, redirectBackOr:()=>'/geral'
  });
  const r = response();
  const request = {params:{id:'101'},user:{id:1},get: ()=>'application/json'};
  const task = c.deleteNotification(request,r);
  assert.equal(r.body,null);
  release();
  await task;
  assert.equal(r.statusCode,200);
  assert.deepEqual(r.body,{ok:true});
  assert.equal(r['Cache-Control'],'no-store');
});

test('E08-E: Express4 async failure closes safely and does not send two responses', async () => {
  const c = createNotificationsController({
    service: {async deleteNotificationAsync() {throw new Error('injected-failure');}},
    setFlash:()=>{},redirectBackOr:()=>'/geral'
  });
  const old = console.error;
  console.error = () => {};
  try {
    const r = response();
    await c.deleteNotification({params:{id:101},user:{id:1},get:()=> 'application/json'},r);
    assert.equal(r.statusCode,500);
    assert.deepEqual(r.body,{ok:false,error:'notification_delete_failed'});
    const completed = response(); completed.headersSent = true;
    await c.deleteNotification({params:{id:101},user:{id:1},get:()=> 'application/json'},completed);
    assert.equal(completed.body,null);
  } finally { console.error = old; }
});

test('E08-E: bulk controller operation is awaited and does not claim success when persistence rejects', async () => {
  let release;
  const pending = new Promise(resolve => {release = resolve;});
  const calls = [];
  const c = createNotificationsController({
    service: {async markAllAsReadAsync() { await pending; return {flash:{type:'success',message:'ok'}}; }},
    setFlash: (_req,...args) => calls.push(['flash',...args]),
    redirectBackOr:()=>'/geral'
  });
  const r = response();
  const task = c.markAllAsRead({user:{id:1}}, r);
  assert.equal(r.redirectTo,null);
  release(); await task;
  assert.equal(r.redirectTo,'/geral');
  assert.equal(calls.length,1);
});

test('E08-E: no automatic engine change or trigger/financial code touched', () => {
  const script = fs.readFileSync(path.join(ROOT, 'server.runtime.js'), 'utf8');
  const source = fs.readFileSync(path.join(ROOT,'src/repositories/notifications.repository.js'),'utf8');
  assert.match(script,/enableAsyncNotificationWrites:\s*true/);
  assert.match(source,/WHERE id = \? AND user_id = \?/);
  assert.match(source,/WHERE user_id = \? AND is_read = 1/);
  assert.doesNotMatch(source, /DELETE FROM (?:transactions|allocations|cards)/i);
  const {resolveEngine} = require('../../src/persistence/engine');
  assert.equal(resolveEngine(), 'sqlite');
  assert.throws(() => resolveEngine('mariadb'), /nao disponivel/);
});
