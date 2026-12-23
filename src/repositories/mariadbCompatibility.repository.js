'use strict';

// Metadata only. Never read user tables, never execute migrations or account DDL.
const snapshot = require('../persistence/mariadb/schema-snapshot.json');
const EXPECTED = Object.freeze({ tables: 93, columns: 1018, foreignKeys: 85, checks: 38, triggers: 3 });
const COLLATION = 'utf8mb4_nopad_bin';
const expectedTables = new Set(snapshot.tables.map(t => t.name));
const expectedTriggers = new Set([
  'trg_local_card_share_protect_card',
  'trg_pluggy_l4_no_bulk_delete',
  'trg_pluggy_l4_no_finance_edit'
]);
if (expectedTables.size !== EXPECTED.tables) throw new Error('E06B_SOURCE_SCHEMA_MISMATCH');

function safeCount(value) {
  const num = Number(value);
  if (!Number.isSafeInteger(num) || num < 0) throw new Error('E06B_METADATA_INVALID_COUNT');
  return num;
}

async function inspectMariaDbCandidate(connection, database) {
  if (!connection || typeof connection.query !== 'function' || !/^[a-zA-Z0-9_]{1,64}$/.test(database)) {
    throw new Error('E06B_INVALID_INSPECTION_CONTEXT');
  }
  async function scalar(sql) {
    const rows = await connection.query(sql, [database]);
    if (!Array.isArray(rows) || rows.length !== 1) throw new Error('E06B_METADATA_UNAVAILABLE');
    return safeCount(rows[0].total);
  }
  const tableRows = await connection.query(
    "SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME", [database]);
  if (!Array.isArray(tableRows)) throw new Error('E06B_METADATA_UNAVAILABLE');
  const actualTables = new Set(tableRows.map(r => String(r.name)));
  const tables = tableRows.length;
  const columns = await scalar('SELECT COUNT(*) AS total FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=?');
  const foreignKeys = await scalar("SELECT COUNT(*) AS total FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA=? AND CONSTRAINT_TYPE='FOREIGN KEY'");
  const checks = await scalar("SELECT COUNT(*) AS total FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA=? AND CONSTRAINT_TYPE='CHECK'");
  const triggerRows = await connection.query('SELECT TRIGGER_NAME AS name FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=? ORDER BY TRIGGER_NAME', [database]);
  if (!Array.isArray(triggerRows)) throw new Error('E06B_METADATA_UNAVAILABLE');
  const triggerNames = new Set(triggerRows.map(r => String(r.name)));
  const triggers = triggerRows.length;
  const mismatchedTextCollations = await scalar(
    'SELECT COUNT(*) AS total FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND COLLATION_NAME IS NOT NULL AND COLLATION_NAME <> \'utf8mb4_nopad_bin\'');
  const mismatchedTableCollations = await scalar(
    "SELECT COUNT(*) AS total FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_TYPE='BASE TABLE' AND TABLE_COLLATION <> 'utf8mb4_nopad_bin'");
  const schemaRows = await connection.query('SELECT DEFAULT_COLLATION_NAME AS collation FROM information_schema.SCHEMATA WHERE SCHEMA_NAME=?', [database]);
  if (!Array.isArray(schemaRows) || schemaRows.length !== 1 || typeof schemaRows[0].collation !== 'string') {
    throw new Error('E06B_SCHEMA_METADATA_UNAVAILABLE');
  }
  const defaultCollation = schemaRows[0].collation;
  const counts = { tables, columns, foreignKeys, checks, triggers };
  const empty = Object.values(counts).every(v => v === 0);
  const namesMatch = tables === expectedTables.size &&
    [...expectedTables].every(name => actualTables.has(name)) &&
    triggers === expectedTriggers.size && [...expectedTriggers].every(name => triggerNames.has(name));
  const structureMatches = Object.entries(EXPECTED).every(([key, value]) => counts[key] === value) &&
    namesMatch && mismatchedTextCollations === 0 && mismatchedTableCollations === 0 &&
    defaultCollation === COLLATION;
  return Object.freeze({
    status: empty ? 'empty' : structureMatches ? 'candidate' : 'incomplete',
    counts: Object.freeze(counts), expected: EXPECTED,
    expectedCollation: COLLATION,
    defaultCollation,
    mismatchedTextCollations,
    mismatchedTableCollations,
    // Do not claim complete financial equivalence or permission to migrate.
    migrationAuthorized: false
  });
}

module.exports = { EXPECTED, COLLATION, inspectMariaDbCandidate };
