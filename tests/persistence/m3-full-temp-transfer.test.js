'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const snapshot=require('../../src/persistence/mariadb/schema-snapshot.json');
const {referenceMatrix,validatePlan}=require('../../src/persistence/mariadb/e07dMatrix');
const e08b=require('../../src/persistence/mariadb/e08bTransfer');
const m3=require('../../src/persistence/mariadb/m3FullTransfer');
const cli=require('../../scripts/mariadb-m3-full-transfer');
const SCRATCH='acerttapay_e04c_scratch';
const matrix=referenceMatrix();
function dbFixture(){
  const db=new DatabaseSync(':memory:');
  for(const tab of snapshot.tables){
    const pks=tab.columns.filter(c=>c.pk_order>0).sort((a,b)=>a.pk_order-b.pk_order);
    const single=pks.length===1&&pks[0].declared_type==='INTEGER';
    const cols=tab.columns.map(c=>'"'+c.name+'" '+c.declared_type+
      (c.not_null?' NOT NULL':'')+(single&&c.pk_order?' PRIMARY KEY':''));
    if(!single)cols.push('PRIMARY KEY ('+pks.map(c=>'"'+c.name+'"').join(',')+')');
    db.exec(`CREATE TABLE "${tab.name}" (${cols.join(',')})`);
  }
  for(const name of snapshot.triggers_not_converted){
    db.exec(`CREATE TRIGGER "${name}" AFTER INSERT ON "users" BEGIN SELECT 1; END`);
  }
  const u=snapshot.tables.find(t=>t.name==='users');
  const fields=Object.fromEntries(u.columns.map(c=>[c.name,c.not_null||c.pk_order ?
    (c.declared_type==='INTEGER'?1n:c.declared_type==='REAL'?1.1:c.declared_type==='BLOB'?Buffer.from([1]):'synthetic') : null]));
  fields.id=9007199254741001n;fields.email='m3@fake.invalid';fields.name='Testing M3';
  const names=Object.keys(fields);
  db.prepare('INSERT INTO "users" ('+names.map(x=>'"'+x+'"').join(',')+') VALUES ('+names.map(()=>'?').join(',')+')')
    .run(...names.map(x=>fields[x]));
  return db;
}
function planFor(db){
  const done=new Set(),entries=[];
  while(done.size<matrix.size){
    const it=[...matrix].find(([name,t])=>!done.has(name)&&t.dependencies.every(p=>done.has(p)));
    assert.ok(it,'no dependency cycles');
    const [name,t]=it;
    const rows=Number(db.prepare(`SELECT COUNT(*) AS n FROM "${name}"`).get().n);
    entries.push({order:entries.length+1,table:name,rows,depends_on:t.dependencies,
      auto_increment:t.autoIncrement,estimated_batches_at_500_rows:Math.ceil(rows/500)});
    done.add(name);
  }
  const plan={phase:'E07-B',mode:'AGGREGATES_ONLY_PLAN',no_sqlite_connection:true,
    no_mariadb_connection:true,no_data_copy:true,source_report_result:'SOURCE_INVENTORY_READY_FOR_RECONCILIATION_DESIGN',
    snapshot_reference_version:1,counts:{tables:93,columns:1016,foreign_key_entries:85,indexes:191,triggers:3,
      total_rows:entries.reduce((n,r)=>n+r.rows,0)},dependency_order_complete:true,cycle_tables:[],
    self_reference_tables:[],table_load_plan:entries,blockers:[],result:'SOURCE_LOAD_ORDER_READY_FOR_LOADER_DESIGN'};
  validatePlan(plan);return plan;
}
function fakeDriver(manifest,{badInsert=false,badRead=false,rollbackFail=false,failShadow=0}={}){
  const state={queries:[],shadows:new Map(),lock:false,permanentWrites:0,began:0,commits:0,rollbacks:0,ends:0,ids:[]};
  let cloneNumber=0;
  const specs=new Map(manifest.map(x=>[m3.shadowName(x.table),{...x,table:m3.shadowName(x.table)}]));
  const query=async (id,sql,params=[])=>{
    state.queries.push({id,sql});
    if(sql==='SELECT CONNECTION_ID() AS id')return [{id:BigInt(id)}];
    if(sql.includes('GET_LOCK')){state.lock=true;return [{acquired:1n}];}
    if(sql.includes('RELEASE_LOCK')){state.lock=false;return [{released:1n}];}
    if(sql.startsWith('CREATE TEMPORARY TABLE `')){
      assert.equal(id,1,'CREATE only on primary lease');
      const name=/CREATE TEMPORARY TABLE `([a-z0-9_]+)`/.exec(sql)[1];
      if(++cloneNumber===failShadow)throw new Error('ER_TABLE_EXISTS_ERROR');
      assert.ok(!state.shadows.has(name),'shadow collision');
      state.shadows.set(name,[]);return {affectedRows:0};
    }
    if(sql.startsWith('DROP TEMPORARY TABLE')){
      assert.equal(id,1);const name=/`([a-z0-9_]+)`/.exec(sql)[1];
      state.shadows.delete(name);return {affectedRows:0};
    }
    const ins=/^INSERT INTO `([a-z0-9_]+)` \((.+?)\) VALUES /s.exec(sql);
    if(ins){
      assert.equal(id,1);if(badInsert)throw new Error('ER_DUP_ENTRY');
      const t=ins[1],spec=specs.get(t);assert.ok(spec);assert.ok(state.shadows.has(t));
      const cols=ins[2].split(',').map(x=>x.replace(/`/g,''));const size=cols.length;
      for(let i=0;i<params.length;i+=size)state.shadows.get(t).push(Object.fromEntries(cols.map((c,j)=>[c,params[i+j]])));
      return {affectedRows:params.length/size};
    }
    const sel=/^SELECT (.+?) FROM `([a-z0-9_]+)` WHERE /s.exec(sql);
    if(sel){
      const t=sel[2],spec=specs.get(t);assert.ok(spec);
      const all=state.shadows.get(t);assert.ok(all);
      const keys=new Set();for(let i=0;i<params.length;i+=spec.primaryKeys.length)
        keys.add(e08b.keyOf(spec,Object.fromEntries(spec.primaryKeys.map((c,j)=>[c,params[i+j]]))));
      const rows=all.filter(x=>keys.has(e08b.keyOf(spec,x))).map(x=>({...x}));
      if(badRead&&rows.length)rows[0].email='mismatch';
      return rows;
    }
    const c=/^SELECT COUNT\(\*\) AS n FROM `([a-z0-9_]+)`/.exec(sql);
    if(c)return [{n:BigInt(state.shadows.get(c[1])?.length||0)}];
    throw Error('UNEXPECTED_SQL_VERB');
  };
  const createLease=(id)=>({
    query:(sql,params)=>query(id,sql,params),
    async beginTransaction(){state.began++;assert.equal(id,1);},
    async rollback(){state.rollbacks++;if(rollbackFail)throw Error('ROLLBACK_INTERRUPTED');
      for(const arr of state.shadows.values())arr.length=0;},
    async commit(){state.commits++;throw Error('COMMIT_FORBIDDEN');},
    async release(){},async destroy(){state.shadows.clear()}
  });
  const driver={createPool:opts=>{state.poolOptions=opts;return {getConnection:async()=>{
    const id=state.ids.length+1;state.ids.push(id);return createLease(id);},async end(){state.ends++;}}}};
  return {driver,state};
}
const conf={host:'127.0.0.1',port:3315,user:'fake',password:'unit-only',database:SCRATCH};
const fakeDeps={verify:async()=>({tables:93}),checkEmpty:async()=>({tables:93,allScratchTablesEmpty:true})};
test('M3: snapshot 93 tabelas, 1016 colunas, PKs compostas e rollback only',async()=>{
  const db=dbFixture();try{
    // Force several real INSERT/SELECT batches with exact BIGINT identity.
    const append=db.prepare('INSERT INTO users(id,email,can_import,status,created_at,profile_photo_mode) VALUES(?,?,?,?,?,?)');
    for(let i=0;i<75;i++)append.run(9007199254743001n+BigInt(i),`m3-${i}@fake.invalid`,0n,'active','2026-12-24','initials');
    const plan=planFor(db),manifest=m3.validateSourceSnapshot(db,plan);
    assert.equal(manifest.length,93);
    assert.equal(manifest.reduce((n,x)=>n+x.columns.length,0),1016);
    assert.deepEqual(manifest.find(x=>x.table==='closed_months').primaryKeys,['user_id','month','year']);
    const {driver,state}=fakeDriver(manifest),lines=[];
    const result=await cli.run({config:conf,plan,mode:'--exercise-temp',batchSize:32},
      {driver,sourceDb:db,output:s=>lines.push(s),...fakeDeps});
    assert.equal(result.rows,76);assert.equal(result.comparedRows,76);
    assert.ok(result.batches>=3,'M3_MULTIBATCH_RECONCILIATION');
    assert.equal(state.poolOptions.socketTimeout,0);assert.equal(state.poolOptions.queryTimeout,180000);
    assert.equal(state.began,1);assert.equal(state.rollbacks,1);assert.equal(state.commits,0);
    assert.equal(state.shadows.size,0);assert.equal(state.ends,1);
    assert.equal(state.queries.filter(x=>x.sql.startsWith('CREATE TEMPORARY TABLE')).length,93);
    assert.equal(state.queries.filter(x=>x.sql.startsWith('DROP TEMPORARY TABLE')).length,93);
    assert.ok(state.queries.every(x=>!/^\s*(?:DROP|CREATE|TRUNCATE)\s+(?!TEMPORARY)/i.test(x.sql)));
    assert.ok(lines.some(x=>x.startsWith('M3_FULL_93_TABLE_PARITY_PASS ')&&x.endsWith('TEMP_ONLY_CLEANUP_COMPLETE')));
  }finally{db.close();}
});
test('M3: check only SELECT, no lock, no temp, no inserts',async()=>{
  const db=dbFixture();try{
    const plan=planFor(db),manifest=m3.validateSourceSnapshot(db,plan),{driver,state}=fakeDriver(manifest),lines=[];
    await cli.run({config:conf,plan,mode:'--check',batchSize:32},
      {driver,sourceDb:db,output:s=>lines.push(s),...fakeDeps});
    assert.equal(state.poolOptions.socketTimeout,20000);assert.equal(state.poolOptions.queryTimeout,undefined);
    assert.equal(state.queries.length,0);assert.equal(state.began,0);assert.equal(state.commits,0);
    assert.ok(lines[0].includes('"realDataSent":false'));
  }finally{db.close();}
});
test('M3: mid-clone failure drops only TEMPORARY and leaves no permanent write',async()=>{
  const db=dbFixture();try{
    const plan=planFor(db),manifest=m3.validateSourceSnapshot(db,plan),{driver,state}=fakeDriver(manifest,{failShadow:15});
    await assert.rejects(cli.run({config:conf,plan,mode:'--exercise-temp'},
      {driver,sourceDb:db,...fakeDeps}),/ER_TABLE_EXISTS_ERROR/);
    assert.equal(state.shadows.size,0);assert.equal(state.commits,0);
    assert.ok(state.queries.filter(x=>x.sql.startsWith('DROP')).every(x=>x.sql.startsWith('DROP TEMPORARY')));
  }finally{db.close();}
});
test('M3: SQL write or mismatch forces rollback, never claims success',async()=>{
  for(const flags of [{badInsert:true},{badRead:true}]){
    const db=dbFixture();try{
      const plan=planFor(db),manifest=m3.validateSourceSnapshot(db,plan),{driver,state}=fakeDriver(manifest,flags),lines=[];
      await assert.rejects(cli.run({config:conf,plan,mode:'--exercise-temp'},
        {driver,sourceDb:db,output:s=>lines.push(s),...fakeDeps}));
      assert.equal(state.rollbacks,1);assert.equal(state.commits,0);assert.equal(state.shadows.size,0);
      assert.ok(!lines.some(x=>x.includes('M3_FULL_93_TABLE_PARITY_PASS')));
    }finally{db.close();}
  }
});
test('M3: unexpected rollback failure cannot claim completion',async()=>{
  const db=dbFixture();try{
    const plan=planFor(db),manifest=m3.validateSourceSnapshot(db,plan),{driver,state}=fakeDriver(manifest,{rollbackFail:true}),lines=[];
    await assert.rejects(cli.run({config:conf,plan,mode:'--exercise-temp'},
      {driver,sourceDb:db,output:s=>lines.push(s),...fakeDeps}),/M3_ROLLBACK_FAILED/);
    assert.equal(state.commits,0);assert.ok(!lines.some(x=>x.includes('TEMP_ONLY_CLEANUP_COMPLETE')));
  }finally{db.close();}
});
test('M3: private file gate and explicit consent before copying real data',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'atp-m3-'));fs.chmodSync(root,0o700);
  const data=path.join(root,'data');fs.mkdirSync(data,{mode:0o700});
  const src=path.join(data,'app.db'),plan=path.join(root,'E07B_Planejamento_Readonly.json');
  fs.writeFileSync(src,'fake',{mode:0o600});fs.writeFileSync(plan,'{}',{mode:0o600});
  try{
    assert.throws(()=>cli.readArgs(['--exercise-temp','--source',src,'--plan',plan],{}),/M3_EXPLICIT_REAL_DATA_ACK_REQUIRED|M3_USAGE/);
    assert.throws(()=>cli.readArgs(['--exercise-temp','--source',src,'--plan',plan,'--ack','YES'],{}),/M3_EXPLICIT_REAL_DATA_ACK_REQUIRED/);
    assert.equal(cli.privateFile(src,'app.db',{appDb:true}),src);
  }finally{}
  fs.chmodSync(src,0o644);assert.throws(()=>cli.privateFile(src,'app.db',{appDb:true}),/M3_PRIVATE_FILE_REQUIRED/);
  fs.rmSync(root,{recursive:true,force:true});
});
test('M3: shadow names disjoint from 93 permanentes and shorter than 64',()=>{
  const names=[...matrix.keys()];assert.equal(new Set(names.map(m3.shadowName)).size,93);
  assert.ok(names.every(n=>m3.shadowName(n).length<=64&&!names.includes(m3.shadowName(n))));
  assert.equal(cli.safeFailure(new Error('password is private')),'M3_UNEXPECTED_FAILURE');
  assert.deepEqual(cli.safeDiagnostics(new Error('password is private')), {kind:'Error'});
});

test('M3: safe SQL diagnostics report phase and driver code without secrets or payload',()=>{
  const underlying=new Error('SQL with super-secret credential and value=12345');
  underlying.name='SqlError';underlying.code='ER_CMD_CONNECTION_CLOSED';underlying.errno=45013;
  const e=new Error('M3_ROLLBACK_FAILED',{cause:underlying});
  e.m3Context={step:'rollback',tableIndex:93};
  const result=cli.safeDiagnostics(e);
  assert.deepEqual(result,{step:'rollback',tableIndex:93,kind:'SqlError',driverCode:'ER_CMD_CONNECTION_CLOSED',driverErrno:45013});
  assert.ok(!JSON.stringify(result).includes('secret'));
  assert.equal(cli.safeFailure(e),'M3_ROLLBACK_FAILED');
  const malicious=new Error('token=do-not-print');
  malicious.code='ER_BAD_PASSWORD_WITH_RAW_TOKEN_123';
  malicious.m3Context={step:'payload=private',tableIndex:1e9};
  // An invented code with sensitive metadata must not be included.
  assert.ok(!JSON.stringify(cli.safeDiagnostics(malicious)).includes('token='));
});

test('M3: every table is reported complete only after its comparison and count',async()=>{
  const db=dbFixture();
  try {
    const plan=planFor(db),manifest=m3.validateSourceSnapshot(db,plan),{driver}=fakeDriver(manifest);
    const events=[];
    const result=await cli.run({config:conf,plan,mode:'--exercise-temp'},
      {driver,sourceDb:db,...fakeDeps,onPhase:(phase,name)=>events.push([phase,name])});
    assert.equal(result.tables,93);
    assert.equal(events.filter(x=>x[0]==='reconcile_done').length,93);
    assert.deepEqual(events.filter(x=>x[0]==='reconcile_done').at(-1),['reconcile_done',manifest.at(-1).table]);
  } finally{db.close();}
});
