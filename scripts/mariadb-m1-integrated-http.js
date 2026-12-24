#!/usr/bin/env node
'use strict';

// Marco 1 LAB ONLY. Contratos HTTP reais -> services reais -> adapter MariaDB
// -> tabelas TEMPORARY de uma conexao scratch, sem SQLite operacional.
// --check = SELECT apenas. --exercise-temp = jornada HTTP automatizada.
// --serve-temp = API temporaria, SOMENTE 127.0.0.1, ate Ctrl+C.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createScratchPool, assertScratchOptions, SCRATCH } = require('../src/persistence/mariadb/scratchPool');
const { createMariaDbPersistence } = require('../src/persistence/mariadb/adapter');
const { createMariaDbLabGateway } = require('../src/app/mariadbLabGateway');
const { readConfig: readScratch, verifySchema, singleLeasePool } = require('./mariadb-e05b-live-smoke');
const { checkScratchEmpty, single } = require('./mariadb-e08c-full-schema-live-rehearsal');
const { sessionIdentifier } = require('./mariadb-e05c-live-isolation');
const { TABLES: CARD_TABLES } = require('./mariadb-e08f-cards-parity');
const { TABLES: FINANCE_TABLES } = require('./mariadb-e08g-finance-control-parity');
const { TABLES: PURCHASE_TABLES } = require('./mariadb-e08h-purchase-ledger-parity');
const { TABLES: SHARING_TABLES } = require('./mariadb-e08i-sharing-parity');

const TABLES = Object.freeze([...new Set([
  ...CARD_TABLES, ...FINANCE_TABLES, ...PURCHASE_TABLES, ...SHARING_TABLES
])]);
const LOCK = 'acerttapay:m1:http:temporary:scratch';
const TEMPLATE_PREFIX = 'm1_template_';
const SAFE_IDENTIFIER = /^[a-z][a-z0-9_]{0,63}$/;
const q = table => {
  if (!TABLES.includes(table) || !SAFE_IDENTIFIER.test(table)) throw new Error('LAB_TABLE_NOT_ALLOWLISTED');
  return '`' + table + '`';
};
function templateQ(table) {
  q(table);
  const template = TEMPLATE_PREFIX + table;
  if (!SAFE_IDENTIFIER.test(template)) throw new Error('LAB_TEMPLATE_IDENTIFIER_INVALID');
  return '`' + template + '`';
}
function validateTemporaryTables() {
  if (TABLES.length !== 34 || new Set(TABLES).size !== TABLES.length) {
    throw new Error('M1_TEMP_TABLE_SET_CHANGED');
  }
  for (const table of TABLES) { q(table); templateQ(table); }
  return TABLES.length;
}

// MariaDB/MySQL can reject CREATE TEMPORARY TABLE t LIKE t with duplicate
// source/destination alias. Clone the PERMANENT source to a uniquely named
// session-only template, then clone it to the same-named TEMPORARY shadow.
// Both DDL statements contain TEMPORARY, and only the fixed SCRATCH schema is
// ever allowed as a source. The template is removed immediately afterwards.
async function createTemporaryShadows(lease, { created, templates, onTable = () => {} } = {}) {
  if (!Array.isArray(created) || !Array.isArray(templates)) throw new Error('M1_TEMP_JOURNAL_REQUIRED');
  validateTemporaryTables();
  for (const table of TABLES) {
    onTable(table);
    await lease.query(`CREATE TEMPORARY TABLE ${templateQ(table)} LIKE \`${SCRATCH}\`.${q(table)}`);
    templates.push(table);
    await lease.query(`CREATE TEMPORARY TABLE ${q(table)} LIKE ${templateQ(table)}`);
    created.push(table);
    await lease.query(`DROP TEMPORARY TABLE ${templateQ(table)}`);
    templates.pop();
  }
}

async function dropTemporaryShadows(lease, created, templates) {
  let error;
  for (const table of [...created].reverse()) {
    try { await lease.query(`DROP TEMPORARY TABLE IF EXISTS ${q(table)}`); }
    catch (e) { error ||= e; }
  }
  for (const table of [...templates].reverse()) {
    try { await lease.query(`DROP TEMPORARY TABLE IF EXISTS ${templateQ(table)}`); }
    catch (e) { error ||= e; }
  }
  if (error) throw new Error('M1_TEMP_CLEANUP_FAILED', { cause: error });
}

