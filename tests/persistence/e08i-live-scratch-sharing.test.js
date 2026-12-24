'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {DatabaseSync}=require('node:sqlite');
const {SQL}=require('../fixtures/e08i-tables');
const {readConfig,exerciseTemp,TABLES,LOCK}=require('../../scripts/mariadb-e08i-sharing-parity');
const env={ACERTTAPAY_E05B_HOST:'192.0.2.1',ACERTTAPAY_E05B_PORT:'3315',
  ACERTTAPAY_E05B_DATABASE:'acerttapay_e04c_scratch',ACERTTAPAY_E05B_USER:'fictional',
  ACERTTAPAY_E05B_PASSWORD:'not-real'};
const definitions=new Map([...SQL.matchAll(/CREATE TABLE ([a-z_]+)\((.*?)\);/gs)].map(m=>[m[1],m[2]]));
function lease({failAt='',permanentUsers=false}={}){
  const db=new DatabaseSync(':memory:');
  if(permanentUsers)db.exec('CREATE TABLE users('+definitions.get('users')+')');
  let dropped=0,commits=0,rollbacks=0;const seen=[];
  const conn={
    async query(command,args=[]){
      const sql=typeof command==='string'?command:command.sql;seen.push({sql,args});
      const create=/^CREATE TEMPORARY TABLE `([a-z_]+)` LIKE `\1`$/.exec(sql);
      if(create){assert.ok(TABLES.includes(create[1]));db.exec('CREATE TEMP TABLE `'+create[1]+'`('+definitions.get(create[1])+')');return {affectedRows:0};}
      const drop=/^DROP TEMPORARY TABLE IF EXISTS `([a-z_]+)`$/.exec(sql);
      if(drop){db.exec('DROP TABLE IF EXISTS temp.`'+drop[1]+'`');dropped++;return {affectedRows:0};}
      if(failAt&&sql.includes(failAt))throw Error('E08I_INJECTED_WRITE_FAILURE');
      const statement=db.prepare(sql.replace(/\s+FOR UPDATE\b/gi,''));
      if(/^SELECT\s/i.test(sql))return statement.all(...args);
      const out=statement.run(...args);
      return {affectedRows:out.changes,insertId:out.lastInsertRowid};
    },
    async beginTransaction(){db.exec('BEGIN IMMEDIATE');},
    async commit(){db.exec('COMMIT');commits++;},
    async rollback(){db.exec('ROLLBACK');rollbacks++;},
    async release(){},close(){db.close();},
    get dropped(){return dropped;},get commits(){return commits;},get rollbacks(){return rollbacks;},get seen(){return seen;}
  };return conn;
}
const dueDate=({year,month,dueDay})=>`${year}-${String(month).padStart(2,'0')}-${String(dueDay).padStart(2,'0')}`;
test('E08-I live: flags limitadas e banco scratch obrigatorio',()=>{
  assert.equal(readConfig(env,['--check']).exercise,false);
  assert.equal(readConfig(env,['--exercise-temp']).exercise,true);
  for(const args of [[],['--apply'],['--migrate'],['--force'],['--exercise-temp','--force']])
    assert.throws(()=>readConfig(env,args),/E08I_USAGE/);
  assert.throws(()=>readConfig({...env,ACERTTAPAY_E05B_DATABASE:'acerttapay_lab'},['--check']),/E05B_SCRATCH_ONLY/);
});
test('E08-I live: 22 tabelas temporarias e compartilhamento transacional com rollback',async t=>{
  const a=lease(),b=lease({permanentUsers:true});t.after(()=>{a.close();b.close();});
  const report=await exerciseTemp(a,b,{dueDate});
  assert.equal(report.temporaryTables,22);assert.equal(report.realRowsCopied,0);
  assert.equal(report.recipientAmountCents,5002);assert.equal(report.independentContestDecision,true);
  assert.equal(a.dropped,22);assert.ok(a.commits>0&&a.rollbacks>0);
  assert.ok(b.seen.every(x=>!/^INSERT|UPDATE|DELETE/i.test(x.sql.trim())));
  assert.ok(a.seen.every(x=>!x.sql.includes(';')&&Array.isArray(x.args)));
});
test('E08-I live: erro no INSERT da notificacao aborta e limpa somente TEMPORARY',async t=>{
  const a=lease({failAt:'INSERT INTO notifications'}),b=lease({permanentUsers:true});
  t.after(()=>{a.close();b.close();});
  await assert.rejects(exerciseTemp(a,b,{dueDate}),/E08I_INJECTED_WRITE_FAILURE/);
  assert.equal(a.dropped,22);
});
test('E08-I live: script nao acessa SQLite real, nem seleciona MariaDB como engine',()=>{
  const code=fs.readFileSync(require.resolve('../../scripts/mariadb-e08i-sharing-parity.js'),'utf8');
  assert.equal(TABLES.length,22);assert.equal(LOCK,'acerttapay_e08i_sharing_temp');
  assert.match(code,/CREATE TEMPORARY TABLE/);assert.match(code,/DROP TEMPORARY TABLE IF EXISTS/);
  assert.doesNotMatch(code,/DROP DATABASE|TRUNCATE TABLE|ALTER TABLE/i);
  assert.doesNotMatch(code,/require\(['"]\.\.\/server/);
  assert.doesNotMatch(code,/data\/app\.db|ACERTTAPAY_DB_ENGINE\s*=/);
});
