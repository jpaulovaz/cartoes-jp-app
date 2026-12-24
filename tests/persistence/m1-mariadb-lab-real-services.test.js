'use strict';
// Regressao de jornada HTTP usando os SERVICOS REAIS sobre um adaptador MariaDB
// com driver SQL em memoria. Nao representa o teste do conector MariaDB real.
const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { SQL } = require('../fixtures/e08i-tables');
const { migrateFinanceControlV820 } = require('../../src/db/financeControlV820');
const { createMariaDbPersistence } = require('../../src/persistence/mariadb/adapter');
const { createPurchaseSharingAsyncService } = require('../../src/services/purchaseSharingAsync.service');
const { createMariaDbLabGateway } = require('../../src/app/mariadbLabGateway');
const { makeCredentials, seedSynthetic, httpJourney } = require('../../scripts/mariadb-m1-integrated-http');

function testDb({ strictMariaDbKeywords = false, nativeBigIntSharingRows = false, allIntegerRowsAsBigInt = false } = {}) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(SQL);
  sqlite.exec(`
    ALTER TABLE cards ADD COLUMN visual_color TEXT;
    ALTER TABLE people ADD COLUMN email TEXT;
    CREATE TABLE recurring_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,card_id INTEGER,description TEXT,
      amount_cents INTEGER,purchase_category_id INTEGER,start_txn_date TEXT,
      start_due_month INTEGER,start_due_year INTEGER,active_from_month INTEGER,
      active_from_year INTEGER,status TEXT,created_at TEXT,updated_at TEXT);
    CREATE TABLE pluggy_items (user_id INTEGER,item_id TEXT,label TEXT,owner_name TEXT,
      connector_name TEXT,connector_image_url TEXT,institution_name TEXT,
      institution_legal_name TEXT,institution_friendly_name TEXT,institution_custom_name TEXT,
      institution_logo_url TEXT,institution_manual_legal_name TEXT,
      institution_manual_friendly_name TEXT,institution_manual_logo_url TEXT);
    CREATE TABLE pluggy_accounts (user_id INTEGER,item_id TEXT,account_id TEXT,
      name TEXT,last4 TEXT,brand TEXT,level TEXT,account_status TEXT,
      available_credit_limit_cents INTEGER);
    CREATE TABLE pluggy_account_links (user_id INTEGER,item_id TEXT,account_id TEXT,
      card_id INTEGER,updated_at TEXT);
    CREATE TABLE pluggy_bills (user_id INTEGER,item_id TEXT,account_id TEXT,
      bill_id TEXT,due_date TEXT,closing_date TEXT,total_cents INTEGER);
    CREATE TABLE pluggy_bank_accounts (user_id INTEGER,item_id TEXT,account_id TEXT,
      marketing_name TEXT,name TEXT,institution_name TEXT,number_last4 TEXT,
      enabled INTEGER,remote_present INTEGER);
  `);
  migrateFinanceControlV820(sqlite);
  const sql = command => {
    let sqlText = (typeof command === 'string' ? command : command.sql)
      .replace(/\s+FOR UPDATE\s*$/i, '').trim();
    if (/ON DUPLICATE KEY UPDATE/i.test(sqlText)) {
      const key = /INSERT INTO fin_v2_fixed_versions/i.test(sqlText) ? 'plan_id,effective_month' : 'plan_id,month_key';
      sqlText = sqlText.replace(/ON DUPLICATE KEY UPDATE/i, `ON CONFLICT(${key}) DO UPDATE SET`)
        .replace(/VALUES\(([a-z_]+)\)/ig, 'excluded.$1');
    }
    return sqlText;
  };
  let tx = 0, committed = 0, rolledBack = 0, queries = 0;
  const connection = {
    async query(command, params = []) {
      queries++;
      const text = sql(command);
      if (strictMariaDbKeywords && /\bWHERE\s+key\s*=/i.test(text)) {
        const error = new Error('Simulated MariaDB reserved KEY syntax violation');
        error.code = 'ER_PARSE_ERROR'; error.errno = 1064;
        throw error;
      }
      const statement = sqlite.prepare(text);
      if (/^(?:SELECT|SHOW)\s/i.test(text)) {
        // E04-C converts *every* SQLite INTEGER to MariaDB BIGINT. The
        // driver returns every one of those fields as BigInt, not just IDs
        // from the two receipt queries tested by the original M1 fixture.
        if (allIntegerRowsAsBigInt) statement.setReadBigInts(true);
        const rows = statement.all(...params);
        if (nativeBigIntSharingRows && /SELECT t\.\*,CAST\(t\.amount_cents AS CHAR\) AS amount_str FROM transactions t/i.test(text)) {
          return rows.map(row => ({ ...row, id: BigInt(row.id), card_id: BigInt(row.card_id) }));
        }
        if (nativeBigIntSharingRows && /SELECT person_id,CAST\(share_cents AS CHAR\) AS share_cents FROM allocations/i.test(text)) {
          return rows.map(row => ({ ...row, person_id: BigInt(row.person_id) }));
        }
        return rows;
      }
      const result = statement.run(...params);
      return { affectedRows: result.changes, insertId: result.lastInsertRowid };
    },
    async beginTransaction() { assert.equal(tx, 0); tx = 1; sqlite.exec('BEGIN IMMEDIATE'); },
    async commit() { assert.equal(tx, 1); tx = 0; committed++; sqlite.exec('COMMIT'); },
    async rollback() { assert.equal(tx, 1); tx = 0; rolledBack++; sqlite.exec('ROLLBACK'); },
    async release() {}
  };
  const persistence = createMariaDbPersistence({ pool: { getConnection: async () => connection } });
  return { sqlite, persistence, close: () => sqlite.close(), stats: () => ({ committed, rolledBack, queries }) };
}

