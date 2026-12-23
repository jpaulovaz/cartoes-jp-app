#!/usr/bin/env node
'use strict';

// E04-A: generate SQL candidate ONLY for the disposable scratch schema.
// NO driver, credentials, SQL execution, or database connection. NOT a production migration.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const SNAPSHOT = path.join(__dirname, '..', 'src', 'persistence', 'mariadb', 'schema-snapshot.json');
const SCRATCH = 'acerttapay_e04_scratch';
const NAME_RE = /^[a-z][a-z0-9_]*$/i;
const quote = (value) => '`' + value.replace(/`/g, '``') + '`';

function validateSnapshot(snapshot) {
  if (!snapshot || snapshot.snapshot_version !== 1 || !Array.isArray(snapshot.tables) || snapshot.tables.length !== 93) {
    throw new Error('E04-A: baseline estrutural invalida ou com contagem de tabelas inesperada.');
  }
  const names = new Set();
  let columns = 0; let defaults = 0;
  for (const table of snapshot.tables) {
    if (!NAME_RE.test(table.name) || names.has(table.name) || !Array.isArray(table.columns) || !Array.isArray(table.indexes) || !Array.isArray(table.foreign_keys)) {
      throw new Error('E04-A: tabela invalida ou duplicada.');
    }
    names.add(table.name);
    const cols = new Set();
    for (const col of table.columns) {
      if (!NAME_RE.test(col.name) || cols.has(col.name) || !['INTEGER', 'TEXT', 'REAL', 'BLOB'].includes(col.declared_type)) {
        throw new Error(`E04-A: coluna invalida em ${table.name}.`);
      }
      cols.add(col.name); columns++;
      if (col.has_default) {
        defaults++;
        if (typeof col.default_sql !== 'string' || !/^(?:-?\d+|'(?:[^']|'')*')$/.test(col.default_sql)) {
          throw new Error(`E04-A: DEFAULT nao mapeado ou invalido: ${table.name}.${col.name}`);
        }
      }
    }
    const pk = table.columns.filter(c => c.pk_order > 0).sort((a, b) => a.pk_order - b.pk_order);
    if (!pk.length || (table.auto_increment && (pk.length !== 1 || pk[0].declared_type !== 'INTEGER'))) {
      throw new Error(`E04-A: chave primaria nao suportada: ${table.name}`);
    }
    for (const idx of table.indexes) {
      if (!Array.isArray(idx.keys) || !idx.keys.length || !idx.keys.every(k => cols.has(k.column))) {
        throw new Error(`E04-A: indice com coluna desconhecida em ${table.name}`);
      }
    }
    if (table.has_check && (!Array.isArray(table.checks) || !table.checks.length)) {
      throw new Error(`E04-A: CHECK ausente: ${table.name}`);
    }
  }
  if (columns !== 1016 || defaults !== 167) {
    throw new Error(`E04-A: schema incompleto: colunas ${columns}, defaults ${defaults}`);
  }
  for (const t of snapshot.tables) {
    for (const fk of t.foreign_keys) {
      const parent = snapshot.tables.find(x => x.name === fk.table);
      if (!parent || !parent.columns.some(c => c.name === fk.to)) throw new Error(`E04-A: FK invalida ${t.name} -> ${fk.table}`);
    }
  }
  return snapshot;
}

