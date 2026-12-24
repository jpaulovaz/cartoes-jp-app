'use strict';
/**
 * E08-C LAB: a wholly synthetic, in-memory SQLite source with the exact 93
 * reference table/physical-column shapes. No operational SQLite paths exist.
 * Constraints/triggers in this fixture are intentionally NOT representative:
 * E07-E has the separate real-constraint rollback tests.
 */
const { DatabaseSync } = require('node:sqlite');
const ref = require('./schema-snapshot.json');
const { referenceMatrix, validatePlan } = require('./e07dMatrix');

const refTables = new Map(ref.tables.map(t => [t.name, t]));
const quote = s => {
  if (typeof s !== 'string' || !/^[a-z][a-z0-9_]*$/.test(s)) throw new Error('E08C_BAD_IDENTIFIER');
  return `"${s}"`;
};
function makeEmptySyntheticSource() {
  const db = new DatabaseSync(':memory:');
  try {
    for (const table of ref.tables) {
      const pks = table.columns.filter(c => c.pk_order).sort((a,b) => a.pk_order - b.pk_order);
      const singleIntegerPk = pks.length === 1 && pks[0].declared_type === 'INTEGER';
      const cols = table.columns.map(c => `${quote(c.name)} ${c.declared_type}` +
        (c.not_null ? ' NOT NULL' : '') + (singleIntegerPk && c.pk_order ? ' PRIMARY KEY' : ''));
      if (!singleIntegerPk) cols.push(`PRIMARY KEY (${pks.map(c => quote(c.name)).join(',')})`);
      db.exec(`CREATE TABLE ${quote(table.name)} (${cols.join(',')})`);
    }
    for (const name of ref.triggers_not_converted) {
      db.exec(`CREATE TRIGGER ${quote(name)} AFTER INSERT ON "users" BEGIN SELECT 1; END`);
    }
    return db;
  } catch (err) { db.close(); throw err; }
}
function syntheticRow(name, overrides = {}) {
  const spec = refTables.get(name);
  if (!spec) throw new Error('E08C_UNKNOWN_FIXTURE_TABLE');
  const values = { INTEGER: 0n, REAL: 0.5, TEXT: 'synthetic', BLOB: Buffer.from([0, 255]) };
  return Object.fromEntries(spec.columns.map(col => {
    if (Object.hasOwn(overrides, col.name)) return [col.name, overrides[col.name]];
    return [col.name, col.not_null || col.pk_order ? values[col.declared_type] : null];
  }));
}
function addRow(db, name, values) {
  const columns = Object.keys(values);
  if (columns.length !== refTables.get(name)?.columns.length) throw new Error('E08C_FIXTURE_COLUMN_COUNT');
  const sql = `INSERT INTO ${quote(name)} (${columns.map(quote).join(',')}) VALUES (${columns.map(() => '?').join(',')})`;
  db.prepare(sql).run(...columns.map(key => values[key]));
}
function createSyntheticSource() {
  const db = makeEmptySyntheticSource();
  try {
    const u = [-101n, -102n], cards = [-201n, -202n];
    const people = [[-301n, -302n], [-303n, -304n]];
    for (let i = 0; i < u.length; i++) {
      addRow(db, 'users', syntheticRow('users', { id:u[i], email:`e08c-${i}@example.invalid`,
        name:`Synthetic ${i}`, status:'active', role:'user', can_import:1n,
        profile_photo_mode:'initials', created_at:'2026-12-23T00:00:00Z' }));
      addRow(db, 'cards', syntheticRow('cards', { id:cards[i], user_id:u[i],
        name:`Synthetic Card ${i}`, close_day:28n, due_day:5n, active:1n }));
      for (let j = 0; j < people[i].length; j++) {
        addRow(db, 'people', syntheticRow('people', { id:people[i][j], user_id:u[i],
          name:`Synthetic Person ${i}/${j}`, status:'active', profile_kind:'contact',
          pix_enabled:0n, active:1n }));
      }
    }
    for (let t = 0; t < 60; t++) {
      const n = t % 2, id = -1000n - BigInt(t);
      const amount = t === 0 ? 9007199254740993n : 12345n + BigInt(t);
      addRow(db, 'transactions', syntheticRow('transactions', { id, user_id:u[n],
        card_id:cards[n], amount_cents:amount, description:t===0?'Cafe \u00e9 \ud83d\ude42  ':`Synthetic txn ${t}`,
        txn_date:'2026-12-23', created_at:'2026-12-23T00:00:00Z' }));
      const left = amount / 2n;
      const parts = [left, amount-left];
      for (let a = 0; a < 2; a++) {
        addRow(db, 'allocations', syntheticRow('allocations', {
          id:-5000n - BigInt(t*2+a), user_id:u[n], transaction_id:id,
          person_id:people[n][a], share_cents:parts[a], created_at:'2026-12-23T00:00:00Z'
        }));
      }
    }
    addRow(db, 'pluggy_institution_logo_cache', syntheticRow('pluggy_institution_logo_cache', {
      source_url:'https://example.invalid/e08c-synthetic.png', content_type:'image/png',
      body:Buffer.alloc(70000,0x5a), sha256:'c'.repeat(64),
      fetched_at:'2026-12-23T00:00:00Z', expires_at:'2026-12-24T00:00:00Z'
    }));
    addRow(db, 'closed_months', syntheticRow('closed_months', { user_id:u[0], month:12n, year:2026n }));
    addRow(db, 'app_settings', syntheticRow('app_settings', { key:'e08c.synthetic',
      value:'synthetic-only', updated_at:'2026-12-23T00:00:00Z', updated_by_user_id:u[0] }));
    addRow(db, 'user_passkeys', syntheticRow('user_passkeys', {
      id:'e08c-synthetic-passkey', user_id:u[0], public_key:'not-a-real-passkey',
      counter:0n, backed_up:0n, created_at:'2026-12-23T00:00:00Z',
      updated_at:'2026-12-23T00:00:00Z'
    }));
    addRow(db, 'push_subscriptions', syntheticRow('push_subscriptions', {
      id:-9001n, user_id:u[1], endpoint:'https://example.invalid/e08c-push',
      subscription_json:'{"synthetic":true}',created_at:'2026-12-23T00:00:00Z',updated_at:'2026-12-23T00:00:00Z'
    }));
    addRow(db, 'pluggy_bank_transactions', syntheticRow('pluggy_bank_transactions', {
      user_id:u[1],item_id:'e08c-synthetic-item',account_id:'e08c-synthetic-account',
      transaction_id:'e08c-synthetic-transaction',transaction_date:'2026-12-23',
      amount_cents:-9999n,currency_code:'BRL',is_self_transfer:0n,
      is_credit_card_payment:0n,is_future_pending:0n,remote_present:1n,
      first_seen_at:'2026-12-23T00:00:00Z',last_seen_at:'2026-12-23T00:00:00Z',
      created_at:'2026-12-23T00:00:00Z',updated_at:'2026-12-23T00:00:00Z'
    }));
    addRow(db, 'pluggy_installment_groups', syntheticRow('pluggy_installment_groups', {
      id:-8101n,user_id:u[0],item_id:'e08c-synthetic-item',account_id:'e08c-synthetic-account',
      total_installments:2n,merchant_cnpj:'00000000000000',merchant_name:'Synthetic Merchant',
      description_norm:'synthetic',confidence:0.875,match_source:'synthetic',
      card_last4:'0000',created_at:'2026-12-23T00:00:00Z',updated_at:'2026-12-23T00:00:00Z'
    }));
    addRow(db, 'pluggy_installment_members', syntheticRow('pluggy_installment_members', {
      group_id:-8101n,user_id:u[0],item_id:'e08c-synthetic-item',
      account_id:'e08c-synthetic-account',transaction_id:'e08c-synthetic-member',
      total_installments:2n,confidence:0.875,match_source:'synthetic',
      number_source:'synthetic',first_seen_at:'2026-12-23T00:00:00Z',
      last_seen_at:'2026-12-23T00:00:00Z',card_last4:'0000'
    }));
    const fixtureCounts = Object.freeze({users:2,cards:2,people:4,transactions:60,
      allocations:120,pluggy_institution_logo_cache:1,closed_months:1,
      app_settings:1,user_passkeys:1,push_subscriptions:1,pluggy_bank_transactions:1,
      pluggy_installment_groups:1,pluggy_installment_members:1});
    const rows = Object.values(fixtureCounts).reduce((x,y) => x+y, 0);
    return {db,fixtureCounts,rows,tablesWithRows:Object.keys(fixtureCounts).length};
  } catch (err) { db.close(); throw err; }
}
function syntheticPlan(referencePlan, db) {
  validatePlan(referencePlan, referenceMatrix());
  const plan = structuredClone(referencePlan);
  let total = 0;
  for (const entry of plan.table_load_plan) {
    const count = Number(db.prepare(`SELECT COUNT(*) AS n FROM ${quote(entry.table)}`).get().n);
    if (!Number.isSafeInteger(count) || count < 0) throw new Error('E08C_INVALID_SYNTHETIC_COUNT');
    entry.rows = count;
    entry.estimated_batches_at_500_rows = Math.ceil(count / 500);
    total += count;
  }
  plan.counts.total_rows = total;
  validatePlan(plan, referenceMatrix());
  return plan;
}
module.exports = { createSyntheticSource, makeEmptySyntheticSource, syntheticPlan, syntheticRow, addRow };
