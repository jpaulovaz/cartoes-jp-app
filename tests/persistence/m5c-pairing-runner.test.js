'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {readArgs,tempStatements,safeError}=require('../../scripts/mariadb-m5c-pairing-live');
const env={ACERTTAPAY_E05B_HOST:'db.internal',ACERTTAPAY_E05B_PORT:'3315',
  ACERTTAPAY_E05B_DATABASE:'acerttapay_e04c_scratch',ACERTTAPAY_E05B_USER:'restricted',
  ACERTTAPAY_E05B_PASSWORD:'synthetic-only'};
test('M5-C runner somente scratch, modos explícitos, nenhuma escrita em check',()=>{
  assert.equal(readArgs(['--check'],env).mode,'--check');
  assert.equal(readArgs(['--exercise-temp'],env).mode,'--exercise-temp');
  for(const bad of ['--serve','--force','--apply','--reset','--danger'])assert.throws(()=>readArgs([bad],env),/M5C_USAGE/);
  assert.throws(()=>readArgs(['--check'],{...env,ACERTTAPAY_E05B_DATABASE:'acerttapay_m4_stage'}),/E05B_SCRATCH_ONLY/);
});
test('M5-C DDL temporário tem nomes exclusivos, nunca tabelas permanentes',()=>{
  const statements=tempStatements();assert.equal(statements.length,2);
  assert.ok(statements.every(sql=>/^CREATE TEMPORARY TABLE app_instance_pairing_/.test(sql)));
  assert.ok(statements.every(sql=>!/(DROP DATABASE|CREATE DATABASE|CREATE USER|GRANT )/i.test(sql)));
});
test('M5-C diagnóstico remove SQL, credenciais, chave e payload',()=>{
  const e=new Error('password=PRIVATE_PWD SELECT secret from financial_transactions');
  e.code='ER_PARSE_ERROR';e.errno=1064;
  const report=safeError(e,'temporary_tables');
  assert.equal(report.driverCode,'ER_PARSE_ERROR');assert.equal(report.errno,1064);
  assert.doesNotMatch(JSON.stringify(report),/PRIVATE_PWD|SELECT|secret|financial_transactions/);
});
