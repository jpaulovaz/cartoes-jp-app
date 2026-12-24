'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {DatabaseSync} = require('node:sqlite');
const {
  readConfig,exerciseTemporaryNotifications,CREATE_TEMP,DROP_TEMP,LOCK
} = require('../../scripts/mariadb-e08e-notification-parity');

const env = {
  ACERTTAPAY_E05B_HOST:'192.168.0.124',ACERTTAPAY_E05B_PORT:'3315',
  ACERTTAPAY_E05B_DATABASE:'acerttapay_e04c_scratch',
  ACERTTAPAY_E05B_USER:'synthetic',ACERTTAPAY_E05B_PASSWORD:'not-a-real-secret'
};
const MOCK_TABLE = `CREATE TABLE notifications (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, href TEXT, type TEXT,
  is_read INTEGER NOT NULL DEFAULT 0, read_at TEXT
);`;

function lease({failUpdate=false,permanent=false}={}) {
  const db=new DatabaseSync(':memory:');
  if(permanent) db.exec(MOCK_TABLE);
  let opened=permanent,rollbacks=0,commits=0,dropped=0;
  const writes=[];
  const l={
    async query(sql,params=[]) {
      if(sql===CREATE_TEMP) {
        assert.equal(opened,false);
        db.exec(MOCK_TABLE);opened=true;return {affectedRows:0};
      }
      if(sql===DROP_TEMP){db.exec('DROP TABLE IF EXISTS notifications');opened=false;dropped++;return {affectedRows:0};}
      if(failUpdate && /^UPDATE notifications /i.test(sql)) throw new Error('E08E_INJECTED_SQL_FAILURE');
      const stmt=db.prepare(typeof sql==='string'?sql:sql.sql);
      if(/^SELECT /i.test(sql)) {
        stmt.setReadBigInts(true);
        return stmt.all(...params).map(row=>({
          ...row, ...(Object.hasOwn(row,'is_read')?{is_read:Number(row.is_read)}:{})
        }));
      }
      writes.push({sql,params});
      const result=stmt.run(...params);
      return {affectedRows:result.changes,insertId:result.lastInsertRowid};
    },
    async beginTransaction(){db.exec('BEGIN');},
    async rollback(){rollbacks++;db.exec('ROLLBACK');},
    async commit(){commits++;db.exec('COMMIT');},
    async release(){},
    close(){db.close();},
    get rollbacks(){return rollbacks;},get commits(){return commits;},get dropped(){return dropped;},
    get writes(){return writes;},get opened(){return opened;}
  };
  return l;
}

test('E08-E: CLI is explicit, scratch-only and never accepts automatic migration switches',()=>{
  assert.equal(readConfig(env,['--check']).exercise,false);
  assert.equal(readConfig(env,['--exercise-temp']).exercise,true);
  for(const args of [[],['--all'],['--apply'],['--exercise-temp','--force'],['--check','--exercise-temp']]){
    assert.throws(()=>readConfig(env,args),/E08E_USAGE/);
  }
  assert.throws(()=>readConfig({...env,ACERTTAPAY_E05B_DATABASE:'acerttapay_lab'},['--check']),/E05B_SCRATCH_ONLY/);
  assert.throws(()=>readConfig({...env,ACERTTAPAY_E05B_PASSWORD:''},['--check']),/E05B_PASSWORD_REQUIRED/);
});

test('E08-E: temp shadow MariaDB adapter tests bigint, per-user updates and mandatory rollback',async t=>{
  const a=lease(),b=lease({permanent:true}); t.after(()=>{a.close();b.close();});
  const result=await exerciseTemporaryNotifications(a,b);
  assert.equal(result.realRowsCopied,0);
  assert.equal(result.temporaryOnly,true);
  assert.equal(result.isolated,true);
  assert.equal(a.rollbacks,1);
  assert.equal(a.commits,0);
  assert.equal(a.dropped,1);
  assert.equal(a.opened,false);
  assert.equal(b.writes.length,0);
  assert.ok(a.writes.every(({sql,params})=>Array.isArray(params) && !/;/.test(sql)));
});

test('E08-E: midway DML failure rolls back and drops only session-local table',async t=>{
  const a=lease({failUpdate:true}),b=lease({permanent:true});t.after(()=>{a.close();b.close();});
  await assert.rejects(exerciseTemporaryNotifications(a,b),/E08E_INJECTED_SQL_FAILURE/);
  assert.equal(a.rollbacks,1);
  assert.equal(a.commits,0);
  assert.equal(a.dropped,1);
  assert.equal(a.opened,false);
  assert.equal(b.writes.length,0);
});

test('E08-E: invalid temp creation rejects before any fixture insert',async()=>{
  let started=false;
  const a={async query(sql) {if(sql===CREATE_TEMP)throw new Error('E08E_TEMP_CREATION_DENIED'); throw new Error('E08E_UNEXPECTED_SQL');},
    async beginTransaction(){started=true;},async rollback(){throw new Error('E08E_UNEXPECTED_ROLLBACK');}};
  await assert.rejects(exerciseTemporaryNotifications(a,{}),/E08E_TEMP_CREATION_DENIED/);
  assert.equal(started,false);
});

test('E08-E: live script cannot use permanent writes, change active engine or call the app bootstrap',()=>{
  const src=fs.readFileSync(path.join(__dirname,'../../scripts/mariadb-e08e-notification-parity.js'),'utf8');
  assert.match(CREATE_TEMP,/^CREATE TEMPORARY TABLE `notifications`/);
  assert.equal(DROP_TEMP,'DROP TEMPORARY TABLE IF EXISTS `notifications`');
  assert.equal(LOCK,'acerttapay_e08e_notifications_temp');
  assert.doesNotMatch(src,/DROP DATABASE|TRUNCATE|DROP TABLE (?!IF EXISTS)/i);
  assert.doesNotMatch(src,/\bscripts\/migrate|require\(['"]\.\.\/server/);
  assert.doesNotMatch(src,/ACERTTAPAY_DB_ENGINE\s*=/);
});
