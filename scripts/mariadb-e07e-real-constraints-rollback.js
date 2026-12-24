#!/usr/bin/env node
'use strict';
/**
 * E07-E LAB ONLY. --check is SELECT-only on the dedicated disposable schema.
 * --exercise-rollback requires an explicit second confirmation; executes
 * bounded synthetic DML on EXISTING scratch tables in a pinned transaction,
 * always ROLLBACK (never COMMIT), validates 93 empty tables before/after.
 * DO NOT use on acerttapay_lab, a production database or an active engine.
 * Negative explicit IDs avoid advancing normal AUTO_INCREMENT counters;
 * these counters are also checked before/after (not transactional on InnoDB).
 */
const assert=require('node:assert/strict');
const {readConfig:readE07D}=require('./mariadb-e07d-full-schema-stage');
const {verifySchema}=require('./mariadb-e05b-live-smoke');
const {createScratchPool,assertScratchOptions,SCRATCH}=require('../src/persistence/mariadb/scratchPool');
const {referenceMatrix,validatePlan}=require('../src/persistence/mariadb/e07dMatrix');
const {IDS,BATCHES,validateFixture,insertSQL,EXPECTED_ROWS}=require('../src/persistence/mariadb/e07eFixture');
const LOCK_NAME='acerttapay_e07e_synthetic_rollback';
const ACK='E07E_SCRATCH_ROLLBACK_ONLY';
const EXPECTED_TRIGGERS=Object.freeze([
  ['trg_local_card_share_protect_card','cards','DELETE','LOCAL_CARD_SHARE_CARD_IN_USE'],
  ['trg_pluggy_l4_no_bulk_delete','transactions','DELETE','PLUGGY_INDIVIDUAL_DELETE_ONLY'],
  ['trg_pluggy_l4_no_finance_edit','transactions','UPDATE','PLUGGY_FINANCIAL_IMMUTABLE']
]);
const POSITIVE_ERRNOS=new Set([1062,1451,1452,1644,4025]);

