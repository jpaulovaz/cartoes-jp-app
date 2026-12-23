'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { validateSnapshot, indexedTextWidths, convertCheck, buildCandidate } = require('../../scripts/mariadb-schema-candidate');
const data = require('../../src/persistence/mariadb/schema-snapshot.json');

const make = () => buildCandidate(data);

test('E04-A: snapshot contem exatamente 93 tabelas, 1016 colunas e 167 defaults de origem', () => {
  assert.equal(validateSnapshot(data), data);
  const report = make().report;
  assert.equal(report.tables,93);
  assert.equal(report.columns,1016);
  assert.equal(report.defaults,167);
  assert.equal(report.foreignKeyConstraints,85);
  assert.equal(report.foreignKeyRows,85);
  assert.equal(report.checkCandidates,38);
});

test('E04-A: todas as 93 tabelas tem DDL em esquema explicitamente descartavel', () => {
  const {sql,report}=make();
  assert.equal((sql.match(/^CREATE TABLE /gm)||[]).length,93);
  assert.equal((sql.match(/^ALTER TABLE /gm)||[]).length,85);
  assert.equal((sql.match(/ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;/g)||[]).length,93);
  assert.ok(!/^CREATE DATABASE|^DROP TABLE|^DELETE FROM|^UPDATE .* SET|^INSERT INTO/gm.test(sql));
  assert.ok(/^CREATE TABLE `acerttapay_e04_scratch`\.`\w+`/gm.test(sql));
  assert.equal(report.blockedForProduction,true);
  assert.ok(report.blockers.some(x => /trigger/i.test(x)));
});

test('E04-A: moeda em centavos e IDs mantem tipagem inteira e logos sao MEDIUMBLOB', () => {
  const sql=make().sql;
  assert.match(sql,/`share_cents` BIGINT NOT NULL/);
  assert.match(sql,/`amount_cents` BIGINT/);
  assert.match(sql,/`body` MEDIUMBLOB/);
  assert.match(sql,/`organisations_json` MEDIUMTEXT/);
  assert.doesNotMatch(sql,/`\w+_cents`\s+(?:DOUBLE|FLOAT)/);
});

test('E04-A: tres UNIQ parciais nao sao convertidas em UNIQUE sem filtro', () => {
  const sql=make().sql;
  assert.match(sql,/`__e04_self_owner_id` BIGINT GENERATED ALWAYS AS \(CASE WHEN `profile_kind` = 'self'/);
  assert.match(sql,/UNIQUE KEY `idx_people_user_self_unique` \(`__e04_self_owner_id`\)/);
  assert.match(sql,/`__e04_nonempty_seed_key` VARCHAR\(191\).*CASE WHEN `seed_key` IS NOT NULL AND `seed_key` <> ''/);
  assert.match(sql,/UNIQUE KEY `idx_purchase_categories_seed_key` \(`user_id`, `__e04_nonempty_seed_key`\)/);
  assert.match(sql,/UNIQUE KEY `idx_monthly_finances_user_period_carry_key` \(`user_id`, `month`, `year`, `carry_key`\)/);
});

test('E04-A: CHECKs extraidos da fonte e GLOB traduzido para REGEXP', () => {
  assert.equal(convertCheck("length(last4)=4 AND last4 NOT GLOB '*[^0-9]*'"),"length(last4)=4 AND last4 NOT REGEXP '[^0-9]'");
  assert.throws(()=>convertCheck('RAISE(ABORT)'),/nao revisada|pendente/);
  const sql=make().sql;
  assert.match(sql,/CHECK \(day_of_month BETWEEN 1 AND 31\)/);
  assert.match(sql,/CHECK \(expense_kind IN \('fixed','variable'\)\)/);
  assert.doesNotMatch(sql,/\bGLOB\b/);
});

test('E04-A: todas as FKs sao explicitas e aplicadas somente apos criar as tabelas', () => {
  const sql=make().sql;
  const i=sql.indexOf('ALTER TABLE ');
  assert.ok(i>sql.lastIndexOf('CREATE TABLE '));
  assert.match(sql,/REFERENCES `acerttapay_e04_scratch`\.`users` \(`id`\)/);
  assert.match(sql,/ADD CONSTRAINT `fk_allocations_\d+` FOREIGN KEY/);
});

test('E04-A: comprimentos dos indexados respeitam E01D e teto estimado InnoDB', () => {
  const table=data.tables.find(x=>x.name==='push_subscriptions');
  const widths=indexedTextWidths(table);
  assert.equal(widths.endpoint,255);
  for (const t of data.tables) indexedTextWidths(t);
});

test('E04-A: bloqueia uso de outro schema, estrutura corrompida e default ausente', () => {
  assert.throws(()=>buildCandidate(data,'acerttapay_lab'),/somente/);
  const invalid=structuredClone(data);
  invalid.tables[0].columns[0].name='evil); DROP TABLE users; --';
  assert.throws(()=>buildCandidate(invalid),/coluna invalida/);
  const x=structuredClone(data);
  const first=x.tables.flatMap(t=>t.columns).find(c=>c.has_default);
  delete first.default_sql;
  assert.throws(()=>buildCandidate(x),/DEFAULT/);
});

test('E04-A: CLI apenas cria arquivos locais, sem dependencias de banco', () => {
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'e04a-'));
  try {
    execFileSync(process.execPath,[path.join(__dirname,'../../scripts/mariadb-schema-candidate.js'),'--output',temp],{encoding:'utf8'});
    const sql=fs.readFileSync(path.join(temp,'E04A_Candidate_Scratch_ONLY.sql'),'utf8');
    const stat=JSON.parse(fs.readFileSync(path.join(temp,'E04A_Status.json'),'utf8'));
    assert.match(sql,/^CREATE TABLE `acerttapay_e04_scratch`/m);
    assert.equal(stat.blockedForProduction,true);
    assert.ok(fs.readFileSync(path.join(temp,'E04A_Resumo.md'),'utf8').includes('Nenhuma conexao'));
    assert.throws(()=>execFileSync(process.execPath,[path.join(__dirname,'../../scripts/mariadb-schema-candidate.js'),'--database','acerttapay_lab','--output',temp],{stdio:'pipe'}));
  } finally {fs.rmSync(temp,{recursive:true,force:true});}
});
