#!/usr/bin/env node
'use strict';
// M5-D: approved bootstrap envelope proof on synthetic MariaDB SCRATCH data.
// No HTTP endpoints, no real configuration, no .env and NO permanent writes.
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {readArgs:readBaseArgs}=require('./mariadb-m1-integrated-http');
const {createScratchPool}=require('../src/persistence/mariadb/scratchPool');
const {createMariaDbPersistence}=require('../src/persistence/mariadb/adapter');
const {verifySchema,singleLeasePool}=require('./mariadb-e05b-live-smoke');
const {checkScratchEmpty,single}=require('./mariadb-e08c-full-schema-live-rehearsal');
const {createMariaDbInstancePairingService,proofMessage}=require('../src/services/mariadbInstancePairing.service');
const {createMariaDbPairingProvisioningService,buildDestinationClaim,openBootstrapBundle}=require('../src/services/mariadbPairingProvisioning.service');
const {tempStatements}=require('./mariadb-m5c-pairing-live');
const PAIRING=['app_instance_pairing_windows','app_instance_pairing_requests'];
const LOCK='acerttapay:m5d:sealed-bootstrap:temporary:scratch';
function readArgs(args=process.argv.slice(2),env=process.env){
  if(args.length!==1||!['--check','--exercise-temp'].includes(args[0]))throw Error('M5D_USAGE');
  const {config}=readBaseArgs(['--check'],env);
  return {config,mode:args[0]};
}
function safeError(error,stage){
  const data={stage:/^[a-z_]{1,40}$/.test(stage)?stage:'other',code:'M5D_UNEXPECTED_FAILURE'};
  for(let e=error,n=0;e&&n<4;e=e.cause,n++){
    if(/^(?:M5D|M5C|E05B)_[A-Z0-9_]{3,90}$/.test(e?.code||e?.message||''))data.code=String(e.code||e.message);
    if(/^ER_[A-Z0-9_]{3,80}$/.test(e?.code||''))data.driverCode=e.code;
    if(Number.isSafeInteger(e?.errno)&&e.errno>0&&e.errno<65536)data.driverErrno=e.errno;
  }
  return data;
}
async function run({config,mode},{driver=require('mariadb'),output=console.log}={}){
  let pool,conn,secondary,locked=false,created=[],stage='connect',failure,cleanup,report;
  try{
    pool=createScratchPool(config,{driver,largeTransfer:true});
    conn=await pool.getConnection();
    stage='readonly';
    await verifySchema(conn);await checkScratchEmpty(conn);
    const count=await single(conn,`SELECT COUNT(*) AS n FROM information_schema.tables
      WHERE table_schema=DATABASE() AND table_name IN (?,?)`,PAIRING);
    if(Number(count.n)!==0)throw Error('M5D_PERMANENT_PAIRING_TABLE_COLLISION');
    output('M5D_READONLY_PASS '+JSON.stringify({scratchOnly:true,tls:true,permanentTablesEmpty:true,
      pairingTablesPermanent:0,realDataSent:false}));
    if(mode==='--check')return;
    secondary=await pool.getConnection();
    await verifySchema(secondary);await checkScratchEmpty(secondary);
    stage='lock';
    const lock=await single(conn,'SELECT GET_LOCK(?,0) AS acquired',[LOCK]);
    if(Number(lock.acquired)!==1)throw Error('M5D_SCRATCH_LOCK_UNAVAILABLE');
    locked=true;
    stage='temporary_tables';
    for(const sql of tempStatements()){await conn.query(sql);created.push(PAIRING[created.length]);}
    const db=createMariaDbPersistence({pool:singleLeasePool(conn)});
    const pairing=createMariaDbInstancePairingService({persistence:db});
    const syntheticConfig={database:{host:'synthetic-db.example.invalid',port:3315,schema:'acerttapay_shared',
        user:'synthetic_user',password:'TEST_ONLY_NOT_REAL_PASSWORD'},
      session:{mode:'mariadb',signingSecret:'TEST_ONLY_SIGNING_SECRET_NOT_REAL_0123456789'},
      storage:{mode:'shared',sharedReference:'shared://synthetic-cluster/uploads'},
      jobs:{coordination:'mariadb_lock'}};
    const provisioning=createMariaDbPairingProvisioningService({persistence:db,
      configProvider:async()=>syntheticConfig});
    const admin={id:41,role:'admin'};
    const opened=await pairing.open(admin);
    const signer=crypto.generateKeyPairSync('ed25519');
    const receiver=crypto.generateKeyPairSync('x25519');
    const origin='https://synthetic-node2.example.invalid';
    const challenge=await pairing.beginChallenge({destinationOrigin:origin,
      publicKeyDerBase64:signer.publicKey.export({format:'der',type:'spki'}).toString('base64')});
    const proof=crypto.sign(null,proofMessage({request_id:challenge.requestId,
      window_id:challenge.windowId,challenge_hex:challenge.challenge,destination_origin:origin}),signer.privateKey);
    assert.equal((await pairing.proveChallenge({requestId:challenge.requestId,signatureBase64:proof.toString('base64')})).verified,true);
    await pairing.decide(admin,{requestId:challenge.requestId,decision:'approve',consent:'AUTORIZO_ESTE_SERVIDOR'});
    stage='sealed_bundle';
    const claim=buildDestinationClaim({windowId:challenge.windowId,requestId:challenge.requestId,
      destinationOrigin:origin,signingPrivateKey:signer.privateKey,encryptionPublicKey:receiver.publicKey});
    const envelope=await provisioning.issueApprovedBundle(claim);
    const dbClock=await single(conn,'SELECT CAST(FLOOR(UNIX_TIMESTAMP(NOW(6))*1000) AS UNSIGNED) AS now_ms');
    const decoded=openBootstrapBundle({bundle:envelope,encryptionPrivateKey:receiver.privateKey,
      expectedRequestId:challenge.requestId,expectedDestinationOrigin:origin,nowMs:Number(dbClock.now_ms)});
    assert.deepEqual(decoded,syntheticConfig);
    await assert.rejects(provisioning.issueApprovedBundle(claim),/M5D_WINDOW_CLOSED/);
    assert.equal((await pairing.status(admin)).open,false);
    const done=await db.queryOne('SELECT state FROM app_instance_pairing_requests WHERE request_id=?',[challenge.requestId]);
    assert.equal(done.state,'consumed');
    const another=crypto.generateKeyPairSync('x25519');
    assert.throws(()=>openBootstrapBundle({bundle:envelope,encryptionPrivateKey:another.privateKey,
      expectedRequestId:challenge.requestId,expectedDestinationOrigin:origin,nowMs:Number(dbClock.now_ms)}),/M5D_NODE_KEY_MISMATCH/);
    const hidden=await single(secondary,`SELECT COUNT(*) AS n FROM information_schema.tables
      WHERE table_schema=DATABASE() AND table_name IN (?,?)`,PAIRING);
    assert.equal(Number(hidden.n),0);
    report={windowMinutes:30,bundleSeconds:60,adminConsent:true,ed25519Claim:true,
      x25519Encrypted:true,aes256Gcm:true,recipientBound:true,replayBlocked:true,
      approvedRequestConsumed:true,sourceWindowClosed:true,syntheticConfigOnly:true,
      temporaryTables:2,permanentWrites:0,secretsFromEnvironment:false,engineSwitched:false};
  }catch(e){failure=e;throw e;}
  finally{
    if(conn)for(const table of [...created].reverse())try{await conn.query('DROP TEMPORARY TABLE IF EXISTS `'+table+'`');}catch(e){cleanup ||=e;}
    if(conn)try{await checkScratchEmpty(conn);}catch(e){cleanup ||=e;}
    if(locked&&conn)try{
      const result=await single(conn,'SELECT RELEASE_LOCK(?) AS released',[LOCK]);
      if(Number(result.released)!==1)throw Error('M5D_LOCK_RELEASE_FAILED');
    }catch(e){cleanup ||=e;}
    if(secondary)try{await secondary.release();}catch(e){cleanup ||=e;}
    if(conn)try{if((failure||cleanup)&&typeof conn.destroy==='function')await conn.destroy();else await conn.release();}catch(e){cleanup ||=e;}
    if(pool)try{await pool.end();}catch(e){cleanup ||=e;}
    if(cleanup)throw Error('M5D_TEMP_CLEANUP_FAILED',{cause:cleanup});
    if(!failure&&report)output('M5D_SEALED_BOOTSTRAP_PASS '+JSON.stringify(report)+' TEMP_ONLY_CLEANUP_COMPLETE');
  }
}
if(require.main===module){
  try{const args=readArgs();run(args).catch(e=>{
    console.error('M5D_FAIL '+JSON.stringify(safeError(e,'exercise_temp')));process.exitCode=1;
  });}catch(e){console.error('M5D_FAIL '+JSON.stringify(safeError(e,'argument')));process.exitCode=1;}
}
module.exports={run,readArgs,safeError};
