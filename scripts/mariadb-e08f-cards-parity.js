#!/usr/bin/env node
'use strict';

// E08-F - somente Laboratorio. Paridade da carteira com a camada MariaDB
// em tabelas TEMPORARY de uma sessao, sem copiar dados reais.
const assert=require('node:assert/strict');
const {createScratchPool,assertScratchOptions}=require('../src/persistence/mariadb/scratchPool');
const {createMariaDbPersistence}=require('../src/persistence/mariadb/adapter');
const {createCardsService}=require('../src/services/cards.service');
const {readConfig:readScratch,verifySchema,singleLeasePool}=require('./mariadb-e05b-live-smoke');
const {checkScratchEmpty,single}=require('./mariadb-e08c-full-schema-live-rehearsal');
const {sessionIdentifier}=require('./mariadb-e05c-live-isolation');

const LOCK='acerttapay_e08f_cards_temp';
const TABLES=Object.freeze(['users','cards','purchase_share_synthetic_cards','transactions',
  'card_statements','imports','pluggy_items','pluggy_accounts','pluggy_account_links','pluggy_bills']);
const quote=x=>'`'+x+'`';
function readConfig(env=process.env,args=process.argv.slice(2)) {
  if(args.length!==1||!['--check','--exercise-temp'].includes(args[0]))throw Error('E08F_USAGE');
  const {config}=readScratch(env,['--check']);
  assertScratchOptions(config);
  return {config,exercise:args[0]==='--exercise-temp'};
}
const normalizeDayNumber=v=>{const n=Number(v);return Number.isInteger(n)&&n>=1&&n<=31?n:null;};
const normalizeCardBrand=v=>['visa','mastercard'].includes(String(v))?String(v):null;
async function exerciseTemp(primary,secondary) {
  const created=[];
  let error, result;
  try {
    for(const table of TABLES){
      await primary.query(`CREATE TEMPORARY TABLE ${quote(table)} LIKE ${quote(table)}`);
      created.push(table);
    }
    const db=createMariaDbPersistence({pool:singleLeasePool(primary)});
    // Os registros nao existem na origem; sao inteiramente fabricados aqui.
    const userA=9007199254741201n,userB=9007199254741202n;
    const a=101n,b=102n,synth=103n;
    for(const [id,email] of [[userA,'e08f-a@example.invalid'],[userB,'e08f-b@example.invalid']]){
      await db.execute('INSERT INTO users(id,email,created_at) VALUES (?,?,?)',[id,email,'2026-12-24T00:00:00Z']);
    }
    for(const [id,user,name] of [[a,userA,'Carteira A'],[b,userB,'Carteira B'],[synth,userB,'Compartilhado']]){
      await db.execute('INSERT INTO cards(id,user_id,name,close_day,due_day,brand,last4) VALUES(?,?,?,?,?,?,?)',
        [id,user,name,6,12,'visa','1234']);
    }
    await db.execute(`INSERT INTO purchase_share_synthetic_cards
      (id,recipient_user_id,owner_user_id,card_id,last4,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?)`,[1001n,userB,userA,synth,'5678','2026-12-24','2026-12-24']);
    await db.execute('INSERT INTO pluggy_items(user_id,item_id,label,owner_name,institution_name,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',
      [userA,'item-e08f','Instituição de teste','Dono fictício','Teste Banco','2026-12-24','2026-12-24']);
    await db.execute(`INSERT INTO pluggy_accounts(user_id,item_id,account_id,name,last4,brand,account_status,available_credit_limit_cents)
      VALUES(?,?,?,?,?,?,?,?)`,[userA,'item-e08f','account-e08f','Cartão de teste','9999','mastercard','ACTIVE',9007199254740993n]);
    await db.execute(`INSERT INTO pluggy_account_links(user_id,item_id,account_id,card_id,updated_at)
      VALUES(?,?,?,?,?)`,[userA,'item-e08f','account-e08f',a,'2026-12-24']);
    await db.execute(`INSERT INTO pluggy_bills(user_id,item_id,account_id,bill_id,due_date,closing_date,total_cents)
      VALUES(?,?,?,?,?,?,?)`,[userA,'item-e08f','account-e08f','bill-e08f','2027-01-12','2027-01-06',12345n]);
    const svc=createCardsService({persistence:db,normalizeDayNumber,normalizeCardBrand});
    const list=await svc.getCardsPageAsync(userA);
    assert.equal(list.cards.length,1,'E08F_CARD_SCOPE');
    assert.equal(list.cards[0].effective_last4,'9999','E08F_PLUGGY_LAST4');
    assert.match(list.cards[0].available_limit_label,/90\.071\.992\.547\.409,93/,'E08F_BIGINT_CENTS');
    assert.equal((await svc.getCardsPageAsync(userB)).cards.find(x=>x.synthetic_card)?.effective_last4,'5678','E08F_SYNTHETIC');
    assert.equal((await svc.updateCardAsync(userB,a,{name:'Invadido'})).flash.type,'error','E08F_CROSS_USER');
    assert.equal((await svc.updateCardAsync(userA,a,{name:'Carteira A',last4:'1111',visual_color_changed:'1',visual_color:'#ABCDEF'})).flash.type,'success');
    const saved=await db.queryOne('SELECT last4,visual_color FROM cards WHERE id=? AND user_id=?',[a,userA]);
    assert.equal(saved.last4,'1234','E08F_BANK_FINAL_PROTECTED');
    assert.equal(saved.visual_color,'#ABCDEF','E08F_COLOR');
    assert.equal((await svc.toggleCardAsync(userB,synth)).flash.type,'info','E08F_SYNTHETIC_MUTATED');
    assert.equal((await svc.toggleCardAsync(userA,a)).flash.type,'success','E08F_TOGGLE_FAILED');
    assert.equal((await svc.saveCardAsync(userA,{name:'Carteira Nova',last4:'5555',due_day:'31',close_day:'5'})).flash.type,'success');
    assert.equal((await svc.saveCardAsync(userA,{name:'Carteira Nova',last4:'5555'})).flash.type,'error','E08F_DUPLICATE');
    // Provar rollback na mesma sessao antes da exclusao definitiva TEMPORARY.
    await assert.rejects(db.withTransaction(async tx=>{
      await tx.execute('INSERT INTO imports(user_id,card_id,month,year,created_at) VALUES(?,?,?,?,?)',
        [userA,a,12,2026,'2026-12-24']);
      throw Error('E08F_TEST_ROLLBACK');
    }),/E08F_TEST_ROLLBACK/);
    assert.equal(Number((await db.queryOne('SELECT COUNT(*) AS n FROM imports WHERE user_id=?',[userA])).n),0,'E08F_ROLLBACK_FAILED');
    assert.equal((await svc.deleteCardAsync(userB,a)).flash.type,'error','E08F_CROSS_USER_DELETE');
    assert.equal((await svc.deleteCardAsync(userA,a)).flash.type,'success','E08F_TEMP_DELETE_FAILED');
    assert.equal(await db.queryOne('SELECT id FROM cards WHERE id=?',[a]),null,'E08F_TEMP_CARD_REMAINS');
    const second=createMariaDbPersistence({pool:singleLeasePool(secondary)});
    assert.equal(await second.queryOne('SELECT id FROM cards WHERE id=?',[b]),null,'E08F_TEMP_VISIBLE_IN_SECOND_CONNECTION');
    result={temporaryTables:TABLES.length,syntheticUsers:2,syntheticCards:3,centavosExatos:true,
      perUser:true,bankFieldsProtected:true,rollback:true,realRowsCopied:0};
  }catch(err){error=err;}
  finally {
    for(const table of [...created].reverse()){
      try{await primary.query(`DROP TEMPORARY TABLE IF EXISTS ${quote(table)}`);}
      catch(err){error ||= new Error('E08F_TEMP_CLEANUP_FAILED',{cause:err});}
    }
  }
  if(error)throw error;
  return result;
}
async function run(options,{driver,output=console.log}={}) {
  assertScratchOptions(options.config);
  if(!driver||typeof driver.createPool!=='function')throw Error('E08F_DRIVER_REQUIRED');
  const pool=createScratchPool(options.config,{driver});
  let primary,secondary,locked=false,operationError,closeError;
  try{
    primary=await pool.getConnection();
    await verifySchema(primary);
    await checkScratchEmpty(primary);
    output('E08F_READONLY_PASS '+JSON.stringify({tls:true,scratchOnly:true,tables:93,empty:true}));
    if(!options.exercise)return;
    secondary=await pool.getConnection();
    assert.notEqual(await sessionIdentifier(primary),await sessionIdentifier(secondary),'E08F_SAME_CONNECTION');
    await verifySchema(secondary);await checkScratchEmpty(secondary);
    const lock=await single(primary,'SELECT GET_LOCK(?,0) AS acquired',[LOCK]);
    if(Number(lock.acquired)!==1)throw Error('E08F_SCRATCH_LOCKED');
    locked=true;
    await checkScratchEmpty(primary);
    const result=await exerciseTemp(primary,secondary);
    await checkScratchEmpty(primary);
    output('E08F_CARD_ASYNC_PARITY_PASS '+JSON.stringify(result)+' TEMP_ONLY_CLEANUP_COMPLETE');
  }catch(err){operationError=err;throw err;}
  finally{
    if(locked&&primary){
      try{const out=await single(primary,'SELECT RELEASE_LOCK(?) AS released',[LOCK]);
        if(Number(out.released)!==1)throw Error('E08F_LOCK_RELEASE_FAILED');}
      catch(err){closeError ||= err;}
    }
    if(secondary){try{await secondary.release();}catch(err){closeError ||= err;}}
    if(primary){
      try{
        if((operationError||closeError)&&typeof primary.destroy==='function')await primary.destroy();
        else await primary.release();
      }catch(err){closeError ||= err;}
    }
    try{await pool.end();}catch(err){closeError ||= err;}
    if(closeError)throw Error('E08F_SESSION_CLEANUP_FAILED',{cause:closeError});
  }
}
if(require.main===module)(async()=>{
  const options=readConfig();
  await run(options,{driver:require('mariadb')});
})().catch(err=>{
  const message=String(err?.code||err?.message||'');
  const match=message.match(/E08F_[A-Z_0-9]+/);
  console.error('E08F_FAIL',match?.[0]||'E08F_UNEXPECTED_FAILURE');
  process.exitCode=1;
});
module.exports={readConfig,exerciseTemp,run,LOCK,TABLES};
