'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {
  q, TABLES, validateTemporaryTables, createTemporaryShadows,
  dropTemporaryShadows, summarizeFailure, httpJourney
} = require('../../scripts/mariadb-m1-integrated-http');

function trackedLease(failAt = -1) {
  const commands = [];
  return {
    commands,
    lease: { async query(sql) {
      commands.push(sql);
      if (commands.length === failAt) {
        const error = new Error('SECRET database SQL has credentials');
        error.code = 'ER_NONUNIQ_TABLE'; error.errno = 1066;
        throw error;
      }
      return { affectedRows: 0 };
    } }
  };
}

test('M1 PATCH: 34 tabelas homologadas incluem seis fin_v2_ e recusam qualquer SQL externo', () => {
  assert.equal(validateTemporaryTables(), 34);
  assert.equal(TABLES.filter(v => v.startsWith('fin_v2_')).length, 6);
  assert.equal(q('fin_v2_fixed_payments'), '`fin_v2_fixed_payments`');
  for (const name of ['users; DROP TABLE users', 'm1_template_users', 'users`', 'acerttapay_lab.users', '', 'other']) {
    assert.throws(() => q(name), /LAB_TABLE_NOT_ALLOWLISTED/);
  }
});

test('M1 PATCH: duas etapas TEMPORARY criam as 34 sombras sem LIKE de nomes iguais', async () => {
  const { lease, commands } = trackedLease();
  const created = [], templates = [];
  await createTemporaryShadows(lease, { created, templates });
  assert.deepEqual(created, TABLES);
  assert.deepEqual(templates, []);
  assert.equal(commands.length, 34 * 3);
  for (let i = 0; i < 34; i++) {
    const table = TABLES[i];
    assert.equal(commands[i * 3],
      `CREATE TEMPORARY TABLE \`m1_template_${table}\` LIKE \`acerttapay_e04c_scratch\`.\`${table}\``);
    assert.equal(commands[i * 3 + 1],
      `CREATE TEMPORARY TABLE \`${table}\` LIKE \`m1_template_${table}\``);
    assert.equal(commands[i * 3 + 2], `DROP TEMPORARY TABLE \`m1_template_${table}\``);
  }
  await dropTemporaryShadows(lease, created, templates);
  assert.deepEqual(commands.slice(-34), [...TABLES].reverse().map(v =>
    `DROP TEMPORARY TABLE IF EXISTS \`${v}\``));
  assert.ok(commands.every(sql => /^(CREATE TEMPORARY TABLE|DROP TEMPORARY TABLE)/.test(sql)));
});

test('M1 PATCH: falha ao criar sombra mantém template no diário e cleanup não acessa permanente', async () => {
  const { lease, commands } = trackedLease(5);
  const created = [], templates = [];
  await assert.rejects(createTemporaryShadows(lease, { created, templates }), /SECRET/);
  assert.deepEqual(created, ['users']);
  assert.deepEqual(templates, ['cards']);
  await dropTemporaryShadows(lease, created, templates);
  assert.equal(commands.at(-2), 'DROP TEMPORARY TABLE IF EXISTS `users`');
  assert.equal(commands.at(-1), 'DROP TEMPORARY TABLE IF EXISTS `m1_template_cards`');
});

test('M1 PATCH: falha na remocao imediata do template recebe limpeza secundaria', async () => {
  const { lease, commands } = trackedLease(3);
  const created = [], templates = [];
  await assert.rejects(createTemporaryShadows(lease, { created, templates }), /SECRET/);
  assert.deepEqual(created, ['users']);
  assert.deepEqual(templates, ['users']);
  await dropTemporaryShadows(lease, created, templates);
  assert.equal(commands.at(-1), 'DROP TEMPORARY TABLE IF EXISTS `m1_template_users`');
});

test('M1 PATCH: falhas de cleanup são fatais, sem fallback para DROP persistente', async () => {
  const error = new Error('SQL SECRET');
  const lease = { async query(sql) { assert.match(sql, /^DROP TEMPORARY TABLE IF EXISTS/); throw error; } };
  await assert.rejects(dropTemporaryShadows(lease, ['users'], []), /M1_TEMP_CLEANUP_FAILED/);
});

test('M1 PATCH: falha SQL gera fase, tabela e errno sem vazar query, dados ou segredo', () => {
  const original = Object.assign(new Error('SQL password="SECRET_STRING" user@example.invalid'),
    { code: 'ER_NONUNIQ_TABLE', errno: 1066, sql: 'SELECT password FROM users' });
  const wrapped = Object.assign(new Error('M1_STAGE_FAILED', { cause: original }),
    { m1Stage: 'clone_temporary', m1Table: 'users', m1HttpStep: 22, m1HttpArea: 'finance' });
  const info = summarizeFailure(wrapped);
  assert.deepEqual(info, { stage: 'clone_temporary', table: 'users', httpStep: 22,
    httpArea: 'finance', driverCode: 'ER_NONUNIQ_TABLE', driverErrno: 1066,
    errorCode: 'M1_STAGE_FAILED' });
  assert.doesNotMatch(JSON.stringify(info), /SECRET|password|SELECT|user@example|stack/i);
  assert.equal(summarizeFailure(new Error('SECRET')).errorCode, 'M1_UNEXPECTED_FAILURE');
});

