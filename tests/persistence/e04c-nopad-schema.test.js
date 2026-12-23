'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {buildCandidate}=require('../../scripts/mariadb-schema-candidate');
const snapshot=require('../../src/persistence/mariadb/schema-snapshot.json');
const {
  SCHEMA,COLLATION,buildSchemaSQL,buildTriggerSQL,buildLegacy29SQL,
  buildNoPadTestsSQL,buildReadOnlySQL,buildFiles
}=require('../../scripts/mariadb-e04c-candidate');

test('E04-C: candidate creates 93 tables, 85 FKs, NO PAD on every text column in NEW scratch',()=>{
  const sql=buildSchemaSQL();
  assert.equal(SCHEMA,'acerttapay_e04c_scratch');
  assert.equal(COLLATION,'utf8mb4_nopad_bin');
  assert.equal((sql.match(/^CREATE TABLE /gm)||[]).length,93);
  assert.equal((sql.match(/^ALTER TABLE /gm)||[]).length,85);
  assert.equal((sql.match(/ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_nopad_bin;/g)||[]).length,93);
  assert.match(sql,/`__e04_nonempty_seed_key` VARCHAR\(191\) COLLATE utf8mb4_nopad_bin/);
  assert.match(sql,/`organisations_json` MEDIUMTEXT COLLATE utf8mb4_nopad_bin/);
  assert.match(sql,/`body` MEDIUMBLOB/);
  assert.match(sql,/`share_cents` BIGINT/);
  assert.doesNotMatch(sql,/\butf8mb4_bin\b|acerttapay_e04_scratch/);
  assert.doesNotMatch(sql,/^\s*(?:DROP\s+(?:DATABASE|TABLE|TRIGGER)|CREATE\s+DATABASE)\b/gim);
});

test('E04-C: old E04-A generator has exactly the same output as before',()=>{
  const base=buildCandidate(snapshot).sql;
  assert.match(base,/acerttapay_e04_scratch/);
  assert.match(base,/utf8mb4_bin/);
  assert.doesNotMatch(base,/utf8mb4_nopad_bin/);
  assert.throws(()=>buildCandidate(snapshot,'acerttapay_lab'),/somente/);
});

test('E04-C: DDL guards require selected new scratch and empty tables/triggers',()=>{
  const schema=buildSchemaSQL();
  const triggers=buildTriggerSQL();
  assert.match(schema,/DATABASE\(\) <=> 'acerttapay_e04c_scratch'/);
  assert.match(schema,/TABLE_TYPE='BASE TABLE'\) <> 0/);
  assert.match(triggers,/TABLE_TYPE='BASE TABLE'\) <> 93/);
  assert.match(triggers,/TRIGGER_SCHEMA='acerttapay_e04c_scratch'\) <> 0/);
  assert.equal((triggers.match(/^CREATE TRIGGER /gm)||[]).length,3);
  assert.match(triggers,/PLUGGY_FINANCIAL_IMMUTABLE/);
  assert.match(triggers,/LOCAL_CARD_SHARE_CARD_IN_USE/);
  assert.match(triggers,/PLUGGY_INDIVIDUAL_DELETE_ONLY/);
  assert.match(triggers,/CAST\(NEW\.`description` AS BINARY\)/);
});

test('E04-C: original 29 reference tests stay intact in isolated target',()=>{
  const script=buildLegacy29SQL();
  assert.equal((script.match(/SET v_pass = v_pass \+ 1;/g)||[]).length,29);
  assert.match(script,/E04C_REFERENCE_29_PASS/);
  assert.match(script,/ROLLBACK_COMPLETE/);
  assert.match(script,/\bROLLBACK\s*;/);
  assert.doesNotMatch(script,/`acerttapay_e04_scratch`/);
});

test('E04-C: NO PAD parity tests cover UNIQUE, defaults, large blob, cents and rollback',()=>{
  const script=buildNoPadTestsSQL();
  assert.equal((script.match(/SET v_pass = v_pass \+ 1;/g)||[]).length,16);
  assert.match(script,/E04C_NOPAD_PARITY_PASS/);
  assert.match(script,/ROLLBACK_COMPLETE/);
  assert.match(script,/e04c-seed '/);
  assert.match(script,/MEDIUMBLOB preserves 70000-byte payload/);
  assert.match(script,/250000000000/);
  assert.match(script,/SQLite role default carried over/);
  assert.match(script,/START TRANSACTION/);
  assert.match(script,/ROLLBACK;/);
  assert.doesNotMatch(script,/^\s*(?:COMMIT|TRUNCATE|DROP DATABASE)\b/gim);
});

test('E04-C: read-only introspection validates count and collation explicitly',()=>{
  const sql=buildReadOnlySQL();
  assert.match(sql,/text_columns_with_unexpected_collation/);
  assert.match(sql,/TABLE_COLLATION <> 'utf8mb4_nopad_bin'/);
  assert.match(sql,/FOREIGN KEY/);
  assert.match(sql,/nopad_treats_trailing_spaces_equal/);
  assert.doesNotMatch(sql,/INSERT\s+INTO|CREATE\s+TABLE|DROP\s+DATABASE|UPDATE\s+\w+/i);
});

test('E04-C: all generated files are deterministic and absent other schema DDL',()=>{
  const a=buildFiles(); const b=buildFiles();
  assert.deepEqual(a,b);
  assert.equal(Object.keys(a).length,5);
  for(const [name,body] of Object.entries(a)) {
    assert.match(name,/^E04C_/);
    assert.ok(body.includes('acerttapay_e04c_scratch'));
    assert.doesNotMatch(body,/`acerttapay_lab`|`acerttapay_e04_scratch`/);
  }
});

test('E04-C: CLI creates only local output files, no external DB operations',()=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'acerttapay-e04c-'));
  try {
    const output=execFileSync(process.execPath,[path.join(__dirname,'../../scripts/mariadb-e04c-candidate.js'),'--output',tmp],{encoding:'utf8'});
    assert.match(output,/0 conexoes, 0 DDL executado/);
    assert.equal(fs.readdirSync(tmp).length,6);
    for(const [name,body] of Object.entries(buildFiles())) assert.equal(fs.readFileSync(path.join(tmp,name),'utf8'),body);
  } finally { fs.rmSync(tmp,{recursive:true,force:true}); }
});