// This is intentionally the ONLY diagnostic shown for driver errors. Never
// expose err.message, SQL text, parameters, connection options or credentials.
function summarizeFailure(error) {
  const result = { stage: error?.m1Stage || 'unknown' };
  if (Number.isSafeInteger(error?.m1HttpStatus) && error.m1HttpStatus >= 200 && error.m1HttpStatus <= 599)
    result.httpStatus = error.m1HttpStatus;
  const diagnostic = error?.m1InternalFailure;
  if (diagnostic && typeof diagnostic === 'object') {
    if (['type','range','syntax'].includes(diagnostic.runtimeErrorKind))
      result.runtimeErrorKind = diagnostic.runtimeErrorKind;
    if (result.runtimeErrorKind &&
      ['sharing_repository','sharing_service'].includes(diagnostic.runtimeModule) &&
      Number.isSafeInteger(diagnostic.runtimeLine) && diagnostic.runtimeLine > 0 && diagnostic.runtimeLine <= 10000) {
      result.runtimeModule = diagnostic.runtimeModule;
      result.runtimeLine = diagnostic.runtimeLine;
    }
    if (/^ER_[A-Z0-9_]{2,60}$/.test(diagnostic.driverCode || '')) result.driverCode = diagnostic.driverCode;
    if (Number.isSafeInteger(diagnostic.driverErrno) && diagnostic.driverErrno > 0 && diagnostic.driverErrno <= 65535)
      result.driverErrno = diagnostic.driverErrno;
    if (/^(?:LAB|SHARING|FINANCE|PURCHASE|CARDS)_[A-Z0-9_]{2,85}$/.test(diagnostic.businessCode || ''))
      result.businessCode = diagnostic.businessCode;
  }
  if (TABLES.includes(error?.m1Table)) result.table = error.m1Table;
  if (Number.isSafeInteger(error?.m1HttpStep) && error.m1HttpStep > 0) result.httpStep = error.m1HttpStep;
  if (/^(health|login|logout|cards|finance|purchases|share|notifications)$/.test(error?.m1HttpArea || ''))
    result.httpArea = error.m1HttpArea;
  let original = error;
  for (let i = 0; i < 5 && original; i++, original = original.cause) {
    const code = String(original.code || '');
    if (/^ER_[A-Z0-9_]{2,60}$/.test(code)) result.driverCode = code;
    const errno = original.errno;
    if (Number.isSafeInteger(errno) && errno > 0 && errno <= 65535) result.driverErrno = errno;
    if (!result.errorCode) {
      const tag = [code, String(original.message || '')].find(v => /^(?:M1|LAB)_[A-Z0-9_]{2,70}$/.test(v));
      if (tag) result.errorCode = tag;
    }
  }
  result.errorCode ||= 'M1_UNEXPECTED_FAILURE';
  return result;
}

function readArgs(args = process.argv.slice(2), env = process.env) {
  if (args.length !== 1 || !['--check', '--exercise-temp', '--serve-temp'].includes(args[0])) {
    throw new Error('M1_USAGE');
  }
  const { config } = readScratch(env, ['--check']);
  assertScratchOptions(config);
  return { config, mode: args[0] };
}

function makeCredentials() {
  return [
    { userId: 41, email: 'titular@acerttapay-lab.invalid', password: crypto.randomBytes(28).toString('base64url') },
    { userId: 42, email: 'destinatario@acerttapay-lab.invalid', password: crypto.randomBytes(28).toString('base64url') }
  ];
}