function estimateIndexBytes(table, columns, widths) {
  return columns.reduce((acc, name) => {
    const c = table.columns.find(x => x.name === name);
    if (c.declared_type === 'TEXT') return acc + (widths[name] || 191) * 4;
    return acc + 8;
  }, 0);
}
function indexedTextWidths(table) {
  const indexed = new Set();
  const reduced = new Set();
  for (const idx of table.indexes) {
    const text = idx.keys.filter(k => table.columns.find(c => c.name === k.column)?.declared_type === 'TEXT');
    for (const k of text) {
      indexed.add(k.column);
      if (text.length >= 4) reduced.add(k.column);
    }
  }
  for (const c of table.columns) if (c.pk_order && c.declared_type === 'TEXT') indexed.add(c.name);
  const widths = {};
  for (const name of indexed) {
    const col = table.columns.find(c => c.name === name);
    widths[name] = reduced.has(name) ? 128 : (col.e01d_max_bytes > 191 ? 255 : 191);
    if (col.e01d_max_bytes > widths[name]) throw new Error(`E04-A: dados excedem VARCHAR proposto: ${table.name}.${name}`);
  }
  for (const idx of table.indexes) {
    const bytes = estimateIndexBytes(table, idx.keys.map(k => k.column), widths);
    if (bytes > 3072) throw new Error(`E04-A: indice maior que 3072 bytes: ${table.name}.${idx.name} (${bytes})`);
  }
  return widths;
}
function convertCheck(expression) {
  const result = expression.replace(/\bNOT\s+GLOB\s+'\*\[\^0-9\]\*'/gi, "NOT REGEXP '[^0-9]'");
  if (!/^[\w\s().\'",<>=!+*\/\[\]^-]+$/.test(result)) {
    throw new Error(`E04-A: CHECK com sintaxe nao revisada: ${expression}`);
  }
  if (/\b(?:GLOB|RAISE|SELECT|PRAGMA)\b/i.test(result)) throw new Error(`E04-A: CHECK SQLite pendente: ${expression}`);
  return result;
}
function safeIndexName(name, table) {
  if (!name.startsWith('sqlite_autoindex_')) return name;
  const hash = crypto.createHash('sha1').update(table + '|' + name).digest('hex').slice(0, 10);
  return `u_${table.slice(0, 42)}_${hash}`;
}
function renderTable(table, schema) {
  const widths = indexedTextWidths(table);
  const pk = table.columns.filter(c => c.pk_order).sort((a, b) => a.pk_order - b.pk_order);
  const lines = [];
  const notes = [];
  for (const col of table.columns) {
    let type;
    switch (col.declared_type) {
      case 'INTEGER': type = 'BIGINT'; break;
      case 'REAL': type = 'DOUBLE'; break; // Only confidence fields in E01-C; never financial cents.
      case 'BLOB': type = 'MEDIUMBLOB'; break;
      case 'TEXT': type = widths[col.name] ? `VARCHAR(${widths[col.name]}) COLLATE utf8mb4_bin` : (/(?:_json$|^json$)/i.test(col.name) ? 'MEDIUMTEXT COLLATE utf8mb4_bin' : 'TEXT COLLATE utf8mb4_bin'); break;
    }
    if (col.name.endsWith('_cents') && type !== 'BIGINT') throw new Error(`E04-A: centavos nao inteiros em ${table.name}.${col.name}`);
    let line = `  ${quote(col.name)} ${type}`;
    if (col.not_null || col.pk_order) line += ' NOT NULL';
    if (col.has_default) line += ` DEFAULT ${col.default_sql}`;
    if (table.auto_increment && pk[0].name === col.name) line += ' AUTO_INCREMENT';
    lines.push(line);
  }
  lines.push(`  PRIMARY KEY (${pk.map(c => quote(c.name)).join(', ')})`);
  for (const idx of table.indexes) {
    if (idx.origin === 'pk') continue;
    if (idx.partial && idx.unique) continue;
    const name = safeIndexName(idx.name, table.name);
    if (!NAME_RE.test(name) || name.length > 64) throw new Error(`E04-A: nome de indice invalido: ${idx.name}`);
    const cols = idx.keys.map(k => `${quote(k.column)}${k.descending ? ' DESC' : ''}`).join(', ');
    lines.push(`  ${idx.unique ? 'UNIQUE ' : ''}KEY ${quote(name)} (${cols})`);
  }
  if (table.name === 'people') {
    lines.push("  `__e04_self_owner_id` BIGINT GENERATED ALWAYS AS (CASE WHEN `profile_kind` = 'self' THEN `user_id` ELSE NULL END) PERSISTENT");
    lines.push('  UNIQUE KEY `idx_people_user_self_unique` (`__e04_self_owner_id`)');
  }
  if (table.name === 'purchase_categories') {
    lines.push("  `__e04_nonempty_seed_key` VARCHAR(191) COLLATE utf8mb4_bin GENERATED ALWAYS AS (CASE WHEN `seed_key` IS NOT NULL AND `seed_key` <> '' THEN `seed_key` ELSE NULL END) PERSISTENT");
    lines.push('  UNIQUE KEY `idx_purchase_categories_seed_key` (`user_id`, `__e04_nonempty_seed_key`)');
  }
  if (table.name === 'monthly_finances') {
    lines.push('  UNIQUE KEY `idx_monthly_finances_user_period_carry_key` (`user_id`, `month`, `year`, `carry_key`)');
  }
  for (let i = 0; i < table.checks.length; i++) {
    const expression = convertCheck(table.checks[i].expression);
    const cname = `ck_${table.name.slice(0, 38)}_${i+1}`;
    lines.push(`  CONSTRAINT ${quote(cname)} CHECK (${expression})`);
  }
  if (table.has_check && !table.checks.length) throw new Error(`E04-A: sem checks em ${table.name}`);
  return { sql:`CREATE TABLE ${quote(schema)}.${quote(table.name)} (\n${lines.join(',\n')}\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;`, notes };
}
function foreignKeys(snapshot, schema) {
  const sql = [];
  let count = 0;
  const validAction = (x) => ['NO ACTION','RESTRICT','CASCADE','SET NULL'].includes(x) ? x : null;
  for (const table of snapshot.tables) {
    const groups = new Map();
    for (const fk of table.foreign_keys) {
      if (!groups.has(fk.id)) groups.set(fk.id, []);
      groups.get(fk.id).push(fk);
    }
    for (const [id, rows] of groups) {
      rows.sort((a,b) => a.seq-b.seq);
      const to = rows[0].table;
      if (!rows.every(r=>r.table===to && r.on_update===rows[0].on_update && r.on_delete===rows[0].on_delete)) {
        throw new Error(`E04-A: FK composta inconsistente ${table.name}.${id}`);
      }
      const update=validAction(rows[0].on_update); const del=validAction(rows[0].on_delete);
      if (!update || !del) throw new Error(`E04-A: regra FK desconhecida ${table.name}.${id}`);
      const key=`fk_${table.name.slice(0,42)}_${id}`;
      sql.push(`ALTER TABLE ${quote(schema)}.${quote(table.name)} ADD CONSTRAINT ${quote(key)} FOREIGN KEY (${rows.map(x=>quote(x.from)).join(', ')}) REFERENCES ${quote(schema)}.${quote(to)} (${rows.map(x=>quote(x.to)).join(', ')}) ON DELETE ${del} ON UPDATE ${update};`);
      count++;
    }
  }
  return { sql, count };
}
function buildCandidate(snapshot, schema=SCRATCH) {
  if (schema !== SCRATCH) throw new Error(`E04-A: somente ${SCRATCH} e permitido. Nunca direcionar ao banco operacional.`);
  validateSnapshot(snapshot);
  const create = snapshot.tables.map(t => renderTable(t, schema).sql);
  const fks = foreignKeys(snapshot, schema);
  const lines = [
    '-- E04-A STRUCTURAL CANDIDATE - NOT YET EQUIVALENT TO SQLITE.',
    '-- ONLY for an independently created disposable schema acerttapay_e04_scratch.',
    '-- No DROP, no CREATE DATABASE, no data transfer, no MariaDB runtime activation.',
    '-- Critical TODO: 3 protection triggers and behavior parity; do not use in production or acerttapay_lab.',
    '-- IMPORTANT: never run this file against any other schema. All objects are qualified.',
    '', ...create, '', '-- FK constraints added after table creation.', ...fks.sql, ''
  ];
  const sql=lines.join('\n\n');
  const checks=snapshot.tables.reduce((n,t)=>n+t.checks.length,0);
  return {sql, report:{schema, tables:create.length, columns:snapshot.tables.reduce((n,t)=>n+t.columns.length,0), defaults:snapshot.tables.reduce((n,t)=>n+t.columns.filter(c=>c.has_default).length,0), indexes:snapshot.tables.reduce((n,t)=>n+t.indexes.filter(i=>i.origin!=='pk').length,0), partialUniqueIndexes:3, foreignKeyConstraints:fks.count, foreignKeyRows:snapshot.tables.reduce((n,t)=>n+t.foreign_keys.length,0), checkCandidates:checks, blockedForProduction:true, blockers:['3 protection triggers not converted/verified','CHECK semantic parity not tested on MariaDB 11.8','VARCHAR limits, Unicode/collation and trailing spaces require data and insert tests','Full SQLite DEFAULT/INSERT/UPDATE behavior and unique index parity not yet validated','No MariaDB live test executed by this generator']}};
}
function main(argv=process.argv.slice(2)) {
  const outputFlag=argv.indexOf('--output');
  if (outputFlag<0 || !argv[outputFlag+1] || argv.some(a=>a==='--database'||a==='--host'||a==='--execute'||a==='--apply'||a==='--drop')) {
    throw new Error('Uso: node scripts/mariadb-schema-candidate.js --output DIR (somente gera arquivos, nao conecta ao banco)');
  }
  const out=path.resolve(argv[outputFlag+1]);
  const {sql,report}=buildCandidate(JSON.parse(fs.readFileSync(SNAPSHOT,'utf8')));
  fs.mkdirSync(out,{recursive:true});
  fs.writeFileSync(path.join(out,'E04A_Candidate_Scratch_ONLY.sql'),sql);
  fs.writeFileSync(path.join(out,'E04A_Status.json'),JSON.stringify(report,null,2)+'\n');
  fs.writeFileSync(path.join(out,'E04A_Resumo.md'),[
    '# E04-A - Candidato de esquema MariaDB', '',
    '> Apenas para esquema DESCARTAVEL `acerttapay_e04_scratch`, ainda nao equivalente ao SQLite.', '',
    `Tabelas: ${report.tables}; colunas: ${report.columns}; defaults: ${report.defaults}; indices nao-PK: ${report.indexes}; FKs: ${report.foreignKeyConstraints}; candidatos CHECK: ${report.checkCandidates}.`, '',
    '## Pendencias para liberar equivalencia', ...report.blockers.map(x=>'- '+x), '',
    'Nenhuma conexao ou escrita de banco foi executada pela ferramenta. Nunca executar no `acerttapay_lab`.', ''
  ].join('\n'));
  console.log(`E04-A: ${report.tables} tabelas / ${report.columns} colunas / ${report.defaults} defaults. Apenas arquivos locais gerados.`);
  return report;
}
if (require.main === module) { try {main();} catch (error) { console.error(error.message); process.exitCode=1;} }
module.exports={validateSnapshot,indexedTextWidths,convertCheck,buildCandidate,main};
