'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzeMatrix, classifyColumn, renderMarkdown } = require('../../scripts/mariadb-schema-preflight');

function matrix() {
  return { tables: [{
    table: 'people', auto_increment: true, has_check: true,
    columns: [
      { name: 'id', declared_type: 'INTEGER', pk_order: 1 },
      { name: 'user_id', declared_type: 'INTEGER' },
      { name: 'photo_url', declared_type: 'TEXT' },
      { name: 'meta_json', declared_type: 'TEXT' },
      { name: 'bytes', declared_type: 'BLOB' }
    ],
    indexes: [
      { name: 'idx_self', unique: true, partial: true, keys: [{ column: 'user_id', collation: 'BINARY' }] },
      { name: 'idx_url', unique: false, partial: false, keys: [{ column: 'photo_url', collation: 'BINARY' }] }
    ], foreign_keys: [{table: 'users',from:'user_id',to:'id'}]
  }] };
}

test('E03-B E04-P: preflight agrupa somente estruturas, sem executar SQL ou migracoes', () => {
  const report=analyzeMatrix(matrix());
  assert.equal(report.mode,'read-only-no-ddl');
  assert.equal(report.summary.tables,1);
  assert.equal(report.summary.columns,5);
  assert.equal(report.summary.foreignKeys,1);
  assert.deepEqual(report.summary.partialUniqueIndexes,[{table:'people',index:'idx_self'}]);
  assert.equal(report.summary.caseSensitiveIndexCandidates.length,1);
  assert.deepEqual(report.summary.blobColumns.map(x=>x.column), ['bytes']);
  assert.deepEqual(report.summary.jsonColumns.map(x=>x.column), ['meta_json']);
  assert.match(renderMarkdown(report),/sem DDL/);
});

test('E03-B E04-P: mapa de tipos e moeda nao usa float', () => {
  assert.match(classifyColumn('orders',{name:'amount_cents',declared_type:'INTEGER'}).manualCheck,/Centavos/);
  assert.match(classifyColumn('logos',{name:'body',declared_type:'BLOB'}).destinationCandidate,/MEDIUMBLOB/);
  assert.match(classifyColumn('json',{name:'payload_json',declared_type:'TEXT'}).destinationCandidate,/MEDIUMTEXT/);
  assert.match(classifyColumn('metrics',{name:'real_data',declared_type:'REAL'}).manualCheck,/precisao/);
});

test('E03-B E04-P: inventario invalido ou duplicado e rejeitado', () => {
  assert.throws(()=>analyzeMatrix({}),/invalida/);
  const bad=matrix(); bad.tables.push(bad.tables[0]);
  assert.throws(()=>analyzeMatrix(bad),/duplicado/);
});
