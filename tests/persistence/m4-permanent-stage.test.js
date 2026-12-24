'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const snapshot=require('../../src/persistence/mariadb/schema-snapshot.json');
const {referenceMatrix,validatePlan}=require('../../src/persistence/mariadb/e07dMatrix');
const {candidateColumns}=require('../../src/persistence/mariadb/e08aReadiness');
const {normalizeRow,keyOf,manifestFromPlan}=require('../../src/persistence/mariadb/e08bTransfer');
const m4=require('../../src/persistence/mariadb/m4StageMigration');
const cli=require('../../scripts/mariadb-m4-stage');
const generator=require('../../scripts/mariadb-m4-schema-offline');
const matrix=referenceMatrix(),specs=candidateColumns();
const conf={host:'127.0.0.1',port:3315,database:m4.TARGET,user:'m4test',password:'test-only'};
function sourceFixture(file=':memory:'){
  const db=new DatabaseSync(file);
  for(const tab of snapshot.tables){
    const pks=tab.columns.filter(c=>c.pk_order>0).sort((a,b)=>a.pk_order-b.pk_order);
    const single=pks.length===1&&pks[0].declared_type==='INTEGER';
    const cols=tab.columns.map(c=>'"'+c.name+'" '+c.declared_type+
      (c.not_null?' NOT NULL':'')+(single&&c.pk_order?' PRIMARY KEY':''));
    if(!single)cols.push('PRIMARY KEY ('+pks.map(c=>'"'+c.name+'"').join(',')+')');
    db.exec(`CREATE TABLE "${tab.name}" (${cols.join(',')})`);
  }
  for(const name of snapshot.triggers_not_converted)
    db.exec(`CREATE TRIGGER "${name}" AFTER INSERT ON "users" BEGIN SELECT 1; END`);
  const user=snapshot.tables.find(x=>x.name==='users');
  const base=Object.fromEntries(user.columns.map(c=>[c.name,c.not_null||c.pk_order>0 ?
    (c.declared_type==='INTEGER'?1n:c.declared_type==='REAL'?1.1:c.declared_type==='BLOB'?Buffer.from([1]):'synthetic') : null]));
  const keys=Object.keys(base);
  const insert=db.prepare('INSERT INTO "users" ('+keys.map(k=>'"'+k+'"').join(',')+
    ') VALUES ('+keys.map(()=>'?').join(',')+')');
  for(let i=0;i<76;i++){
    const values={...base,id:9007199254741001n+BigInt(i),
      email:`m4-${i}@example.invalid`,name:'Synthetic User'};
    insert.run(...keys.map(k=>values[k]));
  }
  return db;
}
function syntheticPlan(db){
  const seen=new Set(),entries=[];
  while(seen.size<matrix.size){
    const chosen=[...matrix].find(([n,t])=>!seen.has(n)&&t.dependencies.every(p=>seen.has(p)));
    assert.ok(chosen);const [name,spec]=chosen;
    const rows=Number(db.prepare(`SELECT COUNT(*) AS n FROM "${name}"`).get().n);
    entries.push({order:entries.length+1,table:name,rows,depends_on:spec.dependencies,
      auto_increment:spec.autoIncrement,estimated_batches_at_500_rows:Math.ceil(rows/500)});seen.add(name);
  }
  const plan={phase:'E07-B',mode:'AGGREGATES_ONLY_PLAN',no_sqlite_connection:true,no_mariadb_connection:true,
    no_data_copy:true,source_report_result:'SOURCE_INVENTORY_READY_FOR_RECONCILIATION_DESIGN',
    snapshot_reference_version:1,counts:{tables:93,columns:1016,foreign_key_entries:85,indexes:191,triggers:3,
      total_rows:entries.reduce((n,x)=>n+x.rows,0)},dependency_order_complete:true,cycle_tables:[],
    self_reference_tables:[],table_load_plan:entries,blockers:[],result:'SOURCE_LOAD_ORDER_READY_FOR_LOADER_DESIGN'};
  validatePlan(plan);return plan;
}
function catalogs(){
  const tables=snapshot.tables.map(t=>({TABLE_NAME:t.name,ENGINE:'InnoDB',TABLE_COLLATION:'utf8mb4_nopad_bin'}));
  const cols=[];const pk=[];const fk=[];
  for(const t of snapshot.tables){
    for(const c of t.columns){
      const s=specs.get(t.name).cols.get(c.name);
      cols.push({TABLE_NAME:t.name,COLUMN_NAME:c.name,DATA_TYPE:s.target.kind.toLowerCase(),
        COLLATION_NAME:['VARCHAR','TEXT','MEDIUMTEXT'].includes(s.target.kind)?'utf8mb4_nopad_bin':null,
        CHARACTER_MAXIMUM_LENGTH:s.target.maxChars||null,
        IS_NULLABLE:(c.not_null||c.pk_order>0)?'NO':'YES',
        EXTRA:t.auto_increment&&c.pk_order?'auto_increment':''});
      if(c.pk_order)pk.push({TABLE_NAME:t.name,COLUMN_NAME:c.name,ORDINAL_POSITION:c.pk_order});
    }
    for(const f of t.foreign_keys){
      fk.push({TABLE_NAME:t.name,CONSTRAINT_NAME:`fk_${t.name.slice(0,42)}_${f.id}`,
        COLUMN_NAME:f.from,ORDINAL_POSITION:f.seq+1,
        REFERENCED_TABLE_NAME:f.table,REFERENCED_TABLE_SCHEMA:m4.TARGET,REFERENCED_COLUMN_NAME:f.to});
    }
  }
  cols.push({TABLE_NAME:'people',COLUMN_NAME:'__e04_self_owner_id',DATA_TYPE:'bigint',
    COLLATION_NAME:null,EXTRA:'PERSISTENT GENERATED',IS_NULLABLE:'YES'});
  cols.push({TABLE_NAME:'purchase_categories',COLUMN_NAME:'__e04_nonempty_seed_key',DATA_TYPE:'varchar',
    COLLATION_NAME:'utf8mb4_nopad_bin',EXTRA:'PERSISTENT GENERATED',IS_NULLABLE:'YES'});
  const triggers=[
    {TRIGGER_NAME:'trg_local_card_share_protect_card',EVENT_OBJECT_TABLE:'cards',ACTION_TIMING:'BEFORE',EVENT_MANIPULATION:'DELETE'},
    {TRIGGER_NAME:'trg_pluggy_l4_no_bulk_delete',EVENT_OBJECT_TABLE:'transactions',ACTION_TIMING:'BEFORE',EVENT_MANIPULATION:'DELETE'},
    {TRIGGER_NAME:'trg_pluggy_l4_no_finance_edit',EVENT_OBJECT_TABLE:'transactions',ACTION_TIMING:'BEFORE',EVENT_MANIPULATION:'UPDATE'}];
  const ruleRows=snapshot.tables.flatMap(t=>[...new Map(t.foreign_keys.map(f=>[f.id,{TABLE_NAME:t.name,CONSTRAINT_NAME:`fk_${t.name.slice(0,42)}_${f.id}`,REFERENCED_TABLE_NAME:f.table,UPDATE_RULE:f.on_update,DELETE_RULE:f.on_delete}])).values()]);
  const indexRows=[];
  for(const [tab,defs] of m4.expectedIndexes())for(const [name,def] of defs)for(let i=0;i<def.keys.length;i++)
    indexRows.push({TABLE_NAME:tab,INDEX_NAME:name,SEQ_IN_INDEX:i+1,COLUMN_NAME:def.keys[i],NON_UNIQUE:def.nonUnique,SUB_PART:null});
  return {tables,cols,pk,fk,triggers,ruleRows,indexRows};
}
function driverFixture(plan,{badInsert=false,postCommitDrift=false,commitFails=false,initialData=false}={}){
  const state={reads:0,writes:0,commit:0,rollback:0,queries:[],lock:false,connections:0,ends:0,transactions:0};
  const manifest=manifestFromPlan(plan);
  const byName=new Map(manifest.map(x=>[x.table,x]));
  const cat=catalogs();
  const persistent=new Map(manifest.map(x=>[x.table,[]]));
  if(initialData)persistent.get('users').push({id:1n});
  let tx=null;
  const data=(id,t)=>tx&&id===1?tx.get(t):persistent.get(t);
  const connection=(id)=>({
    async query(sql,params=[]){
      state.queries.push(sql);
      if(/^INSERT /i.test(sql))state.writes++;else state.reads++;
      if(sql==='SELECT DATABASE() AS db')return [{db:m4.TARGET}];
      if(sql.includes("SHOW SESSION STATUS"))return [{Value:'TLS_AES_256_GCM_SHA384'}];
      if(sql.includes('information_schema.TABLES')&&sql.includes('AUTO_INCREMENT AS n')){
        const t=params[1];const rows=persistent.get(t)||[];
        const spec=snapshot.tables.find(x=>x.name===t);const pk=spec.columns.find(c=>c.pk_order===1).name;
        return [{n:rows.length?rows.reduce((a,x)=>BigInt(x[pk])>a?BigInt(x[pk]):a,0n)+1n:1n}];
      }
      if(sql.includes('information_schema.TABLES')&&sql.includes("TABLE_TYPE='BASE TABLE'"))return cat.tables;
      if(sql.includes('information_schema.TABLES')&&sql.includes("TABLE_TYPE<>'BASE TABLE'"))return [];
      if(sql.includes('information_schema.COLUMNS'))return cat.cols;
      if(sql.includes('information_schema.TABLE_CONSTRAINTS')){
        return [{n:BigInt(sql.includes('FOREIGN KEY')?85:sql.includes('CHECK')?38:3)}];
      }
      if(sql.includes('information_schema.TRIGGERS')){
        if(sql.includes('COUNT('))return [{n:3n}];return cat.triggers;
      }
      if(sql.includes('information_schema.STATISTICS'))return cat.indexRows;
      if(sql.includes('information_schema.REFERENTIAL_CONSTRAINTS'))return cat.ruleRows;
      if(sql.includes('information_schema.KEY_COLUMN_USAGE')){
        return sql.includes("CONSTRAINT_NAME='PRIMARY'")?cat.pk:cat.fk;
      }
      if(sql==='SELECT CONNECTION_ID() AS id')return [{id:BigInt(id)}];
      if(sql.includes('GET_LOCK')){state.lock=true;return [{n:1n}];}
      if(sql.includes('RELEASE_LOCK')){state.lock=false;return [{n:1n}];}
      const max=/^SELECT MAX\(`([a-z0-9_]+)`\) AS max_id FROM `acerttapay_m4_stage`\.`([a-z0-9_]+)`$/.exec(sql);
      if(max){const rows=data(id,max[2]);return [{max_id:rows.length?rows.reduce((a,x)=>BigInt(x[max[1]])>a?BigInt(x[max[1]]):a,0n):null}];}
      const count=/^SELECT COUNT\(\*\) AS n FROM `acerttapay_m4_stage`\.`([a-z0-9_]+)`$/.exec(sql);
      if(count)return [{n:BigInt(data(id,count[1]).length)}];
      const insert=/^INSERT INTO `acerttapay_m4_stage`\.`([a-z0-9_]+)` \((.+?)\) VALUES /s.exec(sql);
      if(insert){
        assert.equal(id,1);assert.ok(tx,'only inside one transaction');
        if(badInsert)throw Object.assign(new Error('SQL contents SECRET'),{code:'ER_DUP_ENTRY',errno:1062});
        const columns=insert[2].split(',').map(x=>x.replaceAll('`',''));
        const rows=params.length/columns.length;
        for(let i=0;i<rows;i++)tx.get(insert[1]).push(Object.fromEntries(columns.map((c,j)=>[c,params[i*columns.length+j]])));
        return {affectedRows:BigInt(rows)};
      }
      const select=/^SELECT (.+?) FROM `acerttapay_m4_stage`\.`([a-z0-9_]+)` WHERE /s.exec(sql);
      if(select){
        const spec=byName.get(select[2]);assert.ok(spec);
        const input=data(id,select[2]);const keys=new Set();
        for(let i=0;i<params.length;i+=spec.primaryKeys.length)
          keys.add(params.slice(i,i+spec.primaryKeys.length).map(String).join('|'));
        const rows=input.filter(x=>keys.has(spec.primaryKeys.map(c=>String(x[c])).join('|'))).map(x=>({...x}));
        if(postCommitDrift&&id===2&&state.commit&&rows.length&&select[2]==='users')rows[0].email='tampered';
        return rows;
      }
      throw new Error('M4_TEST_UNEXPECTED_SQL_SHAPE');
    },
    async beginTransaction(){assert.equal(id,1);state.transactions++;assert.equal(tx,null);
      tx=new Map([...persistent].map(([k,v])=>[k,v.map(x=>({...x}))]));},
    async commit(){assert.equal(id,1);state.commit++;if(commitFails)throw new Error('M4_TEST_COMMIT_AMBIGUOUS');
      for(const [k,v] of tx)persistent.set(k,v);tx=null;},
    async rollback(){state.rollback++;tx=null;},
    async release(){},async destroy(){}
  });
  const driver={createPool:options=>{
    state.options=options;
    return {async getConnection(){return connection(++state.connections);},async end(){state.ends++;}};
  }};
  return {driver,state,persistent};
}
test('M4: SQL generator emits 93 tables, 85 FKs, 3 guards and no provisioning of server accounts',()=>{
  const sql=generator.renderSchemaSQL();
  assert.equal((sql.match(/^CREATE TABLE /gm)||[]).length,93);
  assert.equal((sql.match(/^ALTER TABLE /gm)||[]).length,85);
  assert.equal((sql.match(/^CREATE TRIGGER /gm)||[]).length,3);
  assert.ok(!/^CREATE (DATABASE|USER) /mi.test(sql));
  assert.ok(!/^\s*(?:DROP|DELETE|TRUNCATE|GRANT|REVOKE) /mi.test(sql));
  assert.ok(!sql.includes('`acerttapay_e04_scratch`'));
  assert.ok(sql.includes('utf8mb4_nopad_bin'));
  assert.match(sql,/M4_TARGET_NOT_EMPTY/);
});
test('M4: DDL generation requires private folder and never overwrites SQL',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'m4sql-'));fs.chmodSync(dir,0o700);
  try{
    const one=generator.writeOffline(['--output-dir',dir]);
    assert.equal(one.tables,93);assert.equal(fs.statSync(one.file).mode&0o777,0o600);
    assert.throws(()=>generator.writeOffline(['--output-dir',dir]),/M4_DDL_NO_OVERWRITE/);
    fs.chmodSync(dir,0o755);
    assert.throws(()=>generator.writeOffline(['--output-dir',dir]),/M4_DDL_PRIVATE_DIRECTORY_REQUIRED/);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('M4: only exact staging name and strict TLS, never operational MariaDB or scratch',()=>{
  for(const db of ['acerttapay_lab','acerttapay_e04c_scratch','acerttapay','test',''])
    assert.throws(()=>m4.assertTargetOptions({...conf,database:db}),/M4_STAGE_ONLY_CONFIG/);
  const opts=[];
  const pool=m4.createStagePool(conf,{driver:{createPool:x=>{opts.push(x);return{};}},largeTransfer:true});
  assert.ok(pool);assert.equal(opts[0].ssl.rejectUnauthorized,true);
  assert.equal(opts[0].database,m4.TARGET);assert.equal(opts[0].socketTimeout,0);
  assert.equal(opts[0].queryTimeout,180000);assert.equal(opts[0].multipleStatements,false);
  m4.createStagePool(conf,{driver:{createPool:x=>{opts.push(x);return{};}}});
  assert.equal(opts[1].socketTimeout,20000);assert.equal(opts[1].queryTimeout,undefined);
});
test('M4: apply CLI must include explicit exact consent before any DB access',()=>{
  assert.throws(()=>cli.parseArgs(['--apply-stage','--source','/tmp/a','--plan','/tmp/b'],{}),/M4_USAGE/);
  assert.throws(()=>cli.parseArgs(['--apply-stage','--source','/tmp/a','--plan','/tmp/b','--ack','YES'],{}),/M4_USAGE/);
  assert.throws(()=>cli.parseArgs(['--apply','--source','/tmp/a','--plan','/tmp/b','--ack',cli.ACK],{}),/M4_USAGE/);
});
test('M4: read-only schema preflight validates all PK/FK, generated columns, TLS and engine',async()=>{
  const db=sourceFixture();try{
    const plan=syntheticPlan(db),{driver,state}=driverFixture(plan),pool=m4.createStagePool(conf,{driver});
    const lease=await pool.getConnection();const report=await m4.inspectSchema(lease);
    assert.equal(report.columns,1018);
    assert.equal(state.writes,0);assert.equal(state.transactions,0);
  }finally{db.close();}
});
test('M4: durable stage copy and independent post-commit compare 76 synthetic rows in batches',async()=>{
  const db=sourceFixture();try{
    const plan=syntheticPlan(db),{driver,state,persistent}=driverFixture(plan),pool=m4.createStagePool(conf,{driver,largeTransfer:true});
    const lease=await pool.getConnection(),observer=await pool.getConnection(),events=[];
    const report=await m4.stageTransfer(db,lease,observer,plan,{batchSize:19,onTable:e=>events.push(e)});
    assert.equal(report.rows,76);assert.equal(report.postCommitComparedRows,76);
    assert.equal(report.tables,93);assert.equal(report.engineSwitched,false);
    assert.equal(persistent.get('users').length,76);
    assert.ok(report.batches>=4);
    assert.equal(state.transactions,1);assert.equal(state.commit,1);assert.equal(state.rollback,0);
    assert.equal(events.filter(x=>x.phase==='copied').length,93);
    assert.equal(events.filter(x=>x.phase==='verified').length,93);
    assert.ok(state.queries.every(sql=>!/^\s*(?:CREATE|ALTER|DROP|DELETE|TRUNCATE|UPDATE)\s/i.test(sql)));
  }finally{db.close();}
});
test('M4: unexpected duplicate INSERT rolls back with zero durable records',async()=>{
  const db=sourceFixture();try{
    const plan=syntheticPlan(db),{driver,state,persistent}=driverFixture(plan,{badInsert:true});
    const pool=m4.createStagePool(conf,{driver,largeTransfer:true});
    await assert.rejects(m4.stageTransfer(db,await pool.getConnection(),await pool.getConnection(),plan));
    assert.equal(state.commit,0);assert.equal(state.rollback,1);
    assert.equal(persistent.get('users').length,0);
  }finally{db.close();}
});
test('M4: target with pre-existing rows is rejected before even obtaining lock',async()=>{
  const db=sourceFixture();try{
    const plan=syntheticPlan(db),{driver,state}=driverFixture(plan,{initialData:true}),pool=m4.createStagePool(conf,{driver});
    await assert.rejects(m4.stageTransfer(db,await pool.getConnection(),await pool.getConnection(),plan),/M4_TARGET_NOT_EMPTY/);
    assert.equal(state.commit,0);assert.equal(state.writes,0);assert.equal(state.lock,false);
  }finally{db.close();}
});
test('M4: ambiguity after commit blocks success and leaves destination for manual review',async()=>{
  const db=sourceFixture();try{
    const plan=syntheticPlan(db),{driver,state,persistent}=driverFixture(plan,{postCommitDrift:true}),pool=m4.createStagePool(conf,{driver});
    await assert.rejects(m4.stageTransfer(db,await pool.getConnection(),await pool.getConnection(),plan),/E08B_DESTINATION_CONTENT_MISMATCH/);
    assert.equal(state.commit,1);assert.equal(state.rollback,0);
    assert.equal(persistent.get('users').length,76);
  }finally{db.close();}
});
test('M4: failed COMMIT never reports durable success, never retries and is diagnosed safely',async()=>{
  const db=sourceFixture();try{
    const plan=syntheticPlan(db),{driver,state}=driverFixture(plan,{commitFails:true}),pool=m4.createStagePool(conf,{driver});
    let failure;
    try{await m4.stageTransfer(db,await pool.getConnection(),await pool.getConnection(),plan);}catch(e){failure=e;}
    assert.ok(failure);assert.equal(state.commit,1);assert.equal(state.rollback,1);
    assert.deepEqual(cli.safeError(failure),{code:'M4_TEST_COMMIT_AMBIGUOUS',phase:'commit',tableIndex:93,committed:false,commitAttempted:true});
    assert.ok(!JSON.stringify(cli.safeError(failure)).includes('secret'));
  }finally{db.close();}
});
test('M4 CLI: --check never exports rows, never takes lock or writes',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'m4-cli-check-'));fs.chmodSync(dir,0o700);
  const file=path.join(dir,'app.db');
  const db=sourceFixture(file);
  const plan=syntheticPlan(db);db.close();
  try{
    const {driver,state}=driverFixture(plan),stat=fs.statSync(file),messages=[];
    const result=await cli.run({mode:'--check',source:file,plan,config:conf,
      sourceIdentity:{dev:stat.dev,ino:stat.ino,size:stat.size,mtimeMs:stat.mtimeMs}},
      {driver,output:x=>messages.push(x)});
    assert.equal(result.rows,76);
    assert.equal(state.writes,0);assert.equal(state.commit,0);
    assert.equal(state.lock,false);assert.equal(state.ends,1);
    assert.ok(messages.some(x=>x.startsWith('M4_STAGE_READONLY_PASS ')&&x.includes('"realDataSent":false')));
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('M4 CLI: independent --verify-stage works after commit, SELECT only',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'m4-cli-verification-'));fs.chmodSync(dir,0o700);
  const file=path.join(dir,'app.db');
  const db=sourceFixture(file);
  try{
    const plan=syntheticPlan(db),{driver,state}=driverFixture(plan);
    const pool=m4.createStagePool(conf,{driver,largeTransfer:true});
    await m4.stageTransfer(db,await pool.getConnection(),await pool.getConnection(),plan);
    db.close();const stat=fs.statSync(file),before=state.writes,lines=[];
    await cli.run({mode:'--verify-stage',source:file,plan,config:conf,
      sourceIdentity:{dev:stat.dev,ino:stat.ino,size:stat.size,mtimeMs:stat.mtimeMs}},
      {driver,output:x=>lines.push(x)});
    assert.equal(state.writes,before);
    assert.ok(lines.some(x=>x.startsWith('M4_STAGE_DURABLE_VERIFIED ')&&x.endsWith('NO_ENGINE_SWITCH')));
  }finally{try{db.close();}catch(_){}fs.rmSync(dir,{recursive:true,force:true});}
});
test('M4: forbidden remote schema drift rejects even when counts match',async()=>{
  const db=sourceFixture();try{
    const plan=syntheticPlan(db),{driver}=driverFixture(plan),pool=m4.createStagePool(conf,{driver});
    const conn=await pool.getConnection();const original=conn.query;
    conn.query=async(sql,params)=>{
      if(sql.includes('REFERENCED_TABLE_SCHEMA')&&sql.includes('information_schema')){
        const rows=await original(sql,params);
        return rows.map((r,i)=>i? r:{...r,REFERENCED_TABLE_SCHEMA:'other_schema'});
      }
      return original(sql,params);
    };
    await assert.rejects(m4.inspectSchema(conn),/M4_FOREIGN_KEY_CROSS_SCHEMA/);
  }finally{db.close();}
});
test('M4: after successful durable load, any second attempt fails closed',async()=>{
  const db=sourceFixture();try{
    const plan=syntheticPlan(db),{driver,state}=driverFixture(plan),pool=m4.createStagePool(conf,{driver});
    await m4.stageTransfer(db,await pool.getConnection(),await pool.getConnection(),plan);
    await assert.rejects(m4.stageTransfer(db,await pool.getConnection(),await pool.getConnection(),plan),/M4_TARGET_NOT_EMPTY/);
    assert.equal(state.commit,1);
  }finally{db.close();}
});
