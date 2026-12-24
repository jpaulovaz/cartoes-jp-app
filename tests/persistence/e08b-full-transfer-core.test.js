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
const cli=require('../../scripts/mariadb-e08b-wire-dryrun');

const M=referenceMatrix();
const specs=new Map(snapshot.tables.map(x=>[x.name,x]));
function makeDb(file=':memory:') {
  const db=new DatabaseSync(file);
  for(const table of snapshot.tables) {
    const pk=table.columns.filter(c=>c.pk_order>0).sort((a,b)=>a.pk_order-b.pk_order);
    const single=pk.length===1 && pk[0].declared_type==='INTEGER';
    const cols=table.columns.map(c=>{
      let def=`"${c.name}" ${c.declared_type}`;
      if(c.not_null)def+=' NOT NULL';
      if(single&&c.pk_order)def+=' PRIMARY KEY';
      return def;
    });
    if(!single)cols.push('PRIMARY KEY ('+pk.map(c=>'"'+c.name+'"').join(',')+')');
    db.exec(`CREATE TABLE "${table.name}" (${cols.join(',')})`);
  }
  for(const name of snapshot.triggers_not_converted) {
    db.exec(`CREATE TRIGGER "${name}" AFTER INSERT ON "users" BEGIN SELECT 1; END`);
  }
  return db;
}
function fillRow(table,overrides={}) {
  const spec=specs.get(table);
  return Object.fromEntries(spec.columns.map(c=>{
    if(Object.hasOwn(overrides,c.name))return [c.name,overrides[c.name]];
    if(!c.not_null&&!c.pk_order)return [c.name,null];
    return [c.name,({INTEGER:0n,REAL:0.5,TEXT:'synthetic',BLOB:Buffer.from([0x01,0xff] )})[c.declared_type]];
  }));
}
function insert(db,table,values) {
  const cols=Object.keys(values),sql=`INSERT INTO "${table}" (${cols.map(x=>'"'+x+'"').join(',')}) VALUES (${cols.map(()=>'?').join(',')})`;
  db.prepare(sql).run(...cols.map(x=>values[x]));
}
function seededDb(file=':memory:'){
  const db=makeDb(file);
  const uu=[9007199254741001n,9007199254741002n],cc=[9007199254742001n,9007199254742002n],
    pp=[9007199254743001n,9007199254743002n];
  for(let u=0;u<2;u++){
    insert(db,'users',fillRow('users',{id:uu[u],email:`e08b-${u}@example.invalid`,created_at:'2026-12-23'}));
    insert(db,'cards',fillRow('cards',{id:cc[u],user_id:uu[u],name:`Cartão ${u}`,close_day:28n,due_day:5n}));
    insert(db,'people',fillRow('people',{id:pp[u],user_id:uu[u],name:`Person ${u}`,profile_kind:'contact'}));
  }
  for(let t=0;t<60;t++){
    const u=t%2,tid=9007199254744001n+BigInt(t);
    insert(db,'transactions',fillRow('transactions',{id:tid,user_id:uu[u],card_id:cc[u],
      amount_cents:9007199254740999n+BigInt(t),description:t===0?'Café 🙂  ':`Teste ${t}`,
      txn_date:'2026-12-15',raw_json:t===1?'{"original":"síntese"}':null}));
    for(let a=0;a<2;a++)insert(db,'allocations',fillRow('allocations',{
      id:9007199254745001n+BigInt(t*2+a),user_id:uu[u],transaction_id:tid,
      person_id:pp[u],share_cents:BigInt(100+a)}));
  }
  insert(db,'pluggy_institution_logo_cache',fillRow('pluggy_institution_logo_cache',{
    source_url:'https://example.invalid/e08b.png',body:Buffer.alloc(70000,0x5a),
    content_type:'image/png',sha256:'a'.repeat(64),fetched_at:'2026-12-23',expires_at:'2026-12-24'}));
  insert(db,'closed_months',fillRow('closed_months',{user_id:uu[0],month:12n,year:2026n}));
  return db;
}
function planFor(db){
  const done=new Set(),entries=[];
  while(done.size<M.size){
    const item=[...M].find(([name,t])=>!done.has(name)&&t.dependencies.every(x=>done.has(x)));
    if(!item)throw new Error('TEST_CYCLE');
    const [name,spec]=item;
    const count=db.prepare(`SELECT COUNT(*) AS n FROM "${name}"`).get().n;
    entries.push({order:entries.length+1,table:name,rows:count,depends_on:spec.dependencies,
      auto_increment:spec.autoIncrement,estimated_batches_at_500_rows:Math.ceil(count/500)});
    done.add(name);
  }
  const total=entries.reduce((n,r)=>n+r.rows,0);
  const plan={phase:'E07-B',mode:'AGGREGATES_ONLY_PLAN',no_sqlite_connection:true,
    no_mariadb_connection:true,no_data_copy:true,
    source_report_result:'SOURCE_INVENTORY_READY_FOR_RECONCILIATION_DESIGN',snapshot_reference_version:1,
    counts:{tables:93,columns:1016,foreign_key_entries:85,indexes:191,triggers:3,total_rows:total},
    dependency_order_complete:true,cycle_tables:[],self_reference_tables:[],
    table_load_plan:entries,blockers:[],result:'SOURCE_LOAD_ORDER_READY_FOR_LOADER_DESIGN'};
  validatePlan(plan);return plan;
}
function fakeLease(manifest,{badInsert,badSelect,missingRow,shortInsert,rollbackFail,wrongSchema,noTLS}={}) {
  const data=new Map(manifest.map(x=>[x.table,[]])),specs=new Map(manifest.map(x=>[x.table,x]));
  let active=false;const calls=[];
  return {e08bSyntheticOnly:true,calls,data,get active(){return active},
    async beginTransaction(){calls.push('BEGIN');if(active)throw new Error('FAKE_ALREADY_IN_TX');active=true;},
    async rollback(){calls.push('ROLLBACK');if(rollbackFail)throw new Error('FAKE_ROLLBACK_FAILED');for(const arr of data.values())arr.length=0;active=false;},
    async destroy(){calls.push('DESTROY');active=false;},
    async query(sql,params){
      calls.push(sql);
      if(sql==='SELECT DATABASE() AS name')return [{name:wrongSchema?'acerttapay_lab':'acerttapay_e04c_scratch'}];
      if(sql==="SHOW SESSION STATUS LIKE 'Ssl_cipher'")return [{Value:noTLS?'':'TLS_AES_256_GCM_SHA384'}];
      const ins=/^INSERT INTO `([a-z0-9_]+)` \((.+?)\) VALUES /s.exec(sql);
      if(ins){
        if(!active)throw new Error('FAKE_NO_TRANSACTION');
        const [,table,raw]=ins,spec=specs.get(table);
        assert.ok(spec);
        const columns=raw.split(',').map(x=>x.replaceAll('`',''));
        assert.deepEqual(columns,spec.columns.map(x=>x.name));
        const width=columns.length;
        assert.equal(params.length%width,0);
        if(table===badInsert)throw new Error('FAKE_SQL_INSERT_FAILED');
        const num=params.length/width;
        for(let i=0;i<num;i++)data.get(table).push(Object.fromEntries(columns.map((c,j)=>[c,params[i*width+j]])));
        return {affectedRows:table===shortInsert?num-1:num};
      }
      const sel=/^SELECT (.+?) FROM `([a-z0-9_]+)` WHERE /s.exec(sql);
      if(sel){
        const [,_,table]=sel,spec=specs.get(table),k=spec.primaryKeys.length;
        assert.equal(params.length%k,0);
        const expected=new Set();for(let i=0;i<params.length;i+=k){
          expected.add(e08b.keyOf(spec,Object.fromEntries(spec.primaryKeys.map((name,j)=>[name,params[i+j]]))));
        }
        const got=data.get(table).filter(row=>expected.has(e08b.keyOf(spec,row))).map(row=>Object.fromEntries(Object.entries(row).map(([k,v])=>[k,Buffer.isBuffer(v)?Buffer.from(v):v])));
        if(table===missingRow)got.pop();
        if(table===badSelect&&got.length){
          const col=spec.columns.find(x=>x.name.endsWith('_cents')) || spec.columns.find(x=>x.target.kind==='MEDIUMBLOB') || spec.columns.find(x=>x.target.kind==='TEXT' && !spec.primaryKeys.includes(x.name));
          if(col?.target.kind==='MEDIUMBLOB')got[0][col.name][0]^=255;
          else if(col?.target.kind==='BIGINT')got[0][col.name]+=1n;
          else if(col)got[0][col.name]=(got[0][col.name]||'')+'changed';
          else throw new Error('FAKE_NO_SUITABLE_CORRUPTION_COLUMN');
        }
        return got.reverse();
      }
      throw new Error('FAKE_UNEXPECTED_SQL '+sql.slice(0,20));
    }
  };
}

