'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const snapshot=require('../../src/persistence/mariadb/schema-snapshot.json');
const {referenceMatrix,validatePlan}=require('../../src/persistence/mariadb/e07dMatrix');
const {createSyntheticSource,syntheticPlan}=require('../../src/persistence/mariadb/e08cSynthetic');
const core=require('../../src/persistence/mariadb/e08bTransfer');
const stage=require('../../scripts/mariadb-e08c-full-schema-live-rehearsal');

const matrix=referenceMatrix();
const config={host:'192.0.2.10',port:3315,database:'acerttapay_e04c_scratch',user:'lab',password:'synthetic-not-real'};
function plan(){
  const entries=[],done=new Set();
  while(entries.length<matrix.size){
    const pair=[...matrix].find(([name,s])=>!done.has(name)&&s.dependencies.every(x=>done.has(x)));
    if(!pair)throw new Error('TEST_TOPO_ERROR');
    const [name,s]=pair;done.add(name);
    entries.push({order:entries.length+1,table:name,rows:0,depends_on:s.dependencies,
      auto_increment:s.autoIncrement,estimated_batches_at_500_rows:0});
  }
  const p={phase:'E07-B',mode:'AGGREGATES_ONLY_PLAN',no_sqlite_connection:true,
    no_mariadb_connection:true,no_data_copy:true,
    source_report_result:'SOURCE_INVENTORY_READY_FOR_RECONCILIATION_DESIGN',
    snapshot_reference_version:1,counts:{tables:93,columns:1016,foreign_key_entries:85,indexes:191,triggers:3,total_rows:0},
    dependency_order_complete:true,cycle_tables:[],self_reference_tables:[],
    table_load_plan:entries,blockers:[],result:'SOURCE_LOAD_ORDER_READY_FOR_LOADER_DESIGN'};
  validatePlan(p);return p;
}
function makeFake({wrongDb=false,noTls=false,missingTable=false,extraTable=false,duplicateTable=false,reverseCatalog=false,notEmpty=false,collision=false,
  failCreateAt=0,failInsert='',corrupt='',badRollback=false,failDrop=false,lockBusy=false}={}){
  const data=new Map();let inside=false,created=0;const calls=[];let destroyed=false,released=false,poolEnded=false;
  const types=new Map();
  const specFixture=createSyntheticSource();
  const manifest=core.manifestFromPlan(syntheticPlan(plan(),specFixture.db));
  specFixture.db.close();
  for(const s of manifest)types.set('e08c_'+s.table,{...s,table:'e08c_'+s.table});
  const lookup=(table)=>{if(!matrix.has(table))throw new Error('FAKE_MISSING_BASE_TABLE '+table);};
  const conn={calls,data,get created(){return created},get destroyed(){return destroyed},get released(){return released},
    async release(){released=true;},async destroy(){destroyed=true;},
    async beginTransaction(){assert.ok(!inside);inside=true;calls.push('BEGIN');},
    async commit(){throw new Error('FAKE_MUST_NEVER_COMMIT');},
    async rollback(){calls.push('ROLLBACK');if(badRollback)throw new Error('FAKE_ROLLBACK');inside=false;
      for(const rows of data.values())rows.length=0;},
    async query(sql,params=[]){
      calls.push(sql);
      if(sql==='SELECT DATABASE() AS name')return [{name:wrongDb?'acerttapay_lab':config.database}];
      if(sql==="SHOW SESSION STATUS LIKE 'Ssl_cipher'")return [{Value:noTls?'':'TLS_AES_256_GCM_SHA384'}];
      if(sql.includes('information_schema.TABLES')){
        if(sql.startsWith('SELECT TABLE_NAME ')) {
          let names=[...matrix.keys()].sort().slice(missingTable?1:0);
          if(extraTable) names=[...names,'unexpected_e08c_table'];
          if(duplicateTable) names=[...names.slice(1),names[1]];
          if(reverseCatalog) names=names.reverse();
          return names.map(TABLE_NAME=>({TABLE_NAME}));
        }
        if(sql.includes('TABLE_NAME IN'))return [{n:collision?1n:0n}];
        return [{n:93n}];
      }
      if(sql.includes('information_schema.COLUMNS')){
        if(sql.includes('COLLATION_NAME <>'))return [{n:0n}];
        return [{n:1018n}];
      }
      if(sql.includes('information_schema.TRIGGERS'))return [{n:3n}];
      if(sql.includes('information_schema.TABLE_CONSTRAINTS'))return [{n:sql.includes("CONSTRAINT_TYPE='FOREIGN KEY'")?85n:38n}];
      if(sql==='SELECT GET_LOCK(?,0) AS acquired')return [{acquired:lockBusy?0n:1n}];
      if(sql==='SELECT RELEASE_LOCK(?) AS released')return [{released:1n}];
      const count=/^SELECT COUNT\(\*\) AS n FROM (?:`acerttapay_e04c_scratch`\.)?`([a-z0-9_]+)`$/.exec(sql);
      if(count){let name=count[1];if(name.startsWith('e08c_')){if(!data.has(name))throw new Error('FAKE_NO_STAGE');return [{n:BigInt(data.get(name).length)}];}
        lookup(name);return [{n:notEmpty?1n:0n}];}
      const create=/^CREATE TEMPORARY TABLE `(e08c_[a-z0-9_]+)` LIKE `acerttapay_e04c_scratch`\.`([a-z0-9_]+)`$/.exec(sql);
      if(create){
        const name=create[1],origin=create[2];
        assert.equal(name,'e08c_'+origin);lookup(origin);created++;
        if(failCreateAt===created)throw new Error('FAKE_STAGE_CREATE_FAIL');
        if(data.has(name))throw new Error('FAKE_DUPLICATE_STAGE');
        data.set(name,[]);return {affectedRows:0};
      }
      const showColumns=/^SHOW FULL COLUMNS FROM `([a-z0-9_]+)`$/.exec(sql);
      if(showColumns){const name=showColumns[1].replace(/^e08c_/,'');lookup(name);
        return [...matrix.get(name).columns].map(([Field,kind])=>({Field,Type:kind==='INTEGER'?'bigint':kind==='REAL'?'double':kind==='BLOB'?'mediumblob':'text',
          Collation:kind==='TEXT'?'utf8mb4_nopad_bin':null,Null:'YES',Key:'',Default:null,Extra:''}));}
      const showIndex=/^SHOW INDEX FROM `([a-z0-9_]+)`$/.exec(sql);
      if(showIndex){const name=showIndex[1].replace(/^e08c_/,'');lookup(name);
        return [{Key_name:'PRIMARY',Seq_in_index:1,Column_name:'id',Non_unique:0,Index_type:'BTREE',Sub_part:null}];}
      const drop=/^DROP TEMPORARY TABLE IF EXISTS `(e08c_[a-z0-9_]+)`$/.exec(sql);
      if(drop){if(failDrop)throw new Error('FAKE_DROP_TEMP_FAILED');data.delete(drop[1]);return {affectedRows:0};}
      const ins=/^INSERT INTO `(e08c_[a-z0-9_]+)` \(/.exec(sql);
      if(ins){assert.ok(inside,'INSERT without transaction');assert.equal(created,93,'INSERT before all 93 clones');
        const name=ins[1];if(!data.has(name))throw new Error('FAKE_INSERT_NO_STAGE');
        if(name===failInsert)throw new Error('FAKE_INSERT_FAIL');
        const spec=types.get(name),width=spec.columns.length;
        assert.equal(params.length%width,0);
        for(let i=0;i<params.length;i+=width)data.get(name).push(Object.fromEntries(spec.columns.map((col,j)=>[col.name,params[i+j]])));
        return {affectedRows:params.length/width};
      }
      const read=/^SELECT .+ FROM `(e08c_[a-z0-9_]+)` WHERE /.exec(sql);
      if(read){assert.ok(inside);const name=read[1],spec=types.get(name),width=spec.primaryKeys.length;
        const keys=new Set();for(let i=0;i<params.length;i+=width){
          keys.add(core.keyOf(spec,Object.fromEntries(spec.primaryKeys.map((k,j)=>[k,params[i+j]]))));}
        const rows=data.get(name).filter(row=>keys.has(core.keyOf(spec,row))).map(row=>Object.fromEntries(Object.entries(row).map(([k,v])=>[k,Buffer.isBuffer(v)?Buffer.from(v):v])));
        if(name===corrupt&&rows.length){const amount=spec.columns.find(c=>c.name==='amount_cents'||c.name==='share_cents');
          if(amount)rows[0][amount.name]+=1n;else rows[0][spec.columns[0].name]='corrupted';}
        return rows.reverse();
      }
      throw new Error('FAKE_UNEXPECTED_QUERY '+sql.slice(0,100));
    }
  };
  const driver={createPool(options){assert.equal(options.database,config.database);
    assert.equal(options.ssl.rejectUnauthorized,true);
    return {async getConnection(){return conn},async end(){poolEnded=true}};}};
  return {conn,driver,get poolEnded(){return poolEnded}};
}

test('E08-C: synthetic source is memory-only, 93 tables, 196 rows across 13 domains',()=>{
  const f=createSyntheticSource();try{
    assert.equal(f.rows,196);assert.equal(f.tablesWithRows,13);
    assert.equal(f.db.prepare('SELECT count(*) AS n FROM sqlite_master WHERE type=\'table\'').get().n,93);
    const p=syntheticPlan(plan(),f.db);assert.equal(p.counts.total_rows,196);
    assert.equal(core.scanReadOnly(f.db,p).rows,196);
    const alloc=f.db.prepare('SELECT SUM(share_cents) AS n FROM allocations');
    const txn=f.db.prepare('SELECT SUM(amount_cents) AS n FROM transactions');
    alloc.setReadBigInts(true);txn.setReadBigInts(true);
    assert.equal(alloc.get().n,txn.get().n);
  }finally{f.db.close();}
});
test('E08-C: synthetic source contains compound PK, 70 KiB BLOB and DOUBLE values',()=>{
  const f=createSyntheticSource();try{
    assert.equal(f.db.prepare('SELECT length(body) AS n FROM pluggy_institution_logo_cache').get().n,70000);
    assert.equal(f.db.prepare('SELECT confidence FROM pluggy_installment_groups').get().confidence,0.875);
    assert.equal(f.db.prepare('SELECT count(*) AS n FROM pluggy_bank_transactions').get().n,1);
    assert.equal(core.manifestFromPlan(syntheticPlan(plan(),f.db)).find(x=>x.table==='pluggy_bank_transactions').primaryKeys.length,4);
  }finally{f.db.close();}
});
test('E08-C: readArgs accepts explicit private plan only; rejects wrong flags and other DBs',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'e08c-plan-'));
  try{
    const file=path.join(dir,'E07B_Planejamento_Readonly.json');fs.writeFileSync(file,JSON.stringify(plan()),{mode:0o600});
    assert.equal(stage.readArgs(['--check','--plan',file],{ACERTTAPAY_E05B_HOST:config.host,
      ACERTTAPAY_E05B_PORT:'3315',ACERTTAPAY_E05B_DATABASE:config.database,
      ACERTTAPAY_E05B_USER:config.user,ACERTTAPAY_E05B_PASSWORD:config.password}).exercise,false);
    assert.throws(()=>stage.readArgs(['--apply','--plan',file]),/E08C_USAGE/);
    assert.throws(()=>stage.readArgs(['--exercise-temp','--plan',file],{
      ACERTTAPAY_E05B_HOST:config.host,ACERTTAPAY_E05B_PORT:'3315',
      ACERTTAPAY_E05B_DATABASE:'acerttapay_lab',ACERTTAPAY_E05B_USER:config.user,
      ACERTTAPAY_E05B_PASSWORD:config.password}),/SCRATCH_ONLY/);
    fs.chmodSync(file,0o644);
    assert.throws(()=>stage.readArgs(['--check','--plan',file]),/E08C_PLAN_MUST_BE_PRIVATE_FILE/);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('E08-C: default --check reads TLS/catalog/93 empty permanent tables, performs no lock or DDL',async()=>{
  const fake=makeFake();const output=[];
  await stage.run({config,plan:plan(),exercise:false},{driver:fake.driver,output:x=>output.push(x)});
  assert.match(output[0],/^E08C_READONLY_PASS/);assert.equal(output.length,1);
  assert.equal(fake.conn.created,0);assert.equal(fake.conn.data.size,0);
  assert.ok(!fake.conn.calls.some(sql=>/CREATE|INSERT|DROP|GET_LOCK|BEGIN|UPDATE|DELETE/.test(sql)));
  assert.equal(fake.poolEnded,true);assert.equal(fake.conn.released,true);
});
test('E08-C: real SQL shape builds 93 clones before the first INSERT, 196 typed rows, rollback and cleanup',async()=>{
  const fake=makeFake(),out=[];
  await stage.run({config,plan:plan(),exercise:true},{driver:fake.driver,output:x=>out.push(x)});
  assert.equal(fake.conn.created,93);assert.match(out[0],/E08C_READONLY_PASS/);
  assert.match(out[1],/E08C_FULL_SCHEMA_TEMP_PASS/);assert.match(out[1],/TEMP_ONLY_CLEANUP_COMPLETE/);
  const result=JSON.parse(out[1].split('E08C_FULL_SCHEMA_TEMP_PASS ')[1].split(' TEMP_ONLY')[0]);
  assert.equal(result.syntheticRows,196);assert.equal(result.clonedTables,93);
  assert.equal(result.fixtureTablesWithRows,13);assert.equal(result.exactRowsCompared,196);
  assert.equal(fake.conn.data.size,0);assert.equal(fake.poolEnded,true);
  assert.ok(fake.conn.calls.includes('ROLLBACK'));
  assert.ok(!fake.conn.calls.some(x=>/^COMMIT|INSERT INTO `(?!e08c_)|DROP TABLE/.test(x)));
  assert.equal(fake.conn.calls.filter(x=>/^CREATE TEMPORARY TABLE/.test(x)).length,93);
  assert.equal(fake.conn.calls.filter(x=>/^DROP TEMPORARY TABLE/.test(x)).length,93);
});
test('E08-C: read-only gate fails on other schema, no TLS, unexpected table or nonempty scratch',async()=>{
  for(const opts of [{wrongDb:true},{noTls:true},{missingTable:true},{notEmpty:true},{collision:true}]){
    const fake=makeFake(opts),out=[];
    await assert.rejects(stage.run({config,plan:plan(),exercise:true},{driver:fake.driver,output:x=>out.push(x)}));
    assert.equal(fake.conn.created,0);assert.ok(!fake.conn.calls.some(x=>/^INSERT|^CREATE TEMPORARY/.test(x)));
    assert.ok(!out.some(x=>x.includes('FULL_SCHEMA_TEMP_PASS')));
  }
});
test('E08-C: catalog comparison is independent of MariaDB ordering',async()=>{
  // MariaDB INFORMATION_SCHEMA order may differ from JavaScript's .sort().
  const fake=makeFake({reverseCatalog:true}),out=[];
  await stage.run({config,plan:plan(),exercise:false},{driver:fake.driver,output:x=>out.push(x)});
  assert.equal(out.length,1);
  assert.match(out[0],/E08C_READONLY_PASS/);
  assert.equal(fake.conn.created,0);
  assert.equal(fake.poolEnded,true);
});
test('E08-C: catalog comparison still rejects extra and duplicated table names',async()=>{
  for(const options of [{extraTable:true},{duplicateTable:true}]){
    const fake=makeFake(options);
    await assert.rejects(stage.run({config,plan:plan(),exercise:true},{driver:fake.driver}),/E08C_SCRATCH_TABLE_DRIFT/);
    assert.equal(fake.conn.created,0);
    assert.ok(!fake.conn.calls.some(sql=>/^CREATE TEMPORARY|^INSERT INTO/.test(sql)));
  }
});
test('E08-C: lock contention refuses staging without SQL writes',async()=>{
  const fake=makeFake({lockBusy:true}),out=[];
  await assert.rejects(stage.run({config,plan:plan(),exercise:true},{driver:fake.driver,output:x=>out.push(x)}),/E08C_SCRATCH_TEST_LOCKED/);
  assert.equal(fake.conn.created,0);
});
test('E08-C: partial clone creation is cleaned without any INSERT',async()=>{
  const fake=makeFake({failCreateAt:20}),out=[];
  await assert.rejects(stage.run({config,plan:plan(),exercise:true},{driver:fake.driver,output:x=>out.push(x)}),/FAKE_STAGE_CREATE_FAIL/);
  assert.equal(fake.conn.data.size,0);
  assert.ok(!fake.conn.calls.some(x=>x.startsWith('INSERT')));
  assert.ok(!out.some(x=>x.includes('FULL_SCHEMA_TEMP_PASS')));
});
test('E08-C: batch INSERT failure forces rollback and drops all temporary tables',async()=>{
  const fake=makeFake({failInsert:'e08c_transactions'}),out=[];
  await assert.rejects(stage.run({config,plan:plan(),exercise:true},{driver:fake.driver,output:x=>out.push(x)}),/FAKE_INSERT_FAIL/);
  assert.ok(fake.conn.calls.includes('ROLLBACK'));
  assert.equal(fake.conn.data.size,0);assert.equal(fake.conn.created,93);
  assert.ok(!out.some(x=>x.includes('FULL_SCHEMA_TEMP_PASS')));
});
test('E08-C: destination money change with identical row counts blocks the transfer',async()=>{
  const fake=makeFake({corrupt:'e08c_allocations'});
  await assert.rejects(stage.run({config,plan:plan(),exercise:true},{driver:fake.driver}),/E08B_DESTINATION_CONTENT_MISMATCH/);
  assert.equal(fake.conn.data.size,0);assert.ok(fake.conn.calls.includes('ROLLBACK'));
});
test('E08-C: failed rollback is fatal and destroys the connection',async()=>{
  const fake=makeFake({badRollback:true});const out=[];
  await assert.rejects(stage.run({config,plan:plan(),exercise:true},{driver:fake.driver,output:x=>out.push(x)}),/E08C_ROLLBACK_FAILED/);
  assert.equal(fake.conn.destroyed,true);assert.ok(!out.some(x=>x.includes('FULL_SCHEMA_TEMP_PASS')));
});
test('E08-C: cleanup failure cannot claim success',async()=>{
  const fake=makeFake({failDrop:true}),out=[];
  await assert.rejects(stage.run({config,plan:plan(),exercise:true},{driver:fake.driver,output:x=>out.push(x)}),/E08C_TEMP_CLEANUP_FAILED/);
  assert.ok(!out.some(x=>x.includes('FULL_SCHEMA_TEMP_PASS')));
});
test('E08-C: import causes no driver load, no DB connection, no real SQLite path',()=>{
  const source=fs.readFileSync(require.resolve('../../scripts/mariadb-e08c-full-schema-live-rehearsal'),'utf8');
  assert.match(source,/TEMPORARY TABLE/);assert.match(source,/lease\.rollback\(/);
  assert.doesNotMatch(source,/lease\.commit\(|DROP TABLE(?! IF EXISTS)|ACERTTAPAY_DB_ENGINE|\-\-apply|\-\-execute/);
  assert.doesNotMatch(fs.readFileSync(require.resolve('../../src/persistence/mariadb/e08cSynthetic'),'utf8'),/data\/app\.db|\.env|process\.env|ACERTTAPAY_DB/);
});
