'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {SCRATCH}=require('../../src/persistence/mariadb/scratchPool');
const {referenceMatrix}=require('../../src/persistence/mariadb/e07dMatrix');
const {BATCHES,IDS,EXPECTED_ROWS,validateFixture,insertSQL}=require('../../src/persistence/mariadb/e07eFixture');
const {ACK,readConfig,readOnlyPreflight,assertEmptyScratch,readSequenceSnapshot,
  expectRejected,exerciseRollbackOnly,run}=require('../../scripts/mariadb-e07e-real-constraints-rollback');
const MATRIX=referenceMatrix();
const ENV={ACERTTAPAY_E05B_HOST:'mock.invalid',ACERTTAPAY_E05B_PORT:'3315',
  ACERTTAPAY_E05B_DATABASE:SCRATCH,ACERTTAPAY_E05B_USER:'synthetic',ACERTTAPAY_E05B_PASSWORD:'fake-password'};
function plan(){
  const done=new Set(),rows=[];
  while(done.size<MATRIX.size){
    const next=[...MATRIX].find(([name,spec])=>!done.has(name)&&spec.dependencies.every(x=>done.has(x)));
    if(!next)throw new Error('E07E_TEST_PLAN_CYCLE');
    const [name,spec]=next;
    rows.push({order:rows.length+1,table:name,rows:0,depends_on:spec.dependencies,
      estimated_batches_at_500_rows:0,auto_increment:spec.autoIncrement});done.add(name);
  }
  return {phase:'E07-B',mode:'AGGREGATES_ONLY_PLAN',no_sqlite_connection:true,
    no_mariadb_connection:true,no_data_copy:true,
    source_report_result:'SOURCE_INVENTORY_READY_FOR_RECONCILIATION_DESIGN',
    snapshot_reference_version:1,
    counts:{tables:93,columns:1016,foreign_key_entries:85,indexes:191,triggers:3,total_rows:0},
    dependency_order_complete:true,cycle_tables:[],self_reference_tables:[],
    table_load_plan:rows,blockers:[],result:'SOURCE_LOAD_ORDER_READY_FOR_LOADER_DESIGN'};
}
function privatePlan(work){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'e07e-test-'));
  const name=path.join(dir,'E07B_Planejamento_Readonly.json');
  fs.writeFileSync(name,JSON.stringify(plan()),{mode:0o600});
  try{return work(name);}finally{fs.rmSync(dir,{recursive:true,force:true});}
}
function failure(errno,message='synthetic'){return Object.assign(new Error(message),{errno,sqlMessage:message});}
function fakeDriver({nonEmpty=false,noTLS=false,wrongDb=false,wrongTriggers=false,fkDisabled=false,engineInvalid=false,unsafeTrigger=false,
  failInsert=false,failRollback=false,sequenceDrift=false,lockBusy=false,residualAfterRollback=false}={}){
  const calls=[];let began=0,rolled=0,committed=0,released=0,ended=0,guard=false,locked=false,destroyed=0;
  const stages={};
  const lease={
    async beginTransaction(){began++;calls.push('BEGIN')},
    async commit(){committed++;throw new Error('COMMIT_MUST_NEVER_BE_CALLED')},
    async rollback(){rolled++;calls.push('ROLLBACK');if(failRollback)throw new Error('ROLLBACK_FAILED')},
    async release(){released++;calls.push('LEASE_RELEASE')},
    async destroy(){destroyed++;locked=false;calls.push('DESTROY')},
    async query(sql,args=[]){
      calls.push(sql);
      if(sql==='SELECT DATABASE() AS name')return [{name:wrongDb?'other':SCRATCH}];
      if(sql.startsWith('SHOW SESSION STATUS'))return [{Value:noTLS?'':'TLS_AES_256_GCM_SHA384'}];
      if(sql.startsWith('SELECT COUNT(*) AS n FROM information_schema.')){
        if(sql.includes('ENGINE IS NULL'))return [{n:engineInvalid?1n:0n}];
        if(sql.includes("TABLE_TYPE='BASE TABLE'"))return [{n:93n}];
        if(sql.includes('TRIGGERS'))return [{n:3n}];
        if(sql.includes("CONSTRAINT_TYPE='FOREIGN KEY'"))return [{n:85n}];
        if(sql.includes("CONSTRAINT_TYPE='CHECK'"))return [{n:38n}];
        if(sql.includes('COLLATION_NAME'))return [{n:0n}];
        if(sql.includes('COLUMNS'))return [{n:1018n}];
        return [{n:0n}];
      }
      if(sql.startsWith('SELECT DATABASE() AS db'))return [{db:wrongDb?'other':SCRATCH,fk:fkDisabled?0:1}];
      if(sql.startsWith('SELECT TRIGGER_NAME')){
        const names=[
          ['trg_local_card_share_protect_card','cards','DELETE'],
          ['trg_pluggy_l4_no_bulk_delete','transactions','DELETE'],
          ['trg_pluggy_l4_no_finance_edit','transactions','UPDATE']];
        if(wrongTriggers)names[0][2]='UPDATE';
        return names.map(([TRIGGER_NAME,EVENT_OBJECT_TABLE,EVENT_MANIPULATION],i)=>
          ({TRIGGER_NAME,EVENT_OBJECT_TABLE,EVENT_MANIPULATION,ACTION_TIMING:'BEFORE',
            ACTION_STATEMENT:unsafeTrigger&&i===0?'CALL something()':
              'BEGIN IF 1=1 THEN SIGNAL SQLSTATE \'45000\' SET MESSAGE_TEXT = '+
              ['LOCAL_CARD_SHARE_CARD_IN_USE','PLUGGY_INDIVIDUAL_DELETE_ONLY','PLUGGY_FINANCIAL_IMMUTABLE'][i]+'; END IF; END'}));
      }
      if(/^SELECT COUNT\(\*\) AS n FROM `acerttapay_e04c_scratch`\.`[a-z0-9_]+`$/.test(sql))return [{n:(nonEmpty||(residualAfterRollback&&rolled>0))?1n:0n}];
      if(sql.startsWith('SELECT TABLE_NAME,AUTO_INCREMENT FROM information_schema.TABLES')){
        return BATCHES.filter(b=>b.cols.includes('id')).map(b=>({TABLE_NAME:b.table,AUTO_INCREMENT:sequenceDrift&&rolled?2n:1n})).sort((a,b)=>a.TABLE_NAME.localeCompare(b.TABLE_NAME));
      }
      if(sql.startsWith('SELECT GET_LOCK')){locked=!lockBusy;return [{ok:locked?1:0}]}
      if(sql.startsWith('SELECT RELEASE_LOCK')){locked=false;return [{ok:1}]}
      if(sql.startsWith('SELECT SUM(share_cents)'))return [{cents:'12345',n:2}];
      if(sql.startsWith('SELECT COUNT(*) AS n, SUM(amount_cents)'))return args[0]===IDS.owner?[{n:2,cents:'13350'}]:[{n:1,cents:'9876'}];
      if(sql.startsWith('SELECT id,amount_cents'))return [{id:IDS.ownerTxn,amount_cents:12345n,card_id:IDS.ownerCard}];
      if(sql.startsWith('SELECT amount_cents,start_due_month'))return [{amount_cents:1005n,start_due_month:1n,start_due_year:2027n}];
      if(sql.startsWith('INSERT INTO allocations (id,user_id'))throw failure(args[0]===-971099n?1452:1062);
      if(sql.startsWith('DELETE FROM cards'))throw failure(1644,'LOCAL_CARD_SHARE_CARD_IN_USE');
      if(sql.startsWith('DELETE FROM transactions'))throw failure(1644,'PLUGGY_INDIVIDUAL_DELETE_ONLY');
      if(sql.startsWith('UPDATE transactions SET amount_cents')){
        if(args[1]===IDS.spareTxn || guard)return {affectedRows:1n};
        throw failure(1644,'PLUGGY_FINANCIAL_IMMUTABLE');
      }
      if(sql.startsWith('INSERT INTO people (id,user_id'))throw failure(1062);
      if(sql.startsWith('INSERT INTO pluggy_financial_write_guards')){guard=true;return {affectedRows:1n};}
      if(sql.startsWith('DELETE FROM pluggy_financial_write_guards')){guard=false;return {affectedRows:1n};}
      if(sql.startsWith('UPDATE transactions SET purchase_category_id'))return {affectedRows:1n};
      if(sql.startsWith('INSERT INTO')){
        if(failInsert&&sql.includes('`transactions`'))throw failure(1048,'SIMULATED_INSERT_FAILURE');
        const table=sql.match(/^INSERT INTO `([a-z_]+)`/)[1];
        const batch=BATCHES.find(b=>b.table===table);assert.ok(batch,'unexpected insert '+table);
        assert.deepEqual(args,batch.rows.flat());stages[table]=(stages[table]||0)+1;
        return {affectedRows:BigInt(batch.rows.length)};
      }
      throw new Error('E07E_UNEXPECTED_SQL '+sql);
    }
  };
  const driver={createPool(opts){assert.equal(opts.database,SCRATCH);assert.equal(opts.ssl.rejectUnauthorized,true);
    return {async getConnection(){return lease;},async end(){ended++;}}}};
  return {driver,lease,calls,stages,get counters(){return {began,rolled,committed,released,ended,locked,destroyed}}};
}
function opts(exercise=false){return {config:{host:ENV.ACERTTAPAY_E05B_HOST,port:3315,database:SCRATCH,
  user:ENV.ACERTTAPAY_E05B_USER,password:ENV.ACERTTAPAY_E05B_PASSWORD},plan:plan(),matrix:MATRIX,exercise};}

