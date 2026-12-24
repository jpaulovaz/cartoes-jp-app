'use strict';
// Fixed, session-only shadows: never DROP or INSERT into persistent tables.
// The source DDL remains the 93-table read-only verified SCRATCH schema.
const { SCRATCH }=require('../src/persistence/mariadb/scratchPool');
const { TABLES: M1_TABLES }=require('./mariadb-m1-integrated-http');
const TABLES=Object.freeze([
  'pluggy_items','pluggy_accounts','pluggy_transactions','pluggy_bills',
  'pluggy_bank_accounts','pluggy_bank_transactions','pluggy_sync_runs','pluggy_credentials'
]);
// The M1 HTTP fixture already clones these four Pluggy tables. M2-C must
// reuse those TEMPORARY shadows instead of issuing a second CREATE of them.
// Pin the overlap: an upstream M1 change must fail closed rather than
// silently create a conflicting or missing temporary table.
const SHARED_TABLES=Object.freeze([
  'pluggy_items','pluggy_accounts','pluggy_bills','pluggy_bank_accounts'
]);
const ADDITIONAL_TABLES=Object.freeze(TABLES.filter(name=>!M1_TABLES.includes(name)));
const overlap=TABLES.filter(name=>M1_TABLES.includes(name));
if(TABLES.length!==8 || M1_TABLES.length!==34 || ADDITIONAL_TABLES.length!==4 ||
  overlap.length!==SHARED_TABLES.length ||
  overlap.some((name,i)=>name!==SHARED_TABLES[i]) ||
  new Set([...M1_TABLES,...TABLES]).size!==38)
  throw Error('M2C_PLUGGY_SHADOW_CONTRACT_CHANGED');
const SAFE=/^[a-z][a-z0-9_]{0,63}$/;
const q=name=>{
  if(!SAFE.test(name)||!ADDITIONAL_TABLES.includes(name))
    throw Error('M2C_PLUGGY_ADDITIONAL_TABLE_INVALID');
  return '`'+name+'`';
};
function templateQ(name) {
  q(name);
  const temporary='m2c_template_'+name;
  if(!SAFE.test(temporary))throw Error('M2C_PLUGGY_TEMPLATE_TOO_LONG');
  return '`'+temporary+'`';
}
async function createPluggyShadows(lease,{created=[],templates=[],baseCreated=[]}={}) {
  // The M1 journal is the proof that all shared Pluggy shadows exist on
  // this SAME pinned MariaDB connection. Never infer their presence from
  // permanent catalog tables or IF NOT EXISTS.
  if(!Array.isArray(created)||!Array.isArray(templates)||created.length||templates.length ||
    !Array.isArray(baseCreated)||baseCreated.length!==M1_TABLES.length||
    baseCreated.some((name,i)=>name!==M1_TABLES[i]))
    throw Error('M2C_SHARED_SHADOWS_NOT_READY');
  for(const name of ADDITIONAL_TABLES){
    await lease.query(`CREATE TEMPORARY TABLE ${templateQ(name)} LIKE \`${SCRATCH}\`.${q(name)}`);
    templates.push(name);
    await lease.query(`CREATE TEMPORARY TABLE ${q(name)} LIKE ${templateQ(name)}`);
    created.push(name);
    await lease.query(`DROP TEMPORARY TABLE ${templateQ(name)}`);
    templates.pop();
  }
}
async function dropPluggyShadows(lease,created=[],templates=[]) {
  if(!Array.isArray(created)||!Array.isArray(templates)||
    [...created,...templates].some(name=>!ADDITIONAL_TABLES.includes(name)))
    throw Error('M2C_PLUGGY_ADDITIONAL_TABLE_INVALID');
  let fail;
  for(const name of [...created].reverse()){
    try{await lease.query(`DROP TEMPORARY TABLE IF EXISTS ${q(name)}`);}catch(error){fail ||=error;}
  }
  for(const name of [...templates].reverse()){
    try{await lease.query(`DROP TEMPORARY TABLE IF EXISTS ${templateQ(name)}`);}catch(error){fail ||=error;}
  }
  if(fail)throw Error('M2C_PLUGGY_TEMP_CLEANUP_FAILED',{cause:fail});
}
async function seedPluggy(db) {
  const now='2026-12-24T00:00:00.000Z';
  await db.execute(`INSERT INTO pluggy_items
    (user_id,item_id,label,institution_name,remote_status,execution_status,
    auto_sync_enabled,next_sync_at,created_at,updated_at)
    VALUES (41,'item-demo-41','Banco ficticio 41','Banco ficticio 41','UPDATED','SUCCESS',1,?,?,?)`,
    ['2026-12-23T00:00:00.000Z',now,now]);
  await db.execute(`INSERT INTO pluggy_items
    (user_id,item_id,label,institution_name,remote_status,execution_status,created_at,updated_at)
    VALUES (42,'item-demo-42','Banco privado 42','Banco privado 42','UPDATED','SUCCESS',?,?)`,[now,now]);
  await db.execute(`INSERT INTO pluggy_accounts
    (user_id,item_id,account_id,name,last4,brand,account_status,available_credit_limit_cents)
    VALUES (41,'item-demo-41','account-card-41','Cartao Pluggy inventado','4512','visa','ACTIVE',123456)`,[]);
  await db.execute(`INSERT INTO pluggy_transactions
    (user_id,item_id,account_id,transaction_id,transaction_date,description,amount_cents,
    type,status,category_name)
    VALUES (41,'item-demo-41','account-card-41','transaction-41','2026-12-20',
      'Transacao Pluggy ficticia 41',-2199,'DEBIT','POSTED','Alimentacao')`,[]);
  await db.execute(`INSERT INTO pluggy_bills
    (user_id,item_id,account_id,bill_id,due_date,closing_date,total_cents)
    VALUES (41,'item-demo-41','account-card-41','bill-41','2027-01-10','2026-12-31',2199)`,[]);
  await db.execute(`INSERT INTO pluggy_bank_accounts
    (user_id,item_id,account_id,institution_name,name,number_last4,
      balance_cents,first_discovered_at,last_discovered_at,created_at,updated_at)
    VALUES (41,'item-demo-41','account-bank-41','Banco ficticio 41','Conta inventada 41',
      '2003',187651,?,?,?,?)`,[now,now,now,now]);
  await db.execute(`INSERT INTO pluggy_bank_transactions
    (user_id,item_id,account_id,transaction_id,transaction_date,description,amount_cents,
    first_seen_at,last_seen_at,created_at,updated_at)
    VALUES (41,'item-demo-41','account-bank-41','bank-transaction-41','2026-12-22',
      'Movimentacao ficticia 41',3255,?,?,?,?)`,[now,now,now,now]);
  // Only an invented, unusable credential sentinel in a TEMPORARY table.
  // No API call or decryption is ever performed in this rehearsal.
  await db.execute(`INSERT INTO pluggy_credentials
    (user_id,client_id,encrypted_secret,enabled,created_at,updated_at)
    VALUES (41,'fixture-not-a-client-id','fixture-not-an-encrypted-secret',1,?,?)`,[now,now]);
  await db.execute(`INSERT INTO pluggy_sync_runs
    (user_id,item_id,status,started_at,finished_at,trigger_kind,accounts_count,
    transactions_count,bills_count)
    VALUES (41,'item-demo-41','COMPLETED',?,?,'manual',2,1,1)`,[now,now]);
}
module.exports={TABLES,SHARED_TABLES,ADDITIONAL_TABLES,createPluggyShadows,dropPluggyShadows,seedPluggy};
