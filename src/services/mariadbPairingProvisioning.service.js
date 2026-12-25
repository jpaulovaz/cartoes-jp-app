'use strict';
// M5-D: one-use, encrypted server-to-server bootstrap primitive. Never mounted
// on an HTTP route and never reads .env. A future HTTPS connector must verify
// TLS identity, DNS/IP pinning and operator consent before calling this module.
const crypto = require('node:crypto');
const {assertPersistenceContract} = require('../persistence/contracts');
const {requireAsyncTransactionSupport} = require('../persistence/transactionPolicy');
const {originUrl,ed25519Key} = require('./mariadbInstancePairing.service');

const WINDOW_TABLE='app_instance_pairing_windows';
const REQUEST_TABLE='app_instance_pairing_requests';
const WCOLS='singleton_id,window_id,opened_by,opened_at_ms,expires_at_ms,state';
const RCOLS='request_id,window_id,destination_origin,public_key_der_b64,key_fingerprint,challenge_hex,requested_at_ms,expires_at_ms,proof_attempts,state,decided_by,decided_at_ms';
const PROTOCOL='ACERTTAPAY-M5D-BOOTSTRAP-V1';
const MAX_CONFIG_BYTES=32768;
const BUNDLE_TTL_MS=60000;
function fail(code){const e=new Error(code);e.code=code;return e;}
function hex64(value){if(typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value))throw fail('M5D_ID_INVALID');return value;}
function safeTime(value){
  const text=String(value??'');
  if(!/^\d{1,16}$/.test(text)||!Number.isSafeInteger(Number(text)))throw fail('M5D_TIME_INVALID');
  return Number(text);
}
function base64(buffer){return buffer.toString('base64');}
function strictBase64(encoded,max=256,min=40){
  if(typeof encoded!=='string'||encoded.length<min||encoded.length>max||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))throw fail('M5D_KEY_INVALID');
  const raw=Buffer.from(encoded,'base64');
  if(base64(raw)!==encoded)throw fail('M5D_KEY_INVALID');
  return raw;
}
function x25519Public(encoded){
  const der=strictBase64(encoded,128);
  let key;
  try{key=crypto.createPublicKey({key:der,format:'der',type:'spki'});}catch{throw fail('M5D_KEY_INVALID');}
  if(key.asymmetricKeyType!=='x25519')throw fail('M5D_KEY_INVALID');
  return key;
}
function requireFields(input,required,optional=[],code='M5D_CONFIG_INVALID'){
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.getPrototypeOf(input)!==Object.prototype)throw fail(code);
  const fields=Object.keys(input);
  if(required.some(k=>!Object.hasOwn(input,k))||fields.some(k=>!required.includes(k)&&!optional.includes(k)))throw fail(code);
  return input;
}
function textField(value,max=512){if(typeof value!=='string'||!value.length||value.length>max||/\0/.test(value))throw fail('M5D_CONFIG_INVALID');return value;}
function validateBootstrapConfig(config){
  requireFields(config,['database','session','storage','jobs'],['oauth','pluggy']);
  const db=requireFields(config.database,['host','port','schema','user','password'],['tlsCaPem']);
  if(!/^[a-zA-Z0-9_.:-]{1,255}$/.test(textField(db.host))||
     !Number.isInteger(db.port)||db.port<1||db.port>65535||
     !/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(textField(db.schema))||
     !/^[a-zA-Z0-9_@.%-]{1,128}$/.test(textField(db.user)))throw fail('M5D_CONFIG_INVALID');
  textField(db.password,1024);
  if(db.tlsCaPem!==undefined && (!/^-----BEGIN CERTIFICATE-----[\s\S]+-----END CERTIFICATE-----\s*$/.test(db.tlsCaPem)||db.tlsCaPem.length>16000))throw fail('M5D_CONFIG_INVALID');
  const session=requireFields(config.session,['mode','signingSecret']);
  if(session.mode!=='mariadb'||textField(session.signingSecret,1024).length<32)throw fail('M5D_CONFIG_INVALID');
  const storage=requireFields(config.storage,['mode','sharedReference']);
  if(storage.mode!=='shared'||!/^shared:\/\/[a-zA-Z0-9._/-]{3,300}$/.test(storage.sharedReference))throw fail('M5D_STORAGE_NOT_SHARED');
  const jobs=requireFields(config.jobs,['coordination']);
  if(jobs.coordination!=='mariadb_lock')throw fail('M5D_JOBS_NOT_COORDINATED');
  if(config.oauth!==undefined){
    const oauth=requireFields(config.oauth,['googleClientId','googleClientSecret']);
    textField(oauth.googleClientId,500);textField(oauth.googleClientSecret,512);
  }
  if(config.pluggy!==undefined){
    const pluggy=requireFields(config.pluggy,['clientId','clientSecret']);
    textField(pluggy.clientId,512);textField(pluggy.clientSecret,512);
  }
  const encoded=Buffer.from(JSON.stringify(config),'utf8');
  if(encoded.length>MAX_CONFIG_BYTES)throw fail('M5D_CONFIG_TOO_LARGE');
  // Deliberately no node-specific URL, SSL key, database engine or complete .env.
  return encoded;
}
function claimMessage({windowId,requestId,destinationOrigin,encryptionPublicKeyDerBase64}){
  return Buffer.from([PROTOCOL,'CLAIM',hex64(windowId),hex64(requestId),originUrl(destinationOrigin),
    base64(x25519Public(encryptionPublicKeyDerBase64).export({format:'der',type:'spki'}))].join('\n')+'\n','utf8');
}
function buildDestinationClaim({windowId,requestId,destinationOrigin,signingPrivateKey,encryptionPublicKey}){
  if(!signingPrivateKey||signingPrivateKey.asymmetricKeyType!=='ed25519')throw fail('M5D_SIGNING_KEY_INVALID');
  if(!encryptionPublicKey||encryptionPublicKey.asymmetricKeyType!=='x25519')throw fail('M5D_KEY_INVALID');
  const encryptionPublicKeyDerBase64=base64(encryptionPublicKey.export({format:'der',type:'spki'}));
  return Object.freeze({requestId:hex64(requestId),encryptionPublicKeyDerBase64,
    signatureBase64:base64(crypto.sign(null,claimMessage({windowId,requestId,destinationOrigin,encryptionPublicKeyDerBase64}),signingPrivateKey))});
}
function bundleMetadata(row,claim,issuedAtMs,expiresAtMs,serverEphemeralKeyDerBase64){
  return {version:1,protocol:PROTOCOL,windowId:hex64(row.window_id),requestId:hex64(row.request_id),
    destinationOrigin:originUrl(row.destination_origin),keyFingerprint:hex64(row.key_fingerprint),
    encryptionPublicKeyDerBase64:claim.encryptionPublicKeyDerBase64,
    serverEphemeralKeyDerBase64,issuedAtMs,expiresAtMs};
}
function aad(meta){return Buffer.from(JSON.stringify(meta),'utf8');}
function symmetricKey(shared,meta){
  return crypto.hkdfSync('sha256',shared,Buffer.from(hex64(meta.requestId),'hex'),
    Buffer.from(PROTOCOL+'\n'+hex64(meta.windowId)+'\n'+originUrl(meta.destinationOrigin),'utf8'),32);
}
function seal(configBuffer,row,claim,issuedAtMs,expiresAtMs,randomBytes){
  const recipient=x25519Public(claim.encryptionPublicKeyDerBase64);
  const ephemeral=crypto.generateKeyPairSync('x25519');
  const metadata=bundleMetadata(row,claim,issuedAtMs,expiresAtMs,
    base64(ephemeral.publicKey.export({format:'der',type:'spki'})));
  const secret=crypto.diffieHellman({privateKey:ephemeral.privateKey,publicKey:recipient});
  const key=symmetricKey(secret,metadata);
  const iv=randomBytes(12);
  if(!Buffer.isBuffer(iv)||iv.length!==12)throw fail('M5D_NONCE_INVALID');
  const cipher=crypto.createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(aad(metadata));
  const encrypted=Buffer.concat([cipher.update(configBuffer),cipher.final()]);
  return Object.freeze({metadata,iv:base64(iv),ciphertext:base64(encrypted),tag:base64(cipher.getAuthTag())});
}
function openBootstrapBundle({bundle,encryptionPrivateKey,expectedRequestId,expectedDestinationOrigin,nowMs=Date.now()}){
  if(!encryptionPrivateKey||encryptionPrivateKey.asymmetricKeyType!=='x25519')throw fail('M5D_KEY_INVALID');
  const meta=bundle?.metadata;
  requireFields(meta,['version','protocol','windowId','requestId','destinationOrigin','keyFingerprint',
    'encryptionPublicKeyDerBase64','serverEphemeralKeyDerBase64','issuedAtMs','expiresAtMs'],[],'M5D_ENVELOPE_INVALID');
  if(meta.version!==1||meta.protocol!==PROTOCOL||hex64(meta.requestId)!==hex64(expectedRequestId)||
     originUrl(meta.destinationOrigin)!==originUrl(expectedDestinationOrigin))throw fail('M5D_ENVELOPE_MISMATCH');
  if(!Number.isSafeInteger(nowMs)||nowMs<0||safeTime(meta.expiresAtMs)-safeTime(meta.issuedAtMs)>BUNDLE_TTL_MS||
    nowMs>safeTime(meta.expiresAtMs)||nowMs+30000<safeTime(meta.issuedAtMs))throw fail('M5D_ENVELOPE_EXPIRED');
  const local=crypto.createPublicKey(encryptionPrivateKey).export({format:'der',type:'spki'});
  if(base64(local)!==meta.encryptionPublicKeyDerBase64)throw fail('M5D_NODE_KEY_MISMATCH');
  const serverKey=x25519Public(meta.serverEphemeralKeyDerBase64);
  const iv=strictBase64(bundle.iv,32,16),tag=strictBase64(bundle.tag,32,24),ciphertext=strictBase64(bundle.ciphertext,65536);
  if(iv.length!==12||tag.length!==16||ciphertext.length>MAX_CONFIG_BYTES+16)throw fail('M5D_ENVELOPE_INVALID');
  const shared=crypto.diffieHellman({privateKey:encryptionPrivateKey,publicKey:serverKey});
  const key=symmetricKey(shared,meta);
  try{
    const decipher=crypto.createDecipheriv('aes-256-gcm',key,iv);
    decipher.setAAD(aad(meta));decipher.setAuthTag(tag);
    const decoded=Buffer.concat([decipher.update(ciphertext),decipher.final()]);
    const parsed=JSON.parse(decoded.toString('utf8'));
    validateBootstrapConfig(parsed);
    return parsed;
  }catch{throw fail('M5D_ENVELOPE_AUTH_FAILED');}
}
function affected(result){if(Number(result?.changes)!==1)throw fail('M5D_WRITE_UNCONFIRMED');}
function createMariaDbPairingProvisioningService({persistence,configProvider,randomBytes=crypto.randomBytes}={}){
  const db=assertPersistenceContract(persistence);
  if(db.engine!=='mariadb')throw fail('M5D_MARIADB_ONLY');
  requireAsyncTransactionSupport(db);
  if(typeof configProvider!=='function'||typeof randomBytes!=='function')throw fail('M5D_DEPENDENCIES_REQUIRED');
  return Object.freeze({
    async issueApprovedBundle({requestId,encryptionPublicKeyDerBase64,signatureBase64}={}){
      hex64(requestId);
      const encryptionKey=x25519Public(encryptionPublicKeyDerBase64);
      const canonicalKey=base64(encryptionKey.export({format:'der',type:'spki'}));
      if(typeof signatureBase64!=='string'||!/^[A-Za-z0-9+/]{84,100}={0,2}$/.test(signatureBase64))throw fail('M5D_SIGNATURE_INVALID');
      const signature=strictBase64(signatureBase64,100);
      if(signature.length!==64)throw fail('M5D_SIGNATURE_INVALID');
      return db.withTransaction(async tx=>{
        const clock=await tx.queryOne('SELECT CAST(FLOOR(UNIX_TIMESTAMP(NOW(6))*1000) AS UNSIGNED) AS now_ms');
        const now=safeTime(clock?.now_ms);
        const window=await tx.queryOne(`SELECT ${WCOLS} FROM ${WINDOW_TABLE} WHERE singleton_id=1 FOR UPDATE`);
        if(!window||window.state!=='open'||safeTime(window.expires_at_ms)<=now)throw fail('M5D_WINDOW_CLOSED');
        const row=await tx.queryOne(`SELECT ${RCOLS} FROM ${REQUEST_TABLE} WHERE request_id=? FOR UPDATE`,[requestId]);
        if(!row||row.window_id!==window.window_id||row.state!=='approved'||safeTime(row.expires_at_ms)<=now||
           row.decided_by===null||row.decided_at_ms===null)throw fail('M5D_REQUEST_NOT_APPROVED');
        const key=ed25519Key(row.public_key_der_b64);
        if(key.fingerprint!==row.key_fingerprint)throw fail('M5D_SIGNER_MISMATCH');
        const claim={requestId,encryptionPublicKeyDerBase64:canonicalKey};
        if(!crypto.verify(null,claimMessage({windowId:row.window_id,requestId,
          destinationOrigin:row.destination_origin,encryptionPublicKeyDerBase64:canonicalKey}),key.key,signature))
          throw fail('M5D_NODE_PROOF_INVALID');
        // Only an explicit trusted server provider can supply a minimal, vetted
        // configuration. No SQL, environment or user-controlled JSON defaults.
        const config=await configProvider();
        const payload=validateBootstrapConfig(config);
        const expiresAtMs=Math.min(now+BUNDLE_TTL_MS,safeTime(window.expires_at_ms),safeTime(row.expires_at_ms));
        if(expiresAtMs<=now)throw fail('M5D_REQUEST_EXPIRED');
        const bundle=seal(payload,row,claim,now,expiresAtMs,randomBytes);
        affected(await tx.execute(`UPDATE ${REQUEST_TABLE} SET state='consumed' WHERE request_id=? AND state='approved'`,[requestId]));
        affected(await tx.execute(`UPDATE ${WINDOW_TABLE} SET state='closed' WHERE singleton_id=1 AND window_id=? AND state='open'`,[row.window_id]));
        await tx.execute(`UPDATE ${REQUEST_TABLE} SET state='revoked' WHERE window_id=? AND state IN ('challenge','pending','approved')`,[row.window_id]);
        return bundle;
      });
    }
  });
}
module.exports={createMariaDbPairingProvisioningService,buildDestinationClaim,openBootstrapBundle,
  validateBootstrapConfig,claimMessage,PROTOCOL,BUNDLE_TTL_MS};
