#!/usr/bin/env node
'use strict';

// E04-P: inventario de conversao ESTRUTURAL, jamais gerador de DDL.
// Sem banco, segredos, dependencias adicionais ou SQL executavel.
const fs = require('node:fs');
const path = require('node:path');

function validateMatrix(matrix) {
  if (!matrix || !Array.isArray(matrix.tables) || !matrix.tables.length) {
    throw new Error('Matriz E01-C invalida: campo tables ausente ou vazio.');
  }
  const tableNames = new Set();
  for (const table of matrix.tables) {
    if (typeof table.table !== 'string' || !/^[a-zA-Z0-9_]+$/.test(table.table) || tableNames.has(table.table)) {
      throw new Error('Matriz E01-C: nome de tabela invalido ou duplicado.');
    }
    tableNames.add(table.table);
    if (!Array.isArray(table.columns) || !table.columns.length || !Array.isArray(table.indexes) || !Array.isArray(table.foreign_keys)) {
      throw new Error(`Matriz E01-C: estrutura incompleta para ${table.table}.`);
    }
    for (const col of table.columns) {
      if (typeof col.name !== 'string' || !/^[a-zA-Z0-9_]+$/.test(col.name)) throw new Error(`Coluna invalida em ${table.table}`);
    }
  }
  return matrix;
}

