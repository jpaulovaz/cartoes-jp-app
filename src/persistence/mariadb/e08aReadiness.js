'use strict';
/**
 * E08-A LAB. DATA-AWARE, READ-ONLY compatibility preflight for future migration.
 * Does not migrate, export, hash or log any source value. Never connects MariaDB.
 * The candidate type limits reuse the E04-A schema generator's width rules.
 */
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { validateSnapshot, indexedTextWidths } = require('../../../scripts/mariadb-schema-candidate');
const { validatePlan, referenceMatrix } = require('./e07dMatrix');
const snapshot = require('./schema-snapshot.json');

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;
const MAX_TEXT_BYTES = 65535;
const MAX_MEDIUM_BYTES = 16777215;
const ISSUE_CODES = new Set([
  'TYPE_MISMATCH','NOT_NULL_VIOLATION','VARCHAR_CHAR_LIMIT','TEXT_BYTE_LIMIT',
  'MEDIUMTEXT_BYTE_LIMIT','MEDIUMBLOB_BYTE_LIMIT','NONFINITE_REAL'
]);
const SENSITIVE = new Set([
  'users','user_passkeys','user_security_settings','pluggy_credentials',
  'pluggy_webhook_configs','push_subscriptions','app_settings',
  'pluggy_items','pluggy_accounts','pluggy_bank_accounts', 'pluggy_card_endings'
]);

function ident(s) {
  if (typeof s !== 'string' || !IDENTIFIER.test(s)) throw new Error('E08A_UNSAFE_IDENTIFIER');
  return '"' + s + '"';
}

function candidateColumns(source = snapshot, { strict = true } = {}) {
  if (strict) validateSnapshot(source);
  if (!source || !Array.isArray(source.tables)) throw new Error('E08A_REFERENCE_INVALID');
  const specs = new Map();
  for (const table of source.tables) {
    ident(table.name);
    if (specs.has(table.name)) throw new Error('E08A_DUPLICATED_REFERENCE_TABLE');
    const widths = indexedTextWidths(table);
    const cols = new Map();
    for (const col of table.columns) {
      ident(col.name);
      if (cols.has(col.name)) throw new Error('E08A_DUPLICATED_REFERENCE_COLUMN');
      const target = col.declared_type === 'INTEGER' ? {kind:'BIGINT'} :
        col.declared_type === 'REAL' ? {kind:'DOUBLE'} :
          col.declared_type === 'BLOB' ? {kind:'MEDIUMBLOB',maxBytes:MAX_MEDIUM_BYTES} :
            col.declared_type === 'TEXT' && widths[col.name] ? {kind:'VARCHAR',maxChars:widths[col.name]} :
              col.declared_type === 'TEXT' && /(?:_json$|^json$)/i.test(col.name) ?
                {kind:'MEDIUMTEXT',maxBytes:MAX_MEDIUM_BYTES} :
                col.declared_type === 'TEXT' ? {kind:'TEXT',maxBytes:MAX_TEXT_BYTES} : null;
      if (!target || col.name.endsWith('_cents') && target.kind !== 'BIGINT') {
        throw new Error('E08A_INVALID_COLUMN_MAPPING');
      }
      cols.set(col.name, {name:col.name,declaredType:col.declared_type,
        notNull:!!col.not_null,pkOrder:col.pk_order||0,hasDefault:!!col.has_default,
        target});
    }
    specs.set(table.name, {name:table.name,cols,foreignKeys:table.foreign_keys?.length||0,
      sensitive:SENSITIVE.has(table.name)});
  }
  return specs;
}

