'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {readConfig,exerciseTemp,TABLES,LOCK}=require('../../scripts/mariadb-e08h-purchase-ledger-parity');
const env={ACERTTAPAY_E05B_HOST:'192.0.2.1',ACERTTAPAY_E05B_PORT:'3315',
  ACERTTAPAY_E05B_DATABASE:'acerttapay_e04c_scratch',ACERTTAPAY_E05B_USER:'synthetic',
  ACERTTAPAY_E05B_PASSWORD:'not-real'};
const DDL={
  users:'(id INTEGER PRIMARY KEY,email TEXT,created_at TEXT,status TEXT)',
  cards:'(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,close_day INTEGER,due_day INTEGER,holiday_scope TEXT,active INTEGER DEFAULT 1,created_at TEXT)',
  people:'(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,email TEXT,active INTEGER DEFAULT 1,is_owner INTEGER DEFAULT 0,profile_kind TEXT,status TEXT DEFAULT \'active\',created_at TEXT)',
  purchase_categories:'(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,normalized_name TEXT,kind TEXT,active INTEGER,sort_order INTEGER,created_at TEXT,updated_at TEXT)',
  closed_months:'(user_id INTEGER,month INTEGER,year INTEGER,PRIMARY KEY(user_id,month,year))',
  purchase_share_synthetic_cards:'(card_id INTEGER)',
  local_card_shares:'(id INTEGER PRIMARY KEY,owner_user_id INTEGER,local_card_id INTEGER)',
  person_app_links:'(id INTEGER PRIMARY KEY,owner_user_id INTEGER,person_id INTEGER,linked_user_id INTEGER)',
  pluggy_financial_links:'(user_id INTEGER,local_txn_id INTEGER)',
  pluggy_financial_write_guards:'(user_id INTEGER,local_txn_id INTEGER)',
  purchase_share_projections:'(id INTEGER PRIMARY KEY,owner_user_id INTEGER,owner_txn_id INTEGER,recipient_user_id INTEGER,recipient_txn_id INTEGER)',
  local_card_share_entries:'(id INTEGER PRIMARY KEY,owner_txn_id INTEGER,recipient_txn_id INTEGER)',
  recurring_rules:'(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,card_id INTEGER,description TEXT,amount_cents INTEGER,purchase_category_id INTEGER,start_txn_date TEXT,start_due_month INTEGER,start_due_year INTEGER,active_from_month INTEGER,active_from_year INTEGER,status TEXT,created_at TEXT,updated_at TEXT)',
  transactions:'(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,card_id INTEGER,txn_date TEXT,description TEXT,amount_cents INTEGER,due_month INTEGER,due_year INTEGER,parent_txn_id INTEGER,recurring_rule_id INTEGER,purchase_category_id INTEGER,created_at TEXT,import_id INTEGER)',
  allocations:'(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,transaction_id INTEGER,person_id INTEGER,share_cents INTEGER,created_at TEXT)'
};
function fakeLease({failAllocation=false,permanentUsers=false}={}) {
  const db=new DatabaseSync(':memory:');
  if(permanentUsers)db.exec('CREATE TABLE users'+DDL.users);
  let dropped=0,rollbacks=0,commits=0;const sqlSeen=[];
  const conn={
    async query(command,params=[]) {
      const sql=typeof command==='string'?command:command.sql;sqlSeen.push({sql,params});
      const create=/^CREATE TEMPORARY TABLE `([a-z0-9_]+)` LIKE `\1`$/i.exec(sql);
      if(create) {const name=create[1];assert.ok(TABLES.includes(name));db.exec(`CREATE TEMP TABLE \`${name}\` ${DDL[name]}`);return {affectedRows:0};}
      const drop=/^DROP TEMPORARY TABLE IF EXISTS `([a-z0-9_]+)`$/i.exec(sql);
      if(drop){db.exec(`DROP TABLE IF EXISTS temp.\`${drop[1]}\``);dropped++;return {affectedRows:0};}
      if(failAllocation&&/^INSERT INTO allocations/i.test(sql.trim()))throw Error('E08H_INJECTED_WRITE_FAILURE');
      const st=db.prepare(sql.replace(/\s+FOR UPDATE\s*$/i,''));
      if(/^SELECT\s/i.test(sql))return st.all(...params);
      const result=st.run(...params);
      return {affectedRows:result.changes,insertId:result.lastInsertRowid};
    },
    async beginTransaction(){db.exec('BEGIN');},
    async commit(){db.exec('COMMIT');commits++;},
    async rollback(){db.exec('ROLLBACK');rollbacks++;},
    async release(){},close(){db.close();},
    get dropped(){return dropped;},get rollbacks(){return rollbacks;},get commits(){return commits;},get sqlSeen(){return sqlSeen;}
  };return conn;
}
test('E08-H live: apenas flags explicitas e destino scratch',()=>{
  assert.equal(readConfig(env,['--check']).exercise,false);
  assert.equal(readConfig(env,['--exercise-temp']).exercise,true);
  for(const args of [[],['--apply'],['--migrate'],['--force'],['--exercise-temp','--force']])
    assert.throws(()=>readConfig(env,args),/E08H_USAGE/);
  assert.throws(()=>readConfig({...env,ACERTTAPAY_E05B_DATABASE:'acerttapay_lab'},['--check']),/E05B_SCRATCH_ONLY/);
  assert.throws(()=>readConfig({...env,ACERTTAPAY_E05B_PASSWORD:''},['--check']),/E05B_PASSWORD_REQUIRED/);
});
test('E08-H live: 15 tabelas temporarias, compras, parcelas, rateio, rollback e isolamento',async t=>{
  const a=fakeLease(),b=fakeLease({permanentUsers:true});t.after(()=>{a.close();b.close();});
  const result=await exerciseTemp(a,b);
  assert.equal(result.temporaryTables,15);assert.equal(result.realRowsCopied,0);
  assert.equal(result.closedMonthGuard,true);assert.equal(result.perUser,true);
  assert.equal(a.dropped,15);assert.ok(a.commits>0&&a.rollbacks>0);
  assert.ok(b.sqlSeen.every(x=>!/^INSERT|UPDATE|DELETE/.test(x.sql.trim())));
  assert.ok(a.sqlSeen.every(x=>!x.sql.includes(';')&&Array.isArray(x.params)));
});
test('E08-H live: falha em INSERT de rateio limpa objetos sem gravar permanentes',async t=>{
  const a=fakeLease({failAllocation:true}),b=fakeLease({permanentUsers:true});t.after(()=>{a.close();b.close();});
  await assert.rejects(exerciseTemp(a,b),/E08H_INJECTED_WRITE_FAILURE/);
  assert.equal(a.dropped,15);
  assert.ok(b.sqlSeen.every(x=>!/^INSERT|UPDATE|DELETE/.test(x.sql.trim())));
});
test('E08-H live: codigo nao liga engine, nao acessa SQLite real e nao faz DDL persistente',()=>{
  const script=fs.readFileSync(path.join(__dirname,'../../scripts/mariadb-e08h-purchase-ledger-parity.js'),'utf8');
  assert.equal(TABLES.length,15);assert.equal(LOCK,'acerttapay_e08h_purchase_temp');
  assert.match(script,/CREATE TEMPORARY TABLE/);assert.match(script,/DROP TEMPORARY TABLE IF EXISTS/);
  assert.doesNotMatch(script,/DROP DATABASE|TRUNCATE|ALTER TABLE|DROP TABLE(?! IF EXISTS)/i);
  assert.doesNotMatch(script,/ACERTTAPAY_DB_ENGINE\s*=|data\/app\.db[^'\"]/); 
  assert.doesNotMatch(script,/require\(['"]\.\.\/server/);
});
