'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createMariaDbLabGateway, BODY_LIMIT } = require('../../src/app/mariadbLabGateway');
const { createMariaDbLabRepository } = require('../../src/repositories/mariadbLab.repository');
const { readArgs, TABLES } = require('../../scripts/mariadb-m1-integrated-http');

const credentials = [
  { userId: 41, email: 'a@lab.invalid', password: 'a'.repeat(24) },
  { userId: 42, email: 'b@lab.invalid', password: 'b'.repeat(24) }
];
const db = { engine: 'mariadb', capabilities: { asyncInterface: true, asyncTransactions: true, nonBlockingIO: true },
  withTransaction: async work => work({}),
  queryOne: async () => ({ ok: 1 }), queryAll: async () => [], execute: async () => ({ changes: 1 }) };
const invalidDb = { ...db, engine: 'sqlite' };
function fakeServices({ onCall = () => {}, reject = false } = {}) {
  const cards = new Map([[41, []], [42, []]]);
  const finance = new Map();
  const purchases = new Map();
  let next = 9;
  return {
    cards: {
      async getCardsPageAsync(id) { onCall('cards', id); return { cards: cards.get(id) || [] }; },
      async saveCardAsync(id, body) { onCall('card-write', id); cards.get(id).push({ id: next++, name: body.name });
        return { redirectTo: '/cards', flash: { type: 'success' } }; },
      async toggleCardAsync(id, cid) { onCall('toggle', id); return { flash: { type: cid ? 'success' : 'error' } }; }
    },
    finance: {
      async saveOneoff(id, kind, body) { onCall('finance-write', id); finance.set(id, [...(finance.get(id) || []), { ...body, kind }]); return next++; },
      async createFixed(id) { onCall('fixed-write', id); return next++; },
      async monthView(id) { onCall('finance-read', id); return { summary: { receipts: { total: (finance.get(id) || []).length } } }; }
    },
    purchases: {
      async makeManual(id, body) { onCall('purchase-write', id); const txn = next++; purchases.set(txn, { user: id, ...body }); return { created_ids: [txn] }; },
      async inspect(id, txn) { onCall('purchase-read', id); const p = purchases.get(txn); return p && p.user === id ? { id: txn, description: p.description } : null; },
      async setAllocation(id, txn) { onCall('allocation-write', id); if (purchases.get(txn)?.user !== id) throw Error('LAB_NOT_FOUND'); return { affected_count: 1 }; }
    },
    shares: {
      async syncOne(id, txn, dest) { onCall('share', id); if (reject) throw Error('ACCESS_CREDENTIAL_SECRET_SHOULD_NOT_LEAK'); return { owner: id, txn, dest }; },
      async syncInstallments(id, txn, dest) { onCall('family-share', id); return { owner: id, txn, dest }; },
      async contest(id, projection) { onCall('contest', id); return { status: 'contested', projection }; },
      async respondContest(id, projection) { onCall('respond', id); return { status: 'contest_accepted', projection }; }
    },
    repository: {
      async ping() { return true; }, async notifications(id) { onCall('notify-read', id); return []; }
    }
  };
}
async function mount(t, options = {}) {
  const gateway = createMariaDbLabGateway({ persistence: db, credentials, ...options });
  const port = await gateway.listen(0);
  t.after(async () => gateway.close());
  const base = `http://127.0.0.1:${port}`;
  const request = async (method, pathname, token, body) => {
    const response = await fetch(base + pathname, { method, headers: {
      ...(token ? { authorization: 'Bearer ' + token } : {}),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: response.status, json: await response.json(), response };
  };
  const auth = async i => (await request('POST', '/lab/login', null, credentials[i])).json.token;
  return { gateway, request, auth, base };
}

test('M1: bloqueia SQLite, transacao simulada e credenciais nao sinteticas', () => {
  assert.throws(() => createMariaDbLabGateway({ persistence: invalidDb, credentials }), /MARIADB/);
  assert.throws(() => createMariaDbLabGateway({ persistence: { ...db, capabilities: {} }, credentials }), /TRANSACTION/);
  assert.throws(() => createMariaDbLabGateway({ persistence: db, credentials: [{ userId: 1, email: 'real@example.com', password: 'abc' }] }), /SYNTHETIC/);
  assert.throws(() => createMariaDbLabRepository({ persistence: invalidDb }), /MARIADB_ONLY/);
});

test('M1: HTTP real no loopback, login efemero, papeis e logout', async t => {
  const calls = [];
  const { request, auth, gateway } = await mount(t, { services: fakeServices({ onCall: (...x) => calls.push(x) }) });
  assert.equal(gateway.server.address().address, '127.0.0.1');
  const health = await request('GET', '/lab/health');
  assert.equal(health.status, 200); assert.equal(health.json.operationalApplication, false);
  assert.equal((await request('GET', '/lab/cards')).status, 401);
  assert.equal((await request('POST', '/lab/login', null, { email: credentials[0].email, password: 'wrong' })).status, 401);
  const a = await auth(0), b = await auth(1);
  assert.match(a, /^[a-f0-9]{64}$/); assert.notEqual(a, b);
  assert.equal((await request('POST', '/lab/cards', a, { name: 'teste' })).status, 200);
  assert.equal((await request('GET', '/lab/cards', a)).json.cards.length, 1);
  assert.equal((await request('GET', '/lab/cards', b)).json.cards.length, 0);
  const made = await request('POST', '/lab/purchases', a, { description: 'Compra A' });
  const tid = made.json.result.created_ids[0];
  assert.equal((await request('GET', `/lab/purchases/${tid}`, b)).status, 404);
  assert.equal((await request('GET', `/lab/purchases/${tid}`, a)).status, 200);
  assert.equal((await request('POST', `/lab/purchases/${tid}/allocations`, b, {})).status, 422);
  assert.equal((await request('POST', `/lab/purchases/${tid}/allocations`, a, {})).status, 200);
  assert.equal((await request('POST', '/lab/finance/receipt', a, { description: 'Salario' })).status, 201);
  assert.equal((await request('GET', '/lab/finance/month/2026/12', b)).json.summary.receipts.total, 0);
  assert.deepEqual(calls.filter(c => c[0] === 'finance-read'), [['finance-read', 42]]);
  assert.equal((await request('POST', '/lab/logout', a, {})).status, 200);
  assert.equal((await request('GET', '/lab/cards', a)).status, 401);
  assert.equal((await request('GET', '/lab/cards', b)).status, 200);
  assert.equal(health.response.headers.get('cache-control'), 'no-store');
});

test('M1: rotas de compra, rateio, financeiro e contestacao nao aceitam user_id do body', async t => {
  const calls = [];
  const { request, auth } = await mount(t, { services: fakeServices({ onCall: (...x) => calls.push(x) }) });
  const a = await auth(0);
  const all = [
    ['POST', '/lab/finance/variable', { user_id: 42, amount: '80,00' }],
    ['POST', '/lab/finance/fixed', { user_id: 42, amount: '80,00' }],
    ['POST', '/lab/purchases', { user_id: 42, description: 'Comp' }],
    ['POST', '/lab/share/one', { user_id: 42, txn_id: 1, recipient_user_id: 42 }],
    ['POST', '/lab/share/family', { user_id: 42, root_txn_id: 1, recipient_user_id: 42, scope: 'one' }],
    ['POST', '/lab/share/3/contest', { user_id: 42 }],
    ['POST', '/lab/share/3/respond', { user_id: 42, decision: 'accept' }]
  ];
  for (const [method, url, body] of all) assert.ok((await request(method, url, a, body)).status < 300, url);
  assert.ok(calls.every(c => c[1] === 41), JSON.stringify(calls));
});

test('M1: erro interno nao revela SQL/stack/segredos', async t => {
  const { request, auth } = await mount(t, { services: fakeServices({ reject: true }) });
  const a = await auth(0);
  const result = await request('POST', '/lab/share/one', a, { txn_id: 9, recipient_user_id: 42 });
  assert.equal(result.status, 500); assert.deepEqual(result.json, { error: 'LAB_OPERATION_REJECTED' });
  assert.doesNotMatch(JSON.stringify(result.json), /SECRET|SQL|password|stack/i);
});

test('M1: formato JSON, limite de tamanho, ID, metodos e rotas desconhecidas recusados', async t => {
  const { request, auth, base } = await mount(t, { services: fakeServices() });
  const a = await auth(0);
  assert.equal((await request('POST', '/lab/cards', a, ['not', 'object'])).status, 400);
  assert.equal((await request('POST', '/lab/cards', a, { description: 'a'.repeat(BODY_LIMIT + 1) })).status, 413);
  assert.equal((await request('POST', '/lab/purchases/001/allocations', a, {})).status, 400);
  assert.equal((await request('POST', '/lab/share/9007199254740993/contest', a, {})).status, 400);
  assert.equal((await request('GET', '/lab/does-not-exist', a)).status, 404);
  const res = await fetch(base + '/lab/cards', { method: 'DELETE', headers: { authorization: `Bearer ${a}` } });
  assert.equal(res.status, 405);
  assert.equal((await fetch(base + '/lab/cards', { method: 'POST', headers: { authorization: `Bearer ${a}`, 'content-type': 'text/plain' }, body: 'abc' })).status, 415);
});

test('M1: autenticao expira e bloqueia tentativa intensiva', async t => {
  let when = 100000;
  const { request, auth } = await mount(t, { services: fakeServices(), clock: () => when });
  const a = await auth(0);
  when += 15 * 60 * 1000;
  assert.equal((await request('GET', '/lab/cards', a)).status, 401);
  for (let i = 0; i < 10; i++) await request('POST', '/lab/login', null, { email: 'invalid@lab.invalid', password: 'wrong' });
  assert.equal((await request('POST', '/lab/login', null, credentials[0])).status, 401);
});

test('M1: serializa requisicoes concorrentes durante transacoes em sessao temporaria', async t => {
  let inflight = 0, maximum = 0;
  const services = fakeServices();
  services.repository.notifications = async () => {
    inflight++; maximum = Math.max(maximum, inflight);
    await new Promise(resolve => setTimeout(resolve, 18));
    inflight--; return [];
  };
  const { request, auth } = await mount(t, { services });
  const a = await auth(0);
  const responses = await Promise.all(Array.from({ length: 8 }, () => request('GET', '/lab/notifications', a)));
  assert.ok(responses.every(r => r.status === 200));
  assert.equal(maximum, 1);
});

test('M1: CLI protegido exige scratch, flags unicas e nao abre DB ao importar', () => {
  const env = { ACERTTAPAY_E05B_HOST: 'localhost', ACERTTAPAY_E05B_PORT: '3306',
    ACERTTAPAY_E05B_USER: 'fake', ACERTTAPAY_E05B_PASSWORD: 'fake', ACERTTAPAY_E05B_DATABASE: 'acerttapay_e04c_scratch' };
  for (const args of [[], ['--apply'], ['--serve-temp', '--port', '8080'], ['--execute'], ['--exercise-temp', 'accertapay_lab']]) {
    assert.throws(() => readArgs(args, env));
  }
  for (const arg of ['--check', '--exercise-temp', '--serve-temp']) {
    assert.equal(readArgs([arg], env).mode, arg);
  }
  assert.throws(() => readArgs(['--check'], { ...env, ACERTTAPAY_E05B_DATABASE: 'acerttapay_lab' }), /SCRATCH/);
  assert.equal(TABLES.length, 34);
  assert.equal(new Set(TABLES).size, 34);
});

test('M1: fonte lab nao altera bootstrap, nem aceita DDL persistente ou SQLite operacional', () => {
  const script = fs.readFileSync(require.resolve('../../scripts/mariadb-m1-integrated-http'), 'utf8');
  const source = fs.readFileSync(require.resolve('../../src/app/mariadbLabGateway'), 'utf8');
  const engine = fs.readFileSync(require.resolve('../../src/persistence/engine'), 'utf8');
  assert.match(engine, /SQLITE_ENGINE/);
  assert.match(script, /CREATE TEMPORARY TABLE/);
  assert.match(script, /DROP TEMPORARY TABLE/);
  assert.doesNotMatch(script, /DROP DATABASE|TRUNCATE TABLE|CREATE TABLE(?!\s*`)/i);
  assert.doesNotMatch(script, /require\(['"]\.\.\/src\/db['"]\)|ACERTTAPAY_DB_ENGINE\s*=/);
  assert.doesNotMatch(source, /require\([^)]*server\.runtime|require\([^)]*better-sqlite3/);
});

test('M1: erro SQL no gateway chega apenas ao observador interno com codigo permitido', async t => {
  const leaked = new Error('SECRET senha=topsecret SELECT * FROM users');
  leaked.code = 'ER_PARSE_ERROR'; leaked.errno = 1064;
  const observed = [];
  const services = fakeServices();
  services.shares.syncOne = async () => { throw leaked; };
  const { request, auth } = await mount(t, { services,
    onInternalFailure: info => observed.push(info) });
  const a = await auth(0);
  const failure = await request('POST', '/lab/share/one', a, { txn_id: 9, recipient_user_id: 42 });
  assert.deepEqual(failure.json, { error: 'LAB_OPERATION_REJECTED' });
  assert.equal(failure.status, 500);
  assert.deepEqual(observed, [{ status: 500, driverCode: 'ER_PARSE_ERROR', driverErrno: 1064 }]);
  assert.doesNotMatch(JSON.stringify(observed), /SECRET|topsecret|SELECT|users|senha/);
});

test('M1: erro JS expõe apenas classe fixa ao observador, nunca mensagem ou dados', async t => {
  const observed = [];
  const services = fakeServices();
  services.shares.contest = async () => { throw new TypeError('SQL secret=SECRET user@example.invalid'); };
  const { request, auth } = await mount(t, { services,
    onInternalFailure: info => observed.push(info) });
  const token = await auth(1);
  const result = await request('POST','/lab/share/7/contest',token,{});
  assert.equal(result.status,500);
  assert.deepEqual(result.json,{error:'LAB_OPERATION_REJECTED'});
  assert.deepEqual(observed,[{ status:500,runtimeErrorKind:'type' }]);
  assert.doesNotMatch(JSON.stringify(observed), /SECRET|user@|SQL|stack|password/i);
});

// A sanitized source fingerprint helps investigate a real scratch TypeError
// without printing full stacks, paths, SQL, credentials or private values.
test('M1: observador de erro JS informa apenas modulo/linha revisados', async t => {
  const observed = [];
  const services = fakeServices();
  const error = new TypeError('SECRET SELECT credential=private_data');
  error.stack = `TypeError: SECRET SELECT credential=private_data\n    at Math.min (<anonymous>)\n    at Object.activeFriend (/opt/cartoes-jp-app/src/repositories/purchaseSharingAsync.repository.js:48:128)\n    at /private/secret.js:44:2`;
  services.shares.contest = async () => { throw error; };
  const { request, auth } = await mount(t, { services,
    onInternalFailure: info => observed.push(info) });
  const token = await auth(1);
  const answer = await request('POST','/lab/share/7/contest',token,{});
  assert.equal(answer.status,500);
  assert.deepEqual(answer.json,{error:'LAB_OPERATION_REJECTED'});
  assert.deepEqual(observed,[{status:500,runtimeErrorKind:'type',
    runtimeModule:'sharing_repository',runtimeLine:48}]);
  assert.doesNotMatch(JSON.stringify(observed), /SECRET|credential|SELECT|private|\/opt\/|stack/);
});
