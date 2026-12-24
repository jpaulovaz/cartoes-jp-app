'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {referenceMatrix,validatePlan,checkColumnCatalog,checkTableCatalog,compareTempStructure}=require('../../src/persistence/mariadb/e07dMatrix');
const {readConfig,checkMetadata,stageAllTemporary,run}=require('../../scripts/mariadb-e07d-full-schema-stage');
const {SCRATCH}=require('../../src/persistence/mariadb/scratchPool');
const M=referenceMatrix();

const ENV={ACERTTAPAY_E05B_HOST:'mock.invalid',ACERTTAPAY_E05B_PORT:'3315',
  ACERTTAPAY_E05B_DATABASE:SCRATCH,ACERTTAPAY_E05B_USER:'synthetic',ACERTTAPAY_E05B_PASSWORD:'not-real'};
function syntheticPlan() {
  const dependencies=new Map([...M].map(([name,t])=>[name,t.dependencies]));
  const done=new Set(),rows=[];
  while(done.size<M.size) {
    const next=[...dependencies].find(([name, parents])=>!done.has(name) && parents.every(p=>done.has(p)));
    if(!next)throw new Error('TEST_REFERENCE_GRAPH_CYCLE');
    const [name,parents]=next, spec=M.get(name);
    rows.push({order:rows.length+1,table:name,rows:0,depends_on:parents,
      estimated_batches_at_500_rows:0,auto_increment:spec.autoIncrement});
    done.add(name);
  }
  return {phase:'E07-B',mode:'AGGREGATES_ONLY_PLAN',no_sqlite_connection:true,
    no_mariadb_connection:true,no_data_copy:true,
    source_report_result:'SOURCE_INVENTORY_READY_FOR_RECONCILIATION_DESIGN',
    snapshot_reference_version:1,
    counts:{tables:93,columns:1016,foreign_key_entries:85,indexes:191,triggers:3,total_rows:0},
    dependency_order_complete:true,cycle_tables:[],self_reference_tables:[],
    table_load_plan:rows,blockers:[],result:'SOURCE_LOAD_ORDER_READY_FOR_LOADER_DESIGN'};
}
const CATALOG_TABLES=[...M].map(([name])=>({TABLE_NAME:name}));
const CATALOG_COLUMNS=[...M.values()].flatMap(t=>[...t.columns].map(([name,type])=>({
  TABLE_NAME:t.name,COLUMN_NAME:name,DATA_TYPE:({INTEGER:'bigint',GENERATED_INTEGER:'bigint',REAL:'double',BLOB:'mediumblob',TEXT:'text',GENERATED_TEXT:'varchar'})[type],
  COLLATION_NAME:type==='TEXT'||type==='GENERATED_TEXT'?'utf8mb4_nopad_bin':null,
  EXTRA:type.startsWith('GENERATED')?'PERSISTENT GENERATED':''
})));
function fullColumns(spec){return [...spec.columns].map(([name,type],i)=>({
  Field:name,Type:({INTEGER:'bigint(20)',GENERATED_INTEGER:'bigint(20)',REAL:'double',BLOB:'mediumblob',TEXT:'text',GENERATED_TEXT:'varchar(191)'})[type],
  Collation:type.includes('TEXT')?'utf8mb4_nopad_bin':null,Null:'YES',Key:i===0?'PRI':'',Default:null,Extra:type.startsWith('GENERATED')?'PERSISTENT GENERATED':''}));}