async function seedSynthetic(db) {
  const stamp = '2026-12-24T00:00:00.000Z';
  for (const [id, label] of [[41, 'Titular de teste'], [42, 'Destinatario de teste']]) {
    await db.execute('INSERT INTO users(id,email,name,created_at) VALUES(?,?,?,?)',
      [id, `${id}@example.invalid`, label, stamp]);
  }
  await db.execute(`INSERT INTO cards(id,user_id,name,due_day,close_day,holiday_scope,brand,last4,created_at)
    VALUES(401,41,'Cartao Laboratorio',20,10,'BR','visa','1001',?)`, [stamp]);
  for (const [id, uid, self] of [[51, 41, 1], [52, 41, 0], [53, 42, 1], [54, 41, 0]]) {
    await db.execute(`INSERT INTO people(id,user_id,name,active,is_owner,profile_kind,status,created_at)
      VALUES(?,?,?,1,?,?,'active',?)`,
      [id, uid, `Pessoa ficticia ${id}`, self, self ? 'self' : 'contact', stamp]);
  }
  await db.execute(`INSERT INTO friendships(user_low_id,user_high_id,status,created_at,updated_at)
    VALUES(41,42,'active',?,?)`, [stamp, stamp]);
  await db.execute(`INSERT INTO person_app_links(owner_user_id,person_id,linked_user_id,created_at,updated_at)
    VALUES(41,52,42,?,?)`, [stamp, stamp]);
  await db.execute("INSERT INTO app_settings(`key`,`value`,updated_at) VALUES('purchase_sharing_effective_from',?,?)",
    ['2026-01-01T00:00:00.000Z', stamp]);
  await db.execute(`INSERT INTO purchase_categories
    (id,user_id,name,normalized_name,kind,active,sort_order,created_at,updated_at)
    VALUES(71,41,'Pessoal','pessoal','custom',1,1,?,?)`, [stamp, stamp]);
  // Existe uma compra inventada com rateio já autorizado para uma pessoa
  // vinculada. O serviço E08-H NAO permite converter rateio local em vínculo
  // compartilhado de forma silenciosa; a integração desse fluxo ainda falta.
  await db.execute(`INSERT INTO transactions
    (id,user_id,card_id,txn_date,description,amount_cents,due_month,due_year,purchase_category_id,created_at)
    VALUES(501,41,401,'2026-12-09','Compra compartilhavel inventada',10001,12,2026,71,?)`, [stamp]);
  for (const [personId, cents] of [[51, 5001], [52, 5000]]) {
    await db.execute(`INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at)
      VALUES(41,501,?,?,?)`, [personId, cents, stamp]);
  }
  // Familia distinta de 3 parcelas inventadas, para exercitar o escopo
  // E08-J seguindo a parcela intermediaria sem ampliar meses anteriores.
  for (const [i, amount, external] of [[0, 10001, 5002], [1, 10001, 5002], [2, 10005, 5003]]) {
    const txn = 601 + i;
    await db.execute(`INSERT INTO transactions
      (id,user_id,card_id,txn_date,description,amount_cents,due_month,due_year,
      parent_txn_id,purchase_category_id,created_at)
      VALUES(?,41,401,'2026-12-09',?,?,?,2027,?,71,?)`,
      [txn, `Compra de familia ficticia (${String(i + 1).padStart(2, '0')}/03)`,
        amount, i + 1, i === 0 ? null : 601, stamp]);
    for (const [personId, cents] of [[51, amount - external], [52, external]]) {
      await db.execute(`INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at)
        VALUES(41,?,?,?,?)`, [txn, personId, cents, stamp]);
    }
  }
}

