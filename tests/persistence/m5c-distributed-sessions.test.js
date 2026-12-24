'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createMariaDbOperationalSessionsRepository,hashSid}=require('../../src/repositories/mariadbOperationalSessions.repository');
const {createMariaDbOperationalSessionStore}=require('../../src/app/mariadbOperationalSessionStore');
function sharedDb(){
  const rows=new Map();let now=Date.parse('2026-12-24T12:00:00Z');
  const db={engine:'mariadb',capabilities:{asyncTransactions:true},withTransaction:async cb=>cb({}),
    queryOne:async(sql,params)=>{
      assert.match(sql,/FROM app_http_sessions/);
      return rows.get(params[0])||null;
    },queryAll:async()=>[],execute:async(sql,params)=>{
      if(sql.startsWith('INSERT INTO app_http_sessions'))rows.set(params[0],{session_json:params[1],expires_at_ms:BigInt(params[2])});
      else if(sql.startsWith('UPDATE app_http_sessions')){
        const row=rows.get(params[1]);if(row)row.expires_at_ms=BigInt(params[0]);
      }else if(sql.startsWith('DELETE FROM app_http_sessions WHERE sid_sha256')) rows.delete(params[0]);
      else if(sql.startsWith('DELETE FROM app_http_sessions WHERE expires_at_ms')) {
        for(const [key,row] of rows)if(Number(row.expires_at_ms)<=params[0])rows.delete(key);
      }else throw Error('TEST_UNEXPECTED_SESSION_WRITE');
      return {changes:1n};
    }};
  return {db,rows,clock:()=>now,advance:ms=>{now+=ms;}};
}
const sid='A'.repeat(48);
function promisify(store,method,...args){return new Promise((resolve,reject)=>{
  store[method](...args,(err,data)=>err?reject(err):resolve(data));
});}
test('M5-C: duas instâncias usam sessões MariaDB compartilhadas, sem guardar SID em claro',async()=>{
  const shared=sharedDb();
  const a=createMariaDbOperationalSessionsRepository({persistence:shared.db,clock:shared.clock});
  const b=createMariaDbOperationalSessionsRepository({persistence:shared.db,clock:shared.clock});
  const sessionModule={Store:class {}};
  const s1=createMariaDbOperationalSessionStore({repository:a,sessionModule});
  const s2=createMariaDbOperationalSessionStore({repository:b,sessionModule});
  const data={passport:{user:41},cookie:{expires:new Date(shared.clock()+600000).toISOString()}};
  await promisify(s1,'set',sid,data);
  assert.equal(shared.rows.has(hashSid(sid)),true);
  assert.equal(shared.rows.has(sid),false);
  assert.deepEqual(await promisify(s2,'get',sid),data);
  shared.advance(600001);
  assert.equal(await promisify(s2,'get',sid),null);
  await promisify(s2,'destroy',sid);
  assert.equal(shared.rows.size,0);
});
test('M5-C: sessão inválida/expirada não é compartilhada e payload grande é rejeitado',async()=>{
  const shared=sharedDb();
  const repository=createMariaDbOperationalSessionsRepository({persistence:shared.db,clock:shared.clock});
  await assert.rejects(repository.write('short',{cookie:{}}),/MARIADB_SESSION_ID_INVALID/);
  await assert.rejects(repository.write(sid,{token:'x'.repeat(20000),cookie:{}}),/MARIADB_SESSION_OVERSIZED|MARIADB_SESSION_EXPIRY_INVALID/);
  await assert.rejects(repository.write(sid,{cookie:{expires:new Date(shared.clock()-1).toISOString()}}),/MARIADB_SESSION_EXPIRY_INVALID/);
});