function probeValue(column, value) {
  if (value === null) return column.notNull || column.pkOrder>0 ? 'NOT_NULL_VIOLATION' : null;
  const kind=column.target.kind;
  if (kind === 'BIGINT') return typeof value === 'bigint' ? null : 'TYPE_MISMATCH';
  if (kind === 'DOUBLE') return typeof value !== 'number' && typeof value !== 'bigint' ?
    'TYPE_MISMATCH' : (typeof value === 'number' && !Number.isFinite(value) ? 'NONFINITE_REAL' : null);
  if (kind === 'MEDIUMBLOB') return !(value instanceof Uint8Array) ? 'TYPE_MISMATCH' :
    (value.byteLength > column.target.maxBytes ? 'MEDIUMBLOB_BYTE_LIMIT' : null);
  if (typeof value !== 'string') return 'TYPE_MISMATCH';
  if (kind === 'VARCHAR') return [...value].length > column.target.maxChars ? 'VARCHAR_CHAR_LIMIT' : null;
  const bytes=Buffer.byteLength(value,'utf8');
  return bytes > column.target.maxBytes ?
    (kind==='TEXT'?'TEXT_BYTE_LIMIT':'MEDIUMTEXT_BYTE_LIMIT') : null;
}

function auditConnection(db, specs, expectedCounts, {expectedTriggers=null,strictStructure=true}={}) {
  if (!(specs instanceof Map) || !(expectedCounts instanceof Map)) throw new Error('E08A_INVALID_PLAN');
  const list = [...specs.keys()].sort();
  const report={phase:'E08-A',mode:'SQLITE_READ_ONLY_DATA_AWARE',no_sql_writes:true,
    no_mariadb_connection:true,no_records_exported:true,migration_permitted:false,
    totals:{tables:0,columns:0,rows:0,values_inspected:0},issues:[],stale_plan_tables:[],
    sensitive_tables_with_rows:[],checks:{sqlite_quick_check:'not_run',foreign_key_violations:0},
    blockers:[],remaining_gates:[
      'Full MariaDB destination/schema reconciliation and actual transfer have NOT been performed.',
      'Credential, passkey, webhook and encryption-key treatment/rotation must be approved.',
      'All application repositories, jobs, sessions and media must support multi-instance MariaDB.',
      'Maintenance, consistent WAL snapshot, recovery and irreversible cutover require separate authorization.'
    ]};
  const issues=new Map();
  db.exec('PRAGMA query_only=ON');
  if (Number(db.prepare('PRAGMA query_only').get().query_only)!==1) throw new Error('E08A_QUERY_ONLY_UNAVAILABLE');
  db.exec('PRAGMA foreign_keys=ON');
  db.exec('BEGIN');
  try {
    const found=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all()
      .map(r=>r.name);
    if (found.join('|')!==list.join('|')) throw new Error('E08A_SOURCE_TABLE_SET_DRIFT');
    if(expectedCounts.size!==specs.size || list.some(x=>!expectedCounts.has(x))) throw new Error('E08A_PLAN_TABLE_SET_DRIFT');
    if (expectedTriggers) {
      const actual=db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' ORDER BY name").all().map(r=>r.name);
      if (actual.join('|')!==[...expectedTriggers].sort().join('|')) throw new Error('E08A_TRIGGER_SET_DRIFT');
    }
    const check=db.prepare('PRAGMA quick_check(1)').all();
    report.checks.sqlite_quick_check=check.length===1 && check[0].quick_check==='ok' ? 'ok':'FAILED';
    if (report.checks.sqlite_quick_check!=='ok') report.blockers.push('sqlite_quick_check_failed');
    for (const _ of db.prepare('PRAGMA foreign_key_check').iterate()) report.checks.foreign_key_violations++;
    if (report.checks.foreign_key_violations) report.blockers.push('sqlite_foreign_key_violations');
    for (const name of list) {
      const spec=specs.get(name);
      const pragma=db.prepare('PRAGMA table_xinfo('+ident(name)+')').all();
      const regular=pragma.filter(r=>Number(r.hidden)===0);
      if (strictStructure && (regular.length!==spec.cols.size ||
        regular.some(c=> !spec.cols.has(c.name)||spec.cols.get(c.name).declaredType!==String(c.type).toUpperCase()||
          spec.cols.get(c.name).notNull!==!!c.notnull||spec.cols.get(c.name).pkOrder!==Number(c.pk)||
          spec.cols.get(c.name).hasDefault!==(c.dflt_value!==null)))) {
        throw new Error('E08A_SOURCE_COLUMN_SCHEMA_DRIFT '+name);
      }
      const fkCount=db.prepare('PRAGMA foreign_key_list('+ident(name)+')').all().length;
      if (strictStructure && fkCount!==spec.foreignKeys) throw new Error('E08A_SOURCE_FK_SCHEMA_DRIFT '+name);
      report.totals.tables++;
      report.totals.columns+=spec.cols.size;
      let count=0;
      const stmt=db.prepare('SELECT '+[...spec.cols.keys()].map(ident).join(',')+' FROM '+ident(name));
      stmt.setReadBigInts(true);
      for (const row of stmt.iterate()) {
        count++;
        for (const [field,col] of spec.cols) {
          report.totals.values_inspected++;
          const issue=probeValue(col,row[field]);
          if (issue) {
            if (!ISSUE_CODES.has(issue)) throw new Error('E08A_UNKNOWN_ISSUE');
            const key=[name,field,issue].join('|');
            issues.set(key,(issues.get(key)||0)+1);
          }
        }
      }
      if (!Number.isSafeInteger(count)) throw new Error('E08A_UNSAFE_ROW_COUNT');
      report.totals.rows+=count;
      const planned=expectedCounts.get(name);
      if (!Number.isSafeInteger(planned)||planned<0) throw new Error('E08A_BAD_PLAN_ROW_COUNT');
      if (count!==planned) report.stale_plan_tables.push(name);
      if (spec.sensitive && count>0) report.sensitive_tables_with_rows.push(name);
    }
    report.issues=[...issues].sort(([a],[b])=>a.localeCompare(b)).map(([key,count])=>{
      const [table,column,code]=key.split('|');return {table,column,code,count};
    });
    if (report.issues.length) report.blockers.push('source_payload_target_type_or_length_incompatibility');
    if (report.stale_plan_tables.length) report.blockers.push('e07b_inventory_outdated_regenerate_e07a_e07b');
    report.result=report.blockers.length?'E08A_SOURCE_PAYLOAD_BLOCKED':'E08A_SOURCE_PAYLOAD_PASS';
    return report;
  } finally {db.exec('ROLLBACK');}
}