async function httpJourney(base, credentials, { fetchFn = globalThis.fetch,
  onStep = () => {}, onResponse = () => {} } = {}) {
  if (typeof fetchFn !== 'function') throw new Error('LAB_FETCH_REQUIRED');
  let httpSteps = 0;
  async function request(method, path, token, body) {
    httpSteps++;
    const area = (path.match(/^\/lab\/(health|login|logout|cards|finance|purchases|share|notifications)(?:\/|$)/) || [,'unknown'])[1];
    onStep(httpSteps, area);
    const response = await fetchFn(base + path, {
      method,
      headers: {
        ...(token ? { authorization: 'Bearer ' + token } : {}),
        ...(body === undefined ? {} : { 'content-type': 'application/json' })
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(12000)
    });
    const payload = await response.json();
    onResponse(httpSteps, area, response.status);
    return { status: response.status, payload };
  }
  const first = await request('GET', '/lab/health');
  assert.equal(first.status, 200, 'M1_HEALTH');
  assert.equal(first.payload.engine, 'mariadb', 'M1_ENGINE');
  assert.equal(first.payload.temporary, true, 'M1_TEMP_ONLY');
  assert.equal((await request('GET', '/lab/cards')).status, 401, 'M1_AUTH_REQUIRED');
  assert.equal((await request('POST', '/lab/login', null, { email: credentials[0].email, password: 'invalid' })).status,
    401, 'M1_INVALID_PASSWORD');
  const a = (await request('POST', '/lab/login', null, credentials[0])).payload.token;
  const b = (await request('POST', '/lab/login', null, credentials[1])).payload.token;
  assert.match(a, /^[0-9a-f]{64}$/, 'M1_BEARER_A');
  assert.match(b, /^[0-9a-f]{64}$/, 'M1_BEARER_B');
  assert.notEqual(a, b, 'M1_DIFFERENT_IDENTITIES');

  const cardCreated = await request('POST', '/lab/cards', a,
    { name: 'Cartao da jornada', due_day: '20', close_day: '10', last4: '1234', brand: 'visa' });
  assert.equal(cardCreated.status, 200, JSON.stringify(cardCreated.payload));
  const ownerCards = await request('GET', '/lab/cards', a);
  const recipientCards = await request('GET', '/lab/cards', b);
  assert.equal(ownerCards.status, 200, 'M1_WALLET_OWNER');
  assert.equal(ownerCards.payload.cards.length, 2, 'M1_TWO_CARDS_OWNER');
  assert.equal(recipientCards.payload.cards.length, 0, 'M1_WALLET_USER_ISOLATED');

  const receipt = await request('POST', '/lab/finance/receipt', a,
    { description: 'Recebimento ficticio', amount: '1.234,56', event_date: '2026-12-15', category_id: '71' });
  assert.equal(receipt.status, 201, JSON.stringify(receipt.payload));
  const expense = await request('POST', '/lab/finance/variable', a,
    { description: 'Despesa ficticia', amount: '180,00', event_date: '2026-12-13', category_id: '71' });
  assert.equal(expense.status, 201, JSON.stringify(expense.payload));
  const finances = await request('GET', '/lab/finance/month/2026/12', a);
  assert.equal(finances.status, 200, JSON.stringify(finances.payload));
  assert.equal(finances.payload.summary.receipts.total, 123456, 'M1_RECEIPT_EXACT_CENTS');
  assert.equal(finances.payload.summary.variables.total, 18000, 'M1_EXPENSE_EXACT_CENTS');
  const otherFinances = await request('GET', '/lab/finance/month/2026/12', b);
  assert.equal(otherFinances.payload.summary.receipts.total, 0, 'M1_FINANCE_SCOPE');

  const fixedPlan = await request('POST', '/lab/finance/fixed', a,
    { description: 'Seguro mensal ficticio', amount: '250,00', start_month: '2027-01',
      day_of_month: '31', duration: 'months', duration_months: '3', category_id: '71', note: '' });
  assert.equal(fixedPlan.status, 201, JSON.stringify(fixedPlan.payload));
  assert.ok(Number.isSafeInteger(Number(fixedPlan.payload.id)), 'M1_FIXED_PLAN_ID');
  const feb = await request('GET', '/lab/finance/month/2027/2', a);
  assert.equal(feb.status, 200, JSON.stringify(feb.payload));
  assert.equal(feb.payload.summary.fixed.total, 25000, 'M1_FEBRUARY_FIXED_CENTS');
  assert.equal(feb.payload.fixed[0].event_date, '2027-02-28', 'M1_31ST_FEBRUARY');
  const paid = await request('POST', `/lab/finance/fixed/${fixedPlan.payload.id}/command`, a,
    { month: '2027-02', action: 'pay', paid_at: '2027-02-28' });
  assert.equal(paid.status, 200, JSON.stringify(paid.payload));
  assert.equal((await request('GET', '/lab/finance/month/2027/2', a)).payload.summary.fixed.paid,
    25000, 'M1_FIXED_PAID_ATOMIC');
  assert.equal((await request('GET', '/lab/finance/month/2027/2', b)).payload.summary.fixed.total,
    0, 'M1_FIXED_USER_ISOLATED');

  const made = await request('POST', '/lab/purchases', a,
    { card_id: '401', date: '2026-12-09', description: 'Compra de teste', amount: '100,01', installments: '1' });
  assert.equal(made.status, 201, JSON.stringify(made.payload));
  const txn = made.payload.result.created_ids[0];
  assert.ok(Number.isSafeInteger(txn), 'M1_PURCHASE_ID');
  assert.equal((await request('GET', `/lab/purchases/${txn}`, b)).status, 404, 'M1_CROSS_USER_PURCHASE');
  const split = await request('POST', `/lab/purchases/${txn}/allocations`, a,
    { person_ids: [51, 54], split_mode: 'equal', apply_scope: 'single' });
  assert.equal(split.status, 200, JSON.stringify(split.payload));
  const actual = await request('GET', `/lab/purchases/${txn}`, a);
  assert.deepEqual(actual.payload.allocations.map(v => v.share_cents).sort((x, y) => x - y),
    [5000, 5001], 'M1_ALLOCATION_CENTS');
  // Bloqueio explicito: uma compra local nao vira compartilhamento entre
  // contas por meio do endpoint de rateio isolado.
  const prohibited = await request('POST', `/lab/purchases/${txn}/allocations`, a,
    { person_ids: [51, 52], split_mode: 'equal', apply_scope: 'single' });
  assert.notEqual(prohibited.status, 200, 'M1_LINKED_LOCAL_ALLOCATION_MUST_BLOCK');
  const intact = await request('GET', `/lab/purchases/${txn}`, a);
  assert.deepEqual(intact.payload.allocations.map(v => v.share_cents).sort((x, y) => x - y),
    [5000, 5001], 'M1_LOCAL_SPLIT_INTACT_AFTER_BLOCK');
  // O envio usa a compra preexistente com autorizacao intercontas.
  // A compra local criada pelo HTTP nao ganha autorizacao de terceiro automaticamente.
  const shared = await request('POST', '/lab/share/one', a, { txn_id: 501, recipient_user_id: 42 });
  assert.equal(shared.status, 200, JSON.stringify(shared.payload));
  assert.equal(shared.payload.status, 'active', 'M1_SHARE_ACTIVE');
  const projection = shared.payload.projectionId;
  const receivedCards = await request('GET', '/lab/cards', b);
  assert.ok(receivedCards.payload.cards.some(c => c.synthetic_card), 'M1_RECIPIENT_SYNTHETIC_CARD');
  const notification = await request('GET', '/lab/notifications', b);
  assert.equal(notification.status, 200, 'M1_NOTIFICATION_HTTP');
  assert.equal(notification.payload.notifications.length, 1, 'M1_NOTIFICATION_ATOMIC');
  assert.equal((await request('POST', `/lab/share/${projection}/contest`, a)).status !== 200, true,
    'M1_WRONG_OWNER_CANNOT_CONTEST');
  const contested = await request('POST', `/lab/share/${projection}/contest`, b, {});
  assert.equal(contested.status, 200, JSON.stringify(contested.payload));
  assert.equal(contested.payload.status, 'contested', 'M1_RECIPIENT_CONTEST');
  const response = await request('POST', `/lab/share/${projection}/respond`, a, { decision: 'accept' });
  assert.equal(response.status, 200, JSON.stringify(response.payload));
  assert.equal(response.payload.status, 'contest_accepted', 'M1_OWNER_RESPONSE');
  // Escopo de duas parcelas em um lote com as decisoes individuais intactas.
  const family = await request('POST', '/lab/share/family', a,
    { root_txn_id: 601, recipient_user_id: 42, scope: 'following', start_txn_id: 602 });
  assert.equal(family.status, 200, JSON.stringify(family.payload));
  assert.equal(family.payload.selectedCount, 2, 'M1_FAMILY_FOLLOWING_ONLY');
  assert.deepEqual(family.payload.results.map(r => r.status), ['active', 'active'], 'M1_FAMILY_ACTIVE');
  const familyNotices = await request('GET', '/lab/notifications', b);
  assert.equal(familyNotices.payload.notifications.length, 5, 'M1_FAMILY_NEW_NOTIFICATIONS');
  assert.equal((await request('POST', '/lab/logout', a, {})).status, 200, 'M1_LOGOUT');
  assert.equal((await request('GET', '/lab/cards', a)).status, 401, 'M1_SESSION_INVALIDATED');
  return { httpSteps, users: 2, wallet: true, receiptCents: 123456, expenseCents: 18000, fixedPlan: true,
    purchaseCents: 10001, allocationCents: [5000, 5001],
    crossUserScope: true, sharing: true, familyScope: 'following', contest: true, atomicNotifications: true,
    shareUsedPreseedAuthorizedPurchase: true, linkedAllocationFlowStillUnsupported: true,
    realRowsCopied: 0 };
}

async function run({ config, mode }, { driver, output = console.log, fetchFn = globalThis.fetch,
  waitForStop } = {}) {
  assertScratchOptions(config);
  if (!['--check', '--exercise-temp', '--serve-temp'].includes(mode)) throw new Error('M1_MODE_INVALID');
  validateTemporaryTables();
  if (!driver || typeof driver.createPool !== 'function') throw new Error('M1_DRIVER_REQUIRED');
  const pool = createScratchPool(config, { driver });
  let primary, secondary, locked = false, gateway, created = [], templates = [];
  let failure, cleanup, httpReport, stage = 'connect_primary', table = null,
    httpStep = null, httpArea = null, httpStatus = null, httpInternalFailure = null;
  try {
    primary = await pool.getConnection();
    stage = 'readonly_primary';
    await verifySchema(primary);
    await checkScratchEmpty(primary);
    output('M1_READONLY_PASS ' + JSON.stringify({ tls: true, scratchOnly: true, tables: 93,
      empty: true, permanentWrites: 0, temporaryTablesValidated: TABLES.length }));
    if (mode === '--check') return;

    stage = 'connect_secondary';
    secondary = await pool.getConnection();
    stage = 'readonly_secondary';
    assert.notEqual(await sessionIdentifier(primary), await sessionIdentifier(secondary), 'M1_SECOND_CONNECTION_REQUIRED');
    await verifySchema(secondary);
    await checkScratchEmpty(secondary);
    stage = 'lock';
    const lock = await single(primary, 'SELECT GET_LOCK(?,0) AS acquired', [LOCK]);
    if (Number(lock.acquired) !== 1) throw new Error('M1_SCRATCH_LOCK_UNAVAILABLE');
    locked = true;
    await checkScratchEmpty(primary);

    stage = 'clone_temporary';
    await createTemporaryShadows(primary, { created, templates, onTable: next => { table = next; } });
    table = null;
    stage = 'seed_synthetic';
    const db = createMariaDbPersistence({ pool: singleLeasePool(primary) });
    await seedSynthetic(db);
    stage = 'isolation';
    const other = createMariaDbPersistence({ pool: singleLeasePool(secondary) });
    assert.equal(await other.queryOne('SELECT id FROM users WHERE id=?', [41]), null,
      'M1_SESSION_TEMP_ISOLATION');
    stage = 'gateway_start';
    const credentials = makeCredentials();
    gateway = createMariaDbLabGateway({ persistence: db, credentials,
      onInternalFailure: info => { httpInternalFailure = info; } });
    const port = await gateway.listen(0);
    if (mode === '--exercise-temp') {
      stage = 'http_journey';
      const report = await httpJourney(`http://127.0.0.1:${port}`, credentials, { fetchFn,
        onStep: (index, area) => { httpStep = index; httpArea = area;
          httpStatus = null; httpInternalFailure = null; },
        onResponse: (index, area, status) => { if (index === httpStep && area === httpArea) httpStatus = status; }
      });
      httpReport = { ...report, temporaryTables: TABLES.length, loopbackOnly: true, sessionIsolation: true };
      stage = 'gateway_stop';
      await gateway.close(); gateway = null;
      stage = 'permanent_readonly_secondary';
      // The primary session has 34 same-named TEMPORARY shadows. Counting
      // SCRATCH.table on primary would count synthetic rows, not permanent
      // rows. The second physical session has no shadows and is read-only.
      await checkScratchEmpty(secondary);
    } else {
      output('M1_LAB_HTTP_READY ' + JSON.stringify({ host: '127.0.0.1', port,
        syntheticCredentials: credentials.map(c => ({ email: c.email, password: c.password })),
        sessionMinutes: 15, temporaryTables: TABLES.length,
        notice: 'Synthetic fixtures only. Ctrl+C drops TEMPORARY tables.' }));
      stage = 'wait_for_stop';
      if (typeof waitForStop !== 'function') throw new Error('M1_STOP_HANDLER_REQUIRED');
      await waitForStop();
    }
  } catch (error) {
    const tagged = new Error('M1_STAGE_FAILED', { cause: error });
    tagged.m1Stage = stage;
    if (TABLES.includes(table)) tagged.m1Table = table;
    if (httpStep !== null) tagged.m1HttpStep = httpStep;
    if (httpArea !== null) tagged.m1HttpArea = httpArea;
    if (httpStatus !== null) tagged.m1HttpStatus = httpStatus;
    if (httpInternalFailure !== null) tagged.m1InternalFailure = httpInternalFailure;
    failure = tagged;
    throw tagged;
  } finally {
    if (gateway) try { await gateway.close(); } catch (e) { cleanup ||= e; }
    if (primary) {
      try { await dropTemporaryShadows(primary, created, templates); }
      catch (e) { cleanup ||= e; }
    }
    // Always verify the permanent 93 tables, even after a failed exercise.
    // Use the independent lease: no same-named temporary shadows can obscure
    // a permanent write or cause a false "scratch not empty" result.
    if (mode !== '--check' && (secondary || primary)) {
      try { await checkScratchEmpty(secondary || primary); }
      catch (e) { cleanup ||= new Error('M1_PERMANENT_ROWS_UNVERIFIED', { cause: e }); }
    }
    if (locked && primary) try {
      const result = await single(primary, 'SELECT RELEASE_LOCK(?) AS released', [LOCK]);
      if (Number(result.released) !== 1) throw new Error('M1_LOCK_RELEASE_FAILED');
    } catch (e) { cleanup ||= e; }
    if (secondary) try { await secondary.release(); } catch (e) { cleanup ||= e; }
    if (primary) try {
      if ((failure || cleanup) && typeof primary.destroy === 'function') await primary.destroy();
      else await primary.release();
    } catch (e) { cleanup ||= e; }
    try { await pool.end(); } catch (e) { cleanup ||= e; }
    if (cleanup) {
      const shutdown = new Error('M1_SHUTDOWN_FAILED', { cause: cleanup });
      shutdown.m1Stage = 'cleanup';
      if (failure) shutdown.m1PreviousStage = failure.m1Stage;
      throw shutdown;
    }
    if (!failure && httpReport) output('M1_HTTP_INTEGRATED_PARITY_PASS ' +
      JSON.stringify(httpReport) + ' TEMP_ONLY_CLEANUP_COMPLETE');
    else if (!failure && mode === '--serve-temp') output('M1_TEMP_ONLY_CLEANUP_COMPLETE');
  }
}

async function waitForSignal() {
  await new Promise(resolve => {
    const stop = () => { process.removeListener('SIGINT', stop); process.removeListener('SIGTERM', stop); resolve(); };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  });
}
if (require.main === module) {
  (async () => run(readArgs(), { driver: require('mariadb'), waitForStop: waitForSignal }))()
    .catch(err => {
      console.error('M1_FAIL', JSON.stringify(summarizeFailure(err)));
      process.exitCode = 1;
    });
}
module.exports = { readArgs, run, seedSynthetic, httpJourney, makeCredentials, TABLES, LOCK,
  q, validateTemporaryTables, createTemporaryShadows, dropTemporaryShadows, summarizeFailure };