test('E07-E: original real schema pins ten domains and eighteen fully synthetic rows',()=>{
  assert.deepEqual(validateFixture(),{tables:10,rows:18,syntheticOnly:true,negativeAutoIds:true});
  assert.equal(EXPECTED_ROWS,18);
  assert.ok(BATCHES.every(b=>b.cols.every(col=>MATRIX.get(b.table).columns.has(col))));
  assert.ok(BATCHES.flatMap(b=>b.rows).every(row=>row.every(v=>v===null||['bigint','string'].includes(typeof v))));
});
test('E07-E: inserts are parameterized with fixed table names, no SQL literals or file paths',()=>{
  for(const batch of BATCHES){const sql=insertSQL(batch);assert.match(sql,/^INSERT INTO `[a-z_]+` \(/);
    assert.equal((sql.match(/\?/g)||[]).length,batch.rows.length*batch.cols.length);
    assert.doesNotMatch(sql,/;|app\.db|\.env|acerttapay_lab/);
  }
});
test('E07-E: --check is default-only, DML requires two explicit flags and fixed ack',()=>privatePlan(p=>{
  assert.equal(readConfig(ENV,['--check','--plan',p]).exercise,false);
  assert.equal(readConfig(ENV,['--exercise-rollback','--plan',p,'--confirm',ACK]).exercise,true);
  for(const flags of [[],['--exercise-rollback','--plan',p],
    ['--exercise-rollback','--plan',p,'--confirm','YES'],['--check','--plan',p,'--confirm',ACK]]){
    assert.throws(()=>readConfig(ENV,flags),/E07E_USAGE/);
  }
}));
test('E07-E: no other schema can be selected for any mode',()=>privatePlan(p=>{
  assert.throws(()=>readConfig({...ENV,ACERTTAPAY_E05B_DATABASE:'acerttapay_lab'},['--check','--plan',p]),/SCRATCH|REJECT|DATABASE/);
}));
test('E07-E: read-only mode performs no lock, transaction or DML',async()=>{
  const d=fakeDriver(),messages=[];await run(opts(false),{driver:d.driver,output:s=>messages.push(s)});
  assert.match(messages.join('\n'),/E07E_READONLY_PASS/);
  assert.deepEqual(d.counters,{began:0,rolled:0,committed:0,released:1,ended:1,locked:false,destroyed:0});
  assert.ok(d.calls.filter(q=>q!=='LEASE_RELEASE').every(q=>/^(SELECT|SHOW)/.test(q)));
});
test('E07-E: every one of 93 persistent tables must be empty before exercise',async()=>{
  const d=fakeDriver({nonEmpty:true});
  await assert.rejects(()=>run(opts(true),{driver:d.driver,output:()=>{}}),/E07E_SCRATCH_NOT_EMPTY/);
  assert.equal(d.counters.began,0);assert.equal(d.counters.committed,0);
});
test('E07-E: TLS, schema, FK checks and three exact trigger types are mandatory',async()=>{
  for(const variation of [{noTLS:true},{wrongDb:true},{fkDisabled:true},{wrongTriggers:true},{engineInvalid:true},{unsafeTrigger:true}]){
    const d=fakeDriver(variation);
    await assert.rejects(()=>run(opts(true),{driver:d.driver,output:()=>{}}));
    assert.equal(d.counters.began,0);
  }
});
test('E07-E: pinned test inserts, exercises real SQL guards, always rolls back and leaves all 93 empty',async()=>{
  const d=fakeDriver(),messages=[];
  await run(opts(true),{driver:d.driver,output:x=>messages.push(x)});
  assert.match(messages.join('\n'),/E07E_REAL_CONSTRAINTS_ROLLBACK_PASS/);
  assert.match(messages.join('\n'),/ROLLBACK_AND_EMPTY_VERIFIED/);
  assert.deepEqual(d.counters,{began:1,rolled:1,committed:0,released:1,ended:1,locked:false,destroyed:0});
  assert.equal(Object.keys(d.stages).length,10);
  assert.equal(d.calls.filter(x=>x==='ROLLBACK').length,1);
  assert.ok(d.calls.filter(x=>x.startsWith('SELECT COUNT(*) AS n FROM `acerttapay_e04c_scratch`')).length>=186);
});
test('E07-E: SQL error during seed forces rollback and never reports success',async()=>{
  const d=fakeDriver({failInsert:true}),messages=[];
  await assert.rejects(()=>run(opts(true),{driver:d.driver,output:x=>messages.push(x)}),/E07E_ROLLBACK_OR_RECONCILIATION_FAILED/);
  assert.equal(d.counters.rolled,1);assert.equal(d.counters.committed,0);
  assert.ok(messages.every(x=>!x.includes('E07E_REAL_CONSTRAINTS_ROLLBACK_PASS')));
});
test('E07-E: failed rollback fails closed without any success',async()=>{
  const d=fakeDriver({failRollback:true}),messages=[];
  await assert.rejects(()=>run(opts(true),{driver:d.driver,output:x=>messages.push(x)}),/E07E_ROLLBACK_FAILED_CONNECTION_DESTROYED/);
  assert.equal(d.counters.destroyed,1);
  assert.equal(d.counters.committed,0);assert.ok(messages.every(x=>!x.includes('ROLLBACK_AND_EMPTY_VERIFIED')));
});
test('E07-E: auto-increment drift after rollback is detected and blocks success',async()=>{
  const d=fakeDriver({sequenceDrift:true});
  await assert.rejects(()=>run(opts(true),{driver:d.driver,output:()=>{}}),/E07E_AUTO_INCREMENT_CHANGED/);
  assert.equal(d.counters.committed,0);
});
test('E07-E: residual rows after rollback are detected and never reported as clean',async()=>{
  const d=fakeDriver({residualAfterRollback:true}),messages=[];
  await assert.rejects(()=>run(opts(true),{driver:d.driver,output:x=>messages.push(x)}),/E07E_ROLLBACK_OR_RECONCILIATION_FAILED/);
  assert.equal(d.counters.committed,0);
  assert.ok(messages.every(x=>!x.includes('ROLLBACK_AND_EMPTY_VERIFIED')));
});
test('E07-E: advisory lock contention does not start any transaction',async()=>{
  const d=fakeDriver({lockBusy:true});
  await assert.rejects(()=>run(opts(true),{driver:d.driver,output:()=>{}}),/E07E_SCRATCH_TEST_LOCK_UNAVAILABLE/);
  assert.equal(d.counters.began,0);
});
test('E07-E: incorrect error categories fail closed rather than counting successful protections',async()=>{
  const d=fakeDriver();
  await assert.rejects(()=>expectRejected(d.lease,'SELECT 1 AS x',[],1452,'test'),/E07E_UNEXPECTED_SQL_FAILURE|E07E_UNEXPECTED_SQL/);
});
test('E07-E: no COMMIT, no permanent DDL, no credentials or filesystem SQLite source in runner',()=>{
  const script=fs.readFileSync(require.resolve('../../scripts/mariadb-e07e-real-constraints-rollback'),'utf8');
  assert.doesNotMatch(script,/\.commit\s*\(|CREATE\s+TABLE|DROP\s+TABLE|PRAGMA|\/opt\/cartoes-jp-app\/data\/app.db/i);
  assert.doesNotMatch(script,/ACERTTAPAY_DB_ENGINE\s*=/);
  assert.match(script,/lease\.rollback\(\)/);
});
