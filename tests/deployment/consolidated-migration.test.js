'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
let Database = null;
try {
  const Candidate = require('better-sqlite3');
  const probe = new Candidate(':memory:');
  probe.close();
  Database = Candidate;
} catch (_) { /* native module unavailable/incompativel neste host */ }

const root = path.resolve(__dirname, '..', '..');
const migrateScript = path.join(root, 'scripts', 'migrate.js');

function runMigration(dbPath, sessionPath) {
  return spawnSync(process.execPath, [migrateScript], {
    cwd: root,
    encoding: 'utf8',
    env: {
      ...process.env,
      NODE_ENV: 'test',
      ORGANIZAPAY_DB_PATH: dbPath,
      ORGANIZAPAY_SESSION_DB_PATH: sessionPath
    }
  });
}

test('trilha oficial cria schema completo, inclusive Pluggy, em banco vazio e e idempotente', { skip: Database ? false : 'better-sqlite3 nativo indisponivel neste host' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acerttapay-consolidated-migration-'));
  const dbPath = path.join(dir, 'app.db');
  const sessionPath = path.join(dir, 'sessions.sqlite');
  try {
    const first = runMigration(dbPath, sessionPath);
    assert.equal(first.status, 0, `${first.stdout}\n${first.stderr}`);
    const second = runMigration(dbPath, sessionPath);
    assert.equal(second.status, 0, `${second.stdout}\n${second.stderr}`);

    const db = new Database(dbPath, { readonly: true, fileMustExist: true });
    try {
      const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name));
      for (const table of [
        'users', 'cards', 'transactions', 'allocations',
        'pluggy_credentials', 'pluggy_items', 'pluggy_accounts', 'pluggy_bills', 'pluggy_transactions',
        'pluggy_account_links', 'pluggy_card_endings', 'pluggy_import_policies', 'pluggy_review_decisions',
        'pluggy_financial_links', 'pluggy_seen_transactions', 'pluggy_card_ending_shares',
        'pluggy_duplicate_cases', 'pluggy_shared_financial_links',
        'pluggy_openfinance_directory_meta', 'pluggy_openfinance_organisations', 'pluggy_institution_logo_cache',
        'attention_notification_state'
      ]) assert.ok(tables.has(table), `tabela ausente: ${table}`);

      for (const removed of [
        'shared_debt_payment_allocations', 'shared_debt_events', 'shared_debt_requests',
        'private_debt_reminders', 'manual_debt_due_alert_logs'
      ]) assert.equal(tables.has(removed), false, `tabela obsoleta presente: ${removed}`);

      const shareCols = db.prepare('PRAGMA table_info(pluggy_card_ending_shares)').all().map((r) => r.name);
      assert.ok(shareCols.includes('recipient_card_id'));
      const preferenceCols = db.prepare('PRAGMA table_info(user_notification_preferences)').all().map((r) => r.name);
      assert.ok(preferenceCols.includes('pluggy_review_reminders'));
      assert.ok(preferenceCols.includes('unassigned_purchase_reminders'));
      const itemCols = db.prepare('PRAGMA table_info(pluggy_items)').all().map((r) => r.name);
      for (const col of ['institution_cnpj','institution_legal_name','institution_friendly_name','institution_custom_name','institution_logo_url','institution_name_source','institution_logo_source','institution_match_source','institution_match_confidence','institution_identity_updated_at']) assert.ok(itemCols.includes(col), `coluna ausente: ${col}`);
      assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
      assert.equal(db.pragma('foreign_key_check').length, 0);
    } finally {
      db.close();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
