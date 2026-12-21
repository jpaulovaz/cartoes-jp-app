'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const root = path.resolve(__dirname, '../..');
const runtime = fs.readFileSync(path.join(root, 'server.runtime.js'), 'utf8');
const match = runtime.match(/const unassigned = db\.prepare\(`([\s\S]*?)`\)\.all\(userId, month, year, month, year\)/);
assert.ok(match, 'Consulta de compras sem responsável deve continuar disponível');
const query = match[1]
  .replaceAll('${EFFECTIVE_DUE_MONTH_SQL}', 't.due_month')
  .replaceAll('${EFFECTIVE_DUE_YEAR_SQL}', 't.due_year');

test('Contagem por competência e usuário não confunde cartões com compras', () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(`
      CREATE TABLE cards (id INTEGER PRIMARY KEY, user_id INTEGER, name TEXT);
      CREATE TABLE transactions (id INTEGER PRIMARY KEY, user_id INTEGER, card_id INTEGER, amount_cents INTEGER, due_month INTEGER, due_year INTEGER, import_id INTEGER);
      CREATE TABLE imports (id INTEGER PRIMARY KEY, user_id INTEGER);
      CREATE TABLE allocations (transaction_id INTEGER, user_id INTEGER);
      INSERT INTO cards VALUES (1,1,'Cartão A'), (2,1,'Cartão B'), (3,2,'Cartão de outro usuário');
      INSERT INTO transactions VALUES
        (1,1,1,1500,12,2026,NULL), (2,1,1,2500,12,2026,NULL),
        (3,1,1,3000,12,2026,NULL), (4,1,2,900,12,2026,NULL),
        (5,1,2,150,11,2026,NULL), (6,2,3,9999,12,2026,NULL);
      INSERT INTO allocations VALUES (3,1);
    `);
    const results = db.prepare(query).all(1, 12, 2026, 12, 2026);
    assert.equal(results.length, 2);
    const a = results.find(r => r.card_id === 1);
    const b = results.find(r => r.card_id === 2);
    assert.equal(a.purchases_count, 2);
    assert.equal(a.total_cents, 4000);
    assert.equal(b.purchases_count, 1);
    assert.equal(b.total_cents, 900);
    assert.equal(results.reduce((n,row)=> n+row.purchases_count,0),3);
    assert.ok(!results.some(r=>r.card_id===3));
  } finally { db.close(); }
});
