'use strict';

/**
 * E07-C LAB ONLY: synthetic SQLite -> TEMPORARY MariaDB parity fixture.
 * No source path argument, no actual app DB, no credentials, no auto-connection.
 * These 6 reduced table shapes cover representative types, NOT full schema parity.
 */
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

// Fixed, isolated e07c_* names; they never match permanent AcerttaPay tables.
const TABLES = Object.freeze([
  { name: 'e07c_users', columns: [['id','int'],['email','text'],['status','text']], refs: [] },
  { name: 'e07c_cards', columns: [['id','int'],['user_id','int'],['name','text'],['close_day','int'],['due_day','int']], refs: [['user_id','e07c_users']] },
  { name: 'e07c_people', columns: [['id','int'],['user_id','int'],['name','text']], refs: [['user_id','e07c_users']] },
  { name: 'e07c_transactions', columns: [['id','int'],['user_id','int'],['card_id','int'],['amount_cents','int'],['txn_date','text'],['description','text'],['raw_json','text']], refs: [['user_id','e07c_users'],['card_id','e07c_cards']] },
  { name: 'e07c_allocations', columns: [['id','int'],['user_id','int'],['transaction_id','int'],['person_id','int'],['share_cents','int']], refs: [['user_id','e07c_users'],['transaction_id','e07c_transactions'],['person_id','e07c_people']] },
  { name: 'e07c_blobs', columns: [['id','int'],['logo','blob'],['note','text']], refs: [] }
]);

const SQLITE_DDL = Object.freeze([
  'CREATE TABLE e07c_users (id INTEGER PRIMARY KEY, email TEXT NOT NULL, status TEXT NOT NULL)',
  'CREATE TABLE e07c_cards (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES e07c_users(id), name TEXT, close_day INTEGER NOT NULL, due_day INTEGER NOT NULL)',
  'CREATE TABLE e07c_people (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES e07c_users(id), name TEXT NOT NULL)',
  'CREATE TABLE e07c_transactions (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES e07c_users(id), card_id INTEGER NOT NULL REFERENCES e07c_cards(id), amount_cents INTEGER NOT NULL, txn_date TEXT NOT NULL, description TEXT, raw_json TEXT)',
  'CREATE TABLE e07c_allocations (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES e07c_users(id), transaction_id INTEGER NOT NULL REFERENCES e07c_transactions(id), person_id INTEGER NOT NULL REFERENCES e07c_people(id), share_cents INTEGER NOT NULL)',
  'CREATE TABLE e07c_blobs (id INTEGER PRIMARY KEY, logo BLOB NOT NULL, note TEXT)'
]);

const TEMP_DDL = Object.freeze([
  'CREATE TEMPORARY TABLE `e07c_users` (`id` BIGINT PRIMARY KEY, `email` VARCHAR(190) COLLATE utf8mb4_nopad_bin NOT NULL, `status` VARCHAR(32) COLLATE utf8mb4_nopad_bin NOT NULL) ENGINE=InnoDB',
  'CREATE TEMPORARY TABLE `e07c_cards` (`id` BIGINT PRIMARY KEY, `user_id` BIGINT NOT NULL, `name` VARCHAR(190) COLLATE utf8mb4_nopad_bin, `close_day` INT NOT NULL, `due_day` INT NOT NULL) ENGINE=InnoDB',
  'CREATE TEMPORARY TABLE `e07c_people` (`id` BIGINT PRIMARY KEY, `user_id` BIGINT NOT NULL, `name` VARCHAR(190) COLLATE utf8mb4_nopad_bin NOT NULL) ENGINE=InnoDB',
  'CREATE TEMPORARY TABLE `e07c_transactions` (`id` BIGINT PRIMARY KEY, `user_id` BIGINT NOT NULL, `card_id` BIGINT NOT NULL, `amount_cents` BIGINT NOT NULL, `txn_date` VARCHAR(10) COLLATE utf8mb4_nopad_bin NOT NULL, `description` VARCHAR(190) COLLATE utf8mb4_nopad_bin, `raw_json` MEDIUMTEXT COLLATE utf8mb4_nopad_bin) ENGINE=InnoDB',
  'CREATE TEMPORARY TABLE `e07c_allocations` (`id` BIGINT PRIMARY KEY, `user_id` BIGINT NOT NULL, `transaction_id` BIGINT NOT NULL, `person_id` BIGINT NOT NULL, `share_cents` BIGINT NOT NULL) ENGINE=InnoDB',
  'CREATE TEMPORARY TABLE `e07c_blobs` (`id` BIGINT PRIMARY KEY, `logo` MEDIUMBLOB NOT NULL, `note` MEDIUMTEXT COLLATE utf8mb4_nopad_bin) ENGINE=InnoDB'
]);

