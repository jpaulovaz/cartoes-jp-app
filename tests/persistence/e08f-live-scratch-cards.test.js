'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {readConfig,exerciseTemp,TABLES,LOCK}=require('../../scripts/mariadb-e08f-cards-parity');
const env={ACERTTAPAY_E05B_HOST:'192.168.0.124',ACERTTAPAY_E05B_PORT:'3315',
  ACERTTAPAY_E05B_DATABASE:'acerttapay_e04c_scratch',ACERTTAPAY_E05B_USER:'synthetic',
  ACERTTAPAY_E05B_PASSWORD:'not-real'};
const DDL={
  users:'(id INTEGER PRIMARY KEY,email TEXT,created_at TEXT,name TEXT)',
  cards:'(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,close_day INTEGER,due_day INTEGER,holiday_scope TEXT,brand TEXT,last4 TEXT,active INTEGER DEFAULT 1,visual_color TEXT)',
  purchase_share_synthetic_cards:'(id INTEGER PRIMARY KEY,recipient_user_id INTEGER,owner_user_id INTEGER,card_id INTEGER,last4 TEXT,created_at TEXT,updated_at TEXT)',
  transactions:'(id INTEGER PRIMARY KEY,user_id INTEGER,card_id INTEGER)',
  card_statements:'(id INTEGER PRIMARY KEY,user_id INTEGER,card_id INTEGER)',
  imports:'(id INTEGER PRIMARY KEY,user_id INTEGER,card_id INTEGER,month INTEGER,year INTEGER,created_at TEXT)',
  pluggy_items:'(user_id INTEGER,item_id TEXT,label TEXT,owner_name TEXT,institution_name TEXT,created_at TEXT,updated_at TEXT,connector_name TEXT,connector_image_url TEXT,institution_legal_name TEXT,institution_friendly_name TEXT,institution_custom_name TEXT,institution_logo_url TEXT,institution_manual_legal_name TEXT,institution_manual_friendly_name TEXT,institution_manual_logo_url TEXT)',
  pluggy_accounts:'(user_id INTEGER,item_id TEXT,account_id TEXT,name TEXT,last4 TEXT,brand TEXT,account_status TEXT,level TEXT,available_credit_limit_cents INTEGER)',
  pluggy_account_links:'(user_id INTEGER,item_id TEXT,account_id TEXT,card_id INTEGER,updated_at TEXT)',
  pluggy_bills:'(user_id INTEGER,item_id TEXT,account_id TEXT,bill_id TEXT,due_date TEXT,closing_date TEXT,total_cents INTEGER)'
};
function lease({permanent=false,failInsert=false}={}){
  const db=new DatabaseSync(':memory:');let rollbacks=0,commits=0,dropped=0;
  if(permanent)db.exec('CREATE TABLE cards'+DDL.cards);
  const sqlSeen=[];
  const l={
    async query(command,params=[]){
      const sql=typeof command==='string'?command:command.sql;
      sqlSeen.push({sql,params});
      const create=/^CREATE TEMPORARY TABLE `([a-z_]+)` LIKE `\1`$/i.exec(sql);
      if(create){const name=create[1];assert.ok(TABLES.includes(name));db.exec('CREATE TABLE `'+name+'` '+DDL[name]);return {affectedRows:0};}
      const drop=/^DROP TEMPORARY TABLE IF EXISTS `([a-z_]+)`$/i.exec(sql);
      if(drop){db.exec('DROP TABLE IF EXISTS `'+drop[1]+'`');dropped++;return {affectedRows:0};}
      if(failInsert && /^INSERT INTO cards\(/i.test(sql))throw Error('E08F_INJECTED_INSERT_FAILURE');
      const stripped=sql.replace(/\s+FOR UPDATE\s*$/i,'');
      const statement=db.prepare(stripped);
      if(/^SELECT\s/i.test(stripped)){
        // bigint-safe behavior of the official MariaDB connector.
        statement.setReadBigInts(true);
        return statement.all(...params);
      }
      const result=statement.run(...params);
      return {affectedRows:result.changes,insertId:result.lastInsertRowid};
    },
    async beginTransaction(){db.exec('BEGIN');},async commit(){commits++;db.exec('COMMIT');},
    async rollback(){rollbacks++;db.exec('ROLLBACK');},async release(){},
    close(){db.close();},get rollbacks(){return rollbacks;},get commits(){return commits;},
    get dropped(){return dropped;},get sqlSeen(){return sqlSeen;}
  };return l;
}
test('E08-F: flags e credenciais exigem scratch fixo e acao explicita',()=>{
  assert.equal(readConfig(env,['--check']).exercise,false);
  assert.equal(readConfig(env,['--exercise-temp']).exercise,true);
  for(const flags of [[],['--execute'],['--apply'],['--exercise-temp','--force']])
    assert.throws(()=>readConfig(env,flags),/E08F_USAGE/);
  assert.throws(()=>readConfig({...env,ACERTTAPAY_E05B_DATABASE:'acerttapay_lab'},['--check']),/E05B_SCRATCH_ONLY/);
  assert.throws(()=>readConfig({...env,ACERTTAPAY_E05B_PASSWORD:''},['--check']),/E05B_PASSWORD_REQUIRED/);
});
test('E08-F: SQL real no driver simulado, 10 tabelas TEMPORARY e nenhuma DML permanente',async t=>{
  const a=lease(),b=lease({permanent:true});t.after(()=>{a.close();b.close();});
  const result=await exerciseTemp(a,b);
  assert.equal(result.realRowsCopied,0);
  assert.equal(result.temporaryTables,10);
  assert.equal(result.centavosExatos,true);
  assert.equal(a.dropped,10);
  assert.ok(a.rollbacks>=1);
  assert.ok(a.commits>=1);
  assert.equal(b.sqlSeen.filter(x=>/^INSERT|UPDATE|DELETE/i.test(x.sql)).length,0);
  assert.ok(a.sqlSeen.every(x=>!x.sql.includes(';') && Array.isArray(x.params)));
});
test('E08-F: falha durante seed TEMPORARY limpa apenas tabelas temporarias',async t=>{
  const a=lease({failInsert:true}),b=lease({permanent:true});t.after(()=>{a.close();b.close();});
  await assert.rejects(exerciseTemp(a,b),/E08F_INJECTED_INSERT_FAILURE/);
  assert.equal(a.dropped,10);
  assert.equal(a.commits,0);
});
test('E08-F: script nao autoriza motor MariaDB, fonte real, DROP permanente ou migracao',()=>{
  const script=fs.readFileSync(path.join(__dirname,'../../scripts/mariadb-e08f-cards-parity.js'),'utf8');
  assert.equal(LOCK,'acerttapay_e08f_cards_temp');
  assert.equal(TABLES.length,10);
  assert.match(script,/CREATE TEMPORARY TABLE/);
  assert.match(script,/DROP TEMPORARY TABLE IF EXISTS/);
  assert.doesNotMatch(script,/DROP DATABASE|TRUNCATE|ALTER TABLE|DROP TABLE(?! IF EXISTS)/i);
  assert.doesNotMatch(script,/ACERTTAPAY_DB_ENGINE\s*=|data\/app\.db|require\(['"]\.\.\/server/);
});
