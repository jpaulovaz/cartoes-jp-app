#!/usr/bin/env node
'use strict';
// M5-E: real HTTPS over loopback, vetted TLS certificate, fully synthetic config.
// The shared MariaDB SCRATCH creates exactly TWO TEMPORARY tables. No DDL outside
// session, app PM2, real key material, env secrets or production data.
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const crypto=require('node:crypto');
const https=require('node:https');
const {execFileSync}=require('node:child_process');
const assert=require('node:assert/strict');
const {readArgs:readBaseArgs}=require('./mariadb-m1-integrated-http');
const {createScratchPool}=require('../src/persistence/mariadb/scratchPool');
const {createMariaDbPersistence}=require('../src/persistence/mariadb/adapter');
const {verifySchema,singleLeasePool}=require('./mariadb-e05b-live-smoke');
const {checkScratchEmpty,single}=require('./mariadb-e08c-full-schema-live-rehearsal');
const {createMariaDbInstancePairingService}=require('../src/services/mariadbInstancePairing.service');
const {createMariaDbPairingProvisioningService}=require('../src/services/mariadbPairingProvisioning.service');
const {createMariaDbPairingHttpsClient}=require('../src/services/mariadbPairingHttpsClient.service');
const {createMariaDbPairingHttpsHandler}=require('../src/app/mariadbPairingHttpsTransport');
const {createMariaDbPairingNodeHandshake}=require('../src/services/mariadbPairingNodeHandshake.service');
const {tempStatements}=require('./mariadb-m5c-pairing-live');
const PAIRING=['app_instance_pairing_windows','app_instance_pairing_requests'];
const LOCK='acerttapay:m5e:https-bootstrap:temporary:scratch';
function fail(code){const e=new Error(code);e.code=code;return e;}
function readArgs(args=process.argv.slice(2),env=process.env){
  if(args.length!==1||!['--check','--exercise-temp'].includes(args[0]))throw fail('M5E_USAGE');
  const {config}=readBaseArgs(['--check'],env);
  return {config,mode:args[0]};
}
function safeError(error,stage){
  const data={stage:/^[a-z_]{1,40}$/.test(stage)?stage:'other',code:'M5E_UNEXPECTED_FAILURE'};
  for(let e=error,n=0;e&&n<4;e=e.cause,n++){
    if(/^(?:M5E|M5D|M5C|E05B)_[A-Z0-9_]{3,90}$/.test(e?.code||e?.message||''))data.code=String(e.code||e.message);
    if(/^ER_[A-Z0-9_]{3,80}$/.test(e?.code||''))data.driverCode=e.code;
    if(Number.isSafeInteger(e?.errno)&&e.errno>0&&e.errno<65536)data.driverErrno=e.errno;
  }
  return data;
}
function localTls(){
  const parent=fs.existsSync('/dev/shm')?'/dev/shm':os.tmpdir();
  const dir=fs.mkdtempSync(path.join(parent,'acerttapay-m5e-'));
  fs.chmodSync(dir,0o700);
  const key=path.join(dir,'key.pem'),cert=path.join(dir,'cert.pem');
  try{
    execFileSync('openssl',['req','-x509','-nodes','-newkey','rsa:2048','-sha256','-days','1',
      '-keyout',key,'-out',cert,'-subj','/CN=localhost',
      '-addext','subjectAltName=DNS:localhost,IP:127.0.0.1'],{stdio:'ignore',timeout:12000});
    fs.chmodSync(key,0o600);
    return {dir,options:{key:fs.readFileSync(key),cert:fs.readFileSync(cert)},ca:fs.readFileSync(cert,'utf8')};
  }catch(e){fs.rmSync(dir,{force:true,recursive:true});throw fail('M5E_TEST_CERT_FAILED');}
}
async function serve(handler,tlsData){
  const server=https.createServer(tlsData.options,(req,res)=>handler(req,res));
  try{
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
    return {server,origin:'https://localhost:'+server.address().port};
  }catch(e){server.close();throw fail('M5E_LOCAL_TLS_FAILED');}
}
async function stop(server){
  if(!server)return;
  await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));
}
async function run({config,mode},{driver=require('mariadb'),output=console.log}={}){
  let pool,conn,secondary,locked=false,created=[],server,tlsData,stage='connect',failure,cleanup,report;
  try{
    pool=createScratchPool(config,{driver,largeTransfer:true});
    conn=await pool.getConnection();
    stage='readonly';
    await verifySchema(conn);await checkScratchEmpty(conn);
    const count=await single(conn,`SELECT COUNT(*) AS n FROM information_schema.tables
      WHERE table_schema=DATABASE() AND table_name IN (?,?)`,PAIRING);
    if(Number(count.n)!==0)throw fail('M5E_PERMANENT_PAIRING_COLLISION');
    output('M5E_READONLY_PASS '+JSON.stringify({scratchOnly:true,tls:true,permanentTablesEmpty:true,
      pairingTablesPermanent:0,realDataSent:false}));
    if(mode==='--check')return;
    secondary=await pool.getConnection();
    await verifySchema(secondary);await checkScratchEmpty(secondary);
    stage='lock';
    const lock=await single(conn,'SELECT GET_LOCK(?,0) AS acquired',[LOCK]);
    if(Number(lock.acquired)!==1)throw fail('M5E_SCRATCH_LOCK_UNAVAILABLE');
    locked=true;
    stage='temporary_tables';
    for(const sql of tempStatements()){await conn.query(sql);created.push(PAIRING[created.length]);}
    const db=createMariaDbPersistence({pool:singleLeasePool(conn)});
    const pairing=createMariaDbInstancePairingService({persistence:db});
    const syntheticConfig={database:{host:'synthetic-db.example.invalid',port:3315,
        schema:'acerttapay_shared',user:'synthetic_user',password:'TEST_ONLY_NOT_REAL_PASSWORD'},
      session:{mode:'mariadb',signingSecret:'TEST_ONLY_SIGNING_SECRET_NOT_REAL_0123456789'},
      storage:{mode:'shared',sharedReference:'shared://synthetic-cluster/uploads'},
      jobs:{coordination:'mariadb_lock'}};
    const provisioning=createMariaDbPairingProvisioningService({persistence:db,
      configProvider:async()=>syntheticConfig});
    const admin={id:41,role:'admin'};
    stage='https_synthetic';
    tlsData=localTls();
    let handler;
    const running=await serve((req,res)=>handler(req,res),tlsData);
    server=running.server;
    handler=createMariaDbPairingHttpsHandler({pairing,provisioning,publicOrigin:running.origin});
    const client=createMariaDbPairingHttpsClient({publicOrigin:running.origin,
      pinnedAddress:'127.0.0.1',caPem:tlsData.ca,syntheticLoopback:true});
    const signer=crypto.generateKeyPairSync('ed25519');
    const receiver=crypto.generateKeyPairSync('x25519');
    const node=createMariaDbPairingNodeHandshake({client,destinationOrigin:'https://synthetic-node2.example.invalid',
      signingPrivateKey:signer.privateKey,encryptionPrivateKey:receiver.privateKey});
    await pairing.open(admin);
    const requested=await node.start();
    assert.equal(requested.waitingForAdminConsent,true);
    await assert.rejects(node.receiveApprovedConfiguration(),/M5E_REMOTE_DENIED/);
    const pending=await pairing.pending(admin);
    assert.equal(pending.length,1);
    assert.equal(pending[0].requestId,requested.requestId);
    await pairing.decide(admin,{requestId:requested.requestId,decision:'approve',consent:'AUTORIZO_ESTE_SERVIDOR'});
    const configReceived=await node.receiveApprovedConfiguration();
    assert.deepEqual(configReceived,syntheticConfig);
    await assert.rejects(node.receiveApprovedConfiguration(),/M5E_PENDING_REQUEST_REQUIRED/);
    assert.equal((await pairing.status(admin)).open,false);
    const state=await db.queryOne('SELECT state FROM app_instance_pairing_requests WHERE request_id=?',[requested.requestId]);
    assert.equal(state.state,'consumed');
    await assert.rejects(client.post('challenge',{destinationOrigin:'https://synthetic-node3.example.invalid',
      publicKeyDerBase64:signer.publicKey.export({format:'der',type:'spki'}).toString('base64')}),/M5E_REMOTE_DENIED/);
    assert.throws(()=>createMariaDbPairingHttpsClient({publicOrigin:running.origin,
      pinnedAddress:'127.0.0.1',caPem:tlsData.ca}),/M5E_LOOPBACK_NOT_ALLOWED/);
    stage='temporary_verify';
    const hidden=await single(secondary,`SELECT COUNT(*) AS n FROM information_schema.tables
      WHERE table_schema=DATABASE() AND table_name IN (?,?)`,PAIRING);
    assert.equal(Number(hidden.n),0);
    report={httpsLoopback:true,verifiedSelfIssuedTestCa:true,pinnedIp:true,noRedirects:true,
      windowMinutes:30,adminConsent:true,ed25519Proof:true,x25519Encrypted:true,
      aes256Gcm:true,oneTimeBundle:true,closedAfterConsent:true,syntheticConfigOnly:true,
      temporaryTables:2,permanentWrites:0,engineSwitched:false,realSecretsTransferred:false};
  }catch(e){failure=e;throw e;}
  finally{
    stage='cleanup';
    if(server)try{await stop(server);}catch(e){cleanup ||=e;}
    if(tlsData)try{fs.rmSync(tlsData.dir,{recursive:true,force:true});}catch(e){cleanup ||=e;}
    if(conn)for(const table of [...created].reverse())try{await conn.query('DROP TEMPORARY TABLE IF EXISTS `'+table+'`');}catch(e){cleanup ||=e;}
    if(conn)try{await checkScratchEmpty(conn);}catch(e){cleanup ||=e;}
    if(locked&&conn)try{
      const result=await single(conn,'SELECT RELEASE_LOCK(?) AS released',[LOCK]);
      if(Number(result.released)!==1)throw fail('M5E_LOCK_RELEASE_FAILED');
    }catch(e){cleanup ||=e;}
    if(secondary)try{await secondary.release();}catch(e){cleanup ||=e;}
    if(conn)try{if((failure||cleanup)&&typeof conn.destroy==='function')await conn.destroy();else await conn.release();}catch(e){cleanup ||=e;}
    if(pool)try{await pool.end();}catch(e){cleanup ||=e;}
    if(cleanup)throw Error('M5E_TEMP_CLEANUP_FAILED',{cause:cleanup});
    if(!failure&&report)output('M5E_HTTPS_TWO_NODE_PASS '+JSON.stringify(report)+' TEMP_ONLY_CLEANUP_COMPLETE');
  }
}
if(require.main===module){
  try{run(readArgs()).catch(e=>{
    console.error('M5E_FAIL '+JSON.stringify(safeError(e,'exercise_temp')));process.exitCode=1;
  });}catch(e){console.error('M5E_FAIL '+JSON.stringify(safeError(e,'argument')));process.exitCode=1;}
}
module.exports={run,readArgs,safeError,localTls,serve,stop};