function bigint(value, label) {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number' && Number.isSafeInteger(value)) return BigInt(value);
  throw new TypeError(`E07C_UNSAFE_INTEGER ${label}`);
}

function assertValue(value, type, label) {
  if (value === null) return;
  if (type === 'int') bigint(value, label);
  else if (type === 'blob') {
    if (!(value instanceof Uint8Array)) throw new TypeError(`E07C_NOT_BLOB ${label}`);
  } else if (typeof value !== 'string') {
    throw new TypeError(`E07C_NOT_TEXT ${label}`);
  }
}

function canonicalValue(value, type) {
  if (value === null) return ['null'];
  if (type === 'int') return ['int', bigint(value, 'canonical').toString()];
  if (type === 'blob') return ['blob', value.toString('base64')];
  return ['text', value];
}

function normalizedTable(spec, rows) {
  if (!Array.isArray(rows)) throw new TypeError('E07C_ROWS_REQUIRED');
  const normalized = [];
  const ids = new Set();
  for (const row of rows) {
    if (!row || typeof row !== 'object') throw new TypeError('E07C_INVALID_ROW');
    if (Object.keys(row).sort().join('|') !== spec.columns.map(([name])=>name).sort().join('|')) {
      throw new Error(`E07C_COLUMN_MISMATCH ${spec.name}`);
    }
    const out = {};
    for (const [column, type] of spec.columns) {
      assertValue(row[column], type, `${spec.name}.${column}`);
      out[column] = type === 'int' && row[column] !== null ? bigint(row[column], column) :
        (type === 'blob' && row[column] !== null ? Buffer.from(row[column]) : row[column]);
    }
    if (out.id === null) throw new TypeError('E07C_NULL_ID');
    if (ids.has(out.id.toString())) throw new Error(`E07C_DUPLICATE_ID ${spec.name}`);
    ids.add(out.id.toString());
    normalized.push(out);
  }
  normalized.sort((a,b)=>a.id < b.id ? -1 : (a.id > b.id ? 1 : 0));
  return normalized;
}

function normalizedFixture(fixture) {
  if (!fixture || typeof fixture !== 'object' || Array.isArray(fixture) ||
      Object.keys(fixture).sort().join('|') !== TABLES.map(t=>t.name).sort().join('|')) {
    throw new Error('E07C_FIXTURE_TABLE_MISMATCH');
  }
  const out = {};
  for (const spec of TABLES) out[spec.name] = normalizedTable(spec, fixture[spec.name]);
  for (const spec of TABLES) {
    for (const [column, target] of spec.refs) {
      const valid = new Set(out[target].map(r=>r.id.toString()));
      for (const row of out[spec.name]) {
        if (row[column] === null || !valid.has(row[column].toString())) {
          throw new Error(`E07C_FOREIGN_KEY_MISMATCH ${spec.name}.${column}`);
        }
      }
    }
  }
  // Prevent cross-user relationships that a plain FK alone would not catch.
  for (const table of ['e07c_cards','e07c_people','e07c_transactions','e07c_allocations']) {
    for (const row of out[table]) {
      const userId = row.user_id;
      if (table === 'e07c_transactions') {
        const card = out.e07c_cards.find(r=>r.id===row.card_id);
        if (card.user_id !== userId) throw new Error('E07C_CROSS_USER_CARD');
      }
      if (table === 'e07c_allocations') {
        const txn = out.e07c_transactions.find(r=>r.id===row.transaction_id);
        const person = out.e07c_people.find(r=>r.id===row.person_id);
        if (txn.user_id !== userId || person.user_id !== userId) {
          throw new Error('E07C_CROSS_USER_ALLOCATION');
        }
      }
    }
  }
  return out;
}

function digest(spec, rows) {
  const normalized = normalizedTable(spec, rows);
  const encoded = normalized.map(row => spec.columns.map(([name,type]) => canonicalValue(row[name],type)));
  return createHash('sha256').update(JSON.stringify(encoded)).digest('hex');
}