test('M1 PATCH: leitura das 93 permanentes só ocorre na segunda conexão enquanto há sombra', () => {
  const source = fs.readFileSync(require.resolve('../../scripts/mariadb-m1-integrated-http'), 'utf8');
  assert.match(source, /stage = 'permanent_readonly_secondary';[\s\S]*?await checkScratchEmpty\(secondary\)/);
  assert.match(source, /mode !== '--check' && \(secondary \|\| primary\)/);
  assert.doesNotMatch(source, /stage = 'permanent_readonly_secondary';[\s\S]{0,300}?await checkScratchEmpty\(primary\)/);
});

test('M1 PATCH: diagnóstico HTTP admite somente número e área, nunca URLs ou payloads', () => {
  const evil = Object.assign(new Error('SECRET from URI /lab/password'), {
    m1Stage: 'http_journey', m1Table: 'evil;', m1HttpStep: 4, m1HttpArea: 'password'
  });
  assert.deepEqual(summarizeFailure(evil), { stage: 'http_journey', httpStep: 4,
    errorCode: 'M1_UNEXPECTED_FAILURE' });
  assert.equal(typeof httpJourney, 'function');
});

test('M1 PATCH: erro HTTP relata apenas fase, status e identificadores seguros', () => {
  const tagged = Object.assign(new Error('M1_STAGE_FAILED'), {
    m1Stage: 'http_journey', m1HttpStep: 24, m1HttpArea: 'share', m1HttpStatus: 500,
    m1InternalFailure: { status: 500, driverCode: 'ER_PARSE_ERROR', driverErrno: 1064,
      businessCode: 'SHARING_SOURCE_UNAVAILABLE', message: 'password SQL SECRET' }
  });
  const report = summarizeFailure(tagged);
  assert.deepEqual(report, { stage: 'http_journey', httpStatus: 500,
    driverCode: 'ER_PARSE_ERROR', driverErrno: 1064,
    businessCode: 'SHARING_SOURCE_UNAVAILABLE', httpStep: 24, httpArea: 'share',
    errorCode: 'M1_STAGE_FAILED' });
  assert.doesNotMatch(JSON.stringify(report), /SECRET|password|SELECT|message/i);
});

test('M1 PATCH: diagnostico do erro JavaScript e enum fixo e sem mensagem', () => {
  const tagged=Object.assign(new Error('M1_STAGE_FAILED'),{
    m1Stage:'http_journey',m1HttpStep:28,m1HttpArea:'share',m1HttpStatus:500,
    m1InternalFailure:{status:500,runtimeErrorKind:'type',message:'SECRET_SQL_PASSWORD'}
  });
  const report=summarizeFailure(tagged);
  assert.deepEqual(report,{stage:'http_journey',httpStatus:500,runtimeErrorKind:'type',
    httpStep:28,httpArea:'share',errorCode:'M1_STAGE_FAILED'});
  assert.doesNotMatch(JSON.stringify(report),/SECRET|SQL|PASSWORD|message/i);
  const evil=Object.assign(new Error('M1_STAGE_FAILED'),{m1InternalFailure:{runtimeErrorKind:'SECRET'}});
  assert.equal(summarizeFailure(evil).runtimeErrorKind,undefined);
});

test('M1 PATCH: diagnostico de modulo/linha usa allowlist sem SQL ou paths', () => {
  const tagged = Object.assign(new Error('M1_STAGE_FAILED'), {
    m1Stage:'http_journey',m1HttpStatus:500,m1HttpStep:28,m1HttpArea:'share',
    m1InternalFailure:{status:500,runtimeErrorKind:'type',runtimeModule:'sharing_repository',
      runtimeLine:48,sql:'SECRET SELECT password=unsafe',message:'SECRET'}
  });
  const report = summarizeFailure(tagged);
  assert.equal(report.runtimeModule,'sharing_repository');
  assert.equal(report.runtimeLine,48);
  assert.doesNotMatch(JSON.stringify(report),/SECRET|SELECT|password|unsafe|sql|message/i);
  tagged.m1InternalFailure.runtimeModule='forged_custom_module';
  assert.equal(summarizeFailure(tagged).runtimeModule,undefined);
  tagged.m1InternalFailure.runtimeModule='sharing_repository';
  tagged.m1InternalFailure.runtimeLine=999999;
  assert.equal(summarizeFailure(tagged).runtimeLine,undefined);
});
