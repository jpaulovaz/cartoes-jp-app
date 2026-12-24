'use strict';
/**
 * M4: explicitly opted-in durable import into NEW EMPTY dedicated STAGING only.
 * NOT a cutover, NOT an operational database, NOT an automatic scheduler.
 * Never executes DDL, DROP, DELETE, TRUNCATE, UPDATE, GRANT or engine switch.
 * No retries after COMMIT; post-commit verification failure quarantines target.
 */
const {manifestFromPlan,sourceRows,normalizeRow,reconcileSelected,
  validateBatchSize,MAX_BATCH_BYTES,MAX_BATCH_SIZE} = require('./e08bTransfer');
const {referenceMatrix,validatePlan,checkColumnCatalog,checkTableCatalog}=require('./e07dMatrix');
const {validateSourceSnapshot} =require('./m3FullTransfer');
const {createHash}=require('node:crypto');
const snapshot=require('./schema-snapshot.json');
const {candidateColumns}=require('./e08aReadiness');
const TARGET='acerttapay_m4_stage';
const LOCK='acerttapay:m4:stage:durable-import';
const IDENT=/^[a-z_][a-z0-9_]{0,63}$/i;
const qi=x=>{if(typeof x!=='string'||!IDENT.test(x))throw new Error('M4_INVALID_IDENTIFIER');return '`'+x+'`';};
const table=x=>`${qi(TARGET)}.${qi(x)}`;
const one=async(lease,sql,args=[])=>{
  const rows=await lease.query(sql,args);
  if(!Array.isArray(rows)||rows.length!==1)throw new Error('M4_UNEXPECTED_QUERY_RESULT');
  return rows[0];
};
function exactCount(x){const n=Number(x);if(!Number.isSafeInteger(n)||n<0)throw new Error('M4_UNSAFE_COUNT');return n;}
function assertTargetOptions(config){
  if(!config||config.database!==TARGET||typeof config.host!=='string'||!config.host||/[/\s?#@]/.test(config.host)||
    !Number.isInteger(Number(config.port))||Number(config.port)<1||Number(config.port)>65535||
    !config.user||typeof config.user!=='string'||/[\s/@]/.test(config.user)||!config.password||typeof config.password!=='string')
    throw new Error('M4_STAGE_ONLY_CONFIG');
  if(config.sslCa!==undefined&&!(typeof config.sslCa==='string'||Buffer.isBuffer(config.sslCa)))
    throw new Error('M4_INVALID_TLS_CA');
}
function createStagePool(config,{driver,largeTransfer=false}={}){
  assertTargetOptions(config);
  if(!driver||typeof driver.createPool!=='function'||typeof largeTransfer!=='boolean')throw new Error('M4_DRIVER_REQUIRED');
  return driver.createPool({host:config.host,port:Number(config.port),database:TARGET,
    user:config.user,password:config.password,connectionLimit:2,connectTimeout:7000,
    socketTimeout:largeTransfer?0:20000,...(largeTransfer?{queryTimeout:180000}:{}),multipleStatements:false,
    bigIntAsNumber:false,insertIdAsNumber:false,decimalAsNumber:false,
    rowsAsArray:false,ssl:{rejectUnauthorized:true,...(config.sslCa?{ca:config.sslCa}:{})}});
}
function expectedIndexes(){
  const map=new Map();
  for(const t of snapshot.tables){
    const defs=new Map();
    const add=(name,keys,nonUnique)=>{
      if(defs.has(name))throw new Error('M4_EXPECTED_INDEX_COLLISION');
      defs.set(name,{keys,nonUnique});
    };
    add('PRIMARY',t.columns.filter(c=>c.pk_order>0).sort((a,b)=>a.pk_order-b.pk_order).map(c=>c.name),0);
    for(const ix of t.indexes){
      if(ix.origin==='pk'||ix.partial&&ix.unique)continue;
      const name=ix.name.startsWith('sqlite_autoindex_')?
        `u_${t.name.slice(0,42)}_${createHash('sha1').update(t.name+'|'+ix.name).digest('hex').slice(0,10)}`:ix.name;
      add(name,ix.keys.map(k=>k.column),ix.unique?0:1);
    }
    if(t.name==='people')add('idx_people_user_self_unique',['__e04_self_owner_id'],0);
    if(t.name==='purchase_categories')add('idx_purchase_categories_seed_key',['user_id','__e04_nonempty_seed_key'],0);
    if(t.name==='monthly_finances')add('idx_monthly_finances_user_period_carry_key',['user_id','month','year','carry_key'],0);
    map.set(t.name,defs);
  }
  return map;
}
function verifyIndexes(rows){
  if(!Array.isArray(rows))throw new Error('M4_INDEX_CATALOG_INVALID');
  const expected=expectedIndexes(),actual=new Map();
  for(const r of rows){
    const t=r.TABLE_NAME,n=r.INDEX_NAME,seq=exactCount(r.SEQ_IN_INDEX),col=r.COLUMN_NAME;
    if(!expected.has(t)||typeof n!=='string'||!IDENT.test(n)||seq<1||!IDENT.test(col))
      throw new Error('M4_INDEX_UNEXPECTED');
    const key=t+':'+n;
    if(!actual.has(key))actual.set(key,[]);
    const a=actual.get(key);
    if(a[seq-1])throw new Error('M4_INDEX_DUPLICATED_POSITION');
    a[seq-1]={column:col,nonUnique:Number(r.NON_UNIQUE),subPart:r.SUB_PART??null};
  }
  const fkAllowed=new Set(snapshot.tables.flatMap(t=>t.foreign_keys.map(f=>t.name+':'+`fk_${t.name.slice(0,42)}_${f.id}`)));
  for(const [t,entries] of expected){
    for(const [name,def] of entries){
      const got=actual.get(t+':'+name);
      if(!got||got.length!==def.keys.length||got.some((x,i)=>!x||x.column!==def.keys[i]||x.nonUnique!==def.nonUnique||x.subPart!==null))
        throw new Error('M4_INDEX_SHAPE_DRIFT');
    }
  }
  for(const key of actual.keys())if(!expected.get(key.split(':')[0])?.has(key.split(':')[1])&&!fkAllowed.has(key))
    throw new Error('M4_EXTRA_INDEX');
  return true;
}
async function inspectSchema(lease,{matrix=referenceMatrix()}={}){
  if((await one(lease,'SELECT DATABASE() AS db')).db!==TARGET)throw new Error('M4_WRONG_DATABASE');
  const cipher=await one(lease,"SHOW SESSION STATUS LIKE 'Ssl_cipher'");
  if(!String(cipher.Value||''))throw new Error('M4_TLS_NOT_ACTIVE');
  const tables=await lease.query("SELECT TABLE_NAME,ENGINE,TABLE_COLLATION FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_TYPE='BASE TABLE'",[TARGET]);
  checkTableCatalog(tables,matrix);
  if(tables.some(x=>String(x.ENGINE).toUpperCase()!=='INNODB'||x.TABLE_COLLATION!=='utf8mb4_nopad_bin'))
    throw new Error('M4_ENGINE_OR_TABLE_COLLATION_DRIFT');
  const cols=await lease.query('SELECT TABLE_NAME,COLUMN_NAME,DATA_TYPE,COLLATION_NAME,EXTRA,IS_NULLABLE,CHARACTER_MAXIMUM_LENGTH FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=?',[TARGET]);
  checkColumnCatalog(cols,matrix);
  const specs=candidateColumns();
  for(const c of cols){
    const col=specs.get(c.TABLE_NAME)?.cols.get(c.COLUMN_NAME);
    if(!col){if(c.COLUMN_NAME.startsWith('__e04_'))continue;throw new Error('M4_COLUMN_UNEXPECTED');}
    const nullable=col.notNull||col.pkOrder>0?'NO':'YES';
    if(String(c.IS_NULLABLE)!==nullable && !c.COLUMN_NAME.startsWith('__e04_'))throw new Error('M4_NULLABILITY_DRIFT');
    if(col.target.kind==='VARCHAR' && Number(c.CHARACTER_MAXIMUM_LENGTH)!==col.target.maxChars)
      throw new Error('M4_VARCHAR_LENGTH_DRIFT');
    if(col.target.kind!=='VARCHAR'&&col.target.kind!==String(c.DATA_TYPE).toUpperCase())
      throw new Error('M4_EXACT_COLUMN_TYPE_DRIFT');
    const ref=snapshot.tables.find(t=>t.name===c.TABLE_NAME);
    if(ref?.auto_increment&&col.pkOrder>0 && !/auto_increment/i.test(String(c.EXTRA)))
      throw new Error('M4_AUTOINCREMENT_DRIFT');
  }
  const objects=await lease.query("SELECT TABLE_NAME,TABLE_TYPE FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_TYPE<>'BASE TABLE'",[TARGET]);
  if(objects.length)throw new Error('M4_EXTRA_SCHEMA_OBJECTS');
  for(const [metric,sql,expected] of [
    ['FK',"SELECT COUNT(*) AS n FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA=? AND CONSTRAINT_TYPE='FOREIGN KEY'",85],
    ['CHECK',"SELECT COUNT(*) AS n FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA=? AND CONSTRAINT_TYPE='CHECK'",38],
    ['TRIGGER','SELECT COUNT(*) AS n FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=?',3]
  ]) {
    if(exactCount((await one(lease,sql,[TARGET])).n)!==expected)throw new Error('M4_'+metric+'_DRIFT');
  }
  const trigger=await lease.query('SELECT TRIGGER_NAME,EVENT_OBJECT_TABLE,ACTION_TIMING,EVENT_MANIPULATION FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=?',[TARGET]);
  const actual=trigger.map(x=>[x.TRIGGER_NAME,x.EVENT_OBJECT_TABLE,x.ACTION_TIMING,x.EVENT_MANIPULATION].join(':')).sort().join('|');
  const expected=[
    'trg_local_card_share_protect_card:cards:BEFORE:DELETE',
    'trg_pluggy_l4_no_bulk_delete:transactions:BEFORE:DELETE',
    'trg_pluggy_l4_no_finance_edit:transactions:BEFORE:UPDATE'
  ].sort().join('|');
  if(actual!==expected)throw new Error('M4_TRIGGER_DEFINITION_DRIFT');
  const pkRows=await lease.query("SELECT TABLE_NAME,COLUMN_NAME,ORDINAL_POSITION FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=? AND CONSTRAINT_NAME='PRIMARY' ORDER BY TABLE_NAME,ORDINAL_POSITION",[TARGET]);
  const expectedPK=snapshot.tables.flatMap(t=>t.columns.filter(c=>c.pk_order>0).map(c=>`${t.name}.${c.pk_order}.${c.name}`)).sort();
  const actualPK=pkRows.map(x=>`${x.TABLE_NAME}.${Number(x.ORDINAL_POSITION)}.${x.COLUMN_NAME}`).sort();
  if(JSON.stringify(expectedPK)!==JSON.stringify(actualPK))throw new Error('M4_PRIMARY_KEYS_DRIFT');
  const fkRows=await lease.query('SELECT TABLE_NAME,CONSTRAINT_NAME,COLUMN_NAME,ORDINAL_POSITION,REFERENCED_TABLE_NAME,REFERENCED_TABLE_SCHEMA,REFERENCED_COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=? AND REFERENCED_TABLE_NAME IS NOT NULL',[TARGET]);
  const expectedFK=snapshot.tables.flatMap(t=>t.foreign_keys.map(f=>
    [t.name,`fk_${t.name.slice(0,42)}_${f.id}`,f.from,f.seq+1,f.table,f.to].join(':'))).sort();
  if(fkRows.some(f=>f.REFERENCED_TABLE_SCHEMA!==TARGET))throw new Error('M4_FOREIGN_KEY_CROSS_SCHEMA');
  const actualFK=fkRows.map(f=>[f.TABLE_NAME,f.CONSTRAINT_NAME,f.COLUMN_NAME,Number(f.ORDINAL_POSITION),f.REFERENCED_TABLE_NAME,f.REFERENCED_COLUMN_NAME].join(':')).sort();
  if(JSON.stringify(expectedFK)!==JSON.stringify(actualFK))throw new Error('M4_FOREIGN_KEY_SHAPE_DRIFT');
  const ruleRows=await lease.query('SELECT CONSTRAINT_NAME,TABLE_NAME,REFERENCED_TABLE_NAME,UPDATE_RULE,DELETE_RULE FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=?',[TARGET]);
  const rulesExpected=snapshot.tables.flatMap(t=>[...new Map(t.foreign_keys.map(f=>[f.id,[t.name,`fk_${t.name.slice(0,42)}_${f.id}`,f.table,f.on_update,f.on_delete]])).values()].map(x=>x.join(':'))).sort();
  const rulesActual=ruleRows.map(x=>[x.TABLE_NAME,x.CONSTRAINT_NAME,x.REFERENCED_TABLE_NAME,x.UPDATE_RULE,x.DELETE_RULE].join(':')).sort();
  if(JSON.stringify(rulesActual.map(x=>x.replaceAll(':NO ACTION',':RESTRICT')))!==JSON.stringify(rulesExpected.map(x=>x.replaceAll(':NO ACTION',':RESTRICT'))))
    throw new Error('M4_FOREIGN_KEY_RULE_DRIFT');
  const indexRows=await lease.query('SELECT TABLE_NAME,INDEX_NAME,SEQ_IN_INDEX,COLUMN_NAME,NON_UNIQUE,SUB_PART FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=?',[TARGET]);
  verifyIndexes(indexRows);
  return {tables:93,columns:1018,fks:85,checks:38,triggers:3,tls:true};
}
async function countRows(lease,spec){
  return exactCount((await one(lease,`SELECT COUNT(*) AS n FROM ${table(spec.table)}`)).n);
}
async function allEmpty(lease,manifest){
  for(const spec of manifest)if(await countRows(lease,spec)!==0)throw new Error('M4_TARGET_NOT_EMPTY');
  return true;
}
async function insertBatch(lease,spec,rawRows){
  if(!Array.isArray(rawRows)||!rawRows.length||rawRows.length>MAX_BATCH_SIZE)throw new Error('M4_BAD_BATCH');
  const normalized=rawRows.map(x=>normalizeRow(spec,x));
  if(normalized.reduce((n,r)=>n+r.bytes,0)>MAX_BATCH_BYTES)throw new Error('M4_PACKET_BUDGET');
  const columns=spec.columns.map(c=>c.name),cols=columns.map(qi).join(',');
  const values=Array.from({length:rawRows.length},()=>`(${columns.map(()=>'?').join(',')})`).join(',');
  const params=normalized.flatMap(n=>columns.map(c=>n.row[c]));
  const result=await lease.query(`INSERT INTO ${table(spec.table)} (${cols}) VALUES ${values}`,params);
  if(exactCount(result.affectedRows)!==rawRows.length)throw new Error('M4_INSERT_COUNT_MISMATCH');
  return compareBatch(lease,spec,normalized.map(n=>n.row));
}
async function compareBatch(lease,spec,rawRows){
  if(!Array.isArray(rawRows)||!rawRows.length||rawRows.length>MAX_BATCH_SIZE)throw new Error('M4_BAD_COMPARE_BATCH');
  const columns=spec.columns.map(x=>qi(x.name)).join(',');
  const where=Array.from({length:rawRows.length},()=>`(${spec.primaryKeys.map(x=>`${qi(x)}=?`).join(' AND ')})`).join(' OR ');
  const keys=rawRows.flatMap(row=>spec.primaryKeys.map(c=>row[c]));
  const rows=await lease.query(`SELECT ${columns} FROM ${table(spec.table)} WHERE ${where}`,keys);
  reconcileSelected(spec,rawRows,rows);
  return rawRows.length;
}
async function verifyAutoIncrement(lease){
  let checked=0;
  for(const t of snapshot.tables){
    if(!t.auto_increment)continue;
    const pk=t.columns.find(c=>c.pk_order===1);
    if(!pk)throw new Error('M4_AUTO_INCREMENT_PK_UNKNOWN');
    const cat=await one(lease,'SELECT AUTO_INCREMENT AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_NAME=?',[TARGET,t.name]);
    const max=await one(lease,`SELECT MAX(${qi(pk.name)}) AS max_id FROM ${table(t.name)}`);
    if(cat.n===null||cat.n===undefined||BigInt(cat.n)<1n||
      (max.max_id!==null&&max.max_id!==undefined&&BigInt(cat.n)<=BigInt(max.max_id)))
      throw new Error('M4_AUTO_INCREMENT_COLLISION_RISK');
    checked++;
  }
  return checked;
}
async function readCompareAll(db,observer,manifest,{batchSize=32,onTable=()=>{}}={}){
  validateBatchSize(batchSize);
  let total=0;
  for(const spec of manifest){
    let batch=[];let count=0;
    for(const raw of sourceRows(db,spec)){
      batch.push(normalizeRow(spec,raw).row);
      if(batch.length===batchSize){count+=await compareBatch(observer,spec,batch);batch=[];}
    }
    if(batch.length)count+=await compareBatch(observer,spec,batch);
    if(count!==spec.expectedRows||await countRows(observer,spec)!==count)
      throw new Error('M4_DURABLE_RECONCILIATION_FAILED');
    total+=count;onTable(spec.table);
  }
  return total;
}
async function stageTransfer(db,lease,observer,plan,{batchSize=32,stop=()=>false,onTable=()=>{}}={}){
  validateBatchSize(batchSize);
  validatePlan(plan,referenceMatrix());
  const manifest=validateSourceSnapshot(db,plan);
  await inspectSchema(lease);await inspectSchema(observer);
  const [id1,id2]=await Promise.all([one(lease,'SELECT CONNECTION_ID() AS id'),one(observer,'SELECT CONNECTION_ID() AS id')]);
  if(String(id1.id)===String(id2.id))throw new Error('M4_PHYSICAL_ISOLATION_REQUIRED');
  await allEmpty(lease,manifest);await allEmpty(observer,manifest);
  let locked=false,begun=false,committed=false,commitAttempted=false,mainError,rollbackError;
  let rows=0,batches=0,values=0,phase='lock',tableIndex=0,verified=0,finalReport;
  try{
    if(exactCount((await one(lease,'SELECT GET_LOCK(?,0) AS n',[LOCK])).n)!==1)
      throw new Error('M4_LOCK_UNAVAILABLE');
    locked=true;
    // The independent observer proves the target remains empty outside the
    // transaction. No parallel instance may write in this offline STAGE.
    await allEmpty(observer,manifest);
    phase='begin';await lease.beginTransaction();begun=true;
    phase='write';
    for(const spec of manifest){
      tableIndex++;if(stop())throw new Error('M4_INTERRUPTED');
      let buffer=[],bytes=0,seen=0;
      const flush=async()=>{
        if(!buffer.length)return;
        if(stop())throw new Error('M4_INTERRUPTED');
        const inserted=await insertBatch(lease,spec,buffer);
        rows+=inserted;values+=inserted*spec.columns.length;batches++;buffer=[];bytes=0;
      };
      for(const raw of sourceRows(db,spec)){
        const n=normalizeRow(spec,raw);
        if(n.bytes>MAX_BATCH_BYTES)throw new Error('M4_ROW_TOO_LARGE');
        if(buffer.length&&(buffer.length>=batchSize||bytes+n.bytes>MAX_BATCH_BYTES))await flush();
        buffer.push(n.row);bytes+=n.bytes;seen++;
      }
      await flush();
      if(seen!==spec.expectedRows||await countRows(lease,spec)!==seen)throw new Error('M4_STALE_ROW_COUNT');
      onTable({phase:'copied',tableIndex,total:93});
    }
    phase='precommit';
    if(rows!==plan.counts.total_rows)throw new Error('M4_TOTALS_DRIFT');
    // Independent physical observer must not see uncommitted data.
    await allEmpty(observer,manifest);
    if(stop())throw new Error('M4_INTERRUPTED');
    phase='commit';commitAttempted=true;await lease.commit();begun=false;committed=true;
    phase='postcommit';
    const compared=await readCompareAll(db,observer,manifest,{batchSize,onTable:()=>{
      onTable({phase:'verified',tableIndex:++verified,total:93});
    }});
    if(compared!==rows)throw new Error('M4_POSTCOMMIT_TOTAL_MISMATCH');
    const autoIncrementTables=await verifyAutoIncrement(observer);
    finalReport={tables:93,rows,values,batches,durable:true,cutover:false,sourceIsSnapshot:true,
      postCommitComparedRows:compared,autoIncrementTablesVerified:autoIncrementTables,engineSwitched:false};
  } catch(e){mainError=e;if(e&&typeof e==='object')e.m4Context={phase,tableIndex,committed,commitAttempted};}
  finally{
    if(begun){try{await lease.rollback();}catch(e){rollbackError=e;}}
    if(locked){try{
      if(exactCount((await one(lease,'SELECT RELEASE_LOCK(?) AS n',[LOCK])).n)!==1)throw new Error('M4_RELEASE_LOCK_FAILED');
    }catch(e){rollbackError ||= e;}}
  }
  if(rollbackError){const e=new Error('M4_ROLLBACK_OR_LOCK_FAILED',{cause:rollbackError});e.m4Context={phase:'rollback',tableIndex,committed,commitAttempted};throw e;}
  if(mainError)throw mainError;
  if(!finalReport)throw new Error('M4_NO_RESULT');
  return finalReport;
}
module.exports={TARGET,LOCK,assertTargetOptions,createStagePool,expectedIndexes,verifyIndexes,inspectSchema,allEmpty,
  countRows,insertBatch,compareBatch,readCompareAll,verifyAutoIncrement,stageTransfer,qi,table};