function readConfig(env=process.env,args=process.argv.slice(2)){
  const check=args.length===3 && args[0]==='--check' && args[1]==='--plan';
  const exercise=args.length===5 && args[0]==='--exercise-rollback' &&
    args[1]==='--plan' && args[3]==='--confirm' && args[4]===ACK;
  if(!check&&!exercise)throw new Error('E07E_USAGE: --check --plan /absolute/E07B_Planejamento_Readonly.json; exercise requires --exercise-rollback --plan /absolute/... --confirm '+ACK);
  const options=readE07D(env,['--check','--plan',args[2]]);
  validateFixture();
  return {...options,exercise};
}
async function one(lease,sql,params=[]){
  const rows=await lease.query(sql,params);
  if(!Array.isArray(rows)||rows.length!==1)throw new Error('E07E_UNEXPECTED_READ_RESULT');
  return rows[0];
}
async function assertEmptyScratch(lease,matrix=referenceMatrix()){
  let checked=0;
  for(const spec of matrix.values()){
    const row=await one(lease,`SELECT COUNT(*) AS n FROM \`${SCRATCH}\`.\`${spec.name}\``);
    if(BigInt(row.n)!==0n)throw new Error(`E07E_SCRATCH_NOT_EMPTY ${spec.name}`);
    checked++;
  }
  if(checked!==93)throw new Error('E07E_INCOMPLETE_EMPTY_CHECK');
  return checked;
}
async function readSequenceSnapshot(lease){
  const tables=BATCHES.filter(b=>b.cols.includes('id')).map(b=>b.table).sort();
  const result=await lease.query(
    `SELECT TABLE_NAME,AUTO_INCREMENT FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_NAME IN (${tables.map(()=>'?').join(',')}) ORDER BY TABLE_NAME`,
    [SCRATCH,...tables]);
  if(!Array.isArray(result)||result.length!==tables.length)throw new Error('E07E_AUTOINCREMENT_METADATA_INCOMPLETE');
  const values=new Map();
  for(const row of result){
    const name=String(row.TABLE_NAME);
    if(!tables.includes(name)||values.has(name))throw new Error('E07E_AUTOINCREMENT_METADATA_DRIFT');
    values.set(name,row.AUTO_INCREMENT===null?null:String(row.AUTO_INCREMENT));
  }
  return values;
}
async function assertConstraintsAndSession(lease){
  const s=await one(lease,'SELECT DATABASE() AS db, @@SESSION.foreign_key_checks AS fk');
  if(s.db!==SCRATCH||Number(s.fk)!==1)throw new Error('E07E_WRONG_DATABASE_OR_FK_DISABLED');
  const engine=await one(lease,
    "SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND (TABLE_TYPE<>'BASE TABLE' OR ENGINE IS NULL OR ENGINE<>'InnoDB')",[SCRATCH]);
  if(Number(engine.n)!==0)throw new Error('E07E_NON_TRANSACTIONAL_TABLE_PRESENT');
  const rows=await lease.query('SELECT TRIGGER_NAME,EVENT_OBJECT_TABLE,ACTION_TIMING,EVENT_MANIPULATION,ACTION_STATEMENT FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=? ORDER BY TRIGGER_NAME',[SCRATCH]);
  if(!Array.isArray(rows)||rows.length!==3)throw new Error('E07E_TRIGGER_COUNT_DRIFT');
  const got=rows.map(r=>[r.TRIGGER_NAME,r.EVENT_OBJECT_TABLE,r.EVENT_MANIPULATION,r.ACTION_TIMING]);
  const wanted=EXPECTED_TRIGGERS.map(r=>[...r.slice(0,2),r[2],'BEFORE']).sort((a,b)=>a[0].localeCompare(b[0]));
  assert.deepEqual(got,wanted,'E07E_TRIGGER_DEFINITION_DRIFT');
  for(let i=0;i<rows.length;i++){
    const source=String(rows[i].ACTION_STATEMENT||'');
    if(!source.includes(EXPECTED_TRIGGERS[i][3]) || !/SIGNAL SQLSTATE/i.test(source) ||
       /\b(?:CALL|CREATE|DROP|ALTER|TRUNCATE|COMMIT|ROLLBACK)\b/i.test(source))
      throw new Error('E07E_TRIGGER_BODY_UNEXPECTED');
  }
  return {foreignKeyChecks:true,realTriggers:3,innodbTables:93};
}
async function readOnlyPreflight(lease,matrix){
  const schema=await verifySchema(lease);
  const constraints=await assertConstraintsAndSession(lease);
  const emptyTables=await assertEmptyScratch(lease,matrix);
  return {...schema,...constraints,emptyTables,syntheticOnly:true};
}
async function expectRejected(lease,sql,params,expected,label){
  try {await lease.query(sql,params);} catch(error){
    const errno=Number(error?.errno);
    if(!POSITIVE_ERRNOS.has(errno))throw new Error(`E07E_UNEXPECTED_SQL_FAILURE ${label} errno=${errno}`);
    if(typeof expected==='number'){
      if(errno!==expected)throw new Error(`E07E_WRONG_SQL_ERRNO ${label} errno=${errno}`);
    } else {
      const detail=String(error?.sqlMessage||error?.message||'');
      if(errno!==1644 || !detail.includes(expected))throw new Error(`E07E_TRIGGER_BEHAVIOR_DIFFERENCE ${label}`);
    }
    return true;
  }
  throw new Error(`E07E_PROTECTION_NOT_ENFORCED ${label}`);
}
async function exerciseFixture(lease){
  let copied=0;
  for(const batch of BATCHES){
    const result=await lease.query(insertSQL(batch),batch.rows.flat());
    if(Number(result?.affectedRows)!==batch.rows.length)throw new Error(`E07E_INSERT_COUNT ${batch.table}`);
    copied+=batch.rows.length;
  }
  if(copied!==EXPECTED_ROWS)throw new Error('E07E_FIXTURE_ROW_COUNT');
  const allocations=await one(lease,'SELECT SUM(share_cents) AS cents, COUNT(*) AS n FROM allocations WHERE user_id=? AND transaction_id=?',[IDS.owner,IDS.ownerTxn]);
  if(BigInt(allocations.cents)!==12345n||Number(allocations.n)!==2)throw new Error('E07E_ALLOCATION_SUM_MISMATCH');
  const owner=await one(lease,'SELECT COUNT(*) AS n, SUM(amount_cents) AS cents FROM transactions WHERE user_id=?',[IDS.owner]);
  const other=await one(lease,'SELECT COUNT(*) AS n, SUM(amount_cents) AS cents FROM transactions WHERE user_id=?',[IDS.recipient]);
  if(Number(owner.n)!==2||BigInt(owner.cents)!==13350n||Number(other.n)!==1||BigInt(other.cents)!==9876n)
    throw new Error('E07E_USER_ISOLATION_OR_CENTS');
  const preserved=await one(lease,'SELECT id,amount_cents,card_id FROM transactions WHERE id=?',[IDS.ownerTxn]);
  if(BigInt(preserved.id)!==IDS.ownerTxn||BigInt(preserved.amount_cents)!==12345n||BigInt(preserved.card_id)!==IDS.ownerCard)
    throw new Error('E07E_ID_OR_CENTS_TRUNCATED');
  const recurring=await one(lease,'SELECT amount_cents,start_due_month,start_due_year FROM recurring_rules WHERE id=?',[IDS.recurring]);
  if(BigInt(recurring.amount_cents)!==1005n||Number(recurring.start_due_month)!==1||Number(recurring.start_due_year)!==2027)
    throw new Error('E07E_RECURRING_RULE_DRIFT');
  let blocks=0;
  await expectRejected(lease,'INSERT INTO allocations (id,user_id,transaction_id,person_id,share_cents,created_at) VALUES (?,?,?,?,?,?)',
    [-971099n,IDS.owner,-999998n,IDS.contact,1n,'2026-12-23'],1452,'orphan-allocation');blocks++;
  await expectRejected(lease,'INSERT INTO allocations (id,user_id,transaction_id,person_id,share_cents,created_at) VALUES (?,?,?,?,?,?)',
    [-971098n,IDS.owner,IDS.ownerTxn,IDS.contact,1n,'2026-12-23'],1062,'duplicate-allocation');blocks++;
  await expectRejected(lease,'DELETE FROM cards WHERE id=? AND user_id=?',[IDS.ownerCard,IDS.owner],
    'LOCAL_CARD_SHARE_CARD_IN_USE','shared-card-delete');blocks++;
  await expectRejected(lease,'DELETE FROM transactions WHERE id=? AND user_id=?',[IDS.ownerTxn,IDS.owner],
    'PLUGGY_INDIVIDUAL_DELETE_ONLY','linked-transaction-delete');blocks++;
  await expectRejected(lease,'UPDATE transactions SET amount_cents=? WHERE id=?',[12346n,IDS.ownerTxn],
    'PLUGGY_FINANCIAL_IMMUTABLE','linked-transaction-update');blocks++;
  const category=await lease.query('UPDATE transactions SET purchase_category_id=? WHERE id=?',[IDS.category,IDS.ownerTxn]);
  if(Number(category?.affectedRows)!==1)throw new Error('E07E_CATEGORY_UPDATE_BLOCKED');
  const guard=await lease.query('INSERT INTO pluggy_financial_write_guards (user_id,local_txn_id,token,created_at) VALUES (?,?,?,?)',
    [IDS.owner,IDS.ownerTxn,'e07e-synthetic-guard','2026-12-23']);
  if(Number(guard?.affectedRows)!==1)throw new Error('E07E_GUARD_INSERT_FAILED');
  const allowed=await lease.query('UPDATE transactions SET amount_cents=? WHERE id=?',[12346n,IDS.ownerTxn]);
  if(Number(allowed?.affectedRows)!==1)throw new Error('E07E_GUARD_NOT_EFFECTIVE');
  await expectRejected(lease,'DELETE FROM transactions WHERE id=?',[IDS.ownerTxn],
    'PLUGGY_INDIVIDUAL_DELETE_ONLY','guard-does-not-allow-delete');blocks++;
  const removed=await lease.query('DELETE FROM pluggy_financial_write_guards WHERE user_id=? AND local_txn_id=?',[IDS.owner,IDS.ownerTxn]);
  if(Number(removed?.affectedRows)!==1)throw new Error('E07E_GUARD_REMOVE_FAILED');
  await expectRejected(lease,'UPDATE transactions SET amount_cents=? WHERE id=?',[12347n,IDS.ownerTxn],
    'PLUGGY_FINANCIAL_IMMUTABLE','guard-removal');blocks++;
  const editable=await lease.query('UPDATE transactions SET amount_cents=? WHERE id=?',[1006n,IDS.spareTxn]);
  if(Number(editable?.affectedRows)!==1)throw new Error('E07E_UNLINKED_UPDATE_BLOCKED');
  await expectRejected(lease,'INSERT INTO people (id,user_id,name,profile_kind) VALUES (?,?,?,?)',
    [-971099n,IDS.owner,'Second Owner','self'],1062,'duplicate-self-profile');blocks++;
  return {syntheticTables:BATCHES.length,syntheticRows:copied,allocationsSumCents:allocations.cents.toString(),
    fkAndUniqueRejections:3,triggerProtections:5,negativeExplicitIds:true,multiUserIsolation:true,
    rollbackRequired:true,protectedOperationsTested:blocks};
}
async function exerciseRollbackOnly(lease,matrix){
  const lock=await one(lease,'SELECT GET_LOCK(?,0) AS ok',[LOCK_NAME]);
  if(Number(lock.ok)!==1)throw new Error('E07E_SCRATCH_TEST_LOCK_UNAVAILABLE');
  let primaryError,rollbackError,afterError,report,destroyed=false;
  try {
    await assertEmptyScratch(lease,matrix);
    const before=await readSequenceSnapshot(lease);
    let started=false;
    try {
      await lease.beginTransaction();started=true;
      report=await exerciseFixture(lease);
    } catch(error){primaryError=error;}
    finally {
      if(started){
        try {await lease.rollback();}
        catch(error){
          rollbackError=error;
          if(typeof lease.destroy==='function'){
            try{await lease.destroy();destroyed=true;}catch(_){}
          }
        }
      }
    }
    if(rollbackError)throw new Error('E07E_ROLLBACK_FAILED_CONNECTION_DESTROYED',{cause:rollbackError});
    // If the connection died, post-check fails closed. Never repair with DDL.
    try {
      await assertEmptyScratch(lease,matrix);
      const after=await readSequenceSnapshot(lease);
      if(before.size!==after.size||[...before].some(([k,v])=>after.get(k)!==v))
        throw new Error('E07E_AUTO_INCREMENT_CHANGED_AFTER_ROLLBACK');
    } catch(error){afterError=error;}
    if(primaryError||rollbackError||afterError){
      const code=primaryError?.message||rollbackError?.message||afterError?.message;
      throw new Error('E07E_ROLLBACK_OR_RECONCILIATION_FAILED: '+code,
        {cause:primaryError||rollbackError||afterError});
    }
    return {...report,all93TablesEmptyAfter:true,autoIncrementUnchanged:true,neverCommitted:true};
  } finally {
    // Lock is scoped to the physical lease and must be released even on error.
    if(!destroyed){
      const unlocked=await one(lease,'SELECT RELEASE_LOCK(?) AS ok',[LOCK_NAME]);
      if(Number(unlocked.ok)!==1)throw new Error('E07E_SCRATCH_TEST_LOCK_NOT_RELEASED');
    }
  }
}
async function run(options,{driver,output=console.log}={}){
  assertScratchOptions(options.config);
  validatePlan(options.plan,options.matrix||referenceMatrix());
  validateFixture();
  if(!driver||typeof driver.createPool!=='function')throw new Error('E07E_DRIVER_REQUIRED');
  const pool=createScratchPool(options.config,{driver});let lease;
  try {
    lease=await pool.getConnection();
    const pre=await readOnlyPreflight(lease,options.matrix||referenceMatrix());
    output('E07E_READONLY_PASS '+JSON.stringify(pre));
    if(options.exercise){
      const result=await exerciseRollbackOnly(lease,options.matrix||referenceMatrix());
      output('E07E_REAL_CONSTRAINTS_ROLLBACK_PASS '+JSON.stringify(result)+' ROLLBACK_AND_EMPTY_VERIFIED');
    }
  } finally {
    try{if(lease)await lease.release();}finally{await pool.end();}
  }
}
if(require.main===module){
  (async()=>{
    const opts=readConfig();let driver;
    try{driver=require('mariadb');}
    catch(err){if(err?.code==='MODULE_NOT_FOUND')throw new Error('E07E_LOCAL_DRIVER_REQUIRED');throw err;}
    await run(opts,{driver});
  })().catch(err=>{
    let msg=String(err?.message||err?.code||'E07E_FAILED');
    const secret=process.env.ACERTTAPAY_E05B_PASSWORD;
    if(secret)msg=msg.split(secret).join('[REDACTED]');
    console.error('E07E_FAIL',msg);process.exitCode=1;
  });
}
module.exports={ACK,readConfig,one,assertEmptyScratch,readSequenceSnapshot,assertConstraintsAndSession,
  readOnlyPreflight,expectRejected,exerciseFixture,exerciseRollbackOnly,run};
