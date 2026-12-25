'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const https=require('node:https');
const {createMariaDbPairingHttpsClient}=require('../../src/services/mariadbPairingHttpsClient.service');
const {createMariaDbPairingHttpsHandler,PATH}=require('../../src/app/mariadbPairingHttpsTransport');
const {createMariaDbPairingNodeHandshake}=require('../../src/services/mariadbPairingNodeHandshake.service');
const {proofMessage}=require('../../src/services/mariadbInstancePairing.service');
const {localTls,serve,stop}=require('../../scripts/mariadb-m5e-https-live');
const {createMariaDbOperationalApp}=require('../../src/app/mariadbOperationalApp');
const DST='https://second.example.invalid';
const ID='a'.repeat(64),WID='b'.repeat(64),CHALLENGE='c'.repeat(64);
function fixture(){
  let approved=false,proofOK=false,deliveries=0,issued=0;
  const pairing={async beginChallenge(payload){assert.equal(payload.destinationOrigin,DST);issued++;
      return {requestId:ID,windowId:WID,challenge:CHALLENGE,expiresAtMs:1800000000000};},
    async proveChallenge({requestId,signatureBase64}){
      assert.equal(requestId,ID);
      const message=proofMessage({window_id:WID,request_id:ID,challenge_hex:CHALLENGE,destination_origin:DST});
      proofOK=crypto.verify(null,message,signerPublic,Buffer.from(signatureBase64,'base64'));
      return {verified:proofOK};
    }};
  let signerPublic;
  const provisioning={async issueApprovedBundle(claim){
    if(!approved||!proofOK)throw Error('M5D_REQUEST_NOT_APPROVED');
    assert.equal(claim.requestId,ID);
    if(deliveries++)throw Error('M5D_WINDOW_CLOSED');
    return {testOnly:true};
  }};
  return {pairing,provisioning,approve:()=>{approved=true;},signer:key=>{signerPublic=key;},stats:()=>({issued,deliveries})};
}
async function withServer(f,fn){
  const tlsData=localTls();let server;
  try{
    let handler;
    const running=await serve((req,res)=>handler(req,res),tlsData);server=running.server;
    handler=createMariaDbPairingHttpsHandler({pairing:f.pairing,provisioning:f.provisioning,publicOrigin:running.origin});
    const client=createMariaDbPairingHttpsClient({publicOrigin:running.origin,
      pinnedAddress:'127.0.0.1',caPem:tlsData.ca,syntheticLoopback:true});
    return await fn({client,origin:running.origin,ca:tlsData.ca});
  }finally{if(server)await stop(server);require('node:fs').rmSync(tlsData.dir,{recursive:true,force:true});}
}
test('M5-E: HTTPS real, desafio Ed25519, consentimento e consumo unico sem cookies',async()=>{
  const f=fixture(),sign=crypto.generateKeyPairSync('ed25519');f.signer(sign.publicKey);
  await withServer(f,async({client})=>{
    const response=await client.post('challenge',{destinationOrigin:DST,
      publicKeyDerBase64:sign.publicKey.export({format:'der',type:'spki'}).toString('base64')});
    assert.equal(response.requestId,ID);
    const signature=crypto.sign(null,proofMessage({window_id:WID,request_id:ID,challenge_hex:CHALLENGE,destination_origin:DST}),sign.privateKey);
    assert.equal((await client.post('proof',{requestId:ID,signatureBase64:signature.toString('base64')})).verified,true);
    await assert.rejects(client.post('bundle',{requestId:ID,encryptionPublicKeyDerBase64:'x',signatureBase64:'x'}),/M5E_REMOTE_DENIED/);
    f.approve();
    const bundle=await client.post('bundle',{requestId:ID,encryptionPublicKeyDerBase64:'x',signatureBase64:'x'});
    assert.deepEqual(bundle,{testOnly:true});
    await assert.rejects(client.post('bundle',{requestId:ID,encryptionPublicKeyDerBase64:'x',signatureBase64:'x'}),/M5E_REMOTE_DENIED/);
    assert.deepEqual(f.stats(),{issued:1,deliveries:2});
  });
});
test('M5-E: transporte rejeita JSON inesperado, tamanho excessivo e metodo errado',async()=>{
  const f=fixture();
  await withServer(f,async({client,origin,ca})=>{
    await assert.rejects(client.post('challenge',{destinationOrigin:DST,publicKeyDerBase64:'a',admin:true}),/M5E_REMOTE_DENIED/);
    await assert.rejects(client.post('challenge',{destinationOrigin:'a'.repeat(9000),publicKeyDerBase64:'x'}),/M5E_BODY_TOO_LARGE/);
    const status=await new Promise((resolve,reject)=>{
      const url=new URL(origin);
      const request=https.request({hostname:'localhost',port:url.port,method:'GET',path:PATH+'challenge',
        ca,rejectUnauthorized:true,headers:{Host:url.host}},res=>{res.resume();res.once('end',()=>resolve(res.statusCode));});
      request.once('error',reject);request.end();
    });
    assert.equal(status,405);
  });
});
test('M5-E: CA, IP e origem sao fixados; nao permite loopback por engano',async()=>{
  assert.throws(()=>createMariaDbPairingHttpsClient({publicOrigin:'https://localhost:443',
    pinnedAddress:'127.0.0.1',caPem:'-----BEGIN CERTIFICATE-----\nFAKE\n-----END CERTIFICATE-----'}),/M5E_LOOPBACK_NOT_ALLOWED/);
  assert.throws(()=>createMariaDbPairingHttpsClient({publicOrigin:'http://evil.example',
    pinnedAddress:'203.0.113.5',caPem:'fake'}),/M5C_ORIGIN_INVALID/);
  const f=fixture();
  await withServer(f,async({origin,ca})=>{
    const client=createMariaDbPairingHttpsClient({publicOrigin:origin,pinnedAddress:'127.0.0.2',
      caPem:ca,syntheticLoopback:true,timeoutMs:1000});
    await assert.rejects(client.post('challenge',{destinationOrigin:DST,publicKeyDerBase64:'x'}),/M5E_TLS_OR_NETWORK_FAILED/);
  });
});
test('M5-E: orquestrador novo no exige sessao nem permite conclusao sem pedido',async()=>{
  const sign=crypto.generateKeyPairSync('ed25519'),enc=crypto.generateKeyPairSync('x25519');
  const client={post:async(action)=>{
    if(action==='challenge')return {requestId:ID,windowId:WID,challenge:CHALLENGE};
    if(action==='proof')return {verified:true};
    throw Error('M5E_REMOTE_DENIED');
  }};
  const node=createMariaDbPairingNodeHandshake({client,destinationOrigin:DST,
    signingPrivateKey:sign.privateKey,encryptionPrivateKey:enc.privateKey});
  await assert.rejects(node.receiveApprovedConfiguration(),/M5E_PENDING_REQUEST_REQUIRED/);
  const requested=await node.start();assert.equal(requested.waitingForAdminConsent,true);
  await assert.rejects(node.start(),/M5E_ALREADY_REQUESTED/);
  await assert.rejects(node.receiveApprovedConfiguration(),/M5E_REMOTE_DENIED/);
});
test('M5-E: o endpoint nao existe no runtime SQLite ou no modo sintetico',()=>{
  const fake={engine:'mariadb',capabilities:{asyncTransactions:true},queryOne:async()=>null,
    queryAll:async()=>[],execute:async()=>({changes:1n}),withTransaction:async fn=>fn({})};
  assert.throws(()=>createMariaDbOperationalApp({persistence:fake,sessionSecret:'a'.repeat(80),
    testIdentity:{enabled:true,allowedIds:[41,42],token:'b'.repeat(50)},pairingTransportEnabled:true}),
    /M5E_PAIRING_TRANSPORT_REQUIRES_HTTPS_ADMIN_AND_PROVIDER/);
  assert.throws(()=>createMariaDbOperationalApp({persistence:fake,sessionSecret:'a'.repeat(80),
    testIdentity:{enabled:true,allowedIds:[41,42],token:'b'.repeat(50)},pairingAdminEnabled:true,
    pairingTransportEnabled:true,pairingConfigProvider:()=>({})}),/M5C_PAIRING_PUBLIC_HTTPS_OAUTH_REQUIRED/);
});
test('M5-E: opt-in HTTPS/OAuth MariaDB controla montagem de rota publica sem cookies',()=>{
  const app={registered:[],disable(){return this;},set(){return this;},
    use(...a){this.registered.push(a);return this;},get(){return this;},post(){return this;}};
  const express=()=>app;
  express.urlencoded=()=>()=>{};express.json=()=>()=>{};express.static=()=>()=>{};
  express.Router=()=>({get(){},post(){}});
  const sessionModule=()=>()=>{};
  sessionModule.Store=class {};
  class Passport{serializeUser(){}deserializeUser(){}initialize(){return()=>{};}session(){return()=>{};}
    use(){}authenticate(){return()=>{};}}
  const f={engine:'mariadb',capabilities:{asyncTransactions:true},queryOne:async()=>null,queryAll:async()=>[],
    execute:async()=>({changes:1n}),withTransaction:async cb=>cb({})};
  const injection={express,sessionModule,Passport,GoogleStrategy:class {},
    auth:{findActiveUser:async()=>null,authenticateGoogle:async()=>null},
    sessions:{read:async()=>null,write:async()=>{},touch:async()=>{},destroy:async()=>{}},
    cards:{},finance:{},purchases:{},overview:{},
    sharing:Object.fromEntries(['syncOne','syncInstallments','decideDuplicate','contest','respondContest'].map(k=>[k,async()=>{}])),
    sharingView:Object.fromEntries(['eligible','outgoing','incoming','events'].map(k=>[k,async()=>[]])),
    pluggy:Object.fromEntries(['items','item','accounts','transactions','bills','bankAccounts','bankTransactions','runs','dueCandidates','webhookEvents'].map(k=>[k,async()=>[]])),
    pairing:{beginChallenge:async()=>({}),proveChallenge:async()=>({}),status:async()=>({}),open:async()=>({}),
      close:async()=>({}),pending:async()=>[],decide:async()=>({})},
    provisioning:{issueApprovedBundle:async()=>({testOnly:true})}};
  const opts={persistence:f,sessionSecret:'z'.repeat(80),oauth:{clientID:'fake-id',clientSecret:'fake-secret',
    callbackURL:'https://pay.example.test/auth/google/callback'},publicOrigin:'https://pay.example.test',
    injected:injection,pairingAdminEnabled:true};
  createMariaDbOperationalApp(opts);
  assert.equal(app.registered.some(r=>r[0]==='/internal/pairing/v1'),false);
  app.registered.length=0;
  createMariaDbOperationalApp({...opts,pairingTransportEnabled:true,pairingConfigProvider:()=>({})});
  const route=app.registered.find(r=>r[0]==='/internal/pairing/v1');
  assert.equal(typeof route?.[1],'function');
  assert.equal(route[1].constructor.name,'AsyncFunction');
});
