'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {readArgs,safeError}=require('../../scripts/mariadb-m5d-bootstrap-live');
const env={ACERTTAPAY_E05B_HOST:'db.internal',ACERTTAPAY_E05B_PORT:'3315',
  ACERTTAPAY_E05B_DATABASE:'acerttapay_e04c_scratch',ACERTTAPAY_E05B_USER:'synthetic',
  ACERTTAPAY_E05B_PASSWORD:'not-real'};
test('M5-D: runner permite somente check e TEMPORARY no scratch',()=>{
  assert.equal(readArgs(['--check'],env).mode,'--check');
  assert.equal(readArgs(['--exercise-temp'],env).mode,'--exercise-temp');
  for(const arg of ['--publish','--apply','--serve-temp','--force','--migrate','--reset'])
    assert.throws(()=>readArgs([arg],env),/M5D_USAGE/);
  assert.throws(()=>readArgs(['--check'],{...env,ACERTTAPAY_E05B_DATABASE:'acerttapay_m4_stage'}),/E05B_SCRATCH_ONLY/);
});
test('M5-D: não cria tabelas permanentes, não usa API externa e não registra segredo sintético',()=>{
  const src=fs.readFileSync(path.join(__dirname,'../../scripts/mariadb-m5d-bootstrap-live.js'),'utf8');
  assert.match(src,/CREATE TEMPORARY TABLE|tempStatements\(\)/);
  assert.match(src,/DROP TEMPORARY TABLE/);
  assert.doesNotMatch(src,/\bfetch\(|https\.request\(|axios\(|dotenv\.config|CREATE DATABASE|DROP DATABASE|GRANT /);
  assert.match(src,/M5D_SEALED_BOOTSTRAP_PASS/);
});
test('M5-D: erro SQL não expõe conexão, payload ou parâmetros',()=>{
  const error=new Error('VERY_PRIVATE_TEXT SELECT * FROM users WHERE password = ?');
  error.code='ER_PARSE_ERROR';error.errno=1064;
  const clean=safeError(error,'temporary_tables');
  assert.equal(clean.driverCode,'ER_PARSE_ERROR');
  assert.equal(clean.driverErrno,1064);
  assert.doesNotMatch(JSON.stringify(clean),/VERY_PRIVATE_TEXT|password|SELECT/);
});