test('M1: HTTP integrado exercita servicos reais numa unica persistencia isolada', async t => {
  const f = testDb(); t.after(f.close);
  await seedSynthetic(f.persistence);
  const credentials = makeCredentials();
  // Data de vencimento sintetica para nao depender de feriados neste ambiente.
  // No Odroid, o ensaio real usara o modulo dueDate oficial.
  const shares = createPurchaseSharingAsyncService({ persistence: f.persistence,
    dueDate: ({ year, month, dueDay }) => `${year}-${String(month).padStart(2, '0')}-${String(dueDay || 20).padStart(2, '0')}` });
  const gateway = createMariaDbLabGateway({ persistence: f.persistence, credentials, services: { shares } });
  const port = await gateway.listen(0); t.after(async () => gateway.close());
  const report = await httpJourney(`http://127.0.0.1:${port}`, credentials);
  assert.equal(report.wallet, true);
  assert.equal(report.fixedPlan, true);
  assert.equal(report.familyScope, 'following');
  assert.equal(report.integrationGap, undefined);
  assert.equal(report.linkedAllocationFlowStillUnsupported, true);
  const rows = f.sqlite.prepare('SELECT owner_txn_id,shared_amount_cents,state FROM purchase_share_projections').all();
  assert.equal(rows.length, 3);
  assert.equal(rows[0].owner_txn_id, 501);
  assert.deepEqual(rows.map(r => r.owner_txn_id), [501, 602, 603]);
  assert.equal(rows[0].shared_amount_cents, 5000);
  assert.equal(rows[0].state, 'contest_accepted');
  assert.ok(f.stats().committed > 0);
  assert.ok(f.stats().queries > 40);
});

// Run the real sharing flow with a strict MariaDB reserved-word check.
// The old unquoted WHERE key=... fails on HTTP step 24 (share/one).
test('M1: consulta de sharing usa identificadores MariaDB delimitados e bind parametrizado', async t => {
  const f = testDb({ strictMariaDbKeywords: true }); t.after(f.close);
  await seedSynthetic(f.persistence);
  // Observe only the SQL shape: never copy settings or user-specific data.
  const persistence = f.persistence;
  const repoModule = require('../../src/repositories/purchaseSharingAsync.repository');
  assert.match(repoModule.createPurchaseSharingAsyncRepository.toString(), /app_settings WHERE `key`=\?/);
  const credentials = makeCredentials();
  const shares = createPurchaseSharingAsyncService({ persistence,
    dueDate: ({ year, month, dueDay }) => `${year}-${String(month).padStart(2, '0')}-${String(dueDay || 20).padStart(2, '0')}` });
  const gateway = createMariaDbLabGateway({ persistence, credentials, services: { shares } });
  const port = await gateway.listen(0); t.after(async () => gateway.close());
  const report = await httpJourney(`http://127.0.0.1:${port}`, credentials);
  assert.equal(report.sharing, true);
  assert.equal(report.contest, true);
  assert.equal(report.familyScope, 'following');
  assert.ok(f.stats().queries > 40);
});