function classifyColumn(tableName, column) {
  const type = String(column.declared_type || '').trim().toUpperCase();
  const key = String(column.name || '').toLowerCase();
  if (/^(?:INTEGER|INT|BIGINT|SMALLINT|TINYINT)(?:\s|$)/.test(type)) {
    return {
      family: 'integer',
      destinationCandidate: 'BIGINT (avaliar faixa, identidade e booleanos)',
      manualCheck: /(?:_cents|^id$|_id$)/.test(key) ? 'Centavos/IDs: exatidao, FK e intervalos.' : 'Faixa e default; SQLite aceita tipos mistos.'
    };
  }
  if (/^(?:REAL|FLOAT|DOUBLE)(?:\s|$)/.test(type)) {
    return { family: 'real', destinationCandidate: 'DOUBLE (validar uso; nunca dinheiro)', manualCheck: 'Valores fracionarios/precisao necessitam equivalencia.' };
  }
  if (/^(?:BLOB)(?:\s|$)/.test(type)) {
    return { family: 'blob', destinationCandidate: 'MEDIUMBLOB (confirmar tamanho maximo futuro)', manualCheck: 'Dados binarios, integridade byte a byte e limites de pacote.' };
  }
  if (/^(?:TEXT|VARCHAR|CHAR|CLOB)(?:\s|\(|$)/.test(type)) {
    return { family: 'text', destinationCandidate: /(?:_json$|^json$)/.test(key) ? 'MEDIUMTEXT (JSON em crescimento)' : 'TEXT ou VARCHAR (dimensionamento manual)', manualCheck: 'Collation, case sensitivity, NULL, indices e comprimento.' };
  }
  if (!type) return { family: 'undeclared', destinationCandidate: 'REVISAR (sem tipo declarado)', manualCheck: 'Requer regra manual.' };
  return { family: 'other', destinationCandidate: `REVISAR ${type}`, manualCheck: 'Tipo SQLite fora das familias analisadas.' };
}

function analyzeMatrix(input) {
  const matrix = validateMatrix(input);
  const summary = { tables: matrix.tables.length, columns: 0, indexes: 0, foreignKeys: 0, checks: 0, partialUniqueIndexes: [], caseSensitiveIndexCandidates: [], blobColumns: [], jsonColumns: [], byFamily: {}, tablesWithAutoIncrement: [] };
  const tablePlan = [];
  for (const table of matrix.tables) {
    const tableRow = { table: table.table, columnCount: table.columns.length, foreignKeyCount: table.foreign_keys.length, indexCount: table.indexes.length, hasCheck: !!table.has_check, hasAutoIncrement: !!table.auto_increment, conversionNotes: [] };
    summary.columns += table.columns.length;
    summary.indexes += table.indexes.length;
    summary.foreignKeys += table.foreign_keys.length;
    if (table.has_check) summary.checks++;
    if (table.auto_increment) summary.tablesWithAutoIncrement.push(table.table);
    const textNames = new Set(table.columns.filter(c => classifyColumn(table.table,c).family === 'text').map(c => c.name));
    for (const col of table.columns) {
      const info = classifyColumn(table.table, col);
      summary.byFamily[info.family] = (summary.byFamily[info.family] || 0) + 1;
      if (info.family === 'blob') summary.blobColumns.push({ table: table.table, column: col.name, suggestedType: info.destinationCandidate });
      if (info.family === 'text' && /(?:_json$|^json$)/i.test(col.name)) summary.jsonColumns.push({ table: table.table, column: col.name });
    }
    for (const index of table.indexes) {
      if (index.partial && index.unique) {
        summary.partialUniqueIndexes.push({ table: table.table, index: index.name });
        tableRow.conversionNotes.push(`UNIQUE parcial ${index.name}: exige condicao original e estrategia de coluna gerada.`);
      }
      if ((index.keys || []).some(key => key.column && textNames.has(key.column) && String(key.collation).toUpperCase() === 'BINARY')) {
        summary.caseSensitiveIndexCandidates.push({ table: table.table, index: index.name });
      }
    }
    if (table.has_check) tableRow.conversionNotes.push('Validar CHECK e semantica de NULL/valores SQLite.');
    if (table.foreign_keys.length) tableRow.conversionNotes.push('Validar FKs compostas, ordem de carga e indices InnoDB.');
    if (table.auto_increment) tableRow.conversionNotes.push('Definir AUTO_INCREMENT/identidade e manter IDs na transferencia.');
    tablePlan.push(tableRow);
  }
  return { mode: 'read-only-no-ddl', baseline: 'E01-C SQLite snapshot', summary, tablePlan,
    mandatoryManualChecks: [
      'Comparar 3 triggers de protecao com regra vigente de migracao 7.1, inclusive edicao manual de categoria Pluggy.',
      'Proteger a semantica dos indices UNIQUE condicionais sem tornar NULL/strings vazias equivalentes.',
      'Validar charset/collation coluna a coluna. SQLite BINARY nao equivale a collation global accent-insensitive.',
      'Preservar centavos inteiros e IDs; nunca converter dinheiro para DOUBLE.',
      'Conferir CHECK, FK, defaults, datas, JSON e coercoes SQLite; nao executar migrations SQLite no MariaDB.',
      'Implementar scripts E04 em fase separada. Nenhum SQL ou banco e criado por este preflight.'
    ] };
}

function renderMarkdown(report) {
  const s = report.summary;
  const lines = [
    '# AcerttaPay E04-P — Preflight do esquema MariaDB (sem DDL)', '',
    '> Diagnostico estatico do inventario E01-C. Nao executa SQL, nao gera schema definitivo.', '',
    '| Medida | Quantidade |', '|---|---:|',
    `| Tabelas | ${s.tables} |`, `| Colunas | ${s.columns} |`, `| Indices SQLite (inclui automaticos) | ${s.indexes} |`,
    `| FKs declaradas | ${s.foreignKeys} |`, `| Tabelas com CHECK | ${s.checks} |`,
    `| UNIQUEs parciais | ${s.partialUniqueIndexes.length} |`, `| Colunas BLOB | ${s.blobColumns.length} |`,
    `| Colunas JSON candidatas a MEDIUMTEXT | ${s.jsonColumns.length} |`, '',
    '## Familias de tipos', '', ...Object.entries(s.byFamily).sort((a,b)=>a[0].localeCompare(b[0])).map(([name,count])=>`- ${name}: ${count}`), '',
    '## UNIQUEs parciais', '', ...s.partialUniqueIndexes.map(x=>`- \`${x.table}\`.\`${x.index}\` (conversao manual)`), '',
    '## Candidatos BLOB', '', ...s.blobColumns.map(x=>`- \`${x.table}.${x.column}\` → \`MEDIUMBLOB\` candidata`), '',
    '## Revisoes obrigatorias', '', ...report.mandatoryManualChecks.map(item=>`- ${item}`), '',
    '**Status:** proposta de conversao; nao equivale a migration aprovada nem executada.'
  ];
  return lines.join('\n') + '\n';
}

function main(argv = process.argv.slice(2)) {
  const index = argv.indexOf('--matrix');
  const outIndex = argv.indexOf('--output');
  if (index < 0 || !argv[index + 1] || (outIndex >= 0 && !argv[outIndex + 1])) {
    throw new Error('Uso: node scripts/mariadb-schema-preflight.js --matrix E01C_Matriz_Estrutural.json [--output DIR]');
  }
  const matrix = JSON.parse(fs.readFileSync(path.resolve(argv[index + 1]), 'utf8'));
  const report = analyzeMatrix(matrix);
  if (outIndex >= 0) {
    const dir = path.resolve(argv[outIndex + 1]);
    fs.mkdirSync(dir,{ recursive: true });
    fs.writeFileSync(path.join(dir, 'E04_Preflight_Agregado.json'),JSON.stringify(report,null,2)+'\n');
    fs.writeFileSync(path.join(dir, 'E04_Preflight_Resumo.md'),renderMarkdown(report));
  }
  console.log(`E04-P somente leitura: ${report.summary.tables} tabelas, ${report.summary.columns} colunas, ${report.summary.partialUniqueIndexes.length} UNIQUEs parciais. Nenhum SQL executado.`);
  return report;
}

if (require.main === module) {
  try { main(); } catch (error) { console.error('E04-P:', error.message); process.exitCode=1; }
}
module.exports={ validateMatrix,classifyColumn,analyzeMatrix,renderMarkdown,main };
