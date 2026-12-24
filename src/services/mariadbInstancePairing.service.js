'use strict';
// M5-C: durable MariaDB-only pairing authorizations. No external I/O, no
// secrets transfer and no installation/engine activation in this module.
const crypto = require('node:crypto');
const { assertPersistenceContract } = require('../persistence/contracts');
const { requireAsyncTransactionSupport } = require('../persistence/transactionPolicy');
const WINDOW_MS = 30 * 60 * 1000;
const CHALLENGE_MS = 5 * 60 * 1000;
const MAX_REQUESTS = 3;
const MAX_PROOFS = 3;
const WINDOWS = 'app_instance_pairing_windows';
const REQUESTS = 'app_instance_pairing_requests';
const WINDOW_COLUMNS = 'singleton_id,window_id,opened_by,opened_at_ms,expires_at_ms,state';
const REQUEST_COLUMNS = 'request_id,window_id,destination_origin,public_key_der_b64,key_fingerprint,challenge_hex,requested_at_ms,expires_at_ms,proof_attempts,state,decided_by,decided_at_ms';
function err(code) { const e = new Error(code); e.code = code; return e; }
function safeId(raw) {
  const text = typeof raw === 'bigint' ? raw.toString() : String(raw ?? '');
  if (!/^[1-9]\d{0,15}$/.test(text) || BigInt(text) > BigInt(Number.MAX_SAFE_INTEGER)) throw err('M5C_USER_ID_INVALID');
  return Number(text);
}
function admin(actor) {
  if (!actor || actor.role !== 'admin') throw err('M5C_ADMIN_REQUIRED');
  return safeId(actor.id);
}
function timestamp(value) {
  const text = String(value ?? '');
  if (!/^[0-9]{1,16}$/.test(text) || !Number.isSafeInteger(Number(text))) throw err('M5C_CLOCK_INVALID');
  return Number(text);
}
function idHex(value) {
  if (typeof value !== 'string' || !/^[0-9a-f]{64}$/.test(value)) throw err('M5C_ID_INVALID');
  return value;
}
function hexRandom(randomBytes) {
  const bytes = randomBytes(32);
  if (!Buffer.isBuffer(bytes) || bytes.length !== 32) throw err('M5C_RANDOM_INVALID');
  return bytes.toString('hex');
}
function originUrl(value) {
  if (typeof value !== 'string' || value.length > 255 || value.trim() !== value) throw err('M5C_ORIGIN_INVALID');
  let parsed;
  try { parsed = new URL(value); } catch { throw err('M5C_ORIGIN_INVALID'); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.search || parsed.hash ||
      parsed.pathname !== '/' || !parsed.hostname || !parsed.host || parsed.origin.length > 255 ||
      /[\s\\]/.test(value)) throw err('M5C_ORIGIN_INVALID');
  // No remote fetch is performed here; the later node connector MUST protect
  // against DNS rebinding/SSRF and validate certificates before using a URL.
  return parsed.origin;
}
function ed25519Key(encoded) {
  if (typeof encoded !== 'string' || !/^[A-Za-z0-9+/]{55,160}={0,2}$/.test(encoded))
    throw err('M5C_PUBLIC_KEY_INVALID');
  const der = Buffer.from(encoded, 'base64');
  if (der.toString('base64') !== encoded || der.length > 128) throw err('M5C_PUBLIC_KEY_INVALID');
  let key;
  try { key = crypto.createPublicKey({key:der,format:'der',type:'spki'}); }
  catch { throw err('M5C_PUBLIC_KEY_INVALID'); }
  if (key.asymmetricKeyType !== 'ed25519') throw err('M5C_PUBLIC_KEY_INVALID');
  return {key, encoded, fingerprint:crypto.createHash('sha256').update(der).digest('hex')};
}
function proofMessage(row) {
  return Buffer.from(['ACERTTAPAY-PAIR-V1',idHex(row.window_id),idHex(row.request_id),
    originUrl(row.destination_origin),idHex(row.challenge_hex)].join('\n')+'\n','utf8');
}
function numberAffected(result) {
  const n = Number(result?.changes);
  if (n !== 1) throw err('M5C_WRITE_UNCONFIRMED');
}
async function dbNow(db) {
  // The shared MariaDB clock, not the clocks of individual nodes, determines
  // expiration. Permissions expire even if no browser or cron is running.
  const row = await db.queryOne('SELECT CAST(FLOOR(UNIX_TIMESTAMP(NOW(6))*1000) AS UNSIGNED) AS now_ms');
  return timestamp(row?.now_ms);
}
function statusView(row,now) {
  const open = !!row && row.state === 'open' && timestamp(row.expires_at_ms)>now;
  return Object.freeze({open,expiresAtMs:open?timestamp(row.expires_at_ms):null});
}
function createMariaDbInstancePairingService({persistence,randomBytes=crypto.randomBytes}={}) {
  const db = assertPersistenceContract(persistence);
  if (db.engine !== 'mariadb') throw err('M5C_MARIADB_ONLY');
  requireAsyncTransactionSupport(db);
  if (typeof randomBytes !== 'function') throw err('M5C_RANDOM_REQUIRED');
  return Object.freeze({
    async status(actor) {
      admin(actor);
      const now=await dbNow(db);
      return statusView(await db.queryOne(`SELECT ${WINDOW_COLUMNS} FROM ${WINDOWS} WHERE singleton_id=1`),now);
    },
    async open(actor) {
      const uid=admin(actor);
      return db.withTransaction(async tx=>{
        const now=await dbNow(tx);
        const current=await tx.queryOne(`SELECT ${WINDOW_COLUMNS} FROM ${WINDOWS} WHERE singleton_id=1 FOR UPDATE`);
        if (current && statusView(current,now).open) throw err('M5C_WINDOW_ALREADY_OPEN');
        const windowId=hexRandom(randomBytes);
        if (current) numberAffected(await tx.execute(`UPDATE ${WINDOWS}
          SET window_id=?,opened_by=?,opened_at_ms=?,expires_at_ms=?,state='open' WHERE singleton_id=1`,
        [windowId,uid,now,now+WINDOW_MS]));
        else numberAffected(await tx.execute(`INSERT INTO ${WINDOWS}
          (singleton_id,window_id,opened_by,opened_at_ms,expires_at_ms,state)
          VALUES(1,?,?,?,?,'open')`,[windowId,uid,now,now+WINDOW_MS]));
        return Object.freeze({open:true,expiresAtMs:now+WINDOW_MS});
      });
    },
    async close(actor) {
      admin(actor);
      return db.withTransaction(async tx=>{
        const current=await tx.queryOne(`SELECT ${WINDOW_COLUMNS} FROM ${WINDOWS} WHERE singleton_id=1 FOR UPDATE`);
        if (!current || current.state === 'closed') return Object.freeze({open:false,expiresAtMs:null});
        const now=await dbNow(tx);
        numberAffected(await tx.execute(`UPDATE ${WINDOWS} SET state='closed',expires_at_ms=? WHERE singleton_id=1`,[now]));
        await tx.execute(`UPDATE ${REQUESTS} SET state='revoked' WHERE window_id=? AND state IN ('challenge','pending','approved')`,
          [idHex(current.window_id)]);
        return Object.freeze({open:false,expiresAtMs:null});
      });
    },
    // Internal, NOT HTTP-exposed: the future HTTPS connector must perform
    // strict destination allowlisting, certificate and DNS checks first.
    async beginChallenge({destinationOrigin,publicKeyDerBase64}={}) {
      const origin=originUrl(destinationOrigin);
      const publicKey=ed25519Key(publicKeyDerBase64);
      return db.withTransaction(async tx=>{
        const now=await dbNow(tx);
        const window=await tx.queryOne(`SELECT ${WINDOW_COLUMNS} FROM ${WINDOWS} WHERE singleton_id=1 FOR UPDATE`);
        if (!statusView(window,now).open) throw err('M5C_WINDOW_CLOSED');
        const count=await tx.queryOne(`SELECT COUNT(*) AS total FROM ${REQUESTS} WHERE window_id=?`,[idHex(window.window_id)]);
        if (Number(count?.total) >= MAX_REQUESTS) throw err('M5C_REQUEST_LIMIT');
        const existing=await tx.queryOne(`SELECT request_id FROM ${REQUESTS}
          WHERE window_id=? AND state IN ('challenge','pending','approved') AND expires_at_ms>? LIMIT 1`,
          [window.window_id,now]);
        if (existing) throw err('M5C_REQUEST_ALREADY_PENDING');
        const requestId=hexRandom(randomBytes),challenge=hexRandom(randomBytes);
        const expires=Math.min(now+CHALLENGE_MS,timestamp(window.expires_at_ms));
        numberAffected(await tx.execute(`INSERT INTO ${REQUESTS}
          (request_id,window_id,destination_origin,public_key_der_b64,key_fingerprint,challenge_hex,
           requested_at_ms,expires_at_ms,proof_attempts,state,decided_by,decided_at_ms)
          VALUES(?,?,?,?,?,?,?,?,0,'challenge',NULL,NULL)`,
          [requestId,window.window_id,origin,publicKey.encoded,publicKey.fingerprint,challenge,now,expires]));
        return Object.freeze({requestId,windowId:window.window_id,challenge,expiresAtMs:expires});
      });
    },
    async proveChallenge({requestId,signatureBase64}={}) {
      idHex(requestId);
      if (typeof signatureBase64 !== 'string' || !/^[A-Za-z0-9+/]{84,100}={0,2}$/.test(signatureBase64))
        throw err('M5C_PROOF_INVALID');
      const signature=Buffer.from(signatureBase64,'base64');
      if (signature.length !== 64 || signature.toString('base64') !== signatureBase64)
        throw err('M5C_PROOF_INVALID');
      return db.withTransaction(async tx=>{
        const now=await dbNow(tx);
        const window=await tx.queryOne(`SELECT ${WINDOW_COLUMNS} FROM ${WINDOWS} WHERE singleton_id=1 FOR UPDATE`);
        if (!statusView(window,now).open) throw err('M5C_WINDOW_CLOSED');
        const row=await tx.queryOne(`SELECT ${REQUEST_COLUMNS} FROM ${REQUESTS} WHERE request_id=? FOR UPDATE`,[requestId]);
        if (!row || row.window_id!==window.window_id || row.state!=='challenge' ||
            timestamp(row.expires_at_ms)<=now || Number(row.proof_attempts)>=MAX_PROOFS)
          throw err('M5C_REQUEST_INVALID');
        const key=ed25519Key(row.public_key_der_b64).key;
        const valid=crypto.verify(null,proofMessage(row),key,signature);
        if (!valid) {
          numberAffected(await tx.execute(`UPDATE ${REQUESTS}
            SET proof_attempts=proof_attempts+1,state=CASE WHEN proof_attempts+1>=? THEN 'rejected' ELSE 'challenge' END
            WHERE request_id=? AND state='challenge'`,[MAX_PROOFS,requestId]));
          // Do not throw inside the transaction or the failure counter rolls back.
          return Object.freeze({verified:false});
        }
        numberAffected(await tx.execute(`UPDATE ${REQUESTS} SET state='pending' WHERE request_id=? AND state='challenge'`,[requestId]));
        return Object.freeze({verified:true});
      });
    },
    async pending(actor) {
      admin(actor);
      const now=await dbNow(db);
      const window=await db.queryOne(`SELECT ${WINDOW_COLUMNS} FROM ${WINDOWS} WHERE singleton_id=1`);
      if (!statusView(window,now).open) return Object.freeze([]);
      const rows=await db.queryAll(`SELECT request_id,destination_origin,key_fingerprint,requested_at_ms,expires_at_ms
        FROM ${REQUESTS} WHERE window_id=? AND state='pending' AND expires_at_ms>? ORDER BY requested_at_ms ASC`,
        [window.window_id,now]);
      return Object.freeze(rows.map(r=>Object.freeze({requestId:idHex(r.request_id),
        destinationOrigin:originUrl(r.destination_origin),keyFingerprint:idHex(r.key_fingerprint),
        expiresAtMs:timestamp(r.expires_at_ms)})));
    },
    async decide(actor,{requestId,decision,consent}={}) {
      const uid=admin(actor);
      idHex(requestId);
      if (!['approve','reject'].includes(decision)) throw err('M5C_DECISION_INVALID');
      if (decision==='approve' && consent!=='AUTORIZO_ESTE_SERVIDOR') throw err('M5C_CONSENT_REQUIRED');
      return db.withTransaction(async tx=>{
        const now=await dbNow(tx);
        const window=await tx.queryOne(`SELECT ${WINDOW_COLUMNS} FROM ${WINDOWS} WHERE singleton_id=1 FOR UPDATE`);
        if (!statusView(window,now).open) throw err('M5C_WINDOW_CLOSED');
        const row=await tx.queryOne(`SELECT ${REQUEST_COLUMNS} FROM ${REQUESTS} WHERE request_id=? FOR UPDATE`,[requestId]);
        if (!row || row.window_id!==window.window_id || row.state!=='pending' ||
            timestamp(row.expires_at_ms)<=now) throw err('M5C_REQUEST_INVALID');
        const target=decision==='approve'?'approved':'rejected';
        numberAffected(await tx.execute(`UPDATE ${REQUESTS} SET state=?,decided_by=?,decided_at_ms=?
          WHERE request_id=? AND state='pending'`,[target,uid,now,requestId]));
        return Object.freeze({decision:target,requestId});
      });
    },
    // Deliberately impossible until mutually authenticated server-to-server
    // exchange, secure secret provisioning and shared-file/job tests exist.
    async exchangeConfiguration() { throw err('M5C_TRANSFER_NOT_IMPLEMENTED'); },
    async completePairing() { throw err('M5C_CUTOVER_NOT_IMPLEMENTED'); }
  });
}
module.exports={createMariaDbInstancePairingService,WINDOW_MS,CHALLENGE_MS,proofMessage,originUrl,ed25519Key};
