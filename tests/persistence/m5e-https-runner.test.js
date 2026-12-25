'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {readArgs,safeError}=require('../../scripts/mariadb-m5e-https-live');
const env={ACERTTAPAY_E05B_HOST:'db.internal',ACERTTAPAY_E05B_PORT:'3315',
  ACERTTAPAY_E05B_DATABASE:'acerttapay_e04c_scratch',ACERTTAPAY_E05B_USER:'synthetic',
  ACERTTAPAY_E05B_PASSWORD:'not-real'};
test('M5-E: runner so aceita check e 2 TEMPORARY no SCRATCH',()=>{
  assert.equal(readArgs(['--check'],env).mode,'--check');
  assert.equal(readArgs(['--exercise-temp'],env).mode,'--exercise-temp');
  for(const mode of ['--apply','--publish','--migrate','--serve','--force','--reset'])
    assert.throws(()=>readArgs([mode],env),/M5E_USAGE/);
  assert.throws(()=>readArgs(['--check'],{...env,ACERTTAPAY_E05B_DATABASE:'acerttapay_m4_stage'}),/E05B_SCRATCH_ONLY/);
});
test('M5-E: TLS local, sem API externa, SQL permanente, .env nem coleta remota',()=>{
  const src=fs.readFileSync(path.join(__dirname,'../../scripts/mariadb-m5e-https-live.js'),'utf8');
  assert.match(src,/listen\(0,'127\.0\.0\.1'/);
  assert.match(src,/tempStatements\(\)/);
  assert.match(src,/DROP TEMPORARY TABLE/);
  assert.match(src,/TEMP_ONLY_CLEANUP_COMPLETE/);
  assert.doesNotMatch(src,/CREATE DATABASE|DROP DATABASE|CREATE USER|GRANT |\bfetch\(|dotenv\.config|axios\(/);
  const sqlite=fs.readFileSync(path.join(__dirname,'../../server.runtime.js'),'utf8');
  assert.doesNotMatch(sqlite,/mariadbPairingHttpsHandler|mariadbPairingTransportOptIn/);
});
test('M5-E: erro nao vaza nome de tabela, senha, certificados nem SQL',()=>{
  const e=new Error('FAKE_PRIVATE_TOKEN SELECT * FROM clients WHERE password = ?');
  e.code='ER_PARSE_ERROR';e.errno=1064;
  const result=safeError(e,'temporary_tables');
  assert.equal(result.driverCode,'ER_PARSE_ERROR');
  assert.equal(result.driverErrno,1064);
  assert.doesNotMatch(JSON.stringify(result),/FAKE_PRIVATE_TOKEN|SELECT|password|clients/);
});
