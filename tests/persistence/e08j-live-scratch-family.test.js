'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const { DatabaseSync }=require('node:sqlite');
const { SQL }=require('../fixtures/e08i-tables');
const { readConfig,exerciseTemp,TABLES,LOCK }=require('../../scripts/mariadb-e08j-family-sharing-parity');
const env={ACERTTAPAY_E05B_HOST:'192.0.2.1',ACERTTAPAY_E05B_PORT:'3315',
 ACERTTAPAY_E05B_DATABASE:'acerttapay_e04c_scratch',ACERTTAPAY_E05B_USER:'fake',ACERTTAPAY_E05B_PASSWORD:'fake'};
const definitions=new Map([...SQL.matchAll(/CREATE TABLE ([a-z_]+)\((.*?)\);/gs)].map(m=>[m[1],m[2]]));
function lease({failAt='',permanentUsers=false}={}){
 const db=new DatabaseSync(':memory:');
 if(permanentUsers)db.exec('CREATE TABLE users('+definitions.get('users')+')');
 let dropped=0,committed=0,rolledBack=0;const seen=[];
 return {async query(q,args=[]){
   const sql=typeof q==='string'?q:q.sql;seen.push({sql,args});
   const create=/^CREATE TEMPORARY TABLE `([a-z_]+)` LIKE `\1`$/.exec(sql);
   if(create){assert.ok(TABLES.includes(create[1]));db.exec('CREATE TEMP TABLE `'+create[1]+'`('+definitions.get(create[1])+')');return {affectedRows:0};}
   const drop=/^DROP TEMPORARY TABLE IF EXISTS `([a-z_]+)`$/.exec(sql);
   if(drop){db.exec('DROP TABLE IF EXISTS temp.`'+drop[1]+'`');dropped++;return {affectedRows:0};}
   if(failAt&&sql.includes(failAt))throw Error('E08J_SIMULATED_SQL_FAILURE');
   const stmt=db.prepare(sql.replace(/\s+FOR UPDATE\b/gi,''));
   if(/^SELECT\s/i.test(sql))return stmt.all(...args);
   const out=stmt.run(...args);return {affectedRows:out.changes,insertId:out.lastInsertRowid};
  },
  async beginTransaction(){db.exec('BEGIN IMMEDIATE');},
  async commit(){db.exec('COMMIT');committed++;},
  async rollback(){db.exec('ROLLBACK');rolledBack++;},
  async release(){},close(){db.close();},
  get dropped(){return dropped;},get committed(){return committed;},get rolledBack(){return rolledBack;},get seen(){return seen;}
 };
}
const dueDate=({year,month,dueDay})=>`${year}-${String(month).padStart(2,'0')}-${String(dueDay).padStart(2,'0')}`;
test('E08-J live: somente check ou exercise-temp com destino scratch fixo',()=>{
 assert.equal(readConfig(env,['--check']).exercise,false);
 assert.equal(readConfig(env,['--exercise-temp']).exercise,true);
 for(const args of [[],['--apply'],['--force'],['--migrate'],['--exercise-temp','--force']])
  assert.throws(()=>readConfig(env,args),/E08J_USAGE/);
 assert.throws(()=>readConfig({...env,ACERTTAPAY_E05B_DATABASE:'acerttapay_lab'},['--check']),/E05B_SCRATCH_ONLY/);
});
test('E08-J live: familia em 22 TEMPORARY, duas sessoes, decisao individual e rollback',async t=>{
 const a=lease(),b=lease({permanentUsers:true});t.after(()=>{a.close();b.close();});
 const result=await exerciseTemp(a,b,{dueDate});
 assert.equal(result.temporaryTables,22);assert.equal(result.installments,3);
 assert.deepEqual(result.recipientAmountsCents,[5002,5002,5003]);
 assert.equal(result.realRowsCopied,0);assert.equal(result.independentContest,true);
 assert.equal(a.dropped,22);assert.ok(a.committed>0&&a.rolledBack>0);
 assert.ok(a.seen.every(q=>!q.sql.includes(';')&&Array.isArray(q.args)));
 assert.ok(b.seen.every(q=>!/^INSERT|UPDATE|DELETE/i.test(q.sql.trim())));
});
test('E08-J live: falha de segunda mutacao limpa apenas as tabelas TEMPORARY',async t=>{
 const a=lease({failAt:'INSERT INTO notifications'}),b=lease({permanentUsers:true});
 t.after(()=>{a.close();b.close();});
 await assert.rejects(exerciseTemp(a,b,{dueDate}),/E08J_SIMULATED_SQL_FAILURE/);
 assert.equal(a.dropped,22);
});
test('E08-J live: script nao abre SQLite operacional, liga engine ou permite DROP permanente',()=>{
 const text=fs.readFileSync(require.resolve('../../scripts/mariadb-e08j-family-sharing-parity.js'),'utf8');
 assert.equal(TABLES.length,22);assert.equal(LOCK,'acerttapay_e08j_family_temp');
 assert.match(text,/CREATE TEMPORARY TABLE/);assert.match(text,/DROP TEMPORARY TABLE IF EXISTS/);
 assert.doesNotMatch(text,/DROP DATABASE|TRUNCATE TABLE|ALTER TABLE|data\/app\.db|ACERTTAPAY_DB_ENGINE\s*=/i);
 assert.doesNotMatch(text,/require\(['"]\.\.\/server/);
});
