'use strict';
/**
 * E07-E: deterministic, entirely fabricated records for the real scratch
 * schema, NEVER for an operational database. Every auto-increment PK is an
 * explicit negative number to avoid advancing positive InnoDB sequences.
 * The caller is responsible for a pinned physical connection and ROLLBACK.
 */
const {referenceMatrix}=require('./e07dMatrix');
const snapshot=require('./schema-snapshot.json');
const REFERENCE=new Map(snapshot.tables.map(t=>[t.name,t]));
const SCRATCH_TABLES=referenceMatrix();
const TS='2026-12-23T00:00:00';
const IDS=Object.freeze({
  owner:-971001n, recipient:-971002n,
  ownerCard:-971011n,recipientCard:-971012n,spareCard:-971013n,
  ownerPerson:-971021n,contact:-971022n,recipientPerson:-971023n,
  category:-971031n,ownerTxn:-971041n,spareTxn:-971042n,recipientTxn:-971043n,
  allocationA:-971051n,allocationB:-971052n,share:-971061n,
  recurring:-971071n,shareEvent:-971081n
});
const BATCHES=Object.freeze([
  {table:'users',cols:['id','email','created_at'],rows:[
    [IDS.owner,'e07e-owner@example.invalid',TS],[IDS.recipient,'e07e-other@example.invalid',TS]]},
  {table:'cards',cols:['id','user_id','name','close_day','due_day'],rows:[
    [IDS.ownerCard,IDS.owner,'E07E Card Owner',30n,5n],
    [IDS.recipientCard,IDS.recipient,'E07E Card Recipient',31n,10n],
    [IDS.spareCard,IDS.owner,'E07E Spare Card',28n,4n]]},
  {table:'people',cols:['id','user_id','name','profile_kind'],rows:[
    [IDS.ownerPerson,IDS.owner,'Fictitious Owner','self'],
    [IDS.contact,IDS.owner,'Fictitious Contact','contact'],
    [IDS.recipientPerson,IDS.recipient,'Fictitious Recipient','self']]},
  {table:'purchase_categories',cols:['id','user_id','name','normalized_name','seed_key','created_at','updated_at'],rows:[
    [IDS.category,IDS.owner,'Fictitious Category','fictitious category','e07e-fake',TS,TS]]},
  {table:'transactions',cols:['id','user_id','card_id','txn_date','description','amount_cents','due_month','due_year','purchase_category_id','created_at'],rows:[
    [IDS.ownerTxn,IDS.owner,IDS.ownerCard,'2026-12-20','E07E Synthetic Tx',12345n,1n,2027n,null,TS],
    [IDS.spareTxn,IDS.owner,IDS.spareCard,'2026-12-21','E07E Spare Tx',1005n,1n,2027n,null,TS],
    [IDS.recipientTxn,IDS.recipient,IDS.recipientCard,'2026-12-22','E07E Recipient Tx',9876n,1n,2027n,null,TS]]},
  {table:'allocations',cols:['id','user_id','transaction_id','person_id','share_cents','created_at'],rows:[
    [IDS.allocationA,IDS.owner,IDS.ownerTxn,IDS.ownerPerson,5000n,TS],
    [IDS.allocationB,IDS.owner,IDS.ownerTxn,IDS.contact,7345n,TS]]},
  {table:'local_card_shares',cols:['id','owner_user_id','recipient_user_id','owner_person_id','local_card_id','recipient_card_id','status','created_at','updated_at'],rows:[
    [IDS.share,IDS.owner,IDS.recipient,IDS.contact,IDS.ownerCard,IDS.recipientCard,'pending',TS,TS]]},
  {table:'pluggy_financial_links',cols:['user_id','item_id','account_id','transaction_id','local_txn_id','state','bank_status','kind','source_digest','imported_at','updated_at'],rows:[
    [IDS.owner,'e07e-fake-item','e07e-fake-account','e07e-fake-txn',IDS.ownerTxn,'active','POSTED','card','e07e-synthetic-digest',TS,TS]]},
  {table:'recurring_rules',cols:['id','user_id','card_id','description','amount_cents','purchase_category_id','start_txn_date','start_due_month','start_due_year','active_from_month','active_from_year','status','created_at','updated_at'],rows:[
    [IDS.recurring,IDS.owner,IDS.ownerCard,'E07E Synthetic Recurrence',1005n,IDS.category,'2026-12-20',1n,2027n,1n,2027n,'active',TS,TS]]},
  {table:'purchase_share_events',cols:['id','owner_user_id','owner_txn_id','recipient_user_id','event_type','created_at'],rows:[
    [IDS.shareEvent,IDS.owner,IDS.ownerTxn,IDS.recipient,'e07e_synthetic_event',TS]]}
].map(b=>Object.freeze({table:b.table,cols:Object.freeze(b.cols),rows:Object.freeze(b.rows.map(r=>Object.freeze(r)))})));

const EXPECTED_ROWS=BATCHES.reduce((n,b)=>n+b.rows.length,0);
function validateFixture(batches=BATCHES){
  const seen=new Set();const ids=new Set();let rows=0;
  for(const batch of batches){
    const spec=SCRATCH_TABLES.get(batch.table);
    if(!spec || seen.has(batch.table) || !batch.rows.length || !batch.cols.length || new Set(batch.cols).size!==batch.cols.length)
      throw new Error('E07E_INVALID_SYNTHETIC_TABLE');
    seen.add(batch.table);
    if(!batch.cols.every(c=>spec.columns.has(c)))throw new Error('E07E_INVALID_SYNTHETIC_COLUMN');
    const original=REFERENCE.get(batch.table);
    for(const fk of original.foreign_keys||[]){
      if(seen.has(fk.table))continue;
      const def=original.columns.find(c=>c.name===fk.from);
      const index=batch.cols.indexOf(fk.from);
      if(!def || def.not_null || (index>=0 && batch.rows.some(row=>row[index]!==null)))
        throw new Error('E07E_FIXTURE_ORDER_VIOLATES_FK');
    }
    for(const r of batch.rows){
      if(r.length!==batch.cols.length)throw new Error('E07E_SYNTHETIC_BIND_COUNT');
      const idIdx=batch.cols.indexOf('id');
      if(idIdx>=0){
        const id=r[idIdx];
        if(typeof id!=='bigint'||id>=0n || id < -1000000000n)throw new Error('E07E_NON_NEGATIVE_AUTO_INCREMENT_ID');
        if(ids.has(`${batch.table}:${id}`))throw new Error('E07E_DUPLICATE_SYNTHETIC_ID');
        ids.add(`${batch.table}:${id}`);
      }
      if(r.some(v=>typeof v==='number' && !Number.isSafeInteger(v)))throw new Error('E07E_UNSAFE_NUMBER');
      rows++;
    }
  }
  if(seen.size!==10 || rows!==EXPECTED_ROWS || rows!==18)throw new Error('E07E_FIXTURE_CHANGED');
  if(5000n+7345n!==12345n)throw new Error('E07E_ALLOCATION_MISMATCH');
  return {tables:seen.size,rows,syntheticOnly:true,negativeAutoIds:true};
}
function insertSQL(batch){
  if(!BATCHES.includes(batch))throw new Error('E07E_UNKNOWN_BATCH');
  const cols=batch.cols.map(c=>`\`${c}\``).join(',');
  const rowSql=`(${batch.cols.map(()=>'?').join(',')})`;
  return `INSERT INTO \`${batch.table}\` (${cols}) VALUES ${batch.rows.map(()=>rowSql).join(',')}`;
}
module.exports={TS,IDS,BATCHES,EXPECTED_ROWS,validateFixture,insertSQL};