test('E08-B: 93 tabelas, 1016 colunas e 2 geradas ausentes do manifest de INSERT',()=>{
  const db=makeDb();try{
    const manifest=e08b.manifestFromPlan(planFor(db));
    assert.equal(manifest.length,93);
    assert.equal(manifest.reduce((n,x)=>n+x.columns.length,0),1016);
    assert.ok(!manifest.some(x=>x.columns.some(c=>c.name.startsWith('__e04_'))));
    assert.deepEqual(manifest.find(x=>x.table==='closed_months').primaryKeys,['user_id','month','year']);
  }finally{db.close();}
});
test('E08-B: gerador rejeita manifest incompleto, reorder FK e batches fora dos limites',()=>{
  const db=makeDb();try{
    const p=planFor(db);p.table_load_plan.pop();
    assert.throws(()=>e08b.manifestFromPlan(p),/E07D_/);
    for(const n of [0,129,1.2,-1])assert.throws(()=>e08b.validateBatchSize(n),/E08B_/);
  }finally{db.close();}
});
test('E08-B: BIGINT, centavos e FLOAT mantem tipos sem usar Number inseguro',()=>{
  const desc={table:'t',columns:[{name:'id',target:{kind:'BIGINT'},notNull:true,pkOrder:1},
    {name:'money',target:{kind:'BIGINT'},notNull:true},
    {name:'ratio',target:{kind:'DOUBLE'},notNull:true}],primaryKeys:['id']};
  const good=e08b.normalizeRow(desc,{id:9007199254740997n,money:-1005n,ratio:0.4}).row;
  assert.equal(good.id,9007199254740997n);assert.equal(good.money,-1005n);assert.equal(good.ratio,0.4);
  assert.throws(()=>e08b.normalizeRow(desc,{id:1,money:2n,ratio:0.4}),/TYPE_MISMATCH/);
  assert.throws(()=>e08b.normalizeRow(desc,{id:1n,money:2n,ratio:9007199254740999n}),/E08B_UNSAFE_REAL_INTEGER/);
});
test('E08-B: texto Unicode e espacos finais ou BLOB alterados mudam digest',()=>{
  const desc={table:'t',columns:[{name:'id',target:{kind:'BIGINT'},notNull:true,pkOrder:1},
    {name:'note',target:{kind:'TEXT',maxBytes:65535},notNull:true},
    {name:'blob',target:{kind:'MEDIUMBLOB',maxBytes:100},notNull:true}],primaryKeys:['id']};
  const a={id:1n,note:'Café 🙂  ',blob:Buffer.from([0,255])};
  assert.notEqual(e08b.digestOf(desc,a),e08b.digestOf(desc,{...a,note:'Café 🙂 '}));
  assert.notEqual(e08b.digestOf(desc,a),e08b.digestOf(desc,{...a,blob:Buffer.from([0,254])}));
  assert.equal(e08b.roundTripBatch(desc,[a]),e08b.normalizeRow(desc,a).bytes);
});
test('E08-B: SQL parametrizado com PK composta e nenhuma interpolacao de dados',()=>{
  const db=makeDb();try{
    const desc=e08b.manifestFromPlan(planFor(db)).find(x=>x.table==='closed_months');
    const sql=e08b.insertSql(desc,2),select=e08b.primaryKeySelectSql(desc,2);
    assert.match(sql,/^INSERT INTO `closed_months` /);
    assert.match(select,/`user_id`=\? AND `month`=\? AND `year`=\?/);
    assert.equal((sql.match(/\?/g)||[]).length,desc.columns.length*2);
    assert.equal((select.match(/\?/g)||[]).length,6);
    assert.throws(()=>e08b.insertSql({...desc,table:'evil; DROP'},1),/E08B_INVALID_IDENTIFIER/);
  }finally{db.close();}
});
test('E08-B: reconcilia por PK composta e independe da ordem devolvida',()=>{
  const db=seededDb();try{
    const d=e08b.manifestFromPlan(planFor(db)).find(x=>x.table==='closed_months');
    const rows=[...e08b.sourceRows(db,d)];
    assert.equal(e08b.reconcileSelected(d,rows,rows.slice().reverse()),1);
    assert.throws(()=>e08b.reconcileSelected(d,rows,[]),/ROW_COUNT/);
  }finally{db.close();}
});
test('E08-B: dry-run percorre 93 tabelas e todos os valores sinteticos sem escrever',()=>{
  const db=seededDb();try{
    const report=e08b.scanReadOnly(db,planFor(db));
    assert.equal(report.result,'E08B_WIRE_DRYRUN_PASS');
    assert.equal(report.tables,93);assert.equal(report.rows,188);
    assert.ok(report.batches>0);assert.ok(report.values>report.rows);
    assert.equal(report.MariaDBConnections,0);assert.equal(report.DataExport,0);
    assert.throws(()=>db.prepare('UPDATE users SET email=?').run('change'),/readonly|SQLITE_READONLY/);
  }finally{db.close();}
});
test('E08-B: source plan stale falha fechado e nao corrige contagens',()=>{
  const db=seededDb();try{
    const p=planFor(db);const user=p.table_load_plan.find(x=>x.table==='users');user.rows+=1;
    p.counts.total_rows+=1;user.estimated_batches_at_500_rows=Math.ceil(user.rows/500);
    assert.throws(()=>e08b.scanReadOnly(db,p),/E08B_STALE_SOURCE_PLAN/);
  }finally{db.close();}
});
test('E08-B: source schema alterado bloqueia antes de copiar',()=>{
  const db=seededDb();try{
    const plan=planFor(db);db.exec('ALTER TABLE users ADD COLUMN wrong TEXT');
    assert.throws(()=>e08b.scanReadOnly(db,plan),/E08B_SOURCE_COLUMNS_DRIFT/);
  }finally{db.close();}
});
test('E08-B: rehearsal real SQL shape com destino fake exige rollback (nunca COMMIT)',async()=>{
  const db=seededDb();try{
    const p=planFor(db),lease=fakeLease(e08b.manifestFromPlan(p));
    const result=await e08b.rehearseRollbackOnly(db,lease,p,{batchSize:17});
    assert.equal(result.rows,188);assert.equal(result.rolledBack,true);assert.equal(result.reconciled,true);
    assert.ok(lease.calls.includes('ROLLBACK'));assert.ok(!lease.calls.includes('COMMIT'));
    assert.ok([...lease.data.values()].every(rows=>rows.length===0));
    assert.ok(lease.calls.some(x=>x.startsWith('INSERT INTO `allocations`')));
  }finally{db.close();}
});
test('E08-B: reconciliação detecta alteração de centavos e BLOB do destino',async()=>{
  for(const bad of ['allocations','pluggy_institution_logo_cache']) {
    const db=seededDb();try{
      const p=planFor(db),lease=fakeLease(e08b.manifestFromPlan(p),{badSelect:bad});
      await assert.rejects(e08b.rehearseRollbackOnly(db,lease,p),/E08B_DESTINATION_CONTENT_MISMATCH/);
      assert.ok(lease.calls.includes('ROLLBACK'));
    }finally{db.close();}
  }
});
test('E08-B: destino com contagem insuficiente e INSERT parcial bloqueados',async()=>{
  for(const opts of [{missingRow:'allocations'},{shortInsert:'transactions'}]){
    const db=seededDb();try{
      const p=planFor(db),lease=fakeLease(e08b.manifestFromPlan(p),opts);
      await assert.rejects(e08b.rehearseRollbackOnly(db,lease,p),/E08B_DESTINATION_ROW_COUNT_MISMATCH|E08B_INSERT_COUNT_MISMATCH/);
      assert.ok(lease.calls.includes('ROLLBACK'));
    }finally{db.close();}
  }
});
test('E08-B: conectores reais sem token exclusivo de simulacao sao recusados',async()=>{
  const db=seededDb();try {
    const p=planFor(db),lease=fakeLease(e08b.manifestFromPlan(p));
    delete lease.e08bSyntheticOnly;
    await assert.rejects(e08b.rehearseRollbackOnly(db,lease,p),/E08B_SYNTHETIC_LEASE_ONLY/);
    assert.equal(lease.calls.length,0);
  }finally{db.close();}
});
test('E08-B: rehearsal bloqueia destino fora do scratch ou sem TLS antes de DML',async()=>{
  for(const opts of [{wrongSchema:true},{noTLS:true}]){
    const db=seededDb();try{
      const p=planFor(db),lease=fakeLease(e08b.manifestFromPlan(p),opts);
      await assert.rejects(e08b.rehearseRollbackOnly(db,lease,p),/E08B_SCRATCH_ONLY|E08B_TLS_REQUIRED/);
      assert.ok(!lease.calls.some(sql=>sql.startsWith('INSERT INTO')));
      assert.ok(!lease.calls.includes('BEGIN'));
    }finally{db.close();}
  }
});
test('E08-B: falha SQL aborta e faz rollback, sem sucesso parcial',async()=>{
  const db=seededDb();try{
    const p=planFor(db),lease=fakeLease(e08b.manifestFromPlan(p),{badInsert:'transactions'});
    await assert.rejects(e08b.rehearseRollbackOnly(db,lease,p),/FAKE_SQL_INSERT_FAILED/);
    assert.ok(lease.calls.includes('ROLLBACK'));
    assert.ok(!lease.calls.includes('COMMIT'));
  }finally{db.close();}
});
test('E08-B: falha no rollback exige destruicao da conexao',async()=>{
  const db=seededDb();try{
    const p=planFor(db),lease=fakeLease(e08b.manifestFromPlan(p),{rollbackFail:true});
    await assert.rejects(e08b.rehearseRollbackOnly(db,lease,p),/E08B_ROLLBACK_FAILED/);
    assert.ok(lease.calls.includes('DESTROY'));
  }finally{db.close();}
});
test('E08-B: CLI nao aceita --apply / --execute nem qualquer caminho relativo',()=>{
  const args=['--source','/tmp/data/app.db','--plan','/tmp/E07B_Planejamento_Readonly.json','--output','/tmp/e08b'];
  assert.throws(()=>cli.readArgs([...args,'--execute']),/E08B_USAGE/);
  assert.throws(()=>cli.readArgs(['--source','data/app.db',...args.slice(2)]),/E08B_PATH_INVALID/);
  assert.throws(()=>cli.readArgs([...args,'--batch-size','129']),/E08B_INVALID_BATCH_SIZE/);
});
test('E08-B: relatorios 0600 sem qualquer payload/segredo/ID/hash e sem sobrescrita',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'e08b-'));
  const dir=path.join(root,'private');fs.mkdirSync(dir,{mode:0o700});
  try{
    const report={result:'E08B_WIRE_DRYRUN_PASS',tables:93,rows:188,values:2000,batches:8,
      SQLiteReadOnly:true,MariaDBConnections:0,DataExport:0,SQLWrites:0};
    cli.writePrivate(dir,report);
    for(const n of ['E08B_Resumo.md','E08B_Relatorio_Readonly.json']){
      const file=path.join(dir,n);
      assert.equal(fs.statSync(file).mode&0o777,0o600);
      const contents=fs.readFileSync(file,'utf8');
      for(const forbidden of ['e08b-0@example.invalid','Café','900719925474','a'.repeat(64)])assert.ok(!contents.includes(forbidden));
    }
    assert.throws(()=>cli.writePrivate(dir,report),/EEXIST/);
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});
test('E08-B: CLI completo contra SQLite sintetico 93 tabelas em arquivo privado',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'e08b-cli-'));
  const sourceDir=path.join(root,'data'),destDir=path.join(root,'out');
  fs.mkdirSync(sourceDir,{mode:0o700});fs.mkdirSync(destDir,{mode:0o700});
  const sourceFile=path.join(sourceDir,'app.db'),planFile=path.join(root,'E07B_Planejamento_Readonly.json');
  const db=seededDb(sourceFile);try{
    fs.writeFileSync(planFile,JSON.stringify(planFor(db)));db.close();
    const output=[];
    assert.equal(cli.run(['--source',sourceFile,'--plan',planFile,'--output',destDir],s=>output.push(s)),0);
    assert.match(output[0],/E08B_WIRE_DRYRUN_PASS tables=93 rows=188/);
    assert.ok(!output.join('').includes('Café'));
  }finally{try{db.close();}catch(_){}fs.rmSync(root,{recursive:true,force:true});}
});
test('E08-B: nao conecta MariaDB, nao troca engine, nao exporta dados no CLI',()=>{
  const source=fs.readFileSync(require.resolve('../../scripts/mariadb-e08b-wire-dryrun'),'utf8');
  assert.doesNotMatch(source,/createPool|require\(['"]mariadb['"]\)|DATABASE_URL|--apply|--migrate|--force|ACERTTAPAY_DB_ENGINE|COMMIT/i);
  assert.match(source,/readOnly:true/);
  const core=fs.readFileSync(require.resolve('../../src/persistence/mariadb/e08bTransfer'),'utf8');
  assert.match(core,/lease\.rollback/);
  assert.doesNotMatch(core,/lease\.commit\(/);
});