function indexes(spec){return [{Key_name:'PRIMARY',Seq_in_index:1,Column_name:[...spec.columns][0][0],Non_unique:0,Index_type:'BTREE',Sub_part:null}];}
function fakeLease({failCreate,failMetadata=false,failCompare,failDrop}={}) {
  const calls=[],temps=new Set();let releaseCalls=0;
  const lease={calls,temps,get releaseCalls(){return releaseCalls},
    async query(sql,params=[]) {
      calls.push(sql);
      if(sql==='SELECT DATABASE() AS name')return [{name:SCRATCH}];
      if(sql.startsWith('SHOW SESSION STATUS LIKE'))return [{Value:'TLS_AES_256_GCM_SHA384'}];
      if(sql.startsWith('SELECT COUNT(*) AS n FROM information_schema.')) {
        if(sql.includes('TABLE_NAME IN'))return [{n:0n}];
        if(sql.includes('TABLE_TYPE='))return [{n:93n}];
        if(sql.includes('TRIGGERS'))return [{n:3n}];
        if(sql.includes('COLUMNS') && sql.includes('DATA_TYPE'))return [{n:0n}];
        if(sql.includes('COLUMNS'))return [{n:1018n}];
        if(sql.includes("CONSTRAINT_TYPE='FOREIGN KEY'"))return [{n:85n}];
        if(sql.includes("CONSTRAINT_TYPE='CHECK'"))return [{n:38n}];
      }
      if(sql.startsWith('SELECT TABLE_NAME FROM information_schema.TABLES'))return CATALOG_TABLES;
      if(sql.startsWith('SELECT TABLE_NAME,COLUMN_NAME,DATA_TYPE,'))
        return failMetadata ? CATALOG_COLUMNS.slice(1) : CATALOG_COLUMNS;
      const create=sql.match(/^CREATE TEMPORARY TABLE `(e07d_[a-z0-9_]+)` LIKE `acerttapay_e04c_scratch`\.`([a-z0-9_]+)`$/);
      if(create){
        const [,temp,base]=create;assert.equal(temp,'e07d_'+base);
        if(temp===failCreate)throw new Error('E07D_SIMULATED_CREATE_FAILED');
        assert.ok(!temps.has(temp));temps.add(temp);return {affectedRows:0};
      }
      const drop=sql.match(/^DROP TEMPORARY TABLE IF EXISTS `(e07d_[a-z0-9_]+)`$/);
      if(drop){if(drop[1]===failDrop)throw new Error('E07D_SIMULATED_CLEANUP_FAILURE');temps.delete(drop[1]);return {affectedRows:0};}
      const cols=sql.match(/^SHOW FULL COLUMNS FROM (?:`acerttapay_e04c_scratch`\.)?`(e07d_)?([a-z0-9_]+)`$/);
      if(cols){const [,prefix,name]=cols;
        if(prefix && !temps.has(prefix+name))throw new Error('E07D_TEMP_READ_MISSING');
        if(name===failCompare && prefix)return fullColumns(M.get(name)).slice(1);
        return fullColumns(M.get(name));}
      const idx=sql.match(/^SHOW INDEX FROM (?:`acerttapay_e04c_scratch`\.)?`(e07d_)?([a-z0-9_]+)`$/);
      if(idx){if(idx[1]&&!temps.has(idx[1]+idx[2]))throw new Error('E07D_TEMP_INDEX_MISSING');return indexes(M.get(idx[2]));}
      throw new Error('E07D_UNEXPECTED_QUERY '+sql);
    },
    async release(){releaseCalls++;}
  };
  return lease;
}
function fakeDriver(lease=fakeLease()){
  const calls=[];
  return {calls,lease,createPool(opts){
    assert.equal(opts.database,SCRATCH);
    assert.equal(opts.ssl.rejectUnauthorized,true);
    calls.push('CREATED');return {async getConnection(){calls.push('LEASE');return lease;},
      async end(){calls.push('END');}};
  }};
}

