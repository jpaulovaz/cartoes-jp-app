#!/usr/bin/env node
'use strict';
/**
 * E04-C ONLY: produces disposable NO-PAD schema DDL and synthetic rollback tests.
 * Never connects to a database, never alters a runtime setting or the SQLite file.
 * Source DDL is the already-reviewed E04-A structural generator, and the trigger
 * candidate is the E04-B definition validated by the user in MariaDB 11.8.9.
 */
const fs = require('node:fs');
const path = require('node:path');
const { buildCandidate } = require('./mariadb-schema-candidate');
const { buildTriggersSQL, buildTestSQL } = require('./mariadb-e04b-candidate');
const snapshot = require('../src/persistence/mariadb/schema-snapshot.json');
const SCHEMA = 'acerttapay_e04c_scratch';
const OLD_SCHEMA = 'acerttapay_e04_scratch';
const COLLATION = 'utf8mb4_nopad_bin';
const T = name => '`' + SCHEMA + '`.`' + name + '`';
const stage = sql => sql.replaceAll(OLD_SCHEMA, SCHEMA);

function preflight(expectedTables, expectedTriggers) {
  return `-- E04-C scratch guard. Must be explicitly selected and have the expected state.
DELIMITER $$
BEGIN NOT ATOMIC
  IF NOT (DATABASE() <=> '${SCHEMA}') THEN
    SIGNAL SQLSTATE '45001' SET MESSAGE_TEXT='E04C: wrong default database';
  END IF;
  IF (SELECT COUNT(*) FROM information_schema.TABLES
        WHERE TABLE_SCHEMA='${SCHEMA}' AND TABLE_TYPE='BASE TABLE') <> ${expectedTables}
     OR (SELECT COUNT(*) FROM information_schema.TRIGGERS
        WHERE TRIGGER_SCHEMA='${SCHEMA}') <> ${expectedTriggers} THEN
    SIGNAL SQLSTATE '45001' SET MESSAGE_TEXT='E04C: scratch is not in the required state';
  END IF;
END$$
DELIMITER ;
`;
}
function buildSchemaSQL() {
  const base = buildCandidate(snapshot).sql;
  if ((base.match(/^CREATE TABLE /gm) || []).length !== 93 || (base.match(/^ALTER TABLE /gm) || []).length !== 85) {
    throw new Error('E04C: unexpected base DDL shape');
  }
  const sql = stage(base).replaceAll('utf8mb4_bin', COLLATION);
  if (sql.includes(OLD_SCHEMA) || sql.includes('COLLATE=utf8mb4_bin') || sql.includes('COLLATE utf8mb4_bin')) {
    throw new Error('E04C: source collation or schema left over');
  }
  return `-- E04-C NO PAD schema CANDIDATE, only for NEW EMPTY DISPOSABLE ${SCHEMA}.
-- Never apply to acerttapay_lab or the E04-A/B scratch. No DROP, no CREATE DATABASE.
-- One time only; DDL is not atomic, a partial failure must be inspected manually.
${preflight(0,0)}\n${sql}`;
}
function buildTriggerSQL() {
  const src = stage(buildTriggersSQL());
  if ((src.match(/^CREATE TRIGGER /gm) || []).length !== 3) throw new Error('E04C: triggers not traced');
  return `-- E04-C protections; only after all 93 E04-C tables and 85 FKs exist.
${preflight(93,0)}\n${src}`;
}
function buildLegacy29SQL() {
  const src = stage(buildTestSQL());
  if ((src.match(/SET v_pass = v_pass \+ 1;/g) || []).length !== 29) throw new Error('E04C: E04B parity cases changed');
  return src.replaceAll('E04B_SYNTHETIC_PASS','E04C_REFERENCE_29_PASS');
}
function buildNoPadTestsSQL() {
  const checks = [];
  const ok = (label, expression) => {
    checks.push(`  -- ${label}\n  IF NOT (${expression}) THEN\n    SIGNAL SQLSTATE '45001' SET MESSAGE_TEXT='E04C: ${label}';\n  END IF;\n  SET v_pass = v_pass + 1;`);
  };
  const blocked = (label, sql) => {
    checks.push(`  -- ${label}\n  SET v_blocked = 0;\n  BEGIN\n    DECLARE CONTINUE HANDLER FOR SQLSTATE '23000' SET v_blocked = 1;\n    ${sql};\n  END;\n  IF v_blocked <> 1 THEN\n    SIGNAL SQLSTATE '45001' SET MESSAGE_TEXT='E04C: ${label}';\n  END IF;\n  SET v_pass = v_pass + 1;`);
  };
  ok('trailing space distinguished by NO PAD', "(_utf8mb4'Alpha' COLLATE utf8mb4_nopad_bin <> _utf8mb4'Alpha ' COLLATE utf8mb4_nopad_bin)");
  ok('lettercase distinguished by NO PAD', "(_utf8mb4'Alpha' COLLATE utf8mb4_nopad_bin <> _utf8mb4'alpha' COLLATE utf8mb4_nopad_bin)");
  ok('empty and single space distinct', "(_utf8mb4'' COLLATE utf8mb4_nopad_bin <> _utf8mb4' ' COLLATE utf8mb4_nopad_bin)");
  ok('two visually identical values equal', "(_utf8mb4'Alpha' COLLATE utf8mb4_nopad_bin = _utf8mb4'Alpha' COLLATE utf8mb4_nopad_bin)");
  // Read-only assertions above; all writes below are synthetic, reversible and contained in START TRANSACTION.
  checks.push(`  INSERT INTO ${T('users')} (id,email,created_at) VALUES
    (-954001,'e04c-user@example.invalid','2026-12-23'),
    (-954002,'e04c-user@example.invalid ','2026-12-23'),
    (-954003,'E04c-user@example.invalid','2026-12-23');`);
  ok('email UNIQUE permits trailing space', `(SELECT COUNT(*) FROM ${T('users')} WHERE id IN (-954001,-954002)) = 2`);
  ok('email UNIQUE distinguishes case', `(SELECT COUNT(*) FROM ${T('users')} WHERE id IN (-954001,-954003)) = 2`);
  ok('SQLite role default carried over', `(SELECT role FROM ${T('users')} WHERE id=-954001) = 'user'`);
  ok('SQLite status default carried over', `(SELECT status FROM ${T('users')} WHERE id=-954001) = 'active'`);
  blocked('duplicate exact email rejected', `INSERT INTO ${T('users')} (id,email,created_at) VALUES (-954004,'e04c-user@example.invalid','2026-12-23')`);
  checks.push(`  INSERT INTO ${T('purchase_categories')}
    (id,user_id,name,normalized_name,seed_key,created_at,updated_at) VALUES
    (-954011,-954001,'E04C A','e04c-a','e04c-seed','2026-12-23','2026-12-23'),
    (-954012,-954001,'E04C B','e04c-b','e04c-seed ','2026-12-23','2026-12-23'),
    (-954013,-954001,'E04C C','e04c-c','E04c-seed','2026-12-23','2026-12-23');`);
  ok('seed UNIQUE permits trailing space', `(SELECT COUNT(*) FROM ${T('purchase_categories')} WHERE user_id=-954001) = 3`);
  ok('seed UNIQUE permits different case', `(SELECT COUNT(*) FROM ${T('purchase_categories')} WHERE user_id=-954001 AND seed_key='E04c-seed') = 1`);
  blocked('seed UNIQUE rejects exact duplicate', `INSERT INTO ${T('purchase_categories')} (id,user_id,name,normalized_name,seed_key,created_at,updated_at) VALUES (-954014,-954001,'E04C D','e04c-d','e04c-seed','2026-12-23','2026-12-23')`);
  checks.push(`  INSERT INTO ${T('purchase_categories')}
    (id,user_id,name,normalized_name,seed_key,created_at,updated_at) VALUES
    (-954015,-954001,'E04C E','e04c-norm',NULL,'2026-12-23','2026-12-23'),
    (-954016,-954001,'E04C F','e04c-norm ',NULL,'2026-12-23','2026-12-23');`);
  ok('normalized_name UNIQUE distinguishes spaces', `(SELECT COUNT(*) FROM ${T('purchase_categories')} WHERE id IN (-954015,-954016)) = 2`);
  blocked('normalized_name UNIQUE rejects exact duplicate', `INSERT INTO ${T('purchase_categories')} (id,user_id,name,normalized_name,created_at,updated_at) VALUES (-954017,-954001,'E04C G','e04c-norm','2026-12-23','2026-12-23')`);
  checks.push(`  INSERT INTO ${T('pluggy_institution_logo_cache')}
    (source_url,content_type,body,sha256,fetched_at,expires_at)
    VALUES ('https://e04c.invalid/logo','image/png',REPEAT(_binary'x',70000),REPEAT('a',64),'2026-12-23','2026-12-24');`);
  ok('MEDIUMBLOB preserves 70000-byte payload', `(SELECT OCTET_LENGTH(body) FROM ${T('pluggy_institution_logo_cache')} WHERE source_url='https://e04c.invalid/logo') = 70000`);
  checks.push(`  INSERT INTO ${T('monthly_finances')} (id,user_id,month,year,type,amount_cents)
    VALUES (-954041,-954001,12,2026,'expense',250000000000);`);
  ok('financial amount persists as BIGINT cents', `(SELECT amount_cents FROM ${T('monthly_finances')} WHERE id=-954041) = 250000000000`);
  const expected = (checks.join('\n').match(/SET v_pass = v_pass \+ 1;/g) || []).length;
  return `-- E04-C: NO PAD semantical checks with ROLLBACK (synthetic data only).
-- Requires an EMPTY ${SCHEMA} with 93 tables, 85 FKs, 38 CHECK and 3 triggers.
-- Never run on an existing user database. No DROP, TRUNCATE, DELETE or COMMIT.
DELIMITER $$
BEGIN NOT ATOMIC
  DECLARE v_pass INT DEFAULT 0;
  DECLARE v_blocked INT DEFAULT 0;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  IF NOT (DATABASE() <=> '${SCHEMA}') THEN
    SIGNAL SQLSTATE '45001' SET MESSAGE_TEXT='E04C: wrong default database';
  END IF;
  IF (SELECT COUNT(*) FROM information_schema.TABLES
      WHERE TABLE_SCHEMA='${SCHEMA}' AND TABLE_TYPE='BASE TABLE') <> 93
     OR (SELECT COUNT(*) FROM information_schema.TRIGGERS
      WHERE TRIGGER_SCHEMA='${SCHEMA}') <> 3
     OR (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
      WHERE TABLE_SCHEMA='${SCHEMA}' AND CONSTRAINT_TYPE='FOREIGN KEY') <> 85 THEN
    SIGNAL SQLSTATE '45001' SET MESSAGE_TEXT='E04C: schema preflight mismatch';
  END IF;
  IF (SELECT COUNT(*) FROM ${T('users')}) <> 0
     OR (SELECT COUNT(*) FROM ${T('purchase_categories')}) <> 0
     OR (SELECT COUNT(*) FROM ${T('pluggy_institution_logo_cache')}) <> 0
     OR (SELECT COUNT(*) FROM ${T('monthly_finances')}) <> 0 THEN
    SIGNAL SQLSTATE '45001' SET MESSAGE_TEXT='E04C: scratch is not empty';
  END IF;
  START TRANSACTION;
${checks.join('\n')}
  IF v_pass <> ${expected} THEN
    SIGNAL SQLSTATE '45001' SET MESSAGE_TEXT='E04C: incomplete checks';
  END IF;
  ROLLBACK;
  SELECT 'E04C_NOPAD_PARITY_PASS' AS status, v_pass AS tests_passed,
    '${SCHEMA}' AS schema_checked, 'ROLLBACK_COMPLETE' AS cleanup;
END$$
DELIMITER ;
`;
}
function buildReadOnlySQL() {
  return `-- E04-C read-only inspection. ONLY queries ${SCHEMA} and schema metadata.
SELECT 'tables' AS metric,COUNT(*) AS observed,93 AS target FROM information_schema.TABLES
 WHERE TABLE_SCHEMA='${SCHEMA}' AND TABLE_TYPE='BASE TABLE'
UNION ALL SELECT 'columns',COUNT(*),1018 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA='${SCHEMA}'
UNION ALL SELECT 'foreign_keys',COUNT(*),85 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA='${SCHEMA}' AND CONSTRAINT_TYPE='FOREIGN KEY'
UNION ALL SELECT 'checks',COUNT(*),38 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA='${SCHEMA}' AND CONSTRAINT_TYPE='CHECK'
UNION ALL SELECT 'triggers',COUNT(*),3 FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA='${SCHEMA}'
UNION ALL SELECT 'text_columns_with_unexpected_collation',COUNT(*),0 FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA='${SCHEMA}' AND COLLATION_NAME IS NOT NULL AND COLLATION_NAME <> '${COLLATION}';
SELECT 'unexpected_table_collation' AS metric,TABLE_NAME,TABLE_COLLATION FROM information_schema.TABLES
 WHERE TABLE_SCHEMA='${SCHEMA}' AND TABLE_TYPE='BASE TABLE' AND TABLE_COLLATION <> '${COLLATION}';
SELECT 'blob_column' AS metric,TABLE_NAME,COLUMN_NAME,DATA_TYPE FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA='${SCHEMA}' AND TABLE_NAME='pluggy_institution_logo_cache' AND COLUMN_NAME='body';
SELECT 'triggers' AS metric,TRIGGER_NAME,EVENT_MANIPULATION FROM information_schema.TRIGGERS
 WHERE TRIGGER_SCHEMA='${SCHEMA}' ORDER BY TRIGGER_NAME;
SELECT (_utf8mb4'ABC' COLLATE ${COLLATION} = _utf8mb4'ABC ' COLLATE ${COLLATION})
 AS nopad_treats_trailing_spaces_equal;
`;
}
function buildFiles() {
  const schemaSQL=buildSchemaSQL();
  const triggerSQL=buildTriggerSQL();
  const legacy=buildLegacy29SQL();
  const parity=buildNoPadTestsSQL();
  const check=buildReadOnlySQL();
  if ([schemaSQL,triggerSQL,legacy,parity].some(x => x.includes(OLD_SCHEMA)) ||
      [schemaSQL,triggerSQL,legacy,parity,check].some(x => /`acerttapay_lab`|`acerttapay_e04_scratch`/.test(x))) {
    throw new Error('E04C: unexpected cross-schema reference');
  }
  return {
    'E04C_Schema_New_Scratch_ONLY.sql':schemaSQL,
    'E04C_Triggers_New_Scratch_ONLY.sql':triggerSQL,
    'E04C_Reference_29_ROLLBACK.sql':legacy,
    'E04C_Nopad_Parity_ROLLBACK.sql':parity,
    'E04C_Readonly_Check.sql':check
  };
}
function main(argv=process.argv.slice(2)) {
  if (argv.length!==2 || argv[0]!=='--output' || !argv[1] || argv[1].startsWith('-')) {
    throw new Error('Usage: node scripts/mariadb-e04c-candidate.js --output /tmp/acerttapay-e04c');
  }
  const dir=path.resolve(argv[1]);
  const files=buildFiles();
  fs.mkdirSync(dir,{recursive:true});
  for (const [name,body] of Object.entries(files)) fs.writeFileSync(path.join(dir,name),body,'utf8');
  fs.writeFileSync(path.join(dir,'E04C_Resumo.md'),[
    '# E04-C — Novo esquema descartavel NO PAD','','- Alvo FIXO: `'+SCHEMA+'`. Nenhum DROP ou DDL executado pelo gerador.',
    '- SQL de 93 tabelas + 85 FKs; 3 triggers equivalentes E04-B; ensaio de 29 casos originais + '+
      ((files['E04C_Nopad_Parity_ROLLBACK.sql'].match(/SET v_pass = v_pass \+ 1;/g) || []).length)+' casos NO PAD.',
    '- Todos os testes sao sinteticos e usam ROLLBACK. As triggers e tabelas, quando aplicadas manualmente, persistem.',
    '- DDL e candidata, nao migration idempotente; falha parcial exige diagnostico sem reexecutar.',
    '- O runtime permanece SQLite. MariaDB `acerttapay_lab` nunca e tocado.',
    '- LIMITACOES: sem equivalencia de todos os DEFAULT/CHECK/VARCHAR, concorrencia ou transacoes MariaDB em producao.',''
  ].join('\n'));
  console.log('E04-C: arquivos locais gerados para '+SCHEMA+'; 0 conexoes, 0 DDL executado.');
  return files;
}
if (require.main===module) { try { main(); } catch (error) { console.error(error.message); process.exitCode=1; } }
module.exports={SCHEMA,COLLATION,buildSchemaSQL,buildTriggerSQL,buildLegacy29SQL,buildNoPadTestsSQL,buildReadOnlySQL,buildFiles,main};