function assertSourcePath(source) {
  if (!path.isAbsolute(source) || path.basename(source)!=='app.db' || path.basename(path.dirname(source))!=='data') {
    throw new Error('E08A_SOURCE_MUST_BE_EXPLICIT_LAB_DATA_APP_DB');
  }
  const st=fs.lstatSync(source);
  if (!st.isFile() || st.isSymbolicLink()) throw new Error('E08A_SOURCE_INVALID_FILE');
}
function auditFile(source, plan) {
  assertSourcePath(source);
  const specs=candidateColumns();
  const matrix=referenceMatrix();
  const summary=validatePlan(plan,matrix);
  const expectedCounts=new Map(plan.table_load_plan.map(item=>[item.table,item.rows]));
  if(summary.tables!==specs.size) throw new Error('E08A_REFERENCE_MISMATCH');
  const db=new DatabaseSync(source,{readOnly:true});
  try {
    const report=auditConnection(db,specs,expectedCounts,{
      expectedTriggers:snapshot.triggers_not_converted,strictStructure:true});
    if (report.totals.rows!==summary.plannedRows && !report.stale_plan_tables.length)
      throw new Error('E08A_BAD_PLAN_SUM');
    if (report.totals.columns!==1016 || report.totals.tables!==93) throw new Error('E08A_SOURCE_MATRIX_INCOMPLETE');
    return report;
  } finally {db.close();}
}
module.exports={candidateColumns,probeValue,auditConnection,assertSourcePath,auditFile,MAX_TEXT_BYTES,MAX_MEDIUM_BYTES};
