'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {readConfig,exerciseTemp,TABLES,LOCK}=require('../../scripts/mariadb-e08g-finance-control-parity');
const env={ACERTTAPAY_E05B_HOST:'192.0.2.1',ACERTTAPAY_E05B_PORT:'3315',
  ACERTTAPAY_E05B_DATABASE:'acerttapay_e04c_scratch',ACERTTAPAY_E05B_USER:'synthetic',
  ACERTTAPAY_E05B_PASSWORD:'not-real'};
const DDL={
  users:'(id INTEGER PRIMARY KEY,email TEXT NOT NULL,created_at TEXT NOT NULL)',
  purchase_categories:'(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,normalized_name TEXT,kind TEXT,active INTEGER,sort_order INTEGER,created_at TEXT,updated_at TEXT)',
  closed_months:'(user_id INTEGER,year INTEGER,month INTEGER,PRIMARY KEY(user_id,year,month))',
  pluggy_bank_accounts:'(user_id INTEGER,item_id TEXT,account_id TEXT,first_discovered_at TEXT,last_discovered_at TEXT,created_at TEXT,updated_at TEXT,enabled INTEGER,remote_present INTEGER,marketing_name TEXT,name TEXT,institution_name TEXT,number_last4 TEXT)',
  fin_v2_oneoffs:'(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,kind TEXT,description TEXT,amount_cents INTEGER,event_date TEXT,category_id INTEGER,bank_item_id TEXT,bank_account_id TEXT,note TEXT,paid_at TEXT,created_at TEXT,updated_at TEXT)',
  fin_v2_fixed_plans:'(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,start_month TEXT,duration_months INTEGER,ends_before TEXT,created_at TEXT,updated_at TEXT)',
  fin_v2_fixed_versions:'(id INTEGER PRIMARY KEY AUTOINCREMENT,plan_id INTEGER,user_id INTEGER,effective_month TEXT,description TEXT,amount_cents INTEGER,day_of_month INTEGER,category_id INTEGER,note TEXT,created_at TEXT,UNIQUE(plan_id,effective_month))',
  fin_v2_fixed_overrides:'(plan_id INTEGER,user_id INTEGER,month_key TEXT,amount_cents INTEGER,created_at TEXT,PRIMARY KEY(plan_id,month_key))',
  fin_v2_fixed_pauses:'(id INTEGER PRIMARY KEY AUTOINCREMENT,plan_id INTEGER,user_id INTEGER,start_month TEXT,ends_before TEXT,created_at TEXT)',
  fin_v2_fixed_payments:'(plan_id INTEGER,user_id INTEGER,month_key TEXT,paid_at TEXT,amount_cents INTEGER,due_date TEXT,description TEXT,category_id INTEGER,note TEXT,created_at TEXT,PRIMARY KEY(plan_id,month_key))'
};
function sqlite(sql) {
  let s=sql.replace(/\s+FOR UPDATE\s*$/i,'').trim();
  if(/ON DUPLICATE KEY UPDATE/i.test(s)){
    const key=/INSERT INTO fin_v2_fixed_versions/i.test(s)?'plan_id,effective_month':'plan_id,month_key';
    s=s.replace(/ON DUPLICATE KEY UPDATE/i,`ON CONFLICT(${key}) DO UPDATE SET`)
      .replace(/VALUES\(([a-z_]+)\)/ig,'excluded.$1');
  }
  return s;
}
function fakeLease({failSeed=false,permanentUsers=false}={}) {
  const db=new DatabaseSync(':memory:');
  if(permanentUsers)db.exec('CREATE TABLE users'+DDL.users);
  let dropped=0,commits=0,rollbacks=0;const sqlSeen=[];
  const conn={
    async query(command,params=[]) {
      const sql=typeof command==='string'?command:command.sql;sqlSeen.push({sql,params});
      const create=/^CREATE TEMPORARY TABLE `([a-z0-9_]+)` LIKE `\1`$/i.exec(sql);
      if(create){const name=create[1];assert.ok(TABLES.includes(name));db.exec(`CREATE TEMP TABLE \`${name}\` ${DDL[name]}`);return {affectedRows:0};}
      const drop=/^DROP TEMPORARY TABLE IF EXISTS `([a-z0-9_]+)`$/i.exec(sql);
      if(drop){db.exec(`DROP TABLE IF EXISTS temp.\`${drop[1]}\``);dropped++;return {affectedRows:0};}
      if(failSeed&&/INSERT INTO fin_v2_fixed_versions/i.test(sql))throw Error('E08G_INJECTED_SEED_FAILURE');
      const statement=db.prepare(sqlite(sql));
      if(/^SELECT\s/i.test(sql))return statement.all(...params);
      const result=statement.run(...params);
      return {affectedRows:result.changes,insertId:result.lastInsertRowid};
    },
    async beginTransaction(){db.exec('BEGIN');},
    async commit(){commits++;db.exec('COMMIT');},
    async rollback(){rollbacks++;db.exec('ROLLBACK');},
    async release(){},close(){db.close();},
    get dropped(){return dropped;},get commits(){return commits;},get rollbacks(){return rollbacks;},get sqlSeen(){return sqlSeen;}
  };return conn;
}
test('E08-G live: execução exige scratch, credenciais e apenas duas flags seguras',()=>{
  assert.equal(readConfig(env,['--check']).exercise,false);
  assert.equal(readConfig(env,['--exercise-temp']).exercise,true);
  for(const args of [[],['--apply'],['--migrate'],['--exercise-temp','--force']])
    assert.throws(()=>readConfig(env,args),/E08G_USAGE/);
  assert.throws(()=>readConfig({...env,ACERTTAPAY_E05B_DATABASE:'acerttapay_lab'},['--check']),/E05B_SCRATCH_ONLY/);
  assert.throws(()=>readConfig({...env,ACERTTAPAY_E05B_PASSWORD:''},['--check']),/E05B_PASSWORD_REQUIRED/);
});
test('E08-G live: 10 tabelas somente temporárias e fluxo financeiro simulado',async t=>{
  const a=fakeLease(),b=fakeLease({permanentUsers:true});t.after(()=>{a.close();b.close();});
  const result=await exerciseTemp(a,b);
  assert.equal(result.temporaryTables,10);
  assert.equal(result.realRowsCopied,0);
  assert.equal(result.closedMonthGuard,true);
  assert.equal(result.dueDay31,true);
  assert.equal(a.dropped,10);
  assert.ok(a.commits>0&&a.rollbacks>0);
  assert.equal(b.sqlSeen.filter(x=>/^INSERT|UPDATE|DELETE/i.test(x.sql)).length,0);
  assert.ok(a.sqlSeen.every(x=>!x.sql.includes(';')&&Array.isArray(x.params)));
});
test('E08-G live: falha entre escritas não deixa sucesso nem tabelas temporárias',async t=>{
  const a=fakeLease({failSeed:true}),b=fakeLease({permanentUsers:true});t.after(()=>{a.close();b.close();});
  await assert.rejects(exerciseTemp(a,b),/E08G_INJECTED_SEED_FAILURE/);
  assert.equal(a.dropped,10);
  assert.equal(b.sqlSeen.filter(x=>/^INSERT|UPDATE|DELETE/i.test(x.sql)).length,0);
});
test('E08-G live: script não permite DDL permanente, engine switch, fonte real ou segredos no ZIP',()=>{
  const script=fs.readFileSync(path.join(__dirname,'../../scripts/mariadb-e08g-finance-control-parity.js'),'utf8');
  assert.equal(TABLES.length,10);
  assert.equal(LOCK,'acerttapay_e08g_finance_temp');
  assert.match(script,/CREATE TEMPORARY TABLE/);
  assert.match(script,/DROP TEMPORARY TABLE IF EXISTS/);
  assert.doesNotMatch(script,/DROP DATABASE|TRUNCATE|ALTER TABLE|DROP TABLE(?! IF EXISTS)/i);
  assert.doesNotMatch(script,/ACERTTAPAY_DB_ENGINE\s*=|data\/app\.db|require\(['"]\.\.\/server/);
});