// Baseline matrix and aggregate E07-B provenance checks.
test('E07-D: pin exactly 93 tables, 1018 columns (including two generated), 85 FKs and safe 64-char temp names',()=>{
  assert.equal(M.size,93);assert.equal([...M.values()].reduce((n,s)=>n+s.columns.size,0),1018);
  assert.equal(new Set([...M.values()].map(s=>s.temp)).size,93);
  assert.ok([...M.values()].every(s=>s.temp.length<=64 && !M.has(s.temp)));
});
test('E07-D: accepts a correctly ordered aggregate-only E07-B plan',()=>{
  assert.deepEqual(validatePlan(syntheticPlan()),{tables:93,columns:1016,generatedColumns:2,foreignKeys:85,indexes:191,plannedRows:0,sensitiveRowsNotExported:true});
});
test('E07-D: plan refuses premature migration state, cycles, nonzero writes and missing tables',()=>{
  for(const change of [p=>{p.no_data_copy=false},p=>{p.blockers=['unsafe']},p=>{p.dependency_order_complete=false},p=>{p.table_load_plan.pop()},p=>{p.counts.tables=92}]){
    const p=syntheticPlan();change(p);assert.throws(()=>validatePlan(p),/E07D_/);
  }
});
test('E07-D: rejects invalid dependency ordering, row counts, and auto-increment flags',()=>{
  const p=syntheticPlan();const index=p.table_load_plan.findIndex(x=>x.depends_on.length>0);
  assert.ok(index>0);
  const first=p.table_load_plan[index],prev=p.table_load_plan[index-1];
  p.table_load_plan[index]=prev;p.table_load_plan[index-1]=first;
  assert.throws(()=>validatePlan(p),/E07D_/);
  const p2=syntheticPlan();p2.table_load_plan[0].rows=8;
  assert.throws(()=>validatePlan(p2),/E07D_/);
  const p3=syntheticPlan();p3.table_load_plan[0].auto_increment=!p3.table_load_plan[0].auto_increment;
  assert.throws(()=>validatePlan(p3),/E07D_/);
});
test('E07-D: accepts real structural reference column types and NO PAD collation',()=>{
  assert.equal(checkTableCatalog(CATALOG_TABLES).verifiedTables,93);
  assert.equal(checkColumnCatalog(CATALOG_COLUMNS).verifiedColumns,1018);
});
test('E07-D: rejects missing, extra, duplicated, wrong-type or wrong-collation columns',()=>{
  assert.throws(()=>checkColumnCatalog(CATALOG_COLUMNS.slice(1)),/E07D_CATALOG_COLUMN_COUNT/);
  const table=CATALOG_COLUMNS.map(x=>({...x}));table[5].COLUMN_NAME='not_real';
  assert.throws(()=>checkColumnCatalog(table),/E07D_CATALOG_COLUMN_DRIFT/);
  const t=CATALOG_COLUMNS.map(x=>({...x}));t[0].DATA_TYPE='float';
  assert.throws(()=>checkColumnCatalog(t),/E07D_CATALOG_COLUMN_DRIFT/);
  const text=CATALOG_COLUMNS.map(x=>({...x}));text.find(x=>x.COLLATION_NAME).COLLATION_NAME='utf8mb4_general_ci';
  assert.throws(()=>checkColumnCatalog(text),/E07D_CATALOG_COLLATION_DRIFT/);
});
test('E07-D: compares complete temp column shape and index shape, refusing regressions',()=>{
  const spec=M.get('transactions'),cols=fullColumns(spec),idx=indexes(spec);
  assert.equal(compareTempStructure(cols,cols,idx,idx,'transactions').columns,15);
  assert.throws(()=>compareTempStructure(cols,cols.slice(1),idx,idx,'transactions'),/E07D_TEMP_COLUMN_DIFFERENCE/);
  assert.throws(()=>compareTempStructure(cols,cols,idx,[], 'transactions'),/E07D_TEMP_INDEX_DIFFERENCE/);
});
test('E07-D: rejects CLI without explicit flag and private aggregate-only plan path',()=>{
  assert.throws(()=>readConfig(ENV,['--exercise-temp']),/E07D_USAGE/);
  assert.throws(()=>readConfig(ENV,['--check','--plan','./E07B_Planejamento_Readonly.json']),/E07D_USAGE/);
  assert.throws(()=>readConfig({...ENV,ACERTTAPAY_E05B_DATABASE:'acerttapay_lab'},['--check','--plan','/no/file/E07B_Planejamento_Readonly.json']),/ENOENT|E07D_/);
});
test('E07-D: reads a private aggregate-only plan without opening a database',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'e07d-'));
  const p=path.join(dir,'E07B_Planejamento_Readonly.json');
  try{
    fs.writeFileSync(p,JSON.stringify(syntheticPlan()),{mode:0o600});
    const opts=readConfig(ENV,['--check','--plan',p]);
    assert.equal(opts.config.database,SCRATCH);assert.equal(opts.exercise,false);
    assert.equal(opts.summary.tables,93);
    const link=path.join(dir,'x');fs.symlinkSync(p,link);
    assert.throws(()=>readConfig(ENV,['--check','--plan',link]),/E07D_INVALID_PLAN_PATH/);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('E07-D: read-only metadata stage requires no temp SQL',async()=>{
  const lease=fakeLease();const meta=await checkMetadata(lease,M);
  assert.equal(meta.columns,1018);
  assert.ok(lease.calls.every(x=>/^(SELECT|SHOW)/i.test(x)));
});
test('E07-D: read-only mode fails when catalog column is missing',async()=>{
  const lease=fakeLease({failMetadata:true});await assert.rejects(checkMetadata(lease,M),/E07D_CATALOG_COLUMN_COUNT/);
  assert.ok(lease.calls.every(x=>/^(SELECT|SHOW)/i.test(x)));
});
test('E07-D: stages/clones 93 temp definitions and cleans them, with only 12 synthetic rows in separate temp tables',async()=>{
  const lease=fakeLease();let syntheticCalled=0;
  const report=await stageAllTemporary(lease,M,{syntheticRunner:async()=>{syntheticCalled++;return {tables:6,rows:12};}});
  assert.equal(report.clonedTables,93);assert.equal(report.columnsCompared,1018);
  assert.equal(report.realRowsCopied,0);assert.equal(syntheticCalled,1);
  assert.equal(lease.temps.size,0);
  assert.equal(lease.calls.filter(x=>x.startsWith('CREATE TEMPORARY TABLE')).length,93);
  assert.equal(lease.calls.filter(x=>x.startsWith('DROP TEMPORARY TABLE')).length,93);
  assert.ok(!lease.calls.some(x=>/^(?:INSERT|UPDATE|DELETE|TRUNCATE|ALTER|DROP TABLE|CREATE TABLE)/i.test(x)));
});
test('E07-D: mid-stage DDL failure cleans only the temporary tables already created',async()=>{
  const lease=fakeLease({failCreate:'e07d_people'});
  await assert.rejects(stageAllTemporary(lease,M,{syntheticRunner:async()=>{throw new Error('MUST_NOT_RUN');}}),/E07D_SIMULATED_CREATE_FAILED/);
  assert.equal(lease.temps.size,0);
});
test('E07-D: schema mismatch after 93 clones fails and cleans all',async()=>{
  const lease=fakeLease({failCompare:'transactions'});
  await assert.rejects(stageAllTemporary(lease,M,{syntheticRunner:async()=>{throw new Error('MUST_NOT_RUN');}}),/E07D_TEMP_COLUMN_DIFFERENCE/);
  assert.equal(lease.temps.size,0);
});
test('E07-D: synthetic fixture error cleans all 93 clones',async()=>{
  const lease=fakeLease();await assert.rejects(stageAllTemporary(lease,M,{syntheticRunner:async()=>{throw new Error('E07D_TEST_FAIL');}}),/E07D_TEST_FAIL/);
  assert.equal(lease.temps.size,0);
});
test('E07-D: cleanup errors are fatal',async()=>{
  const lease=fakeLease({failDrop:'e07d_users'});
  await assert.rejects(stageAllTemporary(lease,M,{syntheticRunner:async()=>({tables:6,rows:12})}),/E07D_TEMP_CLEANUP_FAILED/);
});
test('E07-D: full run --check is only SELECT, uses strict TLS, and releases pool',async()=>{
  const lease=fakeLease(),driver=fakeDriver(lease),messages=[];
  const plan=syntheticPlan();const summary=validatePlan(plan);
  await run({config:{host:'mock.invalid',port:3315,database:SCRATCH,user:'synthetic',password:'not-real'},
    matrix:M,plan,summary,exercise:false},{driver,output:s=>messages.push(s)});
  assert.equal(messages.length,1);assert.match(messages[0],/^E07D_METADATA_PASS /);
  assert.equal(lease.releaseCalls,1);
  assert.deepEqual(driver.calls,['CREATED','LEASE','END']);
  assert.ok(lease.calls.every(x=>/^(SELECT|SHOW)/i.test(x)));
});
test('E07-D: full opt-in run stages 93 clones, uses injected synthetic runner, leaves no temp objects',async()=>{
  const lease=fakeLease(),driver=fakeDriver(lease),messages=[];
  const plan=syntheticPlan(),summary=validatePlan(plan);
  await run({config:{host:'mock.invalid',port:3315,database:SCRATCH,user:'synthetic',password:'not-real'},
    matrix:M,plan,summary,exercise:true},{driver,output:s=>messages.push(s),syntheticRunner:async()=>({tables:6,rows:12})});
  assert.equal(messages.length,2);assert.match(messages[1],/^E07D_TEMP_STAGE_PASS /);
  assert.match(messages[1],/TEMP_ONLY_CLEANUP_COMPLETE/);
  assert.equal(lease.temps.size,0);assert.equal(lease.releaseCalls,1);
});