function reconcile(source, destination) {
  const src = normalizedFixture(source);
  const dst = normalizedFixture(destination);
  const report = [];
  for (const spec of TABLES) {
    const a = src[spec.name], b = dst[spec.name];
    if (a.length !== b.length || digest(spec, a) !== digest(spec, b)) {
      throw new Error(`E07C_PARITY_MISMATCH ${spec.name}`);
    }
    report.push({table:spec.name,rows:a.length,match:true});
  }
  return {tables:report.length,rows:report.reduce((total,r)=>total+r.rows,0),matches:true};
}

function syntheticSource() {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec('PRAGMA foreign_keys=ON');
    for (const sql of SQLITE_DDL) db.exec(sql);
    const u1=9007199254741001n, u2=9007199254741002n;
    const c1=9007199254742001n, c2=9007199254742002n;
    const p1=9007199254743001n, p2=9007199254743002n;
    const t1=9007199254744001n, t2=9007199254744002n, t3=9007199254744003n;
    const rows = {
      e07c_users:[
        [u1,'lab-one@example.invalid','active'], [u2,'lab-two@example.invalid','active']],
      e07c_cards:[
        [c1,u1,'Cartão Azul',28n,5n], [c2,u2,'Cartão Verde',31n,10n]],
      e07c_people:[[p1,u1,'Participante A'],[p2,u2,'Participante B']],
      e07c_transactions:[
        [t1,u1,c1,12345n,'2026-12-15','Compra sintética  ', '{"categoria":"Alimentação"}'],
        [t2,u1,c1,9007199254740997n,'2026-12-16',null,null],
        [t3,u2,c2,-199n,'2026-12-17','Estorno de teste','{"ok":true}']],
      e07c_allocations:[
        [9007199254745001n,u1,t1,p1,7000n],
        [9007199254745002n,u1,t1,p1,5345n]],
      e07c_blobs:[[9007199254746001n,Buffer.alloc(70000,0x5a),'logo sintético']]
    };
    for (const spec of TABLES) {
      const columns = spec.columns.map(([column])=>`"${column}"`).join(',');
      const placeholders = spec.columns.map(()=>'?').join(',');
      const stmt = db.prepare(`INSERT INTO ${spec.name} (${columns}) VALUES (${placeholders})`);
      for (const values of rows[spec.name]) stmt.run(...values);
    }
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
    const result = {};
    for (const spec of TABLES) {
      const stmt = db.prepare(`SELECT * FROM ${spec.name} ORDER BY id`);
      stmt.setReadBigInts(true);
      result[spec.name] = stmt.all();
    }
    return normalizedFixture(result);
  } finally {
    db.close();
  }
}

function insertSQL(spec) {
  const columns = spec.columns.map(([col])=>`\`${col}\``).join(',');
  const binds = spec.columns.map(()=>'?').join(',');
  return `INSERT INTO \`${spec.name}\` (${columns}) VALUES (${binds})`;
}

async function loadSynthetic(tx, fixture, batchSize=2) {
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 500) throw new Error('E07C_INVALID_BATCH_SIZE');
  const normalized = normalizedFixture(fixture);
  let inserted = 0;
  for (const spec of TABLES) {
    const sql = insertSQL(spec);
    for (let i=0;i<normalized[spec.name].length;i+=batchSize) {
      for (const row of normalized[spec.name].slice(i,i+batchSize)) {
        const values = spec.columns.map(([column])=>row[column]);
        const outcome = await tx.execute(sql,values);
        if (bigint(outcome.changes, 'changes')!==1n) throw new Error('E07C_INSERT_NOT_EXACTLY_ONE');
        inserted++;
      }
    }
  }
  return inserted;
}

async function readTemporary(db) {
  const result = {};
  for (const spec of TABLES) {
    const fields = spec.columns.map(([col])=>`\`${col}\``).join(',');
    result[spec.name] = await db.queryAll(`SELECT ${fields} FROM \`${spec.name}\` ORDER BY \`id\``);
  }
  return result;
}

module.exports = { TABLES, TEMP_DDL, SQLITE_DDL, syntheticSource, normalizedFixture, digest, reconcile,
  insertSQL, loadSynthetic, readTemporary };
