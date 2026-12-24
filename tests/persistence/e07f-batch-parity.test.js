'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {SCRATCH}=require('../../src/persistence/mariadb/scratchPool');
const {TABLES,TEMP_DDL,DEFAULT_PER_USER,MAX_BATCH_SIZE,makeSyntheticSource,normalize,
  insertSql,transferPlan,transferChunks,reconcileChunks,verifyAllocations}=require('../../src/persistence/mariadb/e07fBatch');
const {readConfig,assertNoPermanentNames,exerciseTemporary,run}=require('../../scripts/mariadb-e07f-batch-parity');
const ENV={ACERTTAPAY_E05B_HOST:'synthetic-db.invalid',ACERTTAPAY_E05B_PORT:'3315',
  ACERTTAPAY_E05B_DATABASE:SCRATCH,ACERTTAPAY_E05B_USER:'fake-only',ACERTTAPAY_E05B_PASSWORD:'fake-only'};
function cloneRows(rows){return rows.map(row=>Object.fromEntries(Object.entries(row).map(([k,v])=>[k,Buffer.isBuffer(v)?Buffer.from(v):v])));}
function copyFixture(fixture){return Object.fromEntries(TABLES.map(t=>[t.name,cloneRows(fixture[t.name])]));}
function fakeLease({failCreate='',failInsert='',shortInsert='',failRollback=false,failDrop='',corruptSelect='',noTLS=false,permanentCollision=false,wrongSchema=false}={}) {
  const calls=[],temporary=new Map();let tx=false,snapshot;
  const lease={calls,get remaining(){return temporary.size;},get tables(){return temporary;},
    async beginTransaction(){assert.equal(tx,false);tx=true;calls.push('BEGIN');snapshot=new Map([...temporary].map(([k,v])=>[k,cloneRows(v)]));},
    async commit(){assert.equal(tx,true);tx=false;snapshot=null;calls.push('COMMIT');},
    async rollback(){calls.push('ROLLBACK');if(failRollback)throw new Error('E07F_FAKE_ROLLBACK_FAILURE');
      assert.equal(tx,true);tx=false;temporary.clear();for(const [k,v] of snapshot)temporary.set(k,v);snapshot=null;},
    async release(){calls.push('RELEASE')},async destroy(){calls.push('DESTROY');temporary.clear();tx=false;},
    async query(sql,params=[]) {
      calls.push(sql);
      if (sql==='SELECT DATABASE() AS name')return [{name:wrongSchema?'other':SCRATCH}];
      if(sql.startsWith('SHOW SESSION STATUS'))return [{Value:noTLS?'':'TLS_AES_256_GCM_SHA384'}];
      if(sql.startsWith('SELECT COUNT(*) AS n FROM information_schema.TABLES')&&sql.includes('TABLE_NAME IN'))return [{n:permanentCollision?1n:0n}];
      if(sql.startsWith('SELECT COUNT(*) AS n FROM information_schema.')){
        if(sql.includes('TABLE_TYPE='))return [{n:93n}];
        if(sql.includes('TRIGGERS'))return [{n:3n}];
        if(sql.includes('COLLATION_NAME'))return [{n:0n}];
        if(sql.includes('COLUMNS'))return [{n:1018n}];
        if(sql.includes("CONSTRAINT_TYPE='FOREIGN KEY'"))return [{n:85n}];
        if(sql.includes("CONSTRAINT_TYPE='CHECK'"))return [{n:38n}];
      }
      const match=sql.match(/`(e07f_[a-z]+)`/),name=match?.[1];
      if(sql.startsWith('CREATE TEMPORARY TABLE ')){
        if(name===failCreate)throw new Error('E07F_FAKE_CREATE_FAILURE');
        if(!name||temporary.has(name))throw new Error('E07F_NOT_TEMP_OR_EXISTS');
        temporary.set(name,[]);return {affectedRows:0};
      }
      if(sql.startsWith('DROP TEMPORARY TABLE ')){
        if(name===failDrop)throw new Error('E07F_FAKE_DROP_FAILURE');
        temporary.delete(name);return {affectedRows:0};
      }
      if(!name||!temporary.has(name))throw new Error('E07F_NON_TEMP_SQL_REJECTED '+sql);
      if(sql.startsWith('INSERT INTO ')){
        if(name===failInsert)throw new Error('E07F_FAKE_INSERT_FAILURE');
        const cols=sql.match(/\(([^)]+)\) VALUES /)?.[1].match(/`[^`]+`/g)?.map(s=>s.slice(1,-1));
        if(!cols||params.length%cols.length!==0)throw new Error('E07F_FAKE_BIND_MISMATCH');
        const count=params.length/cols.length;
        for(let i=0;i<count;i++) {
          const row=Object.fromEntries(cols.map((c,j)=>[c,params[i*cols.length+j]]));
          if(temporary.get(name).some(prev=>prev.id===row.id))throw new Error('E07F_FAKE_DUPLICATE');
          temporary.get(name).push(row);
        }
        return {affectedRows:name===shortInsert?count-1:count};
      }
      if(sql.startsWith('SELECT COUNT(*) AS n FROM '))return [{n:BigInt(temporary.get(name).length)}];
      if(sql.startsWith('SELECT ')&&sql.includes(' ORDER BY `id` LIMIT ? OFFSET ?')){
        const rows=cloneRows([...temporary.get(name)].sort((a,b)=>a.id<b.id?-1:(a.id>b.id?1:0)));
        const result=rows.slice(params[1],params[1]+params[0]);
        if(name===corruptSelect&&result.length&&result[0].amount_cents!==undefined)result[0].amount_cents+=1n;
        return result;
      }
      if(sql.startsWith('UPDATE `e07f_transactions` SET ')){
        const row=temporary.get(name).find(r=>r.id===params[1]);
        if(row)row.amount_cents=params[0];return {affectedRows:row?1:0};
      }
      throw new Error('E07F_UNHANDLED_FAKE_SQL '+sql);
    }
  };
  return lease;
}
function fakeDriver(lease=fakeLease()) {
  const events=[];
  return {lease,events,createPool(opts){
    assert.equal(opts.database,SCRATCH);assert.equal(opts.ssl.rejectUnauthorized,true);
    events.push('POOL');
    return {async getConnection(){events.push('CONNECT');return lease;},async end(){events.push('END');}};
  }};
}
test('E07-F: fonte SQLite em memoria gera 730 linhas sintéticas e duas identidades separadas',()=>{
  const f=makeSyntheticSource();
  assert.equal(DEFAULT_PER_USER,120);
  assert.equal(f.e07f_transactions.length,240);
  assert.equal(f.e07f_allocations.length,480);
  assert.equal(Object.values(f).reduce((n,r)=>n+r.length,0),730);
  assert.equal(new Set(f.e07f_transactions.map(r=>r.user_id.toString())).size,2);
  assert.ok(f.e07f_transactions[0].amount_cents>BigInt(Number.MAX_SAFE_INTEGER));
  assert.equal(f.e07f_blobs[0].logo.length,70000);
  assert.equal(f.e07f_transactions[0].description,null);
  assert.equal(verifyAllocations(f).sumsExact,true);
});
test('E07-F: fonte é determinística e preserva NULL, Unicode, espaços e BLOB',()=>{
  const a=makeSyntheticSource(4),b=makeSyntheticSource(4);
  assert.deepEqual(a,b);
  assert.equal(a.e07f_blobs[1].note,null);
  assert.ok(a.e07f_transactions.some(r=>String(r.description||'').endsWith('  ')));
});
test('E07-F: volumes e batches fora dos limites são recusados',()=>{
  for(const n of [0,-1,241,1.1,'240',Infinity])assert.throws(()=>makeSyntheticSource(n),/E07F_INVALID_SYNTHETIC_VOLUME/);
  const f=makeSyntheticSource(2);
  for(const n of [0,129,1.5,'100',Infinity])assert.throws(()=>transferPlan(f,n),/E07F_INVALID_BATCH_SIZE/);
  assert.throws(()=>insertSql({...TABLES[0]},1),/E07F_UNRECOGNIZED_TABLE/);
});
test('E07-F: sem acesso a banco operacional nem SQL permanente no novo código',()=>{
  const source=fs.readFileSync(require.resolve('../../src/persistence/mariadb/e07fBatch'),'utf8');
  const script=fs.readFileSync(require.resolve('../../scripts/mariadb-e07f-batch-parity'),'utf8');
  assert.match(source,/new DatabaseSync\(':memory:'\)/);
  assert.ok(TEMP_DDL.every(sql=>sql.startsWith('CREATE TEMPORARY TABLE `e07f_')));
  assert.doesNotMatch(source+'\n'+script, /\/opt\/cartoes|data\/app\.db|DROP DATABASE|TRUNCATE TABLE|CREATE DATABASE|FOREIGN_KEY_CHECKS\s*=/i);
  assert.ok(TABLES.every(t=>t.name.startsWith('e07f_')));
});
test('E07-F: linha órfã, usuário cruzado, erro de coluna e distribuição incorreta falham',()=>{
  const original=makeSyntheticSource(2);
  const a=copyFixture(original);a.e07f_allocations[0].person_id=9999n;
  assert.throws(()=>normalize(a),/E07C_FOREIGN_KEY_MISMATCH/);
  const b=copyFixture(original);b.e07f_transactions[0].card_id=b.e07f_cards[1].id;
  assert.throws(()=>normalize(b),/E07C_CROSS_USER_CARD/);
  const c=copyFixture(original);c.e07f_transactions[0].extra=1;
  assert.throws(()=>normalize(c),/E07C_COLUMN_MISMATCH/);
  const d=copyFixture(original);d.e07f_allocations[0].share_cents+=1n;
  assert.throws(()=>verifyAllocations(d),/E07F_ALLOCATION_CENTS_MISMATCH/);
});
test('E07-F: parser exige ação explícita e banco scratch, batch configurável',()=>{
  assert.equal(readConfig(ENV,['--check']).exercise,false);
  assert.equal(readConfig(ENV,['--exercise-temp']).batchSize,48);
  assert.equal(readConfig(ENV,['--exercise-temp','--batch-size','17']).batchSize,17);
  for(const args of [[],['--exercise-temp','--force'],['--check','--batch-size','17'],['--exercise-temp','--batch-size','129'],['--source','/tmp/source']])
    assert.throws(()=>readConfig(ENV,args),/E07F_USAGE|E07F_INVALID_BATCH_SIZE/);
  assert.throws(()=>readConfig({...ENV,ACERTTAPAY_E05B_DATABASE:'acerttapay_lab'},['--check']),/SCRATCH_ONLY/);
});
test('E07-F: plano por lotes tem ordem de dependências e parâmetros exatos',()=>{
  const f=makeSyntheticSource(),plan=transferPlan(f,48);
  assert.equal(plan.length,19);
  assert.equal(plan.reduce((n,b)=>n+b.rows.length,0),730);
  assert.deepEqual([...new Set(plan.map(p=>p.spec.name))],TABLES.map(t=>t.name));
  assert.ok(plan.every(b=>b.rows.length<=48&&b.params.length===b.spec.columns.length*b.rows.length));
  assert.ok(plan.every(b=>b.sql.startsWith('INSERT INTO `e07f_')));
});
test('E07-F: dados pequenos cabem em um único batch por tabela',()=>{
  assert.equal(transferPlan(makeSyntheticSource(1),128).length,6);
});
test('E07-F: sem tabelas permanentes com nomes reservados',async()=>{
  await assertNoPermanentNames(fakeLease());
  await assert.rejects(assertNoPermanentNames(fakeLease({permanentCollision:true})),/E07F_PERMANENT_TABLE_NAME_COLLISION/);
});
test('E07-F: --check executa somente SELECT, sem criar SQLite nem tabelas temporárias',async()=>{
  const d=fakeDriver(),out=[];
  await run(readConfig(ENV,['--check']),{driver:d,output:s=>out.push(s)});
  assert.match(out[0],/E07F_READONLY_PASS/);
  assert.equal(out.length,1);
  assert.equal(d.lease.remaining,0);
  assert.ok(d.lease.calls.every(sql=>!/^CREATE|^DROP|^INSERT|^DELETE|^UPDATE|^BEGIN|^COMMIT|^ROLLBACK/.test(sql)));
  assert.equal(d.events.at(-1),'END');
});
test('E07-F: 730 linhas inseridas em batches e reconciliadas por digest por pagina',async()=>{
  const lease=fakeLease();
  for(const ddl of TEMP_DDL)await lease.query(ddl);
  const f=makeSyntheticSource();
  const copy=await transferChunks(lease,f,48);
  const result=await reconcileChunks(lease,f,48);
  assert.equal(copy.batches,19);assert.equal(copy.rows,730);
  assert.equal(result.rows,730);assert.equal(result.comparedBatches,19);
  assert.equal(result.exactContent,true);
});
test('E07-F: divergência de valor com mesma contagem é detectada no lote exato',async()=>{
  const lease=fakeLease(),f=makeSyntheticSource(3);
  for(const ddl of TEMP_DDL)await lease.query(ddl);
  await transferChunks(lease,f,2);
  const row=lease.tables.get('e07f_transactions')[2];row.amount_cents+=1n;
  await assert.rejects(reconcileChunks(lease,f,2),/E07F_BATCH_PARITY_MISMATCH e07f_transactions offset=2/);
});
test('E07-F: contagem insuficiente bloqueia reconciliação ainda antes do digest',async()=>{
  const lease=fakeLease(),f=makeSyntheticSource(3);
  for(const ddl of TEMP_DDL)await lease.query(ddl);
  await transferChunks(lease,f,4);
  lease.tables.get('e07f_allocations').pop();
  await assert.rejects(reconcileChunks(lease,f,4),/E07F_ROW_COUNT_MISMATCH e07f_allocations/);
});
test('E07-F: mudanças em BLOB e espaços em branco são detectadas',async()=>{
  const lease=fakeLease(),f=makeSyntheticSource(3);
  for(const ddl of TEMP_DDL)await lease.query(ddl);
  await transferChunks(lease,f,10);
  lease.tables.get('e07f_blobs')[0].logo[69999]=0;
  await assert.rejects(reconcileChunks(lease,f,10),/E07F_BATCH_PARITY_MISMATCH e07f_blobs/);
});
test('E07-F: integração sintética completa, COMMIT temporário e ROLLBACK de mutação',async()=>{
  const d=fakeDriver(),out=[];
  await run(readConfig(ENV,['--exercise-temp']),{driver:d,output:s=>out.push(s)});
  assert.equal(out.length,2);assert.match(out[1],/E07F_BATCH_PARITY_PASS/);
  assert.match(out[1],/TEMP_ONLY_CLEANUP_COMPLETE/);
  const details=JSON.parse(out[1].split('E07F_BATCH_PARITY_PASS ')[1].split(' TEMP_ONLY')[0]);
  assert.equal(details.rows,730);assert.equal(details.batches,19);
  assert.equal(details.transactions,240);assert.equal(details.allocations,480);
  assert.equal(d.lease.remaining,0);
  assert.ok(d.lease.calls.includes('COMMIT'));
  assert.ok(d.lease.calls.includes('ROLLBACK'));
  assert.equal(d.events.at(-1),'END');
});
test('E07-F: batchSize=17 cria mais lotes e mantém resultados idênticos',async()=>{
  const d=fakeDriver(),out=[];
  await run(readConfig(ENV,['--exercise-temp','--batch-size','17']),{driver:d,output:s=>out.push(s)});
  const details=JSON.parse(out[1].split('E07F_BATCH_PARITY_PASS ')[1].split(' TEMP_ONLY')[0]);
  assert.equal(details.rows,730);assert.ok(details.batches>19);
});
test('E07-F: falha de CREATE impede qualquer INSERT e limpa clones existentes',async()=>{
  const d=fakeDriver(fakeLease({failCreate:'e07f_people'}));
  await assert.rejects(run(readConfig(ENV,['--exercise-temp']),{driver:d}),/E07F_FAKE_CREATE_FAILURE/);
  assert.equal(d.lease.remaining,0);
  assert.ok(!d.lease.calls.some(sql=>sql.startsWith('INSERT INTO ')));
  assert.equal(d.events.at(-1),'END');
});
test('E07-F: falha no lote parcial força ROLLBACK e DROP somente temporário',async()=>{
  const d=fakeDriver(fakeLease({failInsert:'e07f_allocations'}));
  await assert.rejects(run(readConfig(ENV,['--exercise-temp']),{driver:d}),/E07F_FAKE_INSERT_FAILURE/);
  assert.equal(d.lease.remaining,0);
  assert.ok(d.lease.calls.includes('ROLLBACK'));
  assert.ok(!d.lease.calls.includes('COMMIT'));
});
test('E07-F: affectedRows menor que lote não produz falso sucesso',async()=>{
  const d=fakeDriver(fakeLease({shortInsert:'e07f_transactions'}));
  await assert.rejects(run(readConfig(ENV,['--exercise-temp']),{driver:d}),/E07F_INSERT_COUNT_MISMATCH/);
  assert.equal(d.lease.remaining,0);
  assert.ok(d.lease.calls.includes('ROLLBACK'));
});
test('E07-F: falha na reconciliação dentro da transação resulta em rollback',async()=>{
  const d=fakeDriver(fakeLease({corruptSelect:'e07f_transactions'}));
  await assert.rejects(run(readConfig(ENV,['--exercise-temp']),{driver:d}),/E07F_BATCH_PARITY_MISMATCH/);
  assert.equal(d.lease.remaining,0);
  assert.ok(d.lease.calls.includes('ROLLBACK'));
});
test('E07-F: falha no rollback é fatal e destrói lease',async()=>{
  const d=fakeDriver(fakeLease({failInsert:'e07f_transactions',failRollback:true}));
  await assert.rejects(run(readConfig(ENV,['--exercise-temp']),{driver:d}),/E07F_COPY_ROLLBACK_FAILED/);
  assert.ok(d.lease.calls.includes('DESTROY'));
  assert.equal(d.events.at(-1),'END');
});
test('E07-F: erro na limpeza é fatal, mesmo após dados reconciliados',async()=>{
  const d=fakeDriver(fakeLease({failDrop:'e07f_users'}));
  await assert.rejects(run(readConfig(ENV,['--exercise-temp']),{driver:d}),/E07F_TEMP_CLEANUP_FAILED/);
  assert.equal(d.events.at(-1),'END');
});
test('E07-F: TLS ou schema inesperado impede DDL e fecha pool',async()=>{
  for (const failure of [{noTLS:true},{wrongSchema:true},{permanentCollision:true}]) {
    const d=fakeDriver(fakeLease(failure));
    await assert.rejects(run(readConfig(ENV,['--exercise-temp']),{driver:d}));
    assert.ok(!d.lease.calls.some(sql=>sql.startsWith('CREATE TEMPORARY')));
    assert.equal(d.events.at(-1),'END');
  }
});
