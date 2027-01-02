'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { DatabaseSync } = require('node:sqlite');

const source = fs.readFileSync(path.join(__dirname, '../../server.runtime.js'), 'utf8');
function pick(name, nextName) {
  const start = source.indexOf(`function ${name}(`);
  const end = source.indexOf(`function ${nextName}(`, start + 10);
  assert.ok(start >= 0 && end > start, `Function range ${name}`);
  return source.slice(start, end);
}
const routines = [
  pick('normalizeAllocationPersonIds', 'buildEqualShareMap'),
  pick('buildEqualShareMap', 'buildWeightedShareMap'),
  pick('inferAllocationMode', 'normalizeShareAmountInput'),
  pick('getDeletedPersonDisplayName', 'buildDeletedPersonTechnicalName'),
  pick('buildDeletedPersonTechnicalName', 'buildDeletedUserLabel'),
  pick('resolvePeopleWithHistory', 'getVisiblePeopleForMonth'),
  pick('getVisiblePeopleForMonth', 'getLocalPersonPaymentMap'),
  pick('assertNoExcludedAllocationParticipants', 'getAllocationRowsByTransactionIds'),
  pick('getAllocationRowsByTransactionIds', 'ensureAmountEditDoesNotBreakAllocations'),
  pick('ensureAmountEditDoesNotBreakAllocations', 'syncEqualAllocationsForEditedTransactions'),
  pick('syncEqualAllocationsForEditedTransactions', 'getMonthDelta'),
  pick('tombstonePersonRecord', 'tombstoneUserRecord')
].join('\n');

