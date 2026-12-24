'use strict';

/**
 * E07-D: deterministic structural matrix for disposable MariaDB scratch only.
 * Source is a schema REFERENCE, never the operational SQLite or a row export.
 * The E07-B JSON is aggregate-only and does not grant migration permission.
 */
const assert = require('node:assert/strict');
const snapshot = require('./schema-snapshot.json');

const IDENTIFIER = /^[a-z][a-z0-9_]*$/;
const GENERATED = Object.freeze({
  people: Object.freeze(['__e04_self_owner_id']),
  purchase_categories: Object.freeze(['__e04_nonempty_seed_key'])
});
const SCRATCH = 'acerttapay_e04c_scratch';

function referenceMatrix(ref = snapshot) {
  if (ref?.snapshot_version !== 1 || !Array.isArray(ref.tables)) throw new Error('E07D_REFERENCE_VERSION');
  const tables = new Map();
  for (const item of ref.tables) {
    if (!IDENTIFIER.test(item?.name) || tables.has(item.name) || !Array.isArray(item.columns)) {
      throw new Error('E07D_REFERENCE_TABLE_INVALID');
    }
    const columns = new Map();
    for (const c of item.columns) {
      if (!IDENTIFIER.test(c.name) || columns.has(c.name) || !['INTEGER','REAL','BLOB','TEXT'].includes(c.declared_type)) {
        throw new Error('E07D_REFERENCE_COLUMN_INVALID');
      }
      columns.set(c.name, c.declared_type);
    }
    for (const g of GENERATED[item.name] || []) {
      if (columns.has(g)) throw new Error('E07D_GENERATED_COLLISION');
      columns.set(g, g === '__e04_self_owner_id' ? 'GENERATED_INTEGER' : 'GENERATED_TEXT');
    }
    const dependencies = [...new Set((item.foreign_keys || []).map(fk => fk.table))].sort();
    if (dependencies.some(name => !IDENTIFIER.test(name))) throw new Error('E07D_REFERENCE_FK_INVALID');
    tables.set(item.name, {
      name: item.name,
      temp: `e07d_${item.name}`,
      columns,
      dependencies,
      autoIncrement: !!item.auto_increment,
      indexes: item.indexes?.length || 0,
      fkEntries: item.foreign_keys?.length || 0
    });
  }
  const colCount = [...tables.values()].reduce((n, x)=>n+x.columns.size,0);
  const fkCount = [...tables.values()].reduce((n, x)=>n+x.fkEntries,0);
  const indexCount = [...tables.values()].reduce((n, x)=>n+x.indexes,0);
  if (tables.size !== 93 || colCount !== 1018 || fkCount !== 85 || indexCount !== 191) {
    throw new Error('E07D_REFERENCE_COUNTS');
  }
  for (const t of tables.values()) {
    if (!IDENTIFIER.test(t.temp) || t.temp.length > 64 || tables.has(t.temp)) {
      throw new Error('E07D_TEMP_NAME_INVALID');
    }
    for (const p of t.dependencies) if (!tables.has(p) || p === t.name) throw new Error('E07D_REFERENCE_PARENT_INVALID');
  }
  return tables;
}

function validatePlan(plan, matrix = referenceMatrix()) {
  if (!plan || plan.phase !== 'E07-B' || plan.mode !== 'AGGREGATES_ONLY_PLAN' ||
      plan.no_sqlite_connection !== true || plan.no_mariadb_connection !== true || plan.no_data_copy !== true ||
      plan.source_report_result !== 'SOURCE_INVENTORY_READY_FOR_RECONCILIATION_DESIGN' ||
      plan.snapshot_reference_version !== 1 || plan.dependency_order_complete !== true ||
      plan.result !== 'SOURCE_LOAD_ORDER_READY_FOR_LOADER_DESIGN' ||
      !Array.isArray(plan.blockers) || plan.blockers.length !== 0 ||
      !Array.isArray(plan.cycle_tables) || plan.cycle_tables.length !== 0 ||
      !Array.isArray(plan.self_reference_tables) || plan.self_reference_tables.length !== 0) {
    throw new Error('E07D_PLAN_NOT_APPROVED_FOR_SYNTHETIC_TEST');
  }
  const totals = plan.counts || {};
  for (const [key, value] of Object.entries({tables:93,columns:1016,foreign_key_entries:85,indexes:191,triggers:3})) {
    if (totals[key] !== value) throw new Error(`E07D_PLAN_COUNT_MISMATCH ${key}`);
  }
  if (!Number.isSafeInteger(totals.total_rows) || totals.total_rows < 0 ||
      !Array.isArray(plan.table_load_plan) || plan.table_load_plan.length !== 93) {
    throw new Error('E07D_PLAN_ENTRIES_INVALID');
  }
  const seen = new Set();
  let sum = 0;
  for (let i = 0; i < plan.table_load_plan.length; i++) {
    const row = plan.table_load_plan[i];
    const spec = matrix.get(row?.table);
    if (!spec || seen.has(row.table) || row.order !== i+1 ||
        !Number.isSafeInteger(row.rows) || row.rows < 0 ||
        row.auto_increment !== spec.autoIncrement ||
        row.estimated_batches_at_500_rows !== Math.ceil(row.rows / 500) ||
        !Array.isArray(row.depends_on) ||
        row.depends_on.join('|') !== spec.dependencies.join('|') ||
        !spec.dependencies.every(p => seen.has(p))) {
      throw new Error(`E07D_PLAN_DEPENDENCY_OR_ROW_INVALID at ${i+1}`);
    }
    seen.add(row.table);
    sum += row.rows;
  }
  if (sum !== totals.total_rows || seen.size !== matrix.size) throw new Error('E07D_PLAN_TOTAL_MISMATCH');
  return { tables:matrix.size, columns:1016, generatedColumns:2,
    foreignKeys:85, indexes:191, plannedRows:sum, sensitiveRowsNotExported:true };
}