// Simulate native MariaDB BIGINT rows for history/snapshot writes while
// exercising all real HTTP endpoints (not only a domain unit test).
test('M1: jornada HTTP completa com IDs BigInt do conector MariaDB na contestacao', async t => {
  const f = testDb({ strictMariaDbKeywords: true, nativeBigIntSharingRows: true }); t.after(f.close);
  await seedSynthetic(f.persistence);
  const credentials = makeCredentials();
  const shares = createPurchaseSharingAsyncService({ persistence: f.persistence,
    dueDate: ({ year, month, dueDay }) => `${year}-${String(month).padStart(2, '0')}-${String(dueDay || 20).padStart(2, '0')}` });
  const gateway = createMariaDbLabGateway({ persistence: f.persistence, credentials, services: { shares } });
  const port = await gateway.listen(0); t.after(async () => gateway.close());
  const report = await httpJourney(`http://127.0.0.1:${port}`, credentials);
  assert.equal(report.contest, true);
  assert.equal(report.familyScope, 'following');
  const projection = f.sqlite.prepare('SELECT recipient_snapshot_json FROM purchase_share_projections WHERE owner_txn_id=501').get();
  assert.ok(projection?.recipient_snapshot_json);
  const historical = JSON.parse(projection.recipient_snapshot_json);
  assert.equal(typeof historical.transaction.card_id, 'string');
  assert.equal(typeof historical.allocations[0].person_id, 'string');
  assert.equal(historical.allocations[0].person_id, '53');
});

// Regression RED on 8.5.3: HTTP step 28 returned TypeError when BIGINT
// owner_user_id entered Math.min/Math.max in the friendship repository.
// Simulate the complete MariaDB INTEGER->BIGINT mapping from the FIRST query,
// not only from two specially selected SELECTs. This remains a local SQL
// emulator; the Odroid scratch run is still mandatory for real-driver proof.
test('M1: jornada HTTP completa com todos os INTEGER em BigInt (inclui contestacao)', async t => {
  const f = testDb({ strictMariaDbKeywords: true, allIntegerRowsAsBigInt: true });
  t.after(f.close);
  await seedSynthetic(f.persistence);
  const credentials = makeCredentials();
  const errors = [];
  const shares = createPurchaseSharingAsyncService({ persistence: f.persistence,
    dueDate: ({ year, month, dueDay }) => `${year}-${String(month).padStart(2, '0')}-${String(dueDay || 20).padStart(2, '0')}` });
  const gateway = createMariaDbLabGateway({ persistence: f.persistence, credentials,
    services: { shares }, onInternalFailure: failure => errors.push(failure) });
  const port = await gateway.listen(0);
  t.after(async () => gateway.close());
  const report = await httpJourney(`http://127.0.0.1:${port}`, credentials);
  assert.equal(report.sharing, true);
  assert.equal(report.contest, true);
  assert.equal(report.familyScope, 'following');
  assert.equal(report.receiptCents, 123456);
  assert.equal(report.purchaseCents, 10001);
  assert.equal(errors.some(e => e.runtimeErrorKind), false, 'Nao pode existir TypeError interno no fluxo');
  const rows = f.sqlite.prepare(`SELECT owner_txn_id,state,recipient_snapshot_json
    FROM purchase_share_projections ORDER BY owner_txn_id`).all();
  assert.deepEqual(rows.map(r => r.owner_txn_id), [501,602,603]);
  assert.equal(rows[0].state, 'contest_accepted');
  const snapshot = JSON.parse(rows[0].recipient_snapshot_json);
  assert.equal(typeof snapshot.transaction.card_id, 'string');
  assert.equal(typeof snapshot.allocations[0].person_id, 'string');
  assert.equal(snapshot.allocations[0].person_id, '53');
});
