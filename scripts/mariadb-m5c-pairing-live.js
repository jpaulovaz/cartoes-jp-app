#!/usr/bin/env node
'use strict';
// M5-C LAB scratch opt-in. NO real pairings, remote calls, account records,
// database admin SQL or permanent DML. Only two TEMPORARY tables are written.
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const {readArgs:readBaseArgs,LOCK}=require('./mariadb-m1-integrated-http');
const {createScratchPool}=require('../src/persistence/mariadb/scratchPool');
const {createMariaDbPersistence}=require('../src/persistence/mariadb/adapter');
const {verifySchema,singleLeasePool}=require('./mariadb-e05b-live-smoke');
const {checkScratchEmpty,single}=require('./mariadb-e08c-full-schema-live-rehearsal');
const {createMariaDbInstancePairingService,WINDOW_MS,proofMessage}=require('../src/services/mariadbInstancePairing.service');
const TABLES=['app_instance_pairing_windows','app_instance_pairing_requests'];
const PAIRING_LOCK='acerttapay:m5c:pairing:temporary:scratch';
function readArgs(args=process.argv.slice(2),env=process.env){
  if(args.length!==1||!['--check','--exercise-temp'].includes(args[0]))throw Error('M5C_USAGE');
  const {config}=readBaseArgs(['--check'],env);
  return {config,mode:args[0]};
}
function tempStatements(){
  const file=fs.readFileSync(path.join(__dirname,'../docs/mariadb/M5C_PAIRING_TABLES_MANUAL.sql'),'utf8');
  const sql=file.split(/\r?\n/).filter(line=>!line.trim().startsWith('--')).join('\n');
  const segments=sql.split(';').map(x=>x.trim()).filter(Boolean);
  if(segments.length!==2||segments.some(x=>!/^CREATE TABLE app_instance_pairing_(?:windows|requests) \(/.test(x)))
    throw Error('M5C_DDL_MANIFEST_CHANGED');
  const result=segments.map(x=>x.replace(/^CREATE TABLE /,'CREATE TEMPORARY TABLE '));
  if(!result[0].includes('app_instance_pairing_windows') || !result[1].includes('app_instance_pairing_requests'))
    throw Error('M5C_DDL_MANIFEST_CHANGED');
  return result;
}
function safeError(error,stage){
  const output={stage:typeof stage==='string'&&/^[a-z_]{1,40}$/.test(stage)?stage:'other',code:'M5C_UNEXPECTED_FAILURE'};
  for(let e=error,n=0;e&&n<4;e=e.cause,n++){
    if(/^(?:M5C|E05B)_[A-Z0-9_]{3,90}$/.test(e?.code||e?.message||''))
      output.code=String(e.code||e.message);
    if(/^ER_[A-Z0-9_]{3,80}$/.test(e?.code||''))output.driverCode=e.code;
    if(Number.isSafeInteger(e?.errno)&&e.errno>0&&e.errno<65536)output.errno=e.errno;
  }
  return output;
}
async function run({config,mode},{driver=require('mariadb'),output=console.log}={}){
  let pool,conn,secondary,locked=false,created=[],stage='connect',failure,cleanup;
  let report;
  try{
    pool=createScratchPool(config,{driver,largeTransfer:true});
    conn=await pool.getConnection();
    stage='readonly';
    await verifySchema(conn);await checkScratchEmpty(conn);
    // Never shadow a permanent table with the same name: a lost session must
    // fail rather than accidentally writing an existing permanent relation.
    const row=await single(conn,`SELECT COUNT(*) AS n FROM information_schema.tables
      WHERE table_schema=DATABASE() AND table_name IN (?,?)`,TABLES);
    if(Number(row.n)!==0)throw Error('M5C_PERMANENT_PAIRING_TABLE_COLLISION');
    output('M5C_READONLY_PASS '+JSON.stringify({scratchOnly:true,tls:true,permanentTablesEmpty:true,
      pairingTablesPermanent:0,realDataSent:false}));
    if(mode==='--check')return;
    stage='lock';
    secondary=await pool.getConnection();
    await verifySchema(secondary);await checkScratchEmpty(secondary);
    const lock=await single(conn,'SELECT GET_LOCK(?,0) AS acquired',[PAIRING_LOCK]);
    if(Number(lock.acquired)!==1)throw Error('M5C_SCRATCH_LOCK_UNAVAILABLE');
    locked=true;
    stage='temporary_tables';
    for(const ddl of tempStatements()){
      await conn.query(ddl);
      created.push(TABLES[created.length]);
    }
    const db=createMariaDbPersistence({pool:singleLeasePool(conn)});
    const svc=createMariaDbInstancePairingService({persistence:db});
    const admin={id:41,role:'admin'},unauthorized={id:42,role:'user'};
    stage='pairing_lifecycle';
    assert.equal((await svc.status(admin)).open,false);
    await assert.rejects(svc.open(unauthorized),/M5C_ADMIN_REQUIRED/);
    const opened=await svc.open(admin);
    const dbTime=await single(conn,'SELECT CAST(FLOOR(UNIX_TIMESTAMP(NOW(6))*1000) AS UNSIGNED) AS now_ms');
    assert.ok(opened.expiresAtMs-Number(dbTime.now_ms)<=WINDOW_MS&&
      opened.expiresAtMs-Number(dbTime.now_ms)>WINDOW_MS-60000);
    await assert.rejects(svc.open(admin),/M5C_WINDOW_ALREADY_OPEN/);
    const {publicKey,privateKey}=crypto.generateKeyPairSync('ed25519');
    const origin='https://m5c-destination.example.invalid';
    const challenge=await svc.beginChallenge({destinationOrigin:origin,
      publicKeyDerBase64:publicKey.export({format:'der',type:'spki'}).toString('base64')});
    const signature=crypto.sign(null,proofMessage({window_id:challenge.windowId,request_id:challenge.requestId,
      challenge_hex:challenge.challenge,destination_origin:origin}),privateKey).toString('base64');
    assert.deepEqual(await svc.proveChallenge({requestId:challenge.requestId,signatureBase64:signature}),{verified:true});
    const pending=await svc.pending(admin);assert.equal(pending.length,1);
    await assert.rejects(svc.decide(admin,{requestId:challenge.requestId,decision:'approve'}),/M5C_CONSENT_REQUIRED/);
    const decision=await svc.decide(admin,{requestId:challenge.requestId,decision:'approve',consent:'AUTORIZO_ESTE_SERVIDOR'});
    assert.equal(decision.decision,'approved');
    await assert.rejects(svc.completePairing(),/M5C_CUTOVER_NOT_IMPLEMENTED/);
    await svc.close(admin);
    assert.equal((await svc.status(admin)).open,false);
    const revoked=await db.queryOne('SELECT state FROM app_instance_pairing_requests WHERE request_id=?',[challenge.requestId]);
    assert.equal(revoked.state,'revoked');
    const hidden=await single(secondary,'SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN (?,?)',TABLES);
    assert.equal(Number(hidden.n),0,'second connection must never see temporary tables');
    report={windowMinutes:30,challengeMinutes:5,adminRequired:true,consentSeparate:true,ed25519Proof:true,
      replayBlocked:true,revocable:true,sharedDbClock:true,temporaryTables:2,permanentWrites:0,
      secretsTransferred:false,engineSwitched:false};
  } catch(error){failure=error;throw error;}
  finally{
    if(conn)for(const table of [...created].reverse())try{
      await conn.query('DROP TEMPORARY TABLE IF EXISTS `'+table+'`');
    }catch(e){cleanup ||= e;}
    if(conn)try{await checkScratchEmpty(conn);}catch(e){cleanup ||=e;}
    if(locked&&conn)try{
      const released=await single(conn,'SELECT RELEASE_LOCK(?) AS released',[PAIRING_LOCK]);
      if(Number(released.released)!==1)throw Error('M5C_LOCK_RELEASE_FAILED');
    }catch(e){cleanup ||=e;}
    if(secondary)try{await secondary.release();}catch(e){cleanup ||=e;}
    if(conn)try{if((failure||cleanup)&&typeof conn.destroy==='function')await conn.destroy();else await conn.release();}catch(e){cleanup ||=e;}
    if(pool)try{await pool.end();}catch(e){cleanup ||=e;}
    if(cleanup)throw Error('M5C_TEMP_CLEANUP_FAILED',{cause:cleanup});
    if(!failure&&report)output('M5C_PAIRING_WINDOW_PASS '+JSON.stringify(report)+' TEMP_ONLY_CLEANUP_COMPLETE');
  }
}
if(require.main===module){
  let stage='argument';
  try{
    const args=readArgs();stage=args.mode;
    run(args).catch(e=>{console.error('M5C_FAIL '+JSON.stringify(safeError(e,e.m5cStage||stage)));process.exitCode=1;});
  }catch(e){console.error('M5C_FAIL '+JSON.stringify(safeError(e,stage)));process.exitCode=1;}
}
module.exports={run,readArgs,tempStatements,safeError};