const VALID_TYPES = Object.freeze({
  INTEGER: ['bigint'], GENERATED_INTEGER: ['bigint'],
  REAL: ['double'], BLOB: ['mediumblob'],
  TEXT: ['varchar','text','mediumtext'],
  GENERATED_TEXT: ['varchar']
});

function checkColumnCatalog(rows, matrix = referenceMatrix()) {
  if (!Array.isArray(rows) || rows.length !== 1018) throw new Error('E07D_CATALOG_COLUMN_COUNT');
  const seen = new Set();
  for (const row of rows) {
    const name = String(row.TABLE_NAME || '');
    const col = String(row.COLUMN_NAME || '');
    const decl = matrix.get(name)?.columns.get(col);
    if (!decl || seen.has(`${name}.${col}`) ||
        !VALID_TYPES[decl].includes(String(row.DATA_TYPE || '').toLowerCase())) {
      throw new Error(`E07D_CATALOG_COLUMN_DRIFT ${name}.${col}`);
    }
    if (['TEXT','GENERATED_TEXT'].includes(decl) && row.COLLATION_NAME !== 'utf8mb4_nopad_bin') {
      throw new Error(`E07D_CATALOG_COLLATION_DRIFT ${name}.${col}`);
    }
    if (col.startsWith('__e04_') && !/GENERATED/i.test(String(row.EXTRA))) {
      throw new Error(`E07D_GENERATED_COLUMN_NOT_GENERATED ${name}.${col}`);
    }
    seen.add(`${name}.${col}`);
  }
  return { verifiedColumns:seen.size };
}

function checkTableCatalog(rows, matrix = referenceMatrix()) {
  if (!Array.isArray(rows) || rows.length !== matrix.size) throw new Error('E07D_CATALOG_TABLE_COUNT');
  const names = rows.map(row=>String(row.TABLE_NAME || ''));
  if (new Set(names).size !== matrix.size || names.some(name=>!matrix.has(name))) {
    throw new Error('E07D_CATALOG_TABLE_DRIFT');
  }
  return {verifiedTables:names.length};
}

function normalizeColumns(rows) {
  if (!Array.isArray(rows)) throw new Error('E07D_SHOW_COLUMNS_INVALID');
  return rows.map(c => [c.Field,c.Type,c.Collation,c.Null,c.Key,c.Default,c.Extra]);
}
function normalizeIndexes(rows) {
  if (!Array.isArray(rows)) throw new Error('E07D_SHOW_INDEX_INVALID');
  return rows.map(c=>[c.Key_name,Number(c.Seq_in_index),c.Column_name,Number(c.Non_unique),c.Index_type,c.Sub_part ?? null])
    .sort((a,b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
}
function compareTempStructure(originalColumns, copyColumns, originalIndex, copyIndex, table) {
  assert.deepEqual(normalizeColumns(copyColumns),normalizeColumns(originalColumns),`E07D_TEMP_COLUMN_DIFFERENCE ${table}`);
  assert.deepEqual(normalizeIndexes(copyIndex),normalizeIndexes(originalIndex),`E07D_TEMP_INDEX_DIFFERENCE ${table}`);
  return {columns:copyColumns.length,indexes:copyIndex.length};
}

module.exports = {SCRATCH,GENERATED,referenceMatrix,validatePlan,checkColumnCatalog,
  checkTableCatalog,normalizeColumns,normalizeIndexes,compareTempStructure};
