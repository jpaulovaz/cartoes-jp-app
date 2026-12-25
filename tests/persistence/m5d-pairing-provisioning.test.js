'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const {
  createMariaDbPairingProvisioningService,buildDestinationClaim,openBootstrapBundle,
  validateBootstrapConfig,PROTOCOL,BUNDLE_TTL_MS
}=require('../../src/services/mariadbPairingProvisioning.service');
const NOW=Date.parse('2026-12-24T12:00:00.000Z');
const ORIGIN='https://second.example.test';
const SAMPLE=Object.freeze({database:{host:'db.example.test',port:3315,schema:'acerttapay_shared',user:'app_node',password:'synthetic_password_for_unit_test'},
  session:{mode:'mariadb',signingSecret:'synthetic_session_secret_at_least_32_characters'},
  storage:{mode:'shared',sharedReference:'shared://cluster/uploads'},
  jobs:{coordination:'mariadb_lock'},oauth:{googleClientId:'fake-google-id',googleClientSecret:'fake-google-secret'}});
const ID='a'.repeat(64),WID='b'.repeat(64);
function fixture({state='approved',expires=NOW+120000,clock=NOW,dbEngine='mariadb',config=SAMPLE}={}){
  const signer=crypto.generateKeyPairSync('ed25519');
  const encryption=crypto.generateKeyPairSync('x25519');
  const der=signer.publicKey.export({format:'der',type:'spki'});
  const data={time:clock,window:{singleton_id:1,window_id:WID,opened_by:41,opened_at_ms:NOW-1000,
    expires_at_ms:NOW+1800000,state:'open'},request:{request_id:ID,window_id:WID,destination_origin:ORIGIN,
    public_key_der_b64:der.toString('base64'),key_fingerprint:crypto.createHash('sha256').update(der).digest('hex'),
    challenge_hex:'c'.repeat(64),requested_at_ms:NOW-1000,expires_at_ms:expires,proof_attempts:0,
    state,decided_by:41,decided_at_ms:NOW-1000},statements:[],calls:0,providerCalls:0};
  const db={engine:dbEngine,capabilities:{asyncTransactions:true},
    async queryOne(){throw Error('READ_OUTSIDE_TX');},async queryAll(){throw Error('READ_OUTSIDE_TX');},
    async execute(){throw Error('WRITE_OUTSIDE_TX');},
    async withTransaction(work){
      const w={...data.window},r={...data.request};
      const tx={async queryOne(sql,params=[]){
        if(sql.includes('UNIX_TIMESTAMP(NOW(6))'))return {now_ms:BigInt(data.time)};
        if(sql.includes('FROM app_instance_pairing_windows'))return {...w};
        if(sql.includes('FROM app_instance_pairing_requests'))return params[0]===ID?{...r}:null;
        throw Error('UNEXPECTED_SQL_READ');
      },async execute(sql,params=[]){
        data.statements.push({sql,params});
        if(sql.includes('SET state=\'consumed\'')){
          if(r.state!=='approved'||params[0]!==ID)return {changes:0n};r.state='consumed';return {changes:1n};
        }
        if(sql.includes('SET state=\'closed\'')){
          if(w.state!=='open'||params[0]!==WID)return {changes:0n};w.state='closed';return {changes:1n};
        }
        if(sql.includes('SET state=\'revoked\''))return {changes:0n};
        throw Error('UNEXPECTED_SQL_WRITE');
      }};
      const result=await work(tx);
      data.window=w;data.request=r;data.calls++;
      return result;
    }};
  const svc=createMariaDbPairingProvisioningService({persistence:db,configProvider:()=>{data.providerCalls++;return config;}});
  const claim=buildDestinationClaim({windowId:WID,requestId:ID,destinationOrigin:ORIGIN,
    signingPrivateKey:signer.privateKey,encryptionPublicKey:encryption.publicKey});
  return {svc,claim,data,signer,encryption};
}
function decode(bundle,f){return openBootstrapBundle({bundle,encryptionPrivateKey:f.encryption.privateKey,
  expectedRequestId:ID,expectedDestinationOrigin:ORIGIN,nowMs:NOW+1000});}