function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE people (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, name TEXT NOT NULL, active INTEGER, status TEXT, deleted_at TEXT, deleted_label TEXT, phone TEXT, email TEXT, UNIQUE(user_id,name));
    CREATE TABLE transactions (id INTEGER PRIMARY KEY, user_id INTEGER, due_month INTEGER, due_year INTEGER, amount_cents INTEGER, import_id INTEGER);
    CREATE TABLE imports (id INTEGER PRIMARY KEY, user_id INTEGER, month INTEGER, year INTEGER);
    CREATE TABLE allocations (id INTEGER PRIMARY KEY, user_id INTEGER, transaction_id INTEGER, person_id INTEGER, share_cents INTEGER);
    CREATE TABLE person_payments (id INTEGER PRIMARY KEY, user_id INTEGER, person_id INTEGER, month INTEGER, year INTEGER, paid_cents INTEGER);
    INSERT INTO people(id,user_id,name,active,status) VALUES
      (1,1,'Titular',1,'active'),
      (40,1,'Contato removido 40',0,'deleted'),
      (43,1,'Maria Silva [excluído #43]',0,'deleted'),
      (44,1,'Maria Silva',1,'active'),
      (90,1,'Recebimento antigo [excluído #90]',0,'deleted'),
      (201,2,'Pessoa de outra conta',0,'deleted');
    INSERT INTO transactions(id,user_id,due_month,due_year,amount_cents) VALUES (3012,1,10,2026,8650),(200,1,10,2026,140616),(300,2,10,2026,5500);
    INSERT INTO allocations(id,user_id,transaction_id,person_id,share_cents) VALUES (1,1,200,40,140616),(2,1,3012,1,4325),(3,1,3012,44,4325),(4,2,300,201,5500);
    INSERT INTO person_payments(id,user_id,person_id,month,year,paid_cents) VALUES (1,1,40,10,2026,141000),(2,1,90,10,2026,250),(3,2,201,10,2026,5500);
  `);
  const context = {
    db,
    Number,
    Map,
    Set,
    String,
    Math,
    nowIso: () => '2026-12-19T12:00:00.000Z',
    buildDeletedPersonLabel: id => `Contato removido ${id}`,
    isDeletedPersonRow: p => p?.status === 'deleted',
    getPeopleActive: uid => db.prepare("SELECT * FROM people WHERE user_id = ? AND active = 1 AND status <> 'deleted'").all(uid),
    getPeopleAll: uid => db.prepare("SELECT *, CASE WHEN id = 1 THEN 1 ELSE 0 END AS is_self FROM people WHERE user_id = ? AND status <> 'deleted'").all(uid),
    getPeopleByIds: (uid, ids) => ids.length ? db.prepare(`SELECT * FROM people WHERE user_id = ? AND id IN (${ids.map(() => '?').join(',')})`).all(uid, ...ids) : [],
    getUserRecord: () => null,
    getEffectiveProfilePhoto: () => null,
    dedupeTxnRows: rows => Array.from(new Map(rows.map(row => [Number(row.id), row])).values()),
    normalizeTxnIds: ids => [...new Set(ids.map(Number).filter(id => Number.isInteger(id) && id > 0))],
    EFFECTIVE_DUE_MONTH_SQL: 'COALESCE(t.due_month, i.month)',
    EFFECTIVE_DUE_YEAR_SQL: 'COALESCE(t.due_year, i.year)'
  };
  vm.runInNewContext(routines, context);
  return {db, api: context};
}

test('deleted contact 40 and its payment are visible only in its historical month', () => {
  const { db, api } = fixture();
  const list = vm.runInNewContext('getVisiblePeopleForMonth(1,10,2026,{includePayments:true})', api);
  const p40 = list.find(person => person.id === 40);
  assert.equal(p40.name, 'Contato removido 40');
  assert.equal(p40.status, 'deleted');
  assert.equal(p40.is_historical_deleted, true);
  assert.equal(list.find(person => person.id === 90).name, 'Recebimento antigo');
  assert.equal(list.some(person => person.id === 201), false, 'no cross-user visibility');
  assert.equal(list.find(person => person.id === 44).name, 'Maria Silva');
  const allocated = db.prepare('SELECT SUM(share_cents) AS total FROM allocations WHERE user_id=1 AND person_id=40').get().total;
  const paid = db.prepare('SELECT SUM(paid_cents) AS total FROM person_payments WHERE user_id=1 AND person_id=40').get().total;
  assert.equal(allocated,140616);
  assert.equal(paid,141000);
  const next = vm.runInNewContext('getVisiblePeopleForMonth(1,11,2026,{includePayments:true})',api);
  assert.equal(next.some(person => person.id === 40), false, 'no deleted contact without movement');
  db.close();
});

test('future deletion preserves original identity with unique technical suffix and recadastro', () => {
  const {db,api} = fixture();
  db.prepare("INSERT INTO people(id,user_id,name,active,status,phone,email) VALUES (51,1,'Ana Costa',1,'active','123','a@b.local')").run();
  const name = vm.runInNewContext('tombstonePersonRecord(1,51)',api);
  assert.equal(name,'Ana Costa');
  const deleted = db.prepare('SELECT * FROM people WHERE id=51').get();
  assert.equal(deleted.name,'Ana Costa [excluído #51]');
  assert.equal(deleted.status,'deleted');
  assert.equal(deleted.phone,null);
  assert.equal(deleted.email,null);
  assert.equal(vm.runInNewContext('getDeletedPersonDisplayName(db.prepare("SELECT * FROM people WHERE id=51").get())',api),'Ana Costa');
  assert.doesNotThrow(() => db.prepare("INSERT INTO people(id,user_id,name,active,status) VALUES(52,1,'Ana Costa',1,'active')").run());
  assert.equal(db.prepare("SELECT count(*) AS qty FROM people WHERE user_id=1 AND name LIKE 'Ana Costa%'").get().qty,2);
  db.close();
});

test('disallow new or reworked allocations when participant is excluded', () => {
  const {db,api} = fixture();
  assert.throws(() => vm.runInNewContext('normalizeAllocationPersonIds([40],new Set([1,44]))',api),/não está disponível/);
  assert.throws(() => vm.runInNewContext('assertNoExcludedAllocationParticipants(1,[{id:200}])',api),/contato excluído/);
  assert.doesNotThrow(() => vm.runInNewContext('assertNoExcludedAllocationParticipants(1,[{id:3012}])',api));
  db.close();
});

test('edits recalculate equal shares using original amount and preserve cents', () => {
  const {db,api} = fixture();
  const set = db.prepare('UPDATE allocations SET share_cents=? WHERE transaction_id=3012 AND person_id=?');
  set.run(4425,1); set.run(4425,44);
  const originalRows = [{id:3012,amount_cents:8850}];
  assert.doesNotThrow(() => vm.runInNewContext('ensureAmountEditDoesNotBreakAllocations(1,originalRows,8650)', {...api, originalRows}));
  vm.runInNewContext('syncEqualAllocationsForEditedTransactions(1,[{id:3012,amount_cents:8650}],originalRows)',{...api, originalRows});
  assert.deepEqual(db.prepare('SELECT share_cents FROM allocations WHERE transaction_id=3012 ORDER BY id').all().map(x=>x.share_cents),[4325,4325]);
  // 449.71 -> 449.72 splits 224.86 + 224.86 (not 224.86 + 224.85).
  set.run(22486,1);set.run(22485,44);
  const oddOld = [{id:3012,amount_cents:44971}];
  vm.runInNewContext('syncEqualAllocationsForEditedTransactions(1,[{id:3012,amount_cents:44972}],oddOld)',{...api,oddOld});
  assert.deepEqual(db.prepare('SELECT share_cents FROM allocations WHERE transaction_id=3012 ORDER BY id').all().map(x=>x.share_cents),[22486,22486]);
  db.close();
});

test('manual unequal split and previously divergent split block value editing', () => {
  const {db,api} = fixture();
  const set = db.prepare('UPDATE allocations SET share_cents=? WHERE transaction_id=3012 AND person_id=?');
  set.run(5000,1);set.run(3850,44);
  assert.throws(()=>vm.runInNewContext('ensureAmountEditDoesNotBreakAllocations(1,[{id:3012,amount_cents:8850}],8650)',api),/valores definidos/);
  set.run(4425,1);set.run(4425,44);
  assert.throws(()=>vm.runInNewContext('ensureAmountEditDoesNotBreakAllocations(1,[{id:3012,amount_cents:8650}],8650+100)',api),/valores distribuídos.*diferença/);
  db.close();
});