test('M5-D: envio criptografado AES-GCM X25519 apenas para nó aprovado',async()=>{
  const f=fixture();const bundle=await f.svc.issueApprovedBundle(f.claim);
  assert.deepEqual(decode(bundle,f),SAMPLE);
  assert.equal(bundle.metadata.protocol,PROTOCOL);
  assert.equal(bundle.metadata.expiresAtMs-NOW,BUNDLE_TTL_MS);
  assert.equal(f.data.request.state,'consumed');assert.equal(f.data.window.state,'closed');
  assert.equal(f.data.providerCalls,1);
  assert.equal(bundle.ciphertext.includes('synthetic_password'),false);
  assert.doesNotMatch(JSON.stringify(bundle),/synthetic_password|fake-google-secret|synthetic_session_secret/);
  assert.doesNotMatch(JSON.stringify(f.data.statements),/synthetic_password|fake-google-secret/);
});
test('M5-D: recibo e janela consumidos; não permite duplicidade nem recuperação automática',async()=>{
  const f=fixture();await f.svc.issueApprovedBundle(f.claim);
  await assert.rejects(f.svc.issueApprovedBundle(f.claim),/M5D_WINDOW_CLOSED/);
  assert.equal(f.data.providerCalls,1);
});
test('M5-D: negado antes de aprovação e após expiração; provedor nem é chamado',async()=>{
  for(const params of [{state:'pending'},{state:'rejected'},{expires:NOW},{clock:NOW+1800000}]){
    const f=fixture(params);
    await assert.rejects(f.svc.issueApprovedBundle(f.claim),/M5D_(REQUEST_NOT_APPROVED|WINDOW_CLOSED)/);
    assert.equal(f.data.providerCalls,0);
  }
});
test('M5-D: prova Ed25519 impede substituição de chave X25519 e assinatura alheia',async()=>{
  const f=fixture();const alt=crypto.generateKeyPairSync('x25519');
  const switched={...f.claim,encryptionPublicKeyDerBase64:alt.publicKey.export({format:'der',type:'spki'}).toString('base64')};
  await assert.rejects(f.svc.issueApprovedBundle(switched),/M5D_NODE_PROOF_INVALID/);
  assert.equal(f.data.providerCalls,0);
  const other=fixture();
  await assert.rejects(f.svc.issueApprovedBundle({...f.claim,signatureBase64:other.claim.signatureBase64}),/M5D_NODE_PROOF_INVALID/);
});
test('M5-D: dados corrompidos não são aceitos nem recuperados com outra chave, origem ou pedido',async()=>{
  const f=fixture();const b=await f.svc.issueApprovedBundle(f.claim);
  const alt=crypto.generateKeyPairSync('x25519');
  assert.throws(()=>openBootstrapBundle({bundle:b,encryptionPrivateKey:alt.privateKey,
    expectedRequestId:ID,expectedDestinationOrigin:ORIGIN,nowMs:NOW}),/M5D_NODE_KEY_MISMATCH/);
  assert.throws(()=>openBootstrapBundle({bundle:b,encryptionPrivateKey:f.encryption.privateKey,
    expectedRequestId:'d'.repeat(64),expectedDestinationOrigin:ORIGIN,nowMs:NOW}),/M5D_ENVELOPE_MISMATCH/);
  assert.throws(()=>openBootstrapBundle({bundle:b,encryptionPrivateKey:f.encryption.privateKey,
    expectedRequestId:ID,expectedDestinationOrigin:'https://other.example.test',nowMs:NOW}),/M5D_ENVELOPE_MISMATCH/);
  const corrupted=Buffer.from(b.ciphertext,'base64');corrupted[0]^=1;
  const altered={...b,ciphertext:corrupted.toString('base64')};
  assert.throws(()=>decode(altered,f),/M5D_ENVELOPE_AUTH_FAILED/);
  const changed={...b,metadata:{...b.metadata,issuedAtMs:NOW+100}};
  assert.throws(()=>decode(changed,f),/M5D_ENVELOPE_AUTH_FAILED/);
});
test('M5-D: bundle expira mesmo se servidor novo tentar reutilizá-lo',async()=>{
  const f=fixture();const b=await f.svc.issueApprovedBundle(f.claim);
  assert.throws(()=>openBootstrapBundle({bundle:b,encryptionPrivateKey:f.encryption.privateKey,
    expectedRequestId:ID,expectedDestinationOrigin:ORIGIN,nowMs:NOW+BUNDLE_TTL_MS+1}),/M5D_ENVELOPE_EXPIRED/);
});
test('M5-D: valida somente configuração estrita para banco compartilhado, storage e jobs',async()=>{
  for(const config of [
    {...SAMPLE,appRoot:'/opt/cartoes-jp-app'},
    {...SAMPLE,database:{...SAMPLE.database,port:0}},
    {...SAMPLE,session:{mode:'sqlite',signingSecret:SAMPLE.session.signingSecret}},
    {...SAMPLE,storage:{mode:'local',sharedReference:'shared://cluster/uploads'}},
    {...SAMPLE,jobs:{coordination:'local_timer'}},
    {...SAMPLE,database:{...SAMPLE.database,sslMode:'disable'}},
    {...SAMPLE,oauth:{...SAMPLE.oauth,callbackUrl:'https://wrong.example.test'}},
  ]) assert.throws(()=>validateBootstrapConfig(config),/M5D_/);
  assert.ok(validateBootstrapConfig(SAMPLE).byteLength>0);
});
test('M5-D: invalidez do provedor não consome autorização ou escreve estado',async()=>{
  const f=fixture({config:{...SAMPLE,storage:{mode:'local',sharedReference:'shared://cluster/uploads'}}});
  await assert.rejects(f.svc.issueApprovedBundle(f.claim),/M5D_STORAGE_NOT_SHARED/);
  assert.equal(f.data.window.state,'open');assert.equal(f.data.request.state,'approved');
  assert.equal(f.data.statements.length,0);
});
test('M5-D: somente MariaDB transacional, sem rede, .env, HTTP ou segredo de logs',()=>{
  const p=require('../../src/services/mariadbPairingProvisioning.service');
  const db={engine:'sqlite',queryOne(){},queryAll(){},execute(){},capabilities:{asyncTransactions:true},withTransaction(){}};
  assert.throws(()=>p.createMariaDbPairingProvisioningService({persistence:db,configProvider:()=>SAMPLE}),/M5D_MARIADB_ONLY/);
  const file=fs.readFileSync(path.join(__dirname,'../../src/services/mariadbPairingProvisioning.service.js'),'utf8');
  assert.doesNotMatch(file,/\bfetch\(|https\.request\(|axios\(|process\.env|require\(['"]dotenv|console\.log|writeFileSync|CREATE USER|GRANT /);
  const app=fs.readFileSync(path.join(__dirname,'../../src/app/mariadbOperationalApp.js'),'utf8');
  assert.doesNotMatch(app,/mariadbPairingProvisioning/);
});
